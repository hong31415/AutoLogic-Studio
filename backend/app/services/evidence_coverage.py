"""Check report evidence independently of DFA selection and retrieval success."""

from __future__ import annotations

import re
from datetime import date, timedelta


GOLD_MARKETS = {
    "shfe": re.compile('\u6caa\u91d1|(?:\u4e0a\u671f\u6240|\u4e0a\u6d77\u671f\u8d27\u4ea4\u6613\u6240)(?:\u7684)?\u9ec4\u91d1|\\bAU(?:0|\\d{3,4}|\\.SHFE?)\\b', re.I),
    "sge": re.compile('\u4e0a\u91d1\u6240|\u4e0a\u6d77\u9ec4\u91d1\u4ea4\u6613\u6240|\u56fd\u5185(?:\u9ec4\u91d1\u73b0\u8d27|\u73b0\u8d27\u9ec4\u91d1)|\\bAu99\\.(?:99|95)\\b', re.I),
    "international_spot": re.compile('\u4f26\u6566\u91d1|\u56fd\u9645(?:\u9ec4\u91d1\u73b0\u8d27|\u73b0\u8d27\u9ec4\u91d1)|\\bXAU\\s*[/.-]?\\s*USD\\b', re.I),
    "comex": re.compile('\u7ebd\u7ea6\u91d1|COMEX|\\bGC=F\\b', re.I),
}
GOLD_MARKET_LABELS = {
    "shfe": "\u4e0a\u671f\u6240\u6caa\u91d1\u671f\u8d27",
    "sge": "\u4e0a\u91d1\u6240\u9ec4\u91d1\u73b0\u8d27",
    "international_spot": "\u56fd\u9645\u9ec4\u91d1\u73b0\u8d27（XAU/USD）",
    "comex": "COMEX \u9ec4\u91d1\u671f\u8d27",
    "spot": "\u9ec4\u91d1\u73b0\u8d27",
    "international": "\u56fd\u9645\u9ec4\u91d1\u884c\u60c5",
}
GOLD_TOPIC = re.compile('\u9ec4\u91d1|(?<![\u57fa\u8d44])\u91d1\u4ef7|\u4f26\u6566\u91d1|\u6caa\u91d1|\u7ebd\u7ea6\u91d1|\\b(?:gold|xau(?:usd)?|AU0|AU\\d{3,4}|AU\\.SHFE?|Au99\\.(?:99|95)|GC=F)\\b', re.I)


def requested_gold_markets(query: str) -> tuple[str, ...]:
    if not GOLD_TOPIC.search(query):
        return ()
    markets = tuple(key for key, pattern in GOLD_MARKETS.items() if pattern.search(query))
    if markets:
        return markets
    if re.search('\u56fd\u9645\u91d1\u4ef7|\u56fd\u9645\u9ec4\u91d1|\u6d77\u5916\u91d1\u4ef7|\u6d77\u5916\u9ec4\u91d1', query):
        return ("international",)
    if re.search('\u9ec4\u91d1\u73b0\u8d27|\u73b0\u8d27\u9ec4\u91d1|\u73b0\u8d27\u91d1\u4ef7|\\b(?:spot gold|gold spot)\\b', query, re.I):
        return ("spot",)
    return ()


def _observed_date(record: dict) -> str:
    for key in ("date", "trade_date", "\u65e5\u671f", "\u4ea4\u6613\u65e5\u671f", "time", "month", "\u6708\u4efd", "quarter", "\u5b63\u5ea6"):
        value = str(record.get(key) or "").strip()
        match = re.fullmatch(r"(20\d{2})[-/]?(\d{2})(?:[-/]?(\d{2})(?:[ T].*)?)?", value)
        if match:
            try:
                return date(int(match[1]), int(match[2]), int(match[3] or 1)).isoformat()
            except ValueError:
                pass
        quarter = re.fullmatch(r"(20\d{2})[- ]?Q([1-4])", value, re.I)
        if quarter:
            return date(int(quarter[1]), 3 * int(quarter[2]), 1).isoformat()
    return ""


