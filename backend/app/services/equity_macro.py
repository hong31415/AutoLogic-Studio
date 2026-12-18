"""Legacy preview / archival adapter only. Online execution never calls this module."""
from copy import deepcopy
import math
import os

from app.services.hub_feeds import QUOTE, MACRO, NEWS, FILING

# A display policy for this report type, not an estimated parameter or a trading signal.
PRICE_MOVE_PCT = 5.0
PROPERTY = "\u5730\u4ea7"
EXTERNAL = "\u5916\u9700"
PRICES = "\u4ef7\u683c"
RISK = "\u98ce\u9669\u63d0\u793a"
INDUSTRY = "\u5de5\u4e1a"
DOMESTIC = "\u5185\u9700"


def prepare(template, ctx):
    """Exclude incompatible states before ranking, including as path connectors."""
    if ctx.get("domain_key") != "macro" or len(ctx.get("stocks", ())) != 1:
        return template
    symbol = ctx["stocks"][0]
    if symbol not in ctx["quotes"]:
        return template
    by_label = {n["template_description"]: n["node_id"] for n in template["node_template"]["nodes"]}
    if not {PROPERTY, EXTERNAL, PRICES, RISK, INDUSTRY, DOMESTIC} <= by_label.keys():
        return template
    paths = {(e["source"], e["target"]) for e in template["structure_pattern"]["transitions"]}
    if not all((by_label[a], by_label[b]) in paths for a, b in [
        (INDUSTRY, DOMESTIC), (EXTERNAL, PRICES), (EXTERNAL, RISK), (PRICES, RISK)
    ]):
        return template
    graph = deepcopy(template)
    omit = by_label[PROPERTY]
    nodes = graph["node_template"]["nodes"]
    nodes[:] = [n for n in nodes if n["node_id"] != omit]
    for n in nodes:
        n["children"] = [i for i in n.get("children", []) if i != omit]
    edges = graph["structure_pattern"]["transitions"]
    edges[:] = [e for e in edges if omit not in (e["source"], e["target"])]
    # The matcher rebuilds the subgraph's DFA from the surviving transitions.
    metric_symbol = next((s for s in ("CL=F", "BZ=F") if s in ctx["quotes"]), symbol)
    try:
        threshold = float(os.getenv("AUTOLOGIC_EQUITY_MOVE_PCT", str(PRICE_MOVE_PCT)))
    except ValueError:
        threshold = PRICE_MOVE_PCT
    if not math.isfinite(threshold) or threshold <= 0:
        threshold = PRICE_MOVE_PCT
    ctx["equity_route"] = {
        "symbol": metric_symbol, "threshold": threshold, "omitted": [omit],
        "source": by_label[EXTERNAL], "expanded": by_label[PRICES], "risk": by_label[RISK],
        "performance": by_label[INDUSTRY], "events": by_label[DOMESTIC],
    }
    return graph


