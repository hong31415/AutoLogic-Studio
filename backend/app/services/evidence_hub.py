"""State-scoped evidence plans. No persistent writing template is modified here."""
from contextlib import ExitStack
from app.services import dfa_decisions as decisions
import re
import sqlite3
import time

import duckdb

from app.services import hub_store as store
from app.services.hub_feeds import QUOTE, MACRO, NEWS, SUPPLY, HOLDINGS, AGRI, FILING, METALS, shift
from app.services.hub_retrieval import Retrieval

# State labels describe the task. The query processor, not these hints, selects the actual path.
FOCUS = {
    "farm_supply":"Use China production, imports and projected ending stocks from WASDE. Distinguish a market-year projection from monthly actuals. Never infer supply from price alone.",
    "farm_demand":"Use WASDE projected domestic use and feed where reported. Do not infer factory utilization, orders or realized consumption from price or a projection.",
    "background":"Establish the market context and observation window. Explain relevant macro releases without attributing stock returns to them.",
    "facts":"Prioritize dated issuer filings and distinguish the reporting period from the filing date. Group company and policy headlines by subject and date. Do not paste a title list.",
    "review":"Compare first and last closes for the specified instruments. Distinguish absolute returns from benchmark performance.",
    "price":"Analyze extrema, chronology and volume_wow_pct. Find the largest daily moves in the full series and compare volume and related news around those dates.",
    "fund":"Compare reported holdings by fund and as-of date. Explain exposure and incomplete disclosure coverage, not fund returns.",
    "macro":"Distinguish observation period, release date, yield and policy rate. Discuss potential channels of impact.",
    "supply":"Compare warehouse receipts and weekly changes. Do not equate warrants with total social inventory.",
    "conclusion":"Synthesize the price, volume and event evidence into a clear judgment, including which observable signals could change it.",
    "risk":"Describe concrete risks, contrary evidence and what to monitor. No causal assertions from same-day headlines.",
    "news":"Group related reports across the whole interval by event, identifying speakers, positions, and dates.",
}
STOP = "STOPPED_UNSUPPORTED_CONDITION"
def intent_scores(c,query):
    """Expand recognized research intents only within the selected domain's existing states."""
    scores = {}
    domain = c["domain_key"]
    if domain=="general":
        if c["quotes"]:
            scores["指标分析"] = .72
        if c["topics"]:
            scores["关键事实"] = .66
        if c["macros"]:
            scores["背景回顾"] = .68
        if re.search("风险|risk|波动",query,re.I):
            scores["风险提示"] = .71
        if re.search("报告|综合|判断|outlook|report",query,re.I):
            scores["结论判断"] = .58
    elif domain=="etf":
        if c["quotes"]:
            scores["二级市场概况"] = .72
        if c["holdings"]:
            scores["ETF 产品概况"] = .78
    elif domain=="macro" and c["stocks"]:
        scores.update({"高频数据观察":.72, "价格":.70, "风险提示":.60})
    elif domain=="macro" and c["macros"]:
        scores["高频数据观察"] = .74
    elif domain=="cotton" and c["agriculture"]:
        scores.update({"价格方面":.76,"供给方面":.75,"需求方面":.74,"总结和策略":.68})
    elif domain=="agriculture" and c["agriculture"]:
        scores.update({"市场回顾":.75,"行业信息":.74,"风险提示":.7})
    elif domain=="precious_metals":
        if c["quotes"]:
            scores["行情回顾"] = .76
        if c["metals"]:
            scores.update({"行业跟踪":.72,"行业观点":.63,"风险提示":.62})
    return scores


