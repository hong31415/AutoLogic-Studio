"""Decisions on outer DFA edges. Template labels are not runtime observations."""
import math
import operator
import re
from datetime import date

OPS = {">":operator.gt, "<":operator.lt, ">=":operator.ge, "<=":operator.le, "=":operator.eq, "==":operator.eq}
EXPRESSION = re.compile(
    r"(?:(?P<ticker>[\^A-Z0-9][A-Z0-9.^=-]{0,14})[.:\s]+)?"
    '(?P<metric>\u677f\u5757\u5468\u6da8\u5e45|\u6da8\u8dcc\u5e45|\u5468\u6da8\u5e45|\u6da8\u5e45|pct_change|sector_return|inventory_wow_pct|\u5229\u7387\u53d8\u5316|period_delta_bps|10Y)'
    '\\s*(?P<op>>=|<=|==|>|<|=|≥|≤)\\s*(?P<value>[+-]?\\d+(?:\\.\\d+)?)\\s*(?P<unit>[%％]|bps?|\u57fa\u70b9)?', re.I)
NUMERIC = re.compile('[<>≥≤≠]|[=!]=?\\s*[+-]?\\d|\u5927\u4e8e|\u5c0f\u4e8e|\u4e0d\u8d85\u8fc7|\u4e0d\u5c11\u4e8e|\u9ad8\u4e8e|\u4f4e\u4e8e|\u8d85\u8fc7|\u81f3\u5c11|\u81f3\u591a')
METRICS = {"\u5229\u7387\u53d8\u5316":"period_delta_bps", "10y":"period_delta_bps", "period_delta_bps":"period_delta_bps",
           "inventory_wow_pct":"inventory_wow_pct"}
MESSAGES = {
    "missing":("\u7f3a\u5c11\u5206\u652f\u6240\u9700\u6307\u6807", "\u8bf7\u8865\u5145\u540c\u4e00\u6807\u7684、\u540c\u4e00\u65f6\u95f4\u8303\u56f4\u7684\u6307\u6807\u548c\u57fa\u671f\u6570\u636e。\u7f3a\u503c\u4e0d\u80fd\u5f53\u4f5c\u96f6。"),
    "ambiguous":("\u5206\u652f\u6307\u6807\u5bf9\u5e94\u591a\u4e2a\u6807\u7684", "\u5728\u6761\u4ef6\u4e2d\u6307\u5b9a\u6807\u7684，\u4f8b\u5982 NVDA.pct_change > 0%。"),
    "conflict":("\u540c\u4e00\u6307\u6807\u7684\u6765\u6e90\u6570\u503c\u51b2\u7a81", "\u8bf7\u6838\u5bf9\u533a\u95f4、\u5355\u4f4d\u548c\u6765\u6e90，\u7edf\u4e00\u6570\u636e\u53e3\u5f84\u540e\u91cd\u8bd5。"),
    "unsupported":("\u5206\u652f\u6761\u4ef6\u65e0\u6cd5\u8ba1\u7b97", "\u8bf7\u5c06\u6761\u4ef6\u6539\u6210\u5355\u4e00\u6570\u503c\u6bd4\u8f83，\u4f8b\u5982\u6da8\u8dcc\u5e45 > 0% \u6216\u5229\u7387\u53d8\u5316 >= 10 bp。"),
    "cycle":("\u4e0b\u4e00\u6b65\u5c06\u91cd\u590d\u5df2\u8bbf\u95ee\u7684\u72b6\u6001", "\u8bf7\u68c0\u67e5\u56de\u8fb9\u5e76\u4e3a\u5f53\u524d\u6761\u4ef6\u8bbe\u7f6e\u53ef\u5230\u8fbe\u7684\u51fa\u53e3。"),
    "false":("\u5df2\u6709\u6307\u6807\u672a\u6ee1\u8db3\u4efb\u4f55\u5206\u652f", "\u8bf7\u68c0\u67e5\u9608\u503c\u548c\u8fb9\u754c\u503c，\u6216\u6dfb\u52a0\u4e92\u8865\u6761\u4ef6\u53ca\u660e\u786e\u7684\u9ed8\u8ba4\u5206\u652f。"),
}


