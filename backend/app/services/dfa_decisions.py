"""Decisions on outer DFA edges. Template labels are not runtime observations."""
import math
import operator
import re
from datetime import date

OPS = {">":operator.gt, "<":operator.lt, ">=":operator.ge, "<=":operator.le, "=":operator.eq, "==":operator.eq}
EXPRESSION = re.compile(
    r"(?:(?P<ticker>[\^A-Z0-9][A-Z0-9.^=-]{0,14})[.:\s]+)?"
    r"(?P<metric>板块周涨幅|涨跌幅|周涨幅|涨幅|pct_change|sector_return|inventory_wow_pct|利率变化|period_delta_bps|10Y)"
    r"\s*(?P<op>>=|<=|==|>|<|=|≥|≤)\s*(?P<value>[+-]?\d+(?:\.\d+)?)\s*(?P<unit>[%％]|bps?|基点)?", re.I)
NUMERIC = re.compile(r"[<>≥≤≠]|[=!]=?\s*[+-]?\d|大于|小于|不超过|不少于|高于|低于|超过|至少|至多")
METRICS = {"利率变化":"period_delta_bps", "10y":"period_delta_bps", "period_delta_bps":"period_delta_bps",
           "inventory_wow_pct":"inventory_wow_pct"}
MESSAGES = {
    "missing":("缺少分支所需指标", "请补充同一标的、同一时间范围的指标和基期数据。缺值不能当作零。"),
    "ambiguous":("分支指标对应多个标的", "在条件中指定标的，例如 NVDA.pct_change > 0%。"),
    "conflict":("同一指标的来源数值冲突", "请核对区间、单位和来源，统一数据口径后重试。"),
    "unsupported":("分支条件无法计算", "请将条件改成单一数值比较，例如涨跌幅 > 0% 或利率变化 >= 10 bp。"),
    "cycle":("下一步将重复已访问的状态", "请检查回边并为当前条件设置可到达的出口。"),
    "false":("已有指标未满足任何分支", "请检查阈值和边界值，或添加互补条件及明确的默认分支。"),
}


def expression(edge):
    """An exact numeric comparison takes precedence over a generic edge label."""
    raw = [str(edge.get(k) or "").strip() for k in ("condition_label","predicate")]
    tests = [s for s in raw if NUMERIC.search(s) and not s.startswith("query.intent")]
    if not tests:
        if raw[1]=="user.condition" and re.search(r"^若|^当|^如果|^一旦|上涨|下跌|走强|走弱|触发|达标|^if\b",raw[0],re.I):
            return {"invalid":True}
        return None
    result = None
    for text in tests:
        match = EXPRESSION.fullmatch(text)
        if not match:
            return {"invalid": True}
        name = match["metric"].lower()
        metric = METRICS.get(name,"pct_change")
        rate = metric=="period_delta_bps"
        ticker = (match["ticker"] or "").upper()
        if name in ("板块周涨幅","sector_return"):
            ticker = ticker or "801050"
        if rate:
            ticker = ticker or "DGS10"
        unit = match["unit"]
        if unit and (unit in ("％","%")) == rate:
            return {"invalid": True}
        spec = dict(metric=metric,ticker=ticker,op=match["op"].replace("≥",">=").replace("≤","<="),
                    threshold=float(match["value"]),unit="bp" if rate else "%",weekly="周" in name)
        if not math.isfinite(spec["threshold"]) or (result and result!=spec):
            return {"invalid": True}
        result = spec
    return result


def expand(template,node_ids,edge_ids):
    """Include sibling guards and their reachable continuations, without duplicating cycles."""
    active = list(node_ids)
    planned = set(active)
    selected = [e for e in template["edges"] if e["id"] in edge_ids]
    pending = active.copy()
    while pending:
        node = pending.pop()
        outgoing = [e for e in template["edges"] if e["source"]==node]
        if node in planned and not any(expression(e) for e in outgoing):
            # A planned endpoint with only back edges is not a genuine terminal.
            if node!=node_ids[-1] or not outgoing or any(e["target"] not in planned for e in outgoing):
                continue
        for e in outgoing:
            if e not in selected:
                selected.append(e)
            if e["target"] not in active:
                active.append(e["target"])
                pending.append(e["target"])
    return active,selected