def state_role(node):
    for role,pattern in (
        ("none",r"过渡段|纯导语|^NONE$"),
        ("fund",r"基金持仓|持仓|成分股|产品概况|holdings|product overview|ETF_HOLDINGS"),
        ("supply",r"供需|库存|仓单|supply|inventory|行业跟踪|industry tracking"),
        ("background",r"背景|background"),
        ("facts",r"Company disclosures|经营与业务|财报|盈利质量|季度业绩|财务|业绩指引|数据中心|游戏与专业|汽车与机器|业务进展|关键事实|key facts"),
        ("risk",r"风险|risk"),
        ("macro",r"Treasury yields|经济现状|经济活动|通胀|劳动力|货币条件|形势概览|政策目标|历史经验|高频数据|宏观|利率|经济数据|macro|rate|非农|cpi|high.frequency"),
        ("news",r"新闻|政策|事件|risk|news|politic|行业信息"),
        ("price",r"指标|量价|成交量|价格|indicator|volume|price"),
        ("review",r"行情|市场|走势|market|performance"),
        ("conclusion",r"^Assessment$|总结与|结论|策略|判断|建议|conclusion|outlook|recommendation"),
    ):
        if re.search(pattern,node["label"],re.I):
            return role
    return "review"


def requested(c):
    return [kind for kind,key in [(HOLDINGS,"holdings"),(QUOTE,"quotes"),(MACRO,"macros"),(FILING,"filings"),(NEWS,"topics"),(AGRI,"agriculture")] if c.get(key)]


def prepare_graph(template,ctx,node_ids,edge_ids,order,custom):
    """Use the actual selected Sub-DFA and its edges. The full template remains available in the UI."""
    allowed = requested(ctx)
    if ctx["metals"] and any(t in METALS for t in ctx["quotes"]):
        allowed.append(SUPPLY)
    nodes = {n["id"]:n for n in template["nodes"]}
    active_ids = list(node_ids)
    selected = [e for e in template["edges"] if e["id"] in edge_ids]
    # Numeric user guards may reject the selected path or lead to an explicit alternative.
    if custom:
        active_ids,selected = decisions.expand(template,node_ids,edge_ids)
        if any((decisions.expression(e) or {}).get("metric")=="period_delta_bps" for e in selected):
            if "DGS10" not in ctx["macros"]:
                ctx["macros"].append("DGS10")
    route = [nodes[i] for i in active_ids if i in nodes]
    for n in route:
        role = state_role(n)
        if ctx["agriculture"]:
            if re.search(r"供给|供需|库存|供应|supply|inventory",n["label"],re.I):
                role = "farm_supply"
            elif re.search(r"需求|消费|demand|consumption",n["label"],re.I):
                role = "farm_demand"
        if ctx["metals"] and not custom and n["label"] in ("行情回顾","Market Review"):
            role = "price"
        n["evidence_role"] = role
        n["writing_focus"] = FOCUS.get(role,"")
        if custom and n.get("guideline"):
            n["writing_focus"] = n["guideline"]+" "+n["writing_focus"]
    executable = [nodes[i] for i in order if i in nodes and nodes[i]["type"]!="root"]
    # Preserve the explicit rate test on the original industry-tracking → risk transition.
    conditional = False
    if ctx["metals"] and not custom and ctx["macros"]==["DGS10"] and not ctx["macro_explicit"]:
        for edge in list(selected):
            parent,child = nodes[edge["source"]],nodes[edge["target"]]
            if parent["evidence_role"]!="supply" or child["evidence_role"]!="risk":
                continue
            macro = dict(id="macro",label="Macroeconomic Analysis" if ctx["en"] else "宏观数据与利率",
                         type="leaf",materials=[MACRO],evidence_role="macro",writing_focus=FOCUS["macro"],
                         x=parent["x"],y=max(n["y"] for n in nodes.values())+130,children=[],parent=None,level=parent.get("level",0)+1)
            template["nodes"].append(macro)
            route.append(macro)
            template["viewport"][3] = max(template["viewport"][3],macro["y"]+120)
            # The runtime rule overrides the template's direct edge for this run only.
            edge.update(label="10Y < +10 bp",condition_label="10Y < +10 bp",predicate="period_delta_bps < 10",
                        direct=False,condition_symbol=None,condition_mode="measurement",evidence_schema=["DGS10"])
            for a,b,title in [(parent,macro,"10Y ≥ +10 bp"),(macro,child,"宏观风险复核")]:
                extra = dict(id=a["id"]+"-"+b["id"],source=a["id"],target=b["id"],label=title,condition_label=title,
                             direct=a==macro,condition_mode="measurement" if a==parent else "direct")
                template["edges"].append(extra)
                selected.append(extra)
            conditional = True
            break
    preferences = {
        "fund":[HOLDINGS], "review":[QUOTE], "price":[QUOTE], "supply":[SUPPLY],
        "background":[MACRO,QUOTE], "macro":[MACRO], "facts":[FILING,NEWS,HOLDINGS],
        "news":[FILING,NEWS,AGRI], "risk":[NEWS,MACRO,QUOTE], "conclusion":[QUOTE,MACRO,FILING,NEWS,AGRI], "none":[],
        "farm_supply":[AGRI],"farm_demand":[AGRI]
    }
    for n in route:
        role = n["evidence_role"]
        if n["type"]=="root" or role=="none":
            n["feeds"] = []
            continue
        choices = [k for k in preferences[role] if k in allowed]
        if custom:
            for material in n.get("materials",[]):
                kind = {"fund":HOLDINGS,"supply":SUPPLY,"macro":MACRO,"news":NEWS,"risk":NEWS}.get(state_role({"label":material}))
                if kind in allowed and kind not in choices:
                    choices.append(kind)
        if not choices and allowed and role not in ("farm_supply","farm_demand"):
            choices = [allowed[0]]
        n["feeds"] = choices if role in ("conclusion","news","facts") or custom else choices[:1]
    # Add each requested feed to the best compatible selected state even if the DFA has no dedicated chapter.
    for kind in allowed:
        if any(kind in n["feeds"] for n in executable) or conditional and kind==MACRO:
            continue
        targets = [n for n in executable if n["evidence_role"]!="none"]
        if targets:
            best = next((n for n in targets if kind in preferences[n["evidence_role"]]),
                        next((n for n in targets if n["evidence_role"]!="fund"),targets[-1]))
            best["feeds"].append(kind)
    return {**template,"nodes":route,"edges":selected}