def expression(edge):
    """An exact numeric comparison takes precedence over a generic edge label."""
    if edge.get("equity_guard"):
        return edge["equity_guard"]
    raw = [str(edge.get(k) or "").strip() for k in ("condition_label","predicate")]
    tests = [s for s in raw if NUMERIC.search(s) and not s.startswith("query.intent")]
    if not tests:
        if raw[1]=="user.condition" and re.search('^\u82e5|^\u5f53|^\u5982\u679c|^\u4e00\u65e6|\u4e0a\u6da8|\u4e0b\u8dcc|\u8d70\u5f3a|\u8d70\u5f31|\u89e6\u53d1|\u8fbe\u6807|^if\\b',raw[0],re.I):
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
        if name in ("\u677f\u5757\u5468\u6da8\u5e45","sector_return"):
            ticker = ticker or "801050"
        if rate:
            ticker = ticker or "DGS10"
        unit = match["unit"]
        if unit and (unit in ("％","%")) == rate:
            return {"invalid": True}
        spec = dict(metric=metric,ticker=ticker,op=match["op"].replace("≥",">=").replace("≤","<="),
                    threshold=float(match["value"]),unit="bp" if rate else "%",weekly="\u5468" in name)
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
        stamp = str(row.get("date") or row.get("trade_date") or row.get("\u65e5\u671f") or "")[:10]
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
        for field in ("close", "\u6536\u76d8", "\u6536\u76d8\u4ef7"):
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


