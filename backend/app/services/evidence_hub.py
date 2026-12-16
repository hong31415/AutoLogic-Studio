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
            scores["\u6307\u6807\u5206\u6790"] = .72
        if c["topics"]:
            scores["\u5173\u952e\u4e8b\u5b9e"] = .66
        if c["macros"]:
            scores["\u80cc\u666f\u56de\u987e"] = .68
        if re.search("\u98ce\u9669|risk|\u6ce2\u52a8",query,re.I):
            scores["\u98ce\u9669\u63d0\u793a"] = .71
        if re.search("\u62a5\u544a|\u7efc\u5408|\u5224\u65ad|outlook|report",query,re.I):
            scores["\u7ed3\u8bba\u5224\u65ad"] = .58
    elif domain=="etf":
        if c["quotes"]:
            scores["\u4e8c\u7ea7\u5e02\u573a\u6982\u51b5"] = .72
        if c["holdings"]:
            scores["ETF \u4ea7\u54c1\u6982\u51b5"] = .78
    elif domain=="macro" and c["stocks"]:
        scores.update({"\u9ad8\u9891\u6570\u636e\u89c2\u5bdf":.72, "\u4ef7\u683c":.70, "\u98ce\u9669\u63d0\u793a":.60})
    elif domain=="macro" and c["macros"]:
        scores["\u9ad8\u9891\u6570\u636e\u89c2\u5bdf"] = .74
    elif domain=="cotton" and c["agriculture"]:
        scores.update({"\u4ef7\u683c\u65b9\u9762":.76,"\u4f9b\u7ed9\u65b9\u9762":.75,"\u9700\u6c42\u65b9\u9762":.74,"\u603b\u7ed3\u548c\u7b56\u7565":.68})
    elif domain=="agriculture" and c["agriculture"]:
        scores.update({"\u5e02\u573a\u56de\u987e":.75,"\u884c\u4e1a\u4fe1\u606f":.74,"\u98ce\u9669\u63d0\u793a":.7})
    elif domain=="precious_metals":
        if c["quotes"]:
            scores["\u884c\u60c5\u56de\u987e"] = .76
        if c["metals"]:
            scores.update({"\u884c\u4e1a\u8ddf\u8e2a":.72,"\u884c\u4e1a\u89c2\u70b9":.63,"\u98ce\u9669\u63d0\u793a":.62})
    return scores