def audit_feed(kind,rows,ctx,gap):
    present = {r["endpoint"] for r in rows}
    if kind==FILING and ctx["filing_explicit"]:
        for sym in ctx["filings"]:
            if sym not in present:
                gap("filing_missing","未取得区间内公司申报",sym+" 在指定日期内没有匹配的 SEC 文件，请补充公告原文或调整披露日期。")
            elif ctx["wants_financials"] and not any(
                    r["endpoint"]==sym and all(k in r["key_metrics"] for k in ("revenue_usd","net_income_usd")) for r in rows):
                gap("financials_missing","未取得完整财务数据",sym+" 缺少同一份季报或年报中的营收及净利润，不能用临时公告或新闻代替。")
    elif kind==AGRI:
        for sym in ctx["agriculture"]:
            if sym not in present:
                gap("farm_missing","缺少农业供需数据",sym+" 在指定时间内没有可核对的中国供需表。价格不能代替库存和需求。")
            elif sym=="M0" and ctx["wants_feed"]:
                gap("feed_missing","缺少豆粕饲料用量分项","供需表只提供豆粕国内总消费，尚不能判断饲料用途的实际变化。")
        if rows and ctx["wants_monthly"]:
            gap("farm_actuals","缺少月度实测数据","WASDE 是市场年度预测，仍需当月海关、库存或下游实测资料。")
    elif kind==SUPPLY:
        if ctx["wants_warehouse_change"]:
            missing=[b["endpoint"] for b in rows if b["key_metrics"].get("inventory_change") is None]
            if missing:
                gap("warehouse_base","缺少同口径仓单基期","、".join(missing)+" 缺少恰好一周前的仓单。其他交易日的差值仅供参考，不能作为标准周环比。")
    elif kind==MACRO:
        missing = set(ctx["macros"])-present
        if missing:
            gap("macro_missing","缺少区间内的宏观发布","、".join(sorted(missing))+" 缺少本期发布值。")
        if ctx["wants_period"]:
            absent=[b["endpoint"] for b in rows if b["endpoint"] in ("NFP","CPI","ADP","UNRATE") and not b["key_metrics"].get("period")]
            if absent:
                gap("period_unknown","统计月份尚未核实","、".join(absent)+" 来源仅给出公告日。请查看原始发布文件中的统计月份。")
    elif kind==HOLDINGS:
        missing = set(ctx["holdings"])-present
        if missing and len(ctx["holdings"])<=5:
            gap("fund_missing","部分持仓未核实","、".join(sorted(missing))+" 缺少本期持仓明细，不能据此认定持仓为零。")
    elif kind==QUOTE:
        missing = [s for s in ctx["quotes"] if not any(p.split(".")[0]==s or p==s for p in present)]
        if missing:
            gap("missing_quote","缺少直接行情","、".join(missing)+" 无指定区间行情。")
        if ctx["comparison"] and len({(r["start_date"],r["end_date"]) for r in rows if not r.get("secondary_source")})>1:
            gap("different_sessions","比较窗口不一致","标的首尾交易日不同，请以相同交易日重新计算相对表现。")
        for row in rows:
            if row["start_date"]>shift(ctx["start"],7) or row["end_date"]<shift(ctx["end"],-7):
                gap("quote_window","行情未覆盖完整区间",row["endpoint"]+" 仅取得 "+row["start_date"]+" 至 "+row["end_date"]+" 的记录。")
            if ctx["start"]==ctx["end"] and row["key_metrics"].get("same_date_change_pct") is None:
                gap("previous_close","缺少上一交易日收盘",row["endpoint"]+" 仅有当日价格，无法计算日涨跌幅。")
    elif kind==NEWS:
        missing = [s for s in ctx["topics"] if s not in present and "reinstatement" not in s]
        if not rows:
            gap("news_missing","没有匹配的同期新闻","请补充带发布日期的新闻源或调整时间范围。")
        elif missing and ctx["news_explicit"]:
            gap("news_topics","部分新闻主题未命中"," / ".join(missing)+" 缺少独立的同期报道。")