def number(value):
    if isinstance(value,bool):
        return None
    try:
        value=float(value)
        return value if math.isfinite(value) else None
    except (TypeError,ValueError,OverflowError):
        return None


def metric_observations(card, key):
    """Yield (symbol, value) without merging instruments or picking a duplicate quote."""
    if (card.get("provider") == "demo" or card.get("status", "found") != "found"
            or card.get("error") or card.get("evidence_kind") in ("forecast", "reference")):
        return
    endpoint = card.get("endpoint") or ""
    symbol = str((endpoint if card.get("connector_id") else card.get("instrument")) or endpoint).strip().upper()
    metric = number((card.get("key_metrics") or {}).get(key))
    if metric is not None:
        yield symbol, metric
        return
    # Some adapters only return observations. Ignore rows outside the requested period.
    groups = {}
    for row in card.get("records") or []:
        if not isinstance(row, dict):
            continue
        stamp = str(row.get("date") or row.get("trade_date") or row.get("日期") or "")[:10]
        try:
            day = date.fromisoformat(stamp).isoformat()
        except ValueError:
            continue
        if (card.get("start_date") or "") <= day <= (card.get("end_date") or "9999-12-31"):
            subject = str(row.get("ts_code") or row.get("symbol") or symbol).strip().upper()
            groups.setdefault(subject, {}).setdefault(day, []).append(row)
    for subject, days in groups.items():
        if len(days) == 1:
            for row in next(iter(days.values())):
                value = number(row.get(key))
                if value is not None:
                    yield subject, value
            continue
        if key != "pct_change":
            continue
        for field in ("close", "收盘", "收盘价"):
            first = {number(row.get(field)) for row in days[min(days)]} - {None, 0}
            last = {number(row.get(field)) for row in days[max(days)]} - {None}
            if first and last:
                # Extremes reveal incompatible duplicate prices without a quadratic join.
                for base in (min(first), max(first)):
                    for close in (min(last), max(last)):
                        change = number(round((close / base - 1) * 100, 2))
                        if change is not None:
                            yield subject, change
                break


def weekly_window(start, end):
    try:
        return 0 < (date.fromisoformat(end) - date.fromisoformat(start)).days <= 7
    except (TypeError, ValueError):
        return False


def check(edge,cards):
    spec = expression(edge)
    base = dict(edge_id=edge["id"],target=edge["target"],label=edge.get("condition_label") or edge.get("label",""))
    if not spec:
        return dict(base,status="default" if edge.get("direct") else "structural")
    if spec.get("invalid"):
        return dict(base,status="unsupported")
    base.update(spec)
    values={}
    for card in cards:
        if spec["weekly"] and not weekly_window(card.get("start_date"), card.get("end_date")):
            continue
        for symbol, value in metric_observations(card, spec["metric"]):
            if spec["ticker"] and not re.search(r"(?<![A-Z0-9])"+re.escape(spec["ticker"])+r"(?![A-Z0-9])",symbol,re.I):
                continue
            values.setdefault(symbol,set()).add(value)
    if not values:
        return dict(base,status="missing")
    if len(values)>1:
        return dict(base,status="ambiguous",subjects=sorted(values))
    symbol,observations=next(iter(values.items()))
    if len(observations)>1:
        return dict(base,status="conflict",subject=symbol,values=sorted(observations))
    value=next(iter(observations))
    passed=OPS[spec["op"]](value,spec["threshold"])
    return dict(base,status="true" if passed else "false",subject=symbol,value=value)