def usable_period(card, spec):
    """The price guard uses only a single named series inside the requested window."""
    if card.get("evidence_kind") != "MARKET_QUOTE" or card.get("endpoint") != spec["ticker"]:
        return False
    first, last = card.get("start_date"), card.get("end_date")
    if not isinstance(first, str) or not isinstance(last, str) or not spec["start"] <= first < last <= spec["end"]:
        return False
    # A truncated series must not stand in for the full requested interval.
    try:
        return (date.fromisoformat(first) - date.fromisoformat(spec["start"])).days <= 7 and (
            date.fromisoformat(spec["end"]) - date.fromisoformat(last)).days <= 7
    except ValueError:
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
        if spec.get("absolute") and not usable_period(card, spec):
            continue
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
    tested = abs(value) if spec.get("absolute") else value
    passed=OPS[spec["op"]](tested,spec["threshold"])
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
        names={"pct_change":"\u533a\u95f4\u6da8\u8dcc\u5e45","period_delta_bps":"\u6536\u76ca\u7387\u53d8\u5316（\u57fa\u70b9）","inventory_wow_pct":"\u4ed3\u5355\u5468\u73af\u6bd4"}
        needs=list(dict.fromkeys((c["ticker"]+" "+names[c["metric"]]).strip()
                                 for c in checks if c.get("metric") and c["status"]==mode))
        detail.update(label=label,detail=("\u5f85\u6838\u5bf9"+" / ".join(needs)+"。" if needs else "")+hint)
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
        add("no_match","\u6ca1\u6709\u5339\u914d\u5230\u53ef\u5199\u72b6\u6001",
            f"\u6ca1\u6709\u72b6\u6001\u7684\u5339\u914d\u5206\u8d85\u8fc7 τ {metadata.get('tau')}，\u4e5f\u6ca1\u6709\u547d\u4e2d\u6307\u5b9a\u7ae0\u8282。\u53ef\u5199\u660e\u7ae0\u8282\u540d\u79f0、\u964d\u4f4e τ \u6216\u542f\u7528 Top-K \u515c\u5e95。",
            "threshold",True)
        return info
    if unreachable:
        blocked=len(unreachable)==len(matched)
        add("unreachable","\u547d\u4e2d\u7684\u72b6\u6001\u4ece\u5165\u53e3\u4e0d\u53ef\u8fbe",
            "、".join(labels.get(i,i) for i in unreachable)+"。\u8bf7\u8865\u5168\u5165\u53e3\u5230\u8fd9\u4e9b\u72b6\u6001\u7684\u8f6c\u79fb，\u6216\u5207\u6362\u5199\u4f5c\u6a21\u677f。",
            "edit" if custom else "template",blocked)
        if blocked:
            return info
    if info["match_mode"]=="fallback":
        add("fallback","\u672a\u8fbe\u5230\u5339\u914d\u9608\u503c，\u5df2\u542f\u7528\u515c\u5e95",
            f"\u6309\u7167\u5339\u914d\u5206\u4fdd\u7559\u524d {len(matched)} \u4e2a\u72b6\u6001\u4f5c\u4e3a\u5019\u9009。\u53ef\u5c06 Top-K \u8bbe\u4e3a 0 \u5173\u95ed\u515c\u5e95。","threshold")
    if not custom and domain=="general":
        add("general","\u91c7\u7528\u901a\u7528\u7814\u7a76\u7ed3\u6784",
            "\u672c\u6b21\u4f7f\u7528\u901a\u7528\u7ae0\u8282\u7ec4\u7ec7\u8d44\u6599。\u4e13\u4e1a\u683c\u5f0f\u53ef\u4ee5\u901a\u8fc7「\u6211\u7684 DFA」\u6216\u4e0a\u4f20\u540c\u9886\u57df\u62a5\u544a\u8865\u5145。","template")
    if not custom and domain!="general" and ctx and ctx.get("stocks") and not ctx.get("holdings") and options.domain_override not in ("","auto","automatic","\u81ea\u52a8\u8bc6\u522b"):
        add("override","\u6cbf\u7528\u624b\u52a8\u6307\u5b9a\u7684\u5199\u4f5c\u9886\u57df","\u8bc6\u522b\u5230\u4e86\u4e2a\u80a1。\u82e5\u5f53\u524d\u7ae0\u8282\u4e0d\u5408\u9002，\u53ef\u5c06\u62a5\u544a\u9886\u57df\u6539\u56de\u81ea\u52a8\u8bc6\u522b。")
    if options.data_source=="openmeteo":
        add("weather","\u5386\u53f2\u5929\u6c14\u4f7f\u7528 ERA5 \u518d\u5206\u6790\u6570\u636e","\u8986\u76d6\u7696\u5317\u4e94\u5e02，\u4e0d\u4ee3\u8868\u6c14\u8c61\u7ad9\u5b9e\u6d4b\u6216\u672a\u6765\u5929\u6c14\u9884\u62a5。")
    if not ctx and options.data_source!="openmeteo" and re.search(
        '\u5929\u6c14|\u6c14\u8c61|\u964d\u6c34|\u6c14\u6e29|weather|temperature',query,re.I):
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
        info["issues"].append(dict(code="branching",label="\u6709\u591a\u6761\u5019\u9009\u8f6c\u79fb",
            detail="、".join(labels[i] for i in forks)+"\u6709\u591a\u4e2a\u540e\u7ee7。\u7cfb\u7edf\u7efc\u5408\u5339\u914d\u72b6\u6001\u8986\u76d6、\u5f97\u5206\u548c\u5386\u53f2\u8f6c\u79fb\u9891\u7387\u9009\u62e9\u4e00\u6761\u8def\u5f84。\u53ef\u70b9\u51fb「\u5206\u652f\u5bf9\u7167」\u67e5\u770b\u5176\u4ed6\u9009\u62e9。"))
    if skipped and node_ids and not info["stop"]:
        info["issues"].append(dict(code="uncovered",label="\u90e8\u5206\u5339\u914d\u72b6\u6001\u672a\u8fdb\u5165\u672c\u6b21\u5b50\u56fe",
            detail="、".join(labels.get(i,i) for i in skipped)+"。\u53ef\u5728\u5206\u652f\u5bf9\u7167\u4e2d\u6838\u5bf9\u6761\u4ef6，\u6216\u62c6\u5206\u95ee\u9898\u5206\u522b\u751f\u6210。"))
    for s in steps:
        decision=s.get("decision",{})
        if decision.get("mode")=="overlap" and decision.get("edge_id"):
            info["issues"].append(dict(code="overlap",label="\u540c\u4e00\u72b6\u6001\u6709\u591a\u6761\u6761\u4ef6\u6210\u7acb",
                detail="\u5728「"+s["state_label"]+"」\u4e2d\u6392\u9664\u56de\u8fb9\u540e，\u6309\u4f18\u5148\u7ea7\u9009\u7528 "+decision["edge_id"]+"。\u4f18\u5148\u7ea7\u6570\u5b57\u5c0f\u7684\u5728\u524d，\u540c\u7ea7\u6309\u8f6c\u79fb\u7f16\u53f7\u6392\u5e8f。"))
        if decision.get("edge_id") and any(c["status"] in ("unsupported","missing","conflict","ambiguous")
                                               for c in decision.get("checks",[])):
            info["issues"].append(dict(code="undecided",label="\u8fd8\u6709\u5206\u652f\u65e0\u6cd5\u5224\u5b9a",
                detail="「"+s["state_label"]+"」\u4ec5\u5728\u5df2\u8bc1\u5b9e\u7684\u5206\u652f\u4e2d\u9009\u62e9。\u672a\u5224\u5b9a\u7684\u6761\u4ef6\u4e0d\u8ba1\u4e3a\u5047，\u8bf7\u67e5\u770b\u5206\u652f\u5224\u5b9a\u5e76\u6838\u5bf9\u6570\u636e\u4e0e\u89c4\u5219。"))
        if decision.get("mode")=="default" and decision.get("edge_id"):
            info["issues"].append(dict(code="default",label="\u91c7\u7528\u9ed8\u8ba4\u5206\u652f",
                detail=s["state_label"]+"\u7684\u6570\u503c\u6761\u4ef6\u5747\u4e0d\u6210\u7acb，\u6309\u660e\u786e\u8bbe\u7f6e\u7684\u76f4\u63a5\u8f6c\u79fb\u7ee7\u7eed。"))