def replay_path(graph,ctx,fetch,notify,custom,supplement=None):
    nodes = {n["id"]:n for n in graph["nodes"]}
    edges = graph["edges"]
    root = next((n["id"] for n in nodes.values() if n["type"]=="root"),None)
    current = root or next(iter(nodes),None)
    steps,order,selected,bindings,gaps = [],[],[],{},[]
    blocked = False
    def gap(code,label,detail):
        gaps.append({"code":code,"label":label,"detail":detail})
    if ctx["event"]:
        gap("unconfirmed_event","人事事件尚未核实","需核对公司公告或监管披露。同期新闻和价格波动不能证明任免事实或因果关系。")
    if ctx.get("filing_explicit"):
        unknown=sorted(set(ctx["stocks"])-set(ctx["filings"]))
        if unknown:
            gap("filing_unsupported","尚无公司申报映射","、".join(unknown)+" 暂无对应的 SEC 申报主体，请补充公司披露原文。")
    if ctx["start"]>ctx["end"]:
        gap("future_period","整个时间段尚未发生","历史实测数据截至 "+ctx["end"]+"。请调整日期后重试。")
        current = None
    elif ctx.get("unresolved") or not requested(ctx):
        gap("unknown_target","未识别可检索的标的或指标","请填写交易所代码或明确的数据指标，例如 ORCL、0700.HK、纳斯达克100或美国失业率。")
        current = None
    elif ctx["requested_end"]>ctx["end"]:
        gap("future_cutoff","部分日期在未来","仅使用截至 "+ctx["end"]+" 已公开的数据。")
    notify("sub_dfa_activated",graph)
    visited,checked = set(),set()
    while current and current not in visited and current in nodes:
        visited.add(current)
        start = time.monotonic()
        node = nodes[current]
        label = node["label"]
        outgoing = [e for e in edges if e["source"]==current and e["target"] in nodes]
        kinds = list(node["feeds"])
        if current==root and ctx["holdings"] and not custom:
            notify("state_retrieving",{"state_id":current,"state_label":"ETF 持仓核验","evidence_type":HOLDINGS})
            if not fetch.get(HOLDINGS):
                kinds = [HOLDINGS]
        state_feeds=set(kinds)
        if custom:
            for edge in outgoing:
                guard = decisions.expression(edge)
                if not guard or guard.get("invalid"):
                    continue
                required = {"period_delta_bps":MACRO,"inventory_wow_pct":SUPPLY}.get(guard["metric"],QUOTE)
                if required not in kinds:
                    kinds.append(required)
        kind = kinds[0] if kinds else "NONE"
        notify("state_retrieving",{"state_id":current,"state_label":label,"evidence_type":kind,"feeds":kinds})
        cards = []
        for feed in kinds:
            rows = fetch.get(feed)
            if feed not in checked:
                audit_feed(feed,rows,ctx,gap)
                checked.add(feed)
            cards.extend(rows)
        missing_core = [k for k in kinds if k in state_feeds and not fetch.get(k) and (k in (HOLDINGS,QUOTE,SUPPLY) or
                        k==MACRO and not ctx["quotes"] or k==NEWS and ctx["news_explicit"] and not ctx["quotes"])]
        # A missing domestic futures series must not suppress an independent crop balance.
        # Keep custom transitions and explicit price comparisons strict.
        if not custom and ctx["agriculture"] and not ctx["comparison"] and QUOTE in missing_core:
            missing_core.remove(QUOTE)
        if ctx["comparison"] and QUOTE in kinds and any(x["code"]=="missing_quote" for x in gaps):
            missing_core.append(QUOTE)
        if not custom and any(e.get("condition_mode")=="measurement" for e in outgoing):
            if MACRO not in kinds:
                cards.extend(fetch.get(MACRO))
                kinds.append(MACRO)
            checked.add(MACRO)
        attached = [dict(c,state_label=label,node_id=current) for c in cards]
        if current!=root and (kind!="NONE" or attached or missing_core):
            bindings[current] = attached
            order.append(current)
        detail = dict(state_id=current,state_label=label,evidence_type=kind,feeds=kinds,evidence_cards=attached,
                      quality_status=("Cached Snapshot" if all(c["origin"] not in ("live","mixed") for c in cards) else "Evidence Bound") if cards else "Insufficient")
        notify("state_evidence_bound",detail)
        chosen,reason = None,""
        decision = None
        needs_check=custom or any(e.get("condition_mode")=="measurement" for e in outgoing)
        if needs_check and outgoing:
            extra=(supplement or {}).get("bindings_by_node",{}).get(current,[])
            chosen,decision,reason=decisions.decide(outgoing,[*cards,*extra],visited)
            detail["decision"]=decision
            if not chosen:
                gap("unsupported_transition",decision["label"],"停在「"+label+"」。"+decision["detail"])
                blocked=True
        if not blocked and (missing_core or (kind!="NONE" and not cards)):
            # A supplementary news search may be empty even though the price/holdings request succeeded.
            optional = not missing_core and not custom and (any(bindings.values()) or len(requested(ctx))>1)
            if not optional:
                blocked = True
                gap("no_evidence",label+"缺少证据","未取得满足日期和标的要求的记录，已停止生成。请补充相应来源或调整时间范围。")
        if blocked:
            chosen,reason=None,""
            if decision:
                decision["edge_id"]=None
        elif outgoing and not needs_check:
            # Ordinary writing edges already belong to the single selected query structure.
            chosen = outgoing[0]
            detail["decision"]={"mode":"structural","edge_id":chosen["id"],"checks":[]}
        if chosen:
            selected.append(chosen["id"])
        nxt = chosen["target"] if chosen else None
        condition = chosen["label"] if chosen else "STOP" if blocked else "END"
        if blocked:
            detail["stop_reason"]=gaps[-1]
        detail.update(selected_condition=condition,next_state_id=nxt,reason=reason,latency_ms=round((time.monotonic()-start)*1000))
        steps.append(detail)
        notify("state_transition_checked", {"from_state":current, "to_state":nxt,
            "condition":condition, "reason":reason, "latency_ms":detail["latency_ms"],
            "decision":detail.get("decision", {})})
        current = nxt
    if not any(bindings.values()):
        blocked = True
        if not gaps:
            gap("no_evidence","未获得可用于正文的证据","请检查标的、日期及已启用的数据接口。")
    elif ctx["agriculture"] and not any(c["evidence_kind"] in (AGRI,QUOTE) for bs in bindings.values() for c in bs):
        gap("no_evidence","缺少农业行情和供需数据","仅取得相关报道，无法据此核实价格或供需数量。")
        blocked = True
    if not blocked:
        for feed in sorted(set(requested(ctx))-checked):
            gap("inactive_feed","执行路径未覆盖所需证据",feed+" 未进入实际路径，不能据此得出结论。")
    found = len({(c["connector_id"],c["endpoint"],c["instrument"],c["source_url"],c["date"]) for rows in bindings.values() for c in rows})
    providers = list(dict.fromkeys(c["provider"] for rows in bindings.values() for c in rows))
    result = dict(mode="global-evidence",source="global",requested=True,enabled=True,used=bool(found),providers_used=providers,
                  status="partial" if gaps and found else "found" if found else "no_data",bindings_by_node=bindings,
                  summary={"found":found,"total":found+sum(1 for v in bindings.values() if not v)},providers=dict(fetch.log))
    return result,order,selected,steps,gaps,STOP if blocked else "COMPLETED"