def decide(outgoing,cards,visited):
    """Return the selected edge, a trace for every alternative and an actionable stop reason."""
    checks=[check(e,cards) for e in outgoing]
    passing=[(e,c) for e,c in zip(outgoing,checks) if c["status"]=="true"]
    structural=[e for e,c in zip(outgoing,checks) if c["status"] in ("default","structural")]
    error=next((status for status in ("unsupported","conflict","ambiguous","missing")
                if any(c["status"]==status for c in checks)),None)
    if passing:
        choices=[e for e,c in passing]
        mode="overlap" if len(passing)>1 else "measured"
    elif error:
        choices=[]
        mode=error
    elif len(structural)<len(outgoing):
        choices=[e for e in structural if e.get("direct")]
        mode="default" if choices else "false"
    else:
        choices=structural
        mode="structural" if choices else "end"
    def priority(edge):
        return int(edge.get("priority") or 10**9),str(edge["id"])
    eligible=[e for e in choices if e["target"] not in visited]
    chosen=min(eligible,key=priority,default=None)
    if choices and not eligible:
        mode="cycle"
    for check_row in checks:
        if check_row["target"] in visited:
            check_row["would_repeat"]=True
    picked=chosen["id"] if chosen else None
    detail=dict(mode=mode,edge_id=picked,checks=checks)
    observation=next((c for c in checks if c["edge_id"]==picked and "value" in c),None)
    reason=""
    if observation:
        reason=f'{observation["subject"]} {observation["value"]:+g} {observation["unit"]}'
    if mode in MESSAGES:
        label,hint=MESSAGES[mode]
        names={"pct_change":"区间涨跌幅","period_delta_bps":"收益率变化（基点）","inventory_wow_pct":"仓单周环比"}
        needs=list(dict.fromkeys((c["ticker"]+" "+names[c["metric"]]).strip()
                                 for c in checks if c.get("metric") and c["status"]==mode))
        detail.update(label=label,detail=("待核对"+" / ".join(needs)+"。" if needs else "")+hint)
    return chosen,detail,reason


def walk_bindings(template,edges,start,bindings):
    """For adapters returning a batch of bindings, apply the same guards before any drafting."""
    nodes={n["id"]:n for n in template["nodes"]}
    visited,steps,chosen_ids,order=set(),[],[],[]
    current=start
    while current in nodes and current not in visited:
        visited.add(current)
        n=nodes[current]
        if n["type"]!="root":
            order.append(current)
        cards=bindings.get(current,[])
        outgoing=[e for e in edges if e["source"]==current]
        edge,decision,reason=decide(outgoing,cards,visited)
        step=dict(state_id=current,state_label=n["label"],decision=decision,reason=reason,
                  selected_condition=edge["label"] if edge else "STOP" if outgoing else "END",
                  next_state_id=edge["target"] if edge else None,latency_ms=0)
        if n["type"]=="root" and cards:
            step["evidence_cards"]=cards
        steps.append(step)
        if not edge:
            if outgoing:
                step["stop_reason"]=dict(code="unsupported_transition",label=decision["label"],
                                         detail=n["label"]+"。"+decision["detail"])
            break
        chosen_ids.append(edge["id"])
        current=edge["target"]
    return steps,chosen_ids,order