def state_role(node):
    for role,pattern in (
        ("none",'\u8fc7\u6e21\u6bb5|\u7eaf\u5bfc\u8bed|^NONE$'),
        ("fund",'\u57fa\u91d1\u6301\u4ed3|\u6301\u4ed3|\u6210\u5206\u80a1|\u4ea7\u54c1\u6982\u51b5|holdings|product overview|ETF_HOLDINGS'),
        ("supply",'\u4f9b\u9700|\u5e93\u5b58|\u4ed3\u5355|supply|inventory|\u884c\u4e1a\u8ddf\u8e2a|industry tracking'),
        ("background",'\u80cc\u666f|background'),
        ("facts",'Company disclosures|\u7ecf\u8425\u4e0e\u4e1a\u52a1|\u8d22\u62a5|\u76c8\u5229\u8d28\u91cf|\u5b63\u5ea6\u4e1a\u7ee9|\u8d22\u52a1|\u4e1a\u7ee9\u6307\u5f15|\u6570\u636e\u4e2d\u5fc3|\u6e38\u620f\u4e0e\u4e13\u4e1a|\u6c7d\u8f66\u4e0e\u673a\u5668|\u4e1a\u52a1\u8fdb\u5c55|\u5173\u952e\u4e8b\u5b9e|key facts'),
        ("risk",'\u98ce\u9669|risk'),
        ("macro",'Treasury yields|\u7ecf\u6d4e\u73b0\u72b6|\u7ecf\u6d4e\u6d3b\u52a8|\u901a\u80c0|\u52b3\u52a8\u529b|\u8d27\u5e01\u6761\u4ef6|\u5f62\u52bf\u6982\u89c8|\u653f\u7b56\u76ee\u6807|\u5386\u53f2\u7ecf\u9a8c|\u9ad8\u9891\u6570\u636e|\u5b8f\u89c2|\u5229\u7387|\u7ecf\u6d4e\u6570\u636e|macro|rate|\u975e\u519c|cpi|high.frequency'),
        ("news",'\u65b0\u95fb|\u653f\u7b56|\u4e8b\u4ef6|risk|news|politic|\u884c\u4e1a\u4fe1\u606f'),
        ("price",'\u6307\u6807|\u91cf\u4ef7|\u6210\u4ea4\u91cf|\u4ef7\u683c|indicator|volume|price'),
        ("review",'\u884c\u60c5|\u5e02\u573a|\u8d70\u52bf|market|performance'),
        ("conclusion",'^Assessment$|\u603b\u7ed3\u4e0e|\u7ed3\u8bba|\u7b56\u7565|\u5224\u65ad|\u5efa\u8bae|conclusion|outlook|recommendation'),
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
    if ctx.get("equity_route") and not custom:
        from app.services.equity_macro import candidates
        active_ids, selected = candidates(template, ctx, active_ids, selected)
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
            if re.search('\u4f9b\u7ed9|\u4f9b\u9700|\u5e93\u5b58|\u4f9b\u5e94|supply|inventory',n["label"],re.I):
                role = "farm_supply"
            elif re.search('\u9700\u6c42|\u6d88\u8d39|demand|consumption',n["label"],re.I):
                role = "farm_demand"
        if ctx["metals"] and not custom and n["label"] in ("\u884c\u60c5\u56de\u987e","Market Review"):
            role = "price"
        n["evidence_role"] = role
        n["writing_focus"] = FOCUS.get(role,"")
        if n.get("equity_role"):
            n["evidence_role"] = n["equity_role"]
            n["writing_focus"] = n["guideline"]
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
            macro = dict(id="macro",label="Macroeconomic Analysis" if ctx["en"] else "\u5b8f\u89c2\u6570\u636e\u4e0e\u5229\u7387",
                         type="leaf",materials=[MACRO],evidence_role="macro",writing_focus=FOCUS["macro"],
                         x=parent["x"],y=max(n["y"] for n in nodes.values())+130,children=[],parent=None,level=parent.get("level",0)+1)
            template["nodes"].append(macro)
            route.append(macro)
            template["viewport"][3] = max(template["viewport"][3],macro["y"]+120)
            # The runtime rule overrides the template's direct edge for this run only.
            edge.update(label="10Y < +10 bp",condition_label="10Y < +10 bp",predicate="period_delta_bps < 10",
                        direct=False,condition_symbol=None,condition_mode="measurement",evidence_schema=["DGS10"])
            for a,b,title in [(parent,macro,"10Y ≥ +10 bp"),(macro,child,"\u5b8f\u89c2\u98ce\u9669\u590d\u6838")]:
                extra = dict(id=a["id"]+"-"+b["id"],source=a["id"],target=b["id"],label=title,condition_label=title,
                             direct=a==macro,condition_mode="measurement" if a==parent else "direct")
                template["edges"].append(extra)
                selected.append(extra)
            conditional = True
            break
    preferences = {
        "fund":[HOLDINGS], "review":[QUOTE], "price":[QUOTE], "supply":[SUPPLY],
        "events":[FILING, NEWS], "external":[NEWS, QUOTE],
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
        if n.get("equity_feeds"):
            n["feeds"] = [k for k in n["equity_feeds"] if k in allowed] or n["feeds"]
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
                gap("filing_missing","\u672a\u53d6\u5f97\u533a\u95f4\u5185\u516c\u53f8\u7533\u62a5",sym+" \u5728\u6307\u5b9a\u65e5\u671f\u5185\u6ca1\u6709\u5339\u914d\u7684 SEC \u6587\u4ef6，\u8bf7\u8865\u5145\u516c\u544a\u539f\u6587\u6216\u8c03\u6574\u62ab\u9732\u65e5\u671f。")
            elif ctx["wants_financials"] and not any(
                    r["endpoint"]==sym and all(k in r["key_metrics"] for k in ("revenue_usd","net_income_usd")) for r in rows):
                gap("financials_missing","\u672a\u53d6\u5f97\u5b8c\u6574\u8d22\u52a1\u6570\u636e",sym+" \u7f3a\u5c11\u540c\u4e00\u4efd\u5b63\u62a5\u6216\u5e74\u62a5\u4e2d\u7684\u8425\u6536\u53ca\u51c0\u5229\u6da6，\u4e0d\u80fd\u7528\u4e34\u65f6\u516c\u544a\u6216\u65b0\u95fb\u4ee3\u66ff。")
    elif kind==AGRI:
        for sym in ctx["agriculture"]:
            if sym not in present:
                gap("farm_missing","\u7f3a\u5c11\u519c\u4e1a\u4f9b\u9700\u6570\u636e",sym+" \u5728\u6307\u5b9a\u65f6\u95f4\u5185\u6ca1\u6709\u53ef\u6838\u5bf9\u7684\u4e2d\u56fd\u4f9b\u9700\u8868。\u4ef7\u683c\u4e0d\u80fd\u4ee3\u66ff\u5e93\u5b58\u548c\u9700\u6c42。")
            elif sym=="M0" and ctx["wants_feed"]:
                gap("feed_missing","\u7f3a\u5c11\u8c46\u7c95\u9972\u6599\u7528\u91cf\u5206\u9879","\u4f9b\u9700\u8868\u53ea\u63d0\u4f9b\u8c46\u7c95\u56fd\u5185\u603b\u6d88\u8d39，\u5c1a\u4e0d\u80fd\u5224\u65ad\u9972\u6599\u7528\u9014\u7684\u5b9e\u9645\u53d8\u5316。")
        if rows and ctx["wants_monthly"]:
            gap("farm_actuals","\u7f3a\u5c11\u6708\u5ea6\u5b9e\u6d4b\u6570\u636e","WASDE \u662f\u5e02\u573a\u5e74\u5ea6\u9884\u6d4b，\u4ecd\u9700\u5f53\u6708\u6d77\u5173、\u5e93\u5b58\u6216\u4e0b\u6e38\u5b9e\u6d4b\u8d44\u6599。")
    elif kind==SUPPLY:
        if ctx["wants_warehouse_change"]:
            missing=[b["endpoint"] for b in rows if b["key_metrics"].get("inventory_change") is None]
            if missing:
                gap("warehouse_base","\u7f3a\u5c11\u540c\u53e3\u5f84\u4ed3\u5355\u57fa\u671f","、".join(missing)+" \u7f3a\u5c11\u6070\u597d\u4e00\u5468\u524d\u7684\u4ed3\u5355。\u5176\u4ed6\u4ea4\u6613\u65e5\u7684\u5dee\u503c\u4ec5\u4f9b\u53c2\u8003，\u4e0d\u80fd\u4f5c\u4e3a\u6807\u51c6\u5468\u73af\u6bd4。")
    elif kind==MACRO:
        missing = set(ctx["macros"])-present
        if missing:
            gap("macro_missing","\u7f3a\u5c11\u533a\u95f4\u5185\u7684\u5b8f\u89c2\u53d1\u5e03","、".join(sorted(missing))+" \u7f3a\u5c11\u672c\u671f\u53d1\u5e03\u503c。")
        if ctx["wants_period"]:
            absent=[b["endpoint"] for b in rows if b["endpoint"] in ("NFP","CPI","ADP","UNRATE") and not b["key_metrics"].get("period")]
            if absent:
                gap("period_unknown","\u7edf\u8ba1\u6708\u4efd\u5c1a\u672a\u6838\u5b9e","、".join(absent)+" \u6765\u6e90\u4ec5\u7ed9\u51fa\u516c\u544a\u65e5。\u8bf7\u67e5\u770b\u539f\u59cb\u53d1\u5e03\u6587\u4ef6\u4e2d\u7684\u7edf\u8ba1\u6708\u4efd。")
    elif kind==HOLDINGS:
        missing = set(ctx["holdings"])-present
        if missing and len(ctx["holdings"])<=5:
            gap("fund_missing","\u90e8\u5206\u6301\u4ed3\u672a\u6838\u5b9e","、".join(sorted(missing))+" \u7f3a\u5c11\u672c\u671f\u6301\u4ed3\u660e\u7ec6，\u4e0d\u80fd\u636e\u6b64\u8ba4\u5b9a\u6301\u4ed3\u4e3a\u96f6。")
    elif kind==QUOTE:
        missing = [s for s in ctx["quotes"] if not any(p.split(".")[0]==s or p==s for p in present)]
        if missing:
            gap("missing_quote","\u7f3a\u5c11\u76f4\u63a5\u884c\u60c5","、".join(missing)+" \u65e0\u6307\u5b9a\u533a\u95f4\u884c\u60c5。")
        if ctx["comparison"] and len({(r["start_date"],r["end_date"]) for r in rows if not r.get("secondary_source")})>1:
            gap("different_sessions","\u6bd4\u8f83\u7a97\u53e3\u4e0d\u4e00\u81f4","\u6807\u7684\u9996\u5c3e\u4ea4\u6613\u65e5\u4e0d\u540c，\u8bf7\u4ee5\u76f8\u540c\u4ea4\u6613\u65e5\u91cd\u65b0\u8ba1\u7b97\u76f8\u5bf9\u8868\u73b0。")
        for row in rows:
            if row["start_date"]>shift(ctx["start"],7) or row["end_date"]<shift(ctx["end"],-7):
                gap("quote_window","\u884c\u60c5\u672a\u8986\u76d6\u5b8c\u6574\u533a\u95f4",row["endpoint"]+" \u4ec5\u53d6\u5f97 "+row["start_date"]+" \u81f3 "+row["end_date"]+" \u7684\u8bb0\u5f55。")
            if ctx["start"]==ctx["end"] and row["key_metrics"].get("same_date_change_pct") is None:
                gap("previous_close","\u7f3a\u5c11\u4e0a\u4e00\u4ea4\u6613\u65e5\u6536\u76d8",row["endpoint"]+" \u4ec5\u6709\u5f53\u65e5\u4ef7\u683c，\u65e0\u6cd5\u8ba1\u7b97\u65e5\u6da8\u8dcc\u5e45。")
    elif kind==NEWS:
        missing = [s for s in ctx["topics"] if s not in present and "reinstatement" not in s]
        if not rows:
            gap("news_missing","\u6ca1\u6709\u5339\u914d\u7684\u540c\u671f\u65b0\u95fb","\u8bf7\u8865\u5145\u5e26\u53d1\u5e03\u65e5\u671f\u7684\u65b0\u95fb\u6e90\u6216\u8c03\u6574\u65f6\u95f4\u8303\u56f4。")
        elif missing and ctx["news_explicit"]:
            gap("news_topics","\u90e8\u5206\u65b0\u95fb\u4e3b\u9898\u672a\u547d\u4e2d"," / ".join(missing)+" \u7f3a\u5c11\u72ec\u7acb\u7684\u540c\u671f\u62a5\u9053。")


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
        gap("unconfirmed_event","\u4eba\u4e8b\u4e8b\u4ef6\u5c1a\u672a\u6838\u5b9e","\u9700\u6838\u5bf9\u516c\u53f8\u516c\u544a\u6216\u76d1\u7ba1\u62ab\u9732。\u540c\u671f\u65b0\u95fb\u548c\u4ef7\u683c\u6ce2\u52a8\u4e0d\u80fd\u8bc1\u660e\u4efb\u514d\u4e8b\u5b9e\u6216\u56e0\u679c\u5173\u7cfb。")
    if ctx.get("filing_explicit"):
        unknown=sorted(set(ctx["stocks"])-set(ctx["filings"]))
        if unknown:
            gap("filing_unsupported","\u5c1a\u65e0\u516c\u53f8\u7533\u62a5\u6620\u5c04","、".join(unknown)+" \u6682\u65e0\u5bf9\u5e94\u7684 SEC \u7533\u62a5\u4e3b\u4f53，\u8bf7\u8865\u5145\u516c\u53f8\u62ab\u9732\u539f\u6587。")
    if ctx["start"]>ctx["end"]:
        gap("future_period","\u6574\u4e2a\u65f6\u95f4\u6bb5\u5c1a\u672a\u53d1\u751f","\u5386\u53f2\u5b9e\u6d4b\u6570\u636e\u622a\u81f3 "+ctx["end"]+"。\u8bf7\u8c03\u6574\u65e5\u671f\u540e\u91cd\u8bd5。")
        current = None
    elif ctx.get("unresolved") or not requested(ctx):
        gap("unknown_target","\u672a\u8bc6\u522b\u53ef\u68c0\u7d22\u7684\u6807\u7684\u6216\u6307\u6807","\u8bf7\u586b\u5199\u4ea4\u6613\u6240\u4ee3\u7801\u6216\u660e\u786e\u7684\u6570\u636e\u6307\u6807，\u4f8b\u5982 ORCL、0700.HK、\u7eb3\u65af\u8fbe\u514b100\u6216\u7f8e\u56fd\u5931\u4e1a\u7387。")
        current = None
    elif ctx["requested_end"]>ctx["end"]:
        gap("future_cutoff","\u90e8\u5206\u65e5\u671f\u5728\u672a\u6765","\u4ec5\u4f7f\u7528\u622a\u81f3 "+ctx["end"]+" \u5df2\u516c\u5f00\u7684\u6570\u636e。")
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
            notify("state_retrieving",{"state_id":current,"state_label":"ETF \u6301\u4ed3\u6838\u9a8c","evidence_type":HOLDINGS})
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
        if not custom and any(e.get("condition_mode")=="measurement" and not e.get("equity_guard") for e in outgoing):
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
                gap("unsupported_transition",decision["label"],"\u505c\u5728「"+label+"」。"+decision["detail"])
                blocked=True
        if not blocked and (missing_core or (kind!="NONE" and not cards)):
            # A supplementary news search may be empty even though the price/holdings request succeeded.
            optional = not missing_core and not custom and (any(bindings.values()) or len(requested(ctx))>1)
            if not optional:
                blocked = True
                gap("no_evidence",label+"\u7f3a\u5c11\u8bc1\u636e","\u672a\u53d6\u5f97\u6ee1\u8db3\u65e5\u671f\u548c\u6807\u7684\u8981\u6c42\u7684\u8bb0\u5f55，\u5df2\u505c\u6b62\u751f\u6210。\u8bf7\u8865\u5145\u76f8\u5e94\u6765\u6e90\u6216\u8c03\u6574\u65f6\u95f4\u8303\u56f4。")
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
            gap("no_evidence","\u672a\u83b7\u5f97\u53ef\u7528\u4e8e\u6b63\u6587\u7684\u8bc1\u636e","\u8bf7\u68c0\u67e5\u6807\u7684、\u65e5\u671f\u53ca\u5df2\u542f\u7528\u7684\u6570\u636e\u63a5\u53e3。")
    elif ctx["agriculture"] and not any(c["evidence_kind"] in (AGRI,QUOTE) for bs in bindings.values() for c in bs):
        gap("no_evidence","\u7f3a\u5c11\u519c\u4e1a\u884c\u60c5\u548c\u4f9b\u9700\u6570\u636e","\u4ec5\u53d6\u5f97\u76f8\u5173\u62a5\u9053，\u65e0\u6cd5\u636e\u6b64\u6838\u5b9e\u4ef7\u683c\u6216\u4f9b\u9700\u6570\u91cf。")
        blocked = True
    if not blocked:
        for feed in sorted(set(requested(ctx))-checked):
            gap("inactive_feed","\u6267\u884c\u8def\u5f84\u672a\u8986\u76d6\u6240\u9700\u8bc1\u636e",feed+" \u672a\u8fdb\u5165\u5b9e\u9645\u8def\u5f84，\u4e0d\u80fd\u636e\u6b64\u5f97\u51fa\u7ed3\u8bba。")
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
                if extra and "\u81ea\u5b9a\u4e49\u63a5\u53e3" not in evidence["providers_used"]:
                    evidence["providers_used"].append("\u81ea\u5b9a\u4e49\u63a5\u53e3")
                    evidence["summary"]["found"]+=1
                    evidence["summary"]["total"]+=1
        return template,result


def section_text(node_id,bindings,ctx):
    en = ctx["en"]
    if node_id=="background" and bindings and all(b.get("evidence_kind")==QUOTE for b in bindings):
        return "\n".join(
            f'{b["instrument"]} · {b["start_date"]} → {b["end_date"]} · {b["record_count"]} '
            +("trading days" if en else "\u4e2a\u4ea4\u6613\u65e5")+f' · {b["key_metrics"]["unit"]}' for b in bindings)
    if node_id in ("farm_supply","farm_demand"):
        parts=[]
        for b in bindings:
            if b.get("evidence_kind")!=AGRI:
                continue
            m=b["key_metrics"]
            prefix=b["canonical_fact_text"].rsplit(" · ",1)[0]
            keys = [("production","\u4ea7\u91cf"),("imports","\u8fdb\u53e3"),("ending_stocks","\u671f\u672b\u5e93\u5b58")] if node_id=="farm_supply" else [("domestic_use","\u56fd\u5185\u6d88\u8d39"),("feed","\u5176\u4e2d\u9972\u6599\u7528\u91cf")]
            parts.append(prefix+" · "+", ".join((k.replace("_"," ") if en else label)+f' {m[k]:g}' for k,label in keys if k in m))
        return "\n\n".join(parts)
    if node_id=="risk" and bindings:
        stories=[b["canonical_fact_text"] for b in bindings if b.get("evidence_kind")==NEWS and b.get("canonical_fact_text")]
        if stories:
            note=("Risk signals from news headlines. Verify against disclosures and publication times." if en else
                  "\u4ee5\u4e0b\u4e3a\u98ce\u9669\u76f8\u5173\u62a5\u9053\u7684\u6807\u9898。\u5224\u65ad\u4e8b\u4ef6\u5f71\u54cd\u524d，\u8bf7\u6838\u5bf9\u516c\u544a\u548c\u53d1\u5e03\u65f6\u95f4。")
            return "\n\n".join([note,*stories[:4]])
        return ("Reassess the outlook as new data are released." if en else
                "\u5f53\u524d\u5224\u65ad\u53ea\u8986\u76d6\u5df2\u62ab\u9732\u6570\u636e。\u82e5\u540e\u7eed\u6570\u636e\u51fa\u73b0\u4fee\u8ba2，\u5e94\u91cd\u65b0\u6838\u5bf9\u53d8\u5316\u7684\u65b9\u5411\u548c\u5e45\u5ea6。")
    if node_id=="conclusion" and bindings:
        prices = [b for b in bindings if b.get("evidence_kind")==QUOTE]
        if len(prices)>1:
            return "\n".join(b["canonical_fact_text"] for b in prices)+("\nCompare only matching trading windows." if en else "\n\u4ec5\u5728\u9996\u5c3e\u4ea4\u6613\u65e5\u4e00\u81f4\u65f6\u6bd4\u8f83\u533a\u95f4\u8868\u73b0。")
        if prices and prices[0]["key_metrics"].get("same_date_change_pct") is not None:
            return prices[0]["canonical_fact_text"]
        if prices and prices[0]["key_metrics"].get("pct_change") is not None:
            change = prices[0]["key_metrics"]["pct_change"]
            sym = prices[0]["instrument"]
            trend = ("fell" if en else "\u4e0b\u8dcc") if change<0 else ("rose" if en else "\u4e0a\u6da8") if change>0 else ("was unchanged" if en else "\u6301\u5e73")
            return (f"{sym} {trend} over the period. This comparison alone cannot establish the main driver or whether the move will persist." if en else
                    f"{sym} \u7684\u671f\u672b\u6536\u76d8\u4ef7\u8f83\u671f\u521d{trend}。\u533a\u95f4\u9996\u5c3e\u4ef7\u683c\u53ef\u4ee5\u786e\u5b9a\u8d70\u52bf\u65b9\u5411，\u5c1a\u4e0d\u8db3\u4ee5\u89e3\u91ca\u4e3b\u8981\u539f\u56e0\u6216\u5224\u65ad\u8d8b\u52bf\u80fd\u5426\u6301\u7eed。")
        return ("The available releases do not establish a causal effect." if en else
                "\u73b0\u6709\u8d44\u6599\u53ef\u7528\u4e8e\u6838\u5bf9\u4e8b\u4ef6\u548c\u6570\u636e\u7684\u53d1\u5e03\u65f6\u95f4。\u7f3a\u5c11\u53ef\u6bd4\u884c\u60c5\u65f6，\u65e0\u6cd5\u636e\u6b64\u786e\u5b9a\u5e02\u573a\u53cd\u5e94\u7684\u5e45\u5ea6。")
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
            facts.append(b["instrument"]+" · "+("High " if en else "\u533a\u95f4\u6700\u9ad8 ")+f'{m["period_high"]} ({m["high_date"]})'+
                         (" · Low " if en else "，\u6700\u4f4e ")+f'{m["period_low"]} ({m["low_date"]}) {m["unit"]}')
            if m.get("volume_wow_pct") is not None:
                facts.append(("Seven-day volume change " if en else "\u8fd1\u4e03\u65e5\u6210\u4ea4\u91cf\u73af\u6bd4 ")+f'{m["volume_wow_pct"]:+.2f}%')
        elif kind==HOLDINGS:
            facts.append(f'{b["endpoint"]} · {m["ticker"]} · {m["weight_pct"]:.4f}% · {b["date"]}')
        elif kind==MACRO and node_id=="supply":
            continue
        else:
            facts.append(b["canonical_fact_text"])
    if FILING in kinds:
        if {"10-Q","10-K"} <= {b["key_metrics"].get("form") for b in bindings if b.get("evidence_kind")==FILING}:
            facts.append("Annual and quarterly results cover different periods and are not comparable totals." if en else
                         "\u4e0a\u8ff0\u5e74\u62a5\u548c\u5b63\u62a5\u8986\u76d6\u7684\u65f6\u957f\u4e0d\u540c，\u4e0d\u80fd\u76f4\u63a5\u6bd4\u8f83\u4e24\u5bb6\u516c\u53f8\u7684\u8425\u6536\u548c\u5229\u6da6\u603b\u989d。")
    if headlines:
        facts.append("Headlines are dated in UTC. Same-date moves do not establish causation." if en else
                     "\u4ee5\u4e0b\u4e3a\u540c\u671f\u62a5\u9053\u6807\u9898，\u5c1a\u9700\u6838\u5bf9\u539f\u6587。\u62a5\u9053\u6309 UTC \u65e5\u671f\u5217\u793a，\u540c\u65e5\u6da8\u8dcc\u4e0d\u80fd\u8bc1\u660e\u56e0\u679c\u5173\u7cfb。")
        # The local preview is not the model input. Keep the complete set in the evidence pane.
        facts.extend(headlines[:6])
        if len(headlines)>6:
            facts.append((f"Showing 6 of {len(headlines)} prioritized headlines. See Evidence for all records." if en else
                          f"\u672c\u6bb5\u4f18\u5148\u5339\u914d\u4e86 {len(headlines)} \u6761\u62a5\u9053，\u6b64\u5904\u9884\u89c8\u524d 6 \u6761。\u5168\u90e8\u8bb0\u5f55\u53ef\u5728\u8bc1\u636e\u7ed1\u5b9a\u4e2d\u67e5\u9605。"))
    if HOLDINGS in kinds:
        matches = len({b["endpoint"] for b in bindings if b.get("evidence_kind")==HOLDINGS})
        facts.insert(0,(f'{matches} of {len(ctx["holdings"])} candidate funds have matching positions. Some sources only list top holdings.' if en else
                        f'\u5728 {len(ctx["holdings"])} \u53ea\u5019\u9009\u57fa\u91d1\u4e2d，\u6709 {matches} \u53ea\u62ab\u9732\u4e86\u5339\u914d\u7684\u6301\u4ed3。\u90e8\u5206\u6765\u6e90\u53ea\u5217\u51fa\u524d\u5217\u6301\u4ed3，\u672a\u5217\u51fa\u4e0d\u4ee3\u8868\u6ca1\u6709\u6301\u6709。'))
    return "\n\n".join(facts)