def run(ctx,template,custom,emit,disabled,node_ids,edge_ids,order,external=None):
    graph = prepare_graph(template,ctx,node_ids,edge_ids,order,custom)
    supplement=None
    if external and custom and any(decisions.expression(e) for e in graph["edges"]) and ctx["start"]<=ctx["end"]:
        from app.services.external_evidence import supplement_evidence
        from datetime import date
        nodes={n["id"]:n for n in graph["nodes"]}
        supplement=supplement_evidence({"summary":{"total":0,"found":0}},external,ctx["start"],ctx["end"],
                                       date.today().isoformat(),list(nodes),nodes)
    with ExitStack() as stack:
        def connect(path,readonly=False):
            try:
                return stack.enter_context(store.database(path,readonly))
            except (OSError,sqlite3.Error):
                return None
        sql = stack.enter_context(duckdb.connect(":memory:",config={"threads":1}))
        fetch = Retrieval(ctx,connect(store.DB),connect(store.SEED,True),sql,disabled)
        result=replay_path(graph,ctx,fetch,emit or (lambda *args:None),custom,supplement)
        if supplement is not None:
            evidence=result[0]
            evidence["supplement_error"]=supplement["supplement_error"]
            evidence["providers"].update(supplement["providers"])
            for i,items in evidence["bindings_by_node"].items():
                extra=supplement.get("bindings_by_node",{}).get(i,[])
                items[:0]=extra
                if extra and "自定义接口" not in evidence["providers_used"]:
                    evidence["providers_used"].append("自定义接口")
                    evidence["summary"]["found"]+=1
                    evidence["summary"]["total"]+=1
        return template,result