def specialize(template, ctx):
    """Adapt the writing instructions, material roles and labels together."""
    spec = ctx["equity_route"]
    oil = spec["symbol"] in ("CL=F", "BZ=F")
    english = ctx["en"]
    roles = {
        spec["performance"]: ("Stock Performance", "\u80a1\u4ef7\u4e0e\u6210\u4ea4\u91cf", "review", [QUOTE],
            "Compare price returns over identical trading sessions. Use observed volume, not a proxy for demand."),
        spec["events"]: ("Company Events and Demand", "\u516c\u53f8\u4e8b\u4ef6\u4e0e\u5e02\u573a\u9700\u6c42", "events", [FILING, NEWS],
            "Separate corporate disclosures from news. Check orders and investment spending before inferring demand."),
        spec["source"]: ("External Demand", EXTERNAL, "external", [QUOTE, NEWS],
            "Assess trade policy and export exposure. Do not infer realized orders from prices. Use the price series only for routing."),
        spec["expanded"]: ("Prices and Inflation" if oil else "Price Movements",
            "\u4ef7\u683c\u4e0e\u901a\u80c0" if oil else "\u4ef7\u683c\u6ce2\u52a8", "price", [QUOTE, MACRO],
            "Explain the observed price move and valuation channels. Oil is not a measure of realized inflation. Do not infer causality."),
    }
    nodes = {n["id"]: n for n in template["nodes"]}
    for key, (en, zh, role, feeds, focus) in roles.items():
        node = nodes[key]
        old = node["label"]
        label = en if english else zh
        node.update(source_label=old, label=label, equity_role=role, guideline=focus,
                    equity_feeds=feeds, materials=feeds)
    # Preserve the original identities separately from the executable, task-specific labels.
    for edge in template["edges"]:
        src, dst = edge["source"], edge["target"]
        if src == spec["source"] and dst in (spec["expanded"], spec["risk"]):
            op = ">=" if dst == spec["expanded"] else "<"
            ticker = spec["symbol"]
            subject = {"CL=F": "WTI", "BZ=F": "Brent"}.get(ticker, ticker)
            threshold = spec["threshold"]
            label = f"|{subject} return| {op} {threshold:g}%" if english else f"{subject} \u533a\u95f4\u6da8\u8dcc\u5e45\u7edd\u5bf9\u503c {op} {threshold:g}%"
            guard = dict(metric="pct_change", ticker=ticker, op=op, threshold=threshold,
                         unit="%", weekly=False, absolute=True, start=ctx["start"], end=ctx["end"])
            edge.update(source_predicate=edge["predicate"], label=label, condition_label=label,
                        predicate=f"abs({ticker}.pct_change) {op} {threshold:g}%",
                        condition_symbol=None, direct=False, condition_mode="measurement",
                        equity_guard=guard, evidence_schema=[ticker])
        elif nodes[src]["type"] == "root":
            edge.update(label=nodes[dst]["label"], condition_label=nodes[dst]["label"],
                        predicate="query.match", condition_symbol=None)
        elif not edge.get("direct"):
            # A template annotation is not evidence that its historical condition was observed.
            edge.update(source_predicate=edge["predicate"], label="Next", condition_label="Next",
                        predicate="TRUE", direct=True, condition_mode="direct", condition_symbol=None)


def refresh_internal(template, build, localize, language):
    """Do not label a run-local guard with historical support or an obsolete predicate."""
    edges = []
    for edge in template["edges"]:
        if edge.get("source_predicate"):
            edge["historical_edge"] = {k: edge.pop(k, None) for k in ("support_documents", "frequency")}
            edge["top_normalized_events"] = []
        # Historical event examples are not runtime events in this specialized graph.
        edges.append(dict(edge, condition={"predicate": edge.get("predicate")}))
    induction = dict(template["induction"], top_sequences=[])
    template["induction"] = induction
    for node in template["nodes"]:
        names = {QUOTE: "Market prices", NEWS: "Policy news", FILING: "Filings", MACRO: "Macro data"}
        required = [names.get(k, k) for k in node["materials"]] if language == "en" else node["materials"]
        raw = dict(node, node_id=node["id"], node_type=node["type"],
                   template_description=node["label"], required_materials=required)
        internal = build(raw, edges, induction)
        localize({"nodes": [{"label": node["label"], "internal_dfa": internal}]}, language)
        node["internal_dfa"] = internal


def candidates(template, ctx, active, selected):
    """Keep both price continuations, even if ranking preferred a direct path to risk."""
    spec = ctx["equity_route"]
    branch, price, risk = spec["source"], spec["expanded"], spec["risk"]
    if branch not in active or not ({price, risk} & set(active)):
        return active, selected
    active = list(dict.fromkeys([*active, price, risk]))
    pairs = {(branch, price), (branch, risk), (price, risk)}
    return active, [e for e in template["edges"] if e in selected or (e["source"], e["target"]) in pairs]