def _gold_price(binding: dict, row: dict) -> bool:
    source_kind = binding.get("evidence_kind")
    instrument = str(binding.get("instrument") or "")
    if re.search('ETF|\u57fa\u91d1|fund', instrument, re.I):
        return False
    if source_kind:
        if source_kind != "gold_price":
            return False
    elif not GOLD_TOPIC.search(" ".join(str(value or "") for value in (instrument, row.get("ts_code"), row.get("symbol")))):
        return False
    for field in ("close", "\u6536\u76d8", "\u6536\u76d8\u4ef7", "settle", "\u7ed3\u7b97\u4ef7", "price", "\u4ef7\u683c"):
        try:
            if 0 < float(row.get(field)) < float("inf"):
                return True
        except (TypeError, ValueError):
            continue
    return False


def check_coverage(query: str, start: str, end: str, today: str, materials: dict, evidence: dict) -> list[dict]:
    gaps: list[dict] = []
    evidence_end = min(end, today)
    observed_dates: set[str] = set()
    gold_dates: set[str] = set()
    gold_markets_seen: set[str] = set()
    for material in materials.values():
        bindings = [binding for binding in material.get("evidence_bindings", [])
                    if binding.get("status") == "found" and not binding.get("error") and binding.get("provider") != "demo"]
        if not bindings and (evidence.get("requested") or evidence.get("enabled")) and evidence.get("mode") != "demo-snapshot":
            requirements = list(dict.fromkeys(material.get("required_materials", [])))
            gaps.append({"code": "state_evidence", "label": f"「{material['label']}」\u7f3a\u5c11\u8bc1\u636e",
                         "detail": "\u8bf7\u8865\u5145\u672c\u8282\u6240\u9700\u8d44\u6599。" + (f" \u53ef\u53c2\u8003\u6750\u6599\u8981\u6c42：{'、'.join(requirements[:4])}。" if requirements else "")})
        for binding in bindings:
            if binding.get("evidence_kind") in {"forecast", "reference"}:
                continue
            for row in binding.get("records", []):
                if not isinstance(row, dict):
                    continue
                day = _observed_date(row)
                if not day or day > evidence_end or (start and day < start):
                    continue
                observed_dates.add(day)
                if _gold_price(binding, row):
                    gold_dates.add(day)
                    identity = " ".join(str(value or "") for value in (binding.get("instrument"), row.get("ts_code"), row.get("symbol")))
                    gold_markets_seen.update(key for key, pattern in GOLD_MARKETS.items() if pattern.search(identity))
    if gold_markets_seen.intersection({"sge", "international_spot"}):
        gold_markets_seen.add("spot")
    if gold_markets_seen.intersection({"international_spot", "comex"}):
        gold_markets_seen.add("international")
    gold_required = bool(GOLD_TOPIC.search(query)) and (not start or start <= evidence_end)
    missing_markets = [GOLD_MARKET_LABELS[key] for key in requested_gold_markets(query) if key not in gold_markets_seen]
    if gold_required and (not gold_dates or missing_markets):
        requested = "、".join(missing_markets) or "\u6240\u9700\u5e02\u573a\u7684\u9ec4\u91d1\u73b0\u8d27\u6216\u671f\u8d27"
        price_subject = requested if requested.endswith("\u884c\u60c5") else f"{requested}\u4ef7\u683c"
        gaps.append({"code": "gold_price", "label": "\u7f3a\u5c11\u76f4\u63a5\u9ec4\u91d1\u4ef7\u683c\u5e8f\u5217",
                     "detail": f"\u8bf7\u8865\u5145{price_subject}，\u6ce8\u660e\u6807\u7684、\u65e5\u671f、\u5e01\u79cd\u548c\u5355\u4f4d。CPI、PPI、PMI \u7b49\u53ef\u7528\u4f5c\u80cc\u666f\u8bc1\u636e。"})
    if not gold_required and evidence.get("market_domains") == [] and not evidence.get("summary", {}).get("found"):
        gaps.append({"code": "market_source_coverage", "label": "\u5f53\u524d\u5e02\u573a\u63a5\u53e3\u672a\u5339\u914d\u5230\u62a5\u544a\u4e3b\u9898",
                     "detail": "\u8bf7\u5728\u8bc1\u636e\u6e90\u4e2d\u9009\u62e9\u652f\u6301\u8be5\u4e3b\u9898\u7684\u63a5\u53e3，\u6216\u8865\u5145\u542b\u6709\u6240\u9700\u6807\u7684\u548c\u65e5\u671f\u7684\u6570\u636e\u6e90。"})
    if evidence.get("mode")=="market-data" and re.search("\u90d1\u68c9|\u68c9\u82b1|\u7389\u7c73|\u8c46\u7c95",query) and re.search("\u4f9b\u9700|\u5e93\u5b58|\u8fdb\u53e3|\u9700\u6c42|\u6d88\u8d39\u91cf|\u5f00\u5de5\u7387|\u9972\u6599",query):
        if not any(b.get("evidence_kind") in ("FARM_BALANCE","SUPPLY_DEMAND") for m in materials.values() for b in m["evidence_bindings"]):
            gaps.append({"code":"farm_missing","label":"\u5f53\u524d\u884c\u60c5\u63a5\u53e3\u7f3a\u5c11\u4f9b\u9700\u6750\u6599",
                         "detail":"\u5207\u6362\u5230\u81ea\u52a8\u6216\u5168\u7403\u5e02\u573a\u53ef\u67e5\u8be2 USDA \u4e2d\u56fd\u4f9b\u9700\u9884\u6d4b。\u5b9e\u9645\u5e93\u5b58\u548c\u8ba2\u5355\u4ecd\u9700\u5bf9\u5e94\u7684\u6708\u5ea6\u8d44\u6599。"})
    coverage = gold_dates or observed_dates
    if start and coverage and (date.fromisoformat(evidence_end) - date.fromisoformat(start)).days >= 7:
        latest = max(coverage)
        earliest = min(coverage)
        if gold_dates:
            early_gap = earliest > (date.fromisoformat(start) + timedelta(days=7)).isoformat()
            late_gap = latest < (date.fromisoformat(evidence_end) - timedelta(days=7)).isoformat()
        else:
            early_gap = earliest[:7] > start[:7]
            late_gap = latest[:7] < evidence_end[:7]
        if early_gap or late_gap:
            gaps.append({"code": "date_coverage", "label": "\u5df2\u6709\u65f6\u5e8f\u8bc1\u636e\u672a\u8986\u76d6\u5b8c\u6574\u5386\u53f2\u533a\u95f4",
                         "detail": f"\u67e5\u8be2\u5386\u53f2\u8303\u56f4\u4e3a {start} \u81f3 {evidence_end}，\u5df2\u53d6\u5f97\u7684{'\u9ec4\u91d1\u4ef7\u683c' if gold_dates else '\u6709\u65e5\u671f\u8bb0\u5f55'}\u8303\u56f4\u4e3a {earliest} \u81f3 {latest}。\u8bf7\u6838\u5bf9\u6570\u636e\u53d1\u5e03\u9891\u7387，\u5e76\u8865\u5145\u5df2\u53d1\u5e03\u7684\u7f3a\u5931\u65f6\u6bb5。"})
    if end > today:
        gaps.append({"code": "future_period", "label": "\u8bf7\u6c42\u533a\u95f4\u5305\u542b\u672a\u6765\u65e5\u671f",
                     "detail": f"{today} \u4e4b\u540e\u6ca1\u6709\u5df2\u53d1\u751f\u7684\u89c2\u6d4b。\u82e5\u9700\u5c55\u671b，\u8bf7\u8865\u5145\u6ce8\u660e\u53d1\u5e03\u65e5\u671f\u548c\u9002\u7528\u65f6\u6bb5\u7684\u9884\u6d4b\u6216\u60c5\u666f\u8d44\u6599，\u5e76\u4e0e\u5386\u53f2\u6570\u636e\u5206\u5f00。"})
    if evidence.get("supplement_error"):
        gaps.append({"code": "custom_source", "label": "\u8865\u5145\u63a5\u53e3\u672a\u8fd4\u56de\u53ef\u7528\u8bc1\u636e", "detail": evidence["supplement_error"]})
    return gaps