def section_text(node_id,bindings,ctx):
    en = ctx["en"]
    if node_id=="background" and bindings and all(b.get("evidence_kind")==QUOTE for b in bindings):
        return "\n".join(
            f'{b["instrument"]} · {b["start_date"]} → {b["end_date"]} · {b["record_count"]} '
            +("trading days" if en else "个交易日")+f' · {b["key_metrics"]["unit"]}' for b in bindings)
    if node_id in ("farm_supply","farm_demand"):
        parts=[]
        for b in bindings:
            if b.get("evidence_kind")!=AGRI:
                continue
            m=b["key_metrics"]
            prefix=b["canonical_fact_text"].rsplit(" · ",1)[0]
            keys = [("production","产量"),("imports","进口"),("ending_stocks","期末库存")] if node_id=="farm_supply" else [("domestic_use","国内消费"),("feed","其中饲料用量")]
            parts.append(prefix+" · "+", ".join((k.replace("_"," ") if en else label)+f' {m[k]:g}' for k,label in keys if k in m))
        return "\n\n".join(parts)
    if node_id=="risk" and bindings:
        stories=[b["canonical_fact_text"] for b in bindings if b.get("evidence_kind")==NEWS and b.get("canonical_fact_text")]
        if stories:
            note=("Risk signals from news headlines. Verify against disclosures and publication times." if en else
                  "以下为风险相关报道的标题。判断事件影响前，请核对公告和发布时间。")
            return "\n\n".join([note,*stories[:4]])
        return ("Reassess the outlook as new data are released." if en else
                "当前判断只覆盖已披露数据。若后续数据出现修订，应重新核对变化的方向和幅度。")
    if node_id=="conclusion" and bindings:
        prices = [b for b in bindings if b.get("evidence_kind")==QUOTE]
        if len(prices)>1:
            return "\n".join(b["canonical_fact_text"] for b in prices)+("\nCompare only matching trading windows." if en else "\n仅在首尾交易日一致时比较区间表现。")
        if prices and prices[0]["key_metrics"].get("same_date_change_pct") is not None:
            return prices[0]["canonical_fact_text"]
        if prices and prices[0]["key_metrics"].get("pct_change") is not None:
            change = prices[0]["key_metrics"]["pct_change"]
            sym = prices[0]["instrument"]
            trend = ("fell" if en else "下跌") if change<0 else ("rose" if en else "上涨") if change>0 else ("was unchanged" if en else "持平")
            return (f"{sym} {trend} over the period. This comparison alone cannot establish the main driver or whether the move will persist." if en else
                    f"{sym} 的期末收盘价较期初{trend}。区间首尾价格可以确定走势方向，尚不足以解释主要原因或判断趋势能否持续。")
        return ("The available releases do not establish a causal effect." if en else
                "现有资料可用于核对事件和数据的发布时间。缺少可比行情时，无法据此确定市场反应的幅度。")
    facts = []
    headlines = []
    kinds = set()
    for b in bindings:
        kind = b.get("evidence_kind")
        m = b.get("key_metrics",{})
        if not b.get("canonical_fact_text"):
            continue
        kinds.add(kind)
        if kind==NEWS:
            headlines.append(b["canonical_fact_text"])
        elif node_id=="price" and kind==QUOTE and m.get("period_high") is not None and m.get("period_low") is not None:
            facts.append(b["canonical_fact_text"])
            facts.append(b["instrument"]+" · "+("High " if en else "区间最高 ")+f'{m["period_high"]} ({m["high_date"]})'+
                         (" · Low " if en else "，最低 ")+f'{m["period_low"]} ({m["low_date"]}) {m["unit"]}')
            if m.get("volume_wow_pct") is not None:
                facts.append(("Seven-day volume change " if en else "近七日成交量环比 ")+f'{m["volume_wow_pct"]:+.2f}%')
        elif kind==HOLDINGS:
            facts.append(f'{b["endpoint"]} · {m["ticker"]} · {m["weight_pct"]:.4f}% · {b["date"]}')
        elif kind==MACRO and node_id=="supply":
            continue
        else:
            facts.append(b["canonical_fact_text"])
    if FILING in kinds:
        if {"10-Q","10-K"} <= {b["key_metrics"].get("form") for b in bindings if b.get("evidence_kind")==FILING}:
            facts.append("Annual and quarterly results cover different periods and are not comparable totals." if en else
                         "上述年报和季报覆盖的时长不同，不能直接比较两家公司的营收和利润总额。")
    if headlines:
        facts.append("Headlines are dated in UTC. Same-date moves do not establish causation." if en else
                     "以下为同期报道标题，尚需核对原文。报道按 UTC 日期列示，同日涨跌不能证明因果关系。")
        # The local preview is not the model input. Keep the complete set in the evidence pane.
        facts.extend(headlines[:6])
        if len(headlines)>6:
            facts.append((f"Showing 6 of {len(headlines)} prioritized headlines. See Evidence for all records." if en else
                          f"本段优先匹配了 {len(headlines)} 条报道，此处预览前 6 条。全部记录可在证据绑定中查阅。"))
    if HOLDINGS in kinds:
        matches = len({b["endpoint"] for b in bindings if b.get("evidence_kind")==HOLDINGS})
        facts.insert(0,(f'{matches} of {len(ctx["holdings"])} candidate funds have matching positions. Some sources only list top holdings.' if en else
                        f'在 {len(ctx["holdings"])} 只候选基金中，有 {matches} 只披露了匹配的持仓。部分来源只列出前列持仓，未列出不代表没有持有。'))
    return "\n\n".join(facts)