def route_info(metadata,template,domain,custom,ctx,query,options):
    """Match quality, structural coverage and evidence quality are independent axes."""
    labels={n["id"]:n["label"] for n in template["nodes"]}
    matched=metadata.get("matched_states",[])
    unreachable=metadata.get("unreachable_matched_states",[])
    info=dict(match_mode=metadata.get("match_mode","matched"),domain=domain,issues=[],stop=None,
              unreachable=unreachable,matched_count=len(matched))
    def add(code,label,detail,action="",stop=False):
        item=dict(code=code,label=label,detail=detail,action=action)
        if stop:
            info["stop"]=item
        else:
            info["issues"].append(item)
    if not matched:
        add("no_match","没有匹配到可写状态",
            f"没有状态的匹配分超过 τ {metadata.get('tau')}，也没有命中指定章节。可写明章节名称、降低 τ 或启用 Top-K 兜底。",
            "threshold",True)
        return info
    if unreachable:
        blocked=len(unreachable)==len(matched)
        add("unreachable","命中的状态从入口不可达",
            "、".join(labels.get(i,i) for i in unreachable)+"。请补全入口到这些状态的转移，或切换写作模板。",
            "edit" if custom else "template",blocked)
        if blocked:
            return info
    if info["match_mode"]=="fallback":
        add("fallback","未达到匹配阈值，已启用兜底",
            f"按照匹配分保留前 {len(matched)} 个状态作为候选。可将 Top-K 设为 0 关闭兜底。","threshold")
    if not custom and domain=="general":
        add("general","采用通用研究结构",
            "本次使用通用章节组织资料。专业格式可以通过「我的 DFA」或上传同领域报告补充。","template")
    if not custom and domain!="general" and ctx and ctx.get("stocks") and not ctx.get("holdings") and options.domain_override not in ("","auto","automatic","自动识别"):
        add("override","沿用手动指定的写作领域","识别到了个股。若当前章节不合适，可将报告领域改回自动识别。")
    if options.data_source=="openmeteo":
        add("weather","历史天气使用 ERA5 再分析数据","覆盖皖北五市，不代表气象站实测或未来天气预报。")
    if not ctx and options.data_source!="openmeteo" and re.search(
        r"天气|气象|降水|气温|weather|temperature",query,re.I):
        info["weather_hint"]=True
    return info


def finish_info(info,template,matched,node_ids,edge_ids,raw_edges,steps):
    labels={n["id"]:n["label"] for n in template["nodes"]}
    skipped=[v["id"] for v in matched if v["id"] not in node_ids and v["id"] not in info["unreachable"]]
    info["uncovered"]=skipped
    info["alternative_edges"]=[e for e in raw_edges if e not in edge_ids]
    if not info["stop"] and steps and steps[-1].get("stop_reason"):
        info["stop"]=dict(steps[-1]["stop_reason"])
        if info["stop"]["code"]=="unsupported_transition":
            info["stop"]["action"]="edit" if steps[-1]["decision"]["mode"] in ("unsupported","cycle","false","ambiguous") else "evidence"
        else:
            info["stop"]["action"]="evidence"
    branch_nodes={s["state_id"] for s in steps if s.get("decision",{}).get("mode") not in (None,"structural")}
    options={}
    for edge in template["edges"]:
        source=edge["source"]
        if edge["id"] in raw_edges and source in node_ids and source not in branch_nodes:
            options.setdefault(source,[]).append(edge["id"])
    forks={source:ids for source,ids in options.items() if len(ids)>1}
    info["structural_branches"]=forks
    if forks and not info["stop"]:
        info["issues"].append(dict(code="branching",label="有多条候选转移",
            detail="、".join(labels[i] for i in forks)+"有多个后继。系统综合匹配状态覆盖、得分和历史转移频率选择一条路径。可点击「分支对照」查看其他选择。"))
    if skipped and node_ids and not info["stop"]:
        info["issues"].append(dict(code="uncovered",label="部分匹配状态未进入本次子图",
            detail="、".join(labels.get(i,i) for i in skipped)+"。可在分支对照中核对条件，或拆分问题分别生成。"))
    for s in steps:
        decision=s.get("decision",{})
        if decision.get("mode")=="overlap" and decision.get("edge_id"):
            info["issues"].append(dict(code="overlap",label="同一状态有多条条件成立",
                detail="在「"+s["state_label"]+"」中排除回边后，按优先级选用 "+decision["edge_id"]+"。优先级数字小的在前，同级按转移编号排序。"))
        if decision.get("edge_id") and any(c["status"] in ("unsupported","missing","conflict","ambiguous")
                                               for c in decision.get("checks",[])):
            info["issues"].append(dict(code="undecided",label="还有分支无法判定",
                detail="「"+s["state_label"]+"」仅在已证实的分支中选择。未判定的条件不计为假，请查看分支判定并核对数据与规则。"))
        if decision.get("mode")=="default" and decision.get("edge_id"):
            info["issues"].append(dict(code="default",label="采用默认分支",
                detail=s["state_label"]+"的数值条件均不成立，按明确设置的直接转移继续。"))
