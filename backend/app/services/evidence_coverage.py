"""Check report evidence independently of DFA selection and retrieval success."""

from __future__ import annotations

import re
from datetime import date, timedelta


GOLD_MARKETS = {
    "shfe": re.compile(r"沪金|(?:上期所|上海期货交易所)(?:的)?黄金|\bAU(?:0|\d{3,4}|\.SHFE?)\b", re.I),
    "sge": re.compile(r"上金所|上海黄金交易所|国内(?:黄金现货|现货黄金)|\bAu99\.(?:99|95)\b", re.I),
    "international_spot": re.compile(r"伦敦金|国际(?:黄金现货|现货黄金)|\bXAU\s*[/.-]?\s*USD\b", re.I),
    "comex": re.compile(r"纽约金|COMEX|\bGC=F\b", re.I),
}
GOLD_MARKET_LABELS = {
    "shfe": "上期所沪金期货",
    "sge": "上金所黄金现货",
    "international_spot": "国际黄金现货（XAU/USD）",
    "comex": "COMEX 黄金期货",
    "spot": "黄金现货",
    "international": "国际黄金行情",
}
GOLD_TOPIC = re.compile(r"黄金|(?<![基资])金价|伦敦金|沪金|纽约金|\b(?:gold|xau(?:usd)?|AU0|AU\d{3,4}|AU\.SHFE?|Au99\.(?:99|95)|GC=F)\b", re.I)


def requested_gold_markets(query: str) -> tuple[str, ...]:
    if not GOLD_TOPIC.search(query):
        return ()
    markets = tuple(key for key, pattern in GOLD_MARKETS.items() if pattern.search(query))
    if markets:
        return markets
    if re.search(r"国际金价|国际黄金|海外金价|海外黄金", query):
        return ("international",)
    if re.search(r"黄金现货|现货黄金|现货金价|\b(?:spot gold|gold spot)\b", query, re.I):
        return ("spot",)
    return ()


def _observed_date(record: dict) -> str:
    for key in ("date", "trade_date", "日期", "交易日期", "time", "month", "月份", "quarter", "季度"):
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
    if re.search(r"ETF|基金|fund", instrument, re.I):
        return False
    if source_kind:
        if source_kind != "gold_price":
            return False
    elif not GOLD_TOPIC.search(" ".join(str(value or "") for value in (instrument, row.get("ts_code"), row.get("symbol")))):
        return False
    for field in ("close", "收盘", "收盘价", "settle", "结算价", "price", "价格"):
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
            gaps.append({"code": "state_evidence", "label": f"「{material['label']}」缺少证据",
                         "detail": "请补充本节所需资料。" + (f" 可参考材料要求：{'、'.join(requirements[:4])}。" if requirements else "")})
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
        requested = "、".join(missing_markets) or "所需市场的黄金现货或期货"
        price_subject = requested if requested.endswith("行情") else f"{requested}价格"
        gaps.append({"code": "gold_price", "label": "缺少直接黄金价格序列",
                     "detail": f"请补充{price_subject}，注明标的、日期、币种和单位。CPI、PPI、PMI 等可用作背景证据。"})
    if not gold_required and evidence.get("market_domains") == [] and not evidence.get("summary", {}).get("found"):
        gaps.append({"code": "market_source_coverage", "label": "当前市场接口未匹配到报告主题",
                     "detail": "请在证据源中选择支持该主题的接口，或补充含有所需标的和日期的数据源。"})
    if evidence.get("mode")=="market-data" and re.search("郑棉|棉花|玉米|豆粕",query) and re.search("供需|库存|进口|需求|消费量|开工率|饲料",query):
        if not any(b.get("evidence_kind") in ("FARM_BALANCE","SUPPLY_DEMAND") for m in materials.values() for b in m["evidence_bindings"]):
            gaps.append({"code":"farm_missing","label":"当前行情接口缺少供需材料",
                         "detail":"切换到自动或全球市场可查询 USDA 中国供需预测。实际库存和订单仍需对应的月度资料。"})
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
            gaps.append({"code": "date_coverage", "label": "已有时序证据未覆盖完整历史区间",
                         "detail": f"查询历史范围为 {start} 至 {evidence_end}，已取得的{'黄金价格' if gold_dates else '有日期记录'}范围为 {earliest} 至 {latest}。请核对数据发布频率，并补充已发布的缺失时段。"})
    if end > today:
        gaps.append({"code": "future_period", "label": "请求区间包含未来日期",
                     "detail": f"{today} 之后没有已发生的观测。若需展望，请补充注明发布日期和适用时段的预测或情景资料，并与历史数据分开。"})
    if evidence.get("supplement_error"):
        gaps.append({"code": "custom_source", "label": "补充接口未返回可用证据", "detail": evidence["supplement_error"]})
    return gaps
