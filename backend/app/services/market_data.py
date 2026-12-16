from __future__ import annotations

import copy
import calendar
import importlib.util
import json
import math
import re
import threading
import time
from datetime import date as date_type
from datetime import datetime, timedelta
from typing import Any, Callable

from app.config import settings


_CACHE: dict[
    tuple[str, tuple[str, ...], str, str,tuple[str,...]],
    tuple[float, list[dict[str, Any]], dict[str, Any]],
] = {}
_CACHE_LOCK = threading.Lock()

GOLD_AKSHARE_SYMBOL = "AU0"
GOLD_TUSHARE_SYMBOL = "AU.SHF"

FUTURES_SYMBOLS: dict[str, tuple[str, ...]] = {
    "precious_metals": ("AU0", "AG0", "CU0", "AL0"),
    "other_metals": ("AG0", "CU0", "AL0"),
    "cotton": ("CF0",),
    "agriculture": ("C0", "M0", "SR0"),
}

ETF_SYMBOLS = ("510300", "159915", "512100")

TUSHARE_FUTURES: dict[str, tuple[str, ...]] = {
    "precious_metals": ("AU", "AG", "CU", "AL"),
    "other_metals": ("AG", "CU", "AL"),
    "cotton": ("CF",),
    "agriculture": ("C", "M", "SR"),
}

TUSHARE_EXCHANGES: dict[str, tuple[str, ...]] = {
    "precious_metals": ("SHFE",),
    "other_metals": ("SHFE",),
    "cotton": ("CZCE",),
    "agriculture": ("DCE", "CZCE"),
}


def provider_health() -> dict[str, Any]:
    akshare_installed = importlib.util.find_spec("akshare") is not None
    return {
        "default": settings.market_data_source,
        "akshare": {
            "enabled": settings.akshare_enabled,
            "installed": akshare_installed,
            "configured": settings.akshare_enabled and akshare_installed,
            "requires_credentials": False,
        },
        "tushare": {
            "installed": importlib.util.find_spec("tushare") is not None,
            "configured": bool(settings.tushare_token),
            "requires_credentials": True,
        },
        "openmeteo": {
            "enabled": True,
            "configured": True,
            "requires_credentials": False,
            "scope": "historical weather, ERA5 gridded reanalysis",
        },
    }


def _target_date(value: str) -> date_type:
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return date_type.today()


def _date_text(value: Any) -> str:
    if value is None:
        return ""
    if hasattr(value, "strftime"):
        try:
            return value.strftime("%Y-%m-%d")
        except (TypeError, ValueError):
            pass
    text = str(value).strip()
    compact_quarter = re.fullmatch(r"((?:19|20)\d{2})\s*[Qq](\d)", text)
    if compact_quarter:
        return f"{compact_quarter.group(1)}-{int(compact_quarter.group(2)) * 3:02d}-01"
    chinese_month = re.search('(20\\d{2})\\s*\u5e74\\s*(\\d{1,2})\\s*\u6708', text)
    if chinese_month:
        return f"{chinese_month.group(1)}-{int(chinese_month.group(2)):02d}-01"
    chinese_quarter = re.search('(20\\d{2}).*?(\\d)(?:\\s*-\\s*(\\d))?\\s*\u5b63\u5ea6', text)
    if chinese_quarter:
        quarter = int(chinese_quarter.group(3) or chinese_quarter.group(2))
        return f"{chinese_quarter.group(1)}-{quarter * 3:02d}-01"
    digits = re.sub(r"[^0-9]", "", text)
    if len(digits) >= 8:
        return f"{digits[:4]}-{digits[4:6]}-{digits[6:8]}"
    if len(digits) == 6:
        return f"{digits[:4]}-{digits[4:6]}-01"
    return text[:10]


def _next_month(value: date_type, day: int) -> date_type:
    year = value.year + (1 if value.month == 12 else 0)
    month = 1 if value.month == 12 else value.month + 1
    return date_type(year, month, min(day, calendar.monthrange(year, month)[1]))


def _availability_date(period: date_type, endpoint: str) -> date_type:
    endpoint = endpoint.lower()
    if "cpi" in endpoint or "ppi" in endpoint:
        return _next_month(period, 10)
    if "pmi" in endpoint:
        return _next_month(period, 1)
    if "gdp" in endpoint:
        return _next_month(period, 20)
    return period


def _json_value(value: Any) -> Any:
    if value is None:
        return None
    if hasattr(value, "item"):
        try:
            value = value.item()
        except (TypeError, ValueError):
            pass
    if isinstance(value, float) and value != value:
        return None
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except (TypeError, ValueError):
            pass
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _record_partitions_from_frame(
    frame: Any,
    target: date_type,
    endpoint: str,
    start: date_type | None = None,
    limit: int = 3,
    range_limit: int | None = None,
    context_limit: int | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if frame is None or not hasattr(frame, "to_dict") or getattr(frame, "empty", False):
        return [], []
    rows = frame.to_dict(orient="records")
    normalized: list[tuple[str, dict[str, Any]]] = []
    date_keys = (
        "date",
        "trade_date",
        "month",
        "quarter",
        "DATE",
        "TRADE_DATE",
        "MONTH",
        "QUARTER",
        "\u65e5\u671f",
        "\u6708\u4efd",
        "\u5b63\u5ea6",
        "\u62a5\u544a\u671f",
        "\u7edf\u8ba1\u65f6\u95f4",
    )
    for row in rows:
        clean = {str(key): _json_value(value) for key, value in row.items()}
        row_date = ""
        for key in date_keys:
            if key in row and row.get(key) is not None:
                row_date = _date_text(row.get(key))
                clean[str(key)] = row_date
                break
        if row_date and re.fullmatch(r"\d{4}-\d{2}-\d{2}", row_date):
            try:
                period = datetime.strptime(row_date, "%Y-%m-%d").date()
                if _availability_date(period, endpoint) > target:
                    continue
            except ValueError:
                pass
        normalized.append((row_date, clean))
    normalized.sort(key=lambda item: item[0])
    if not start:
        return [record for _, record in normalized[-limit:]], []

    context_floor = start - timedelta(days=settings.market_data_lookback_days)
    in_range: list[dict[str, Any]] = []
    context: list[tuple[date_type, dict[str, Any]]] = []
    for row_date, record in normalized:
        try:
            period = datetime.strptime(row_date, "%Y-%m-%d").date()
        except (TypeError, ValueError):
            continue
        if period >= start:
            in_range.append(record)
        elif period >= context_floor:
            context.append((period, record))

    weighted_context = []
    for period, record in (context[-context_limit:] if context_limit else context):
        days_before = max(1, (start - period).days)
        # Recent baseline observations matter, but never outrank requested-
        # period evidence.  A smooth decay avoids abrupt weekly boundaries.
        weight = round(max(0.2, 0.7 * math.exp(-days_before / 30.0)), 3)
        weighted_context.append({"weight": weight, "days_before_start": days_before, "record": record})
    return (in_range[-range_limit:] if range_limit else in_range), weighted_context


def _records_from_frame(
    frame: Any,
    target: date_type,
    endpoint: str,
    start: date_type | None = None,
    limit: int = 3,
    range_limit: int | None = None,
) -> list[dict[str, Any]]:
    records, _ = _record_partitions_from_frame(
        frame,
        target,
        endpoint,
        start=start,
        limit=limit,
        range_limit=range_limit,
    )
    return records


def _snapshot(
    provider: str,
    endpoint: str,
    instrument: str,
    frame: Any,
    target: date_type,
    category: str,
    start: date_type | None = None,
    range_limit: int | None = None,
) -> dict[str, Any] | None:
    records, context_records = _record_partitions_from_frame(frame, target, endpoint, start=start, range_limit=range_limit)
    if not records:
        return None
    return {
        "provider": provider,
        "endpoint": endpoint,
        "instrument": instrument,
        "category": category,
        "records": records,
        "context_records": context_records,
    }


def _run_calls(
    calls: list[tuple[str, str, str, Callable[[], Any]]],
    provider: str,
    target: date_type,
    start: date_type | None = None,
    range_limit: int | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    snapshots: list[dict[str, Any]] = []
    errors: list[str] = []
    for endpoint, instrument, category, callback in calls:
        try:
            item = _snapshot(provider, endpoint, instrument, callback(), target, category, start=start, range_limit=range_limit)
            if item:
                snapshots.append(item)
        except Exception as exc:  # noqa: BLE001 - one public endpoint must not stop the report.
            message = str(exc)
            if settings.tushare_token:
                message = message.replace(settings.tushare_token, "***")
            errors.append(f"{endpoint}({instrument}): {message[:500]}")
    return snapshots, errors


def _akshare_snapshots(
    domain_key: str,
    target: date_type,
    start: date_type | None = None,
    contracts: tuple[str,...] = (),
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if importlib.util.find_spec("akshare") is None:
        return [], {"status": "not_installed", "calls": 0, "errors": ["akshare is not installed"]}
    import akshare as ak

    calls: list[tuple[str, str, str, Callable[[], Any]]] = []
    if domain_key == "gold_futures":
        calls.append(("futures_zh_daily_sina", "\u6caa\u91d1\u8fde\u7eed（AU0，\u4eba\u6c11\u5e01\u5143/\u514b）", "market", lambda: ak.futures_zh_daily_sina(symbol=GOLD_AKSHARE_SYMBOL)))
    elif domain_key in FUTURES_SYMBOLS:
        for symbol in FUTURES_SYMBOLS[domain_key]:
            if contracts and domain_key=="agriculture" and symbol not in contracts:
                continue
            calls.append(("futures_zh_daily_sina", symbol, "market", lambda symbol=symbol: ak.futures_zh_daily_sina(symbol=symbol)))
    elif domain_key == "etf":
        retrieval_start = (start - timedelta(days=settings.market_data_lookback_days)) if start else (target - timedelta(days=settings.market_data_lookback_days))
        start_text = retrieval_start.strftime("%Y%m%d")
        end = target.strftime("%Y%m%d")
        for symbol in ETF_SYMBOLS:
            calls.append(
                (
                    "fund_etf_hist_em",
                    symbol,
                    "market",
                    lambda symbol=symbol: ak.fund_etf_hist_em(symbol=symbol, period="daily", start_date=start_text, end_date=end, adjust=""),
                )
            )
    else:
        macro_calls = (
            ("macro_china_cpi", "\u4e2d\u56fdCPI", "macro", ak.macro_china_cpi),
            ("macro_china_ppi", "\u4e2d\u56fdPPI", "macro", ak.macro_china_ppi),
            ("macro_china_pmi", "\u4e2d\u56fdPMI", "macro", ak.macro_china_pmi),
            ("macro_china_gdp", "\u4e2d\u56fdGDP", "macro", ak.macro_china_gdp),
        )
        calls.extend(macro_calls)

    snapshots, errors = _run_calls(calls, "AkShare", target, start=start)
    return snapshots, {
        "status": "found" if snapshots else ("error" if errors else "no_data"),
        "calls": len(calls),
        "found": len(snapshots),
        "errors": errors[:6],
    }


def _tushare_snapshots(
    domain_key: str,
    target: date_type,
    start: date_type | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if importlib.util.find_spec("tushare") is None:
        return [], {"status": "not_installed", "calls": 0, "errors": ["tushare is not installed"]}
    if not settings.tushare_token:
        return [], {"status": "not_configured", "calls": 0, "errors": ["TUSHARE_TOKEN is not configured"]}

    import tushare as ts

    pro = ts.pro_api(settings.tushare_token)
    calls: list[tuple[str, str, str, Callable[[], Any]]] = []
    retrieval_start = (start - timedelta(days=settings.market_data_lookback_days)) if start else (target - timedelta(days=settings.market_data_lookback_days))
    start_text = retrieval_start.strftime("%Y%m%d")
    end = target.strftime("%Y%m%d")
    if domain_key == "gold_futures":
        calls.append(("fut_daily", "\u6caa\u91d1\u4e3b\u529b（AU.SHF，\u4eba\u6c11\u5e01\u5143/\u514b）", "market", lambda: pro.query(
            "fut_daily", ts_code=GOLD_TUSHARE_SYMBOL, start_date=start_text, end_date=end,
        )))
    elif domain_key in TUSHARE_FUTURES:
        prefixes = TUSHARE_FUTURES[domain_key]
        for exchange in TUSHARE_EXCHANGES[domain_key]:
            def fetch_futures(exchange: str = exchange) -> Any:
                frame = pro.query("fut_daily", exchange=exchange, start_date=start_text, end_date=end)
                if frame is None or getattr(frame, "empty", False) or "ts_code" not in frame.columns:
                    return frame
                pattern = "^(?:" + "|".join(re.escape(prefix) for prefix in prefixes) + ")"
                selected = frame[frame["ts_code"].astype(str).str.match(pattern, case=False, na=False)]
                # Prefer provider continuous-series codes such as CU.SHF over
                # multiple dated contracts from the same trading day.
                continuous_pattern = "^(?:" + "|".join(re.escape(prefix) for prefix in prefixes) + r")\.[A-Z]+$"
                continuous = selected[selected["ts_code"].astype(str).str.match(continuous_pattern, case=False, na=False)]
                return continuous if not continuous.empty else selected

            calls.append(("fut_daily", exchange, "market", fetch_futures))
    elif domain_key == "etf":
        for ts_code in ("510300.SH", "159915.SZ", "512100.SH"):
            calls.append(
                (
                    "fund_daily",
                    ts_code,
                    "market",
                    lambda ts_code=ts_code: pro.query("fund_daily", ts_code=ts_code, start_date=start_text, end_date=end),
                )
            )
    else:
        for endpoint, instrument in (("cn_cpi", "\u4e2d\u56fdCPI"), ("cn_ppi", "\u4e2d\u56fdPPI"), ("cn_pmi", "\u4e2d\u56fdPMI"), ("cn_gdp", "\u4e2d\u56fdGDP")):
            calls.append((endpoint, instrument, "macro", lambda endpoint=endpoint: pro.query(endpoint)))

    snapshots, errors = _run_calls(calls, "Tushare", target, start=start)
    return snapshots, {
        "status": "found" if snapshots else ("error" if errors else "no_data"),
        "calls": len(calls),
        "found": len(snapshots),
        "errors": errors[:6],
    }


def _snapshot_text(snapshot: dict[str, Any], query_date: str) -> str:
    payload = json.dumps(snapshot["records"], ensure_ascii=False, separators=(",", ":"))
    context_payload = json.dumps(snapshot.get("context_records", []), ensure_ascii=False, separators=(",", ":"))
    return (
        f"{snapshot['provider']} \u53ef\u6838\u9a8c\u6570\u636e；\u63a5\u53e3={snapshot['endpoint']}；"
        f"\u6807\u7684={snapshot['instrument']}；\u67e5\u8be2\u622a\u6b62={query_date}；"
        f"\u533a\u95f4\u5185\u8bb0\u5f55={payload[:1500]}；\u533a\u95f4\u524d\u57fa\u7ebf={context_payload[:800]}"
    )


def _snapshots_for_node(node: dict[str, Any], snapshots: list[dict[str, Any]]) -> list[dict[str, Any]]:
    requirements = " ".join(str(item) for item in node.get("materials", [])).lower()
    wants_macro = any(token in requirements for token in ("macro", "growth", "rates_fx", "policy", "\u5b8f\u89c2", "\u5229\u7387", "\u653f\u7b56"))
    wants_market = any(token in requirements for token in ("market", "price", "inventory", "supply", "demand", "\u4ef7\u683c", "\u5e93\u5b58", "\u4f9b\u7ed9", "\u9700\u6c42"))
    chosen: list[dict[str, Any]] = []
    if wants_market:
        chosen.extend(item for item in snapshots if item["category"] == "market")
    if wants_macro:
        chosen.extend(item for item in snapshots if item["category"] == "macro")
    if not chosen:
        chosen = snapshots
    unique: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for item in chosen:
        key = (item["provider"], item["endpoint"], item["instrument"])
        if key not in seen:
            seen.add(key)
            unique.append(item)
    return unique


def _build_result(
    *,
    source: str,
    query_start_date: str,
    query_date: str,
    order: list[str],
    frontend_node_by_id: dict[str, dict[str, Any]],
    snapshots: list[dict[str, Any]],
    providers: dict[str, Any],
) -> dict[str, Any]:
    by_node: dict[str, list[dict[str, Any]]] = {}
    all_bindings: list[dict[str, Any]] = []
    for node_id in order:
        node = frontend_node_by_id.get(node_id)
        if not node:
            continue
        bindings = []
        for snapshot in _snapshots_for_node(node, snapshots):
            binding = {
                "node_id": node_id,
                "state_label": node.get("label", ""),
                "required_material": ", ".join(node.get("materials", [])) or "state evidence",
                "date": query_date,
                "start_date": query_start_date,
                "end_date": query_date,
                "provider": snapshot["provider"],
                "endpoint": snapshot["endpoint"],
                "instrument": snapshot["instrument"],
                "status": "found",
                "error": "",
                "records": snapshot["records"],
                "context_records": snapshot.get("context_records", []),
                "weighting": {
                    "in_range_weight": 1.0,
                    "pre_period_role": "baseline_only",
                    "pre_period_weights": [item.get("weight") for item in snapshot.get("context_records", [])],
                },
                "raw_text": _snapshot_text(snapshot, query_date),
            }
            bindings.append(binding)
            all_bindings.append(binding)
        by_node[node_id] = bindings

    found = len(all_bindings)
    errors = [error for provider in providers.values() for error in provider.get("errors", [])]
    if found:
        status = "found"
    elif any(provider.get("status") == "not_configured" for provider in providers.values()) and source == "tushare":
        status = "not_configured"
    elif errors:
        status = "error"
    else:
        status = "no_data"
    used = [name for name, detail in providers.items() if detail.get("found")]
    return {
        "enabled": source != "none",
        "requested": True,
        "used": bool(found),
        "mode": "market-data",
        "source": source,
        "status": status,
        "providers_requested": list(providers),
        "providers_used": used,
        "providers": providers,
        "summary": {
            "total": found,
            "found": found,
            "status_counts": {"found": found} if found else {status: 1},
        },
        "error": errors[0] if errors and not found else "",
        "query_date": query_date,
        "query_start_date": query_start_date,
        "query_end_date": query_date,
        "bindings_by_node": by_node,
    }


def retrieve_market_materials(
    *,
    source: str,
    query_date: str,
    order: list[str],
    frontend_node_by_id: dict[str, dict[str, Any]],
    start_date: str = "",
    domain_key: str = "general",
    domain_keys: tuple[str, ...] | None = None,
    query: str = "",
) -> dict[str, Any]:
    selected = source if source in {"auto", "akshare", "tushare"} else "auto"
    target = _target_date(query_date)
    start = _target_date(start_date) if start_date else None
    if start and start > target:
        start, target = target, start
        start_date, query_date = start.isoformat(), target.isoformat()
    domains = domain_keys if domain_keys is not None else (domain_key,)
    contracts=tuple(sym for sym,pattern in (("C0","\u7389\u7c73|corn"),("M0","\u8c46\u7c95|soybean meal"),("SR0","\u767d\u7cd6|sugar")) if re.search(pattern,query,re.I))
    key = (selected, domains, start_date, query_date,contracts)
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _CACHE.get(key)
    cache_hit = cached is not None and now - cached[0] <= settings.market_data_cache_seconds
    if cache_hit:
        _, snapshots, providers = copy.deepcopy(cached)
    else:
        snapshots = []
        providers = {}
        adapters = []
        if selected in {"auto", "akshare"} and settings.akshare_enabled:
            adapters.append(("AkShare", _akshare_snapshots))
        elif selected == "akshare":
            providers["AkShare"] = {"status": "disabled", "calls": 0, "found": 0, "errors": []}
        if selected in {"auto", "tushare"}:
            adapters.append(("Tushare", _tushare_snapshots))
        for name, fetch in adapters:
            details = []
            for domain in domains:
                options={"contracts":contracts} if name=="AkShare" and contracts else {}
                items, detail = fetch(domain, target, start=start,**options)
                snapshots.extend(items)
                details.append(detail)
            statuses = {detail["status"] for detail in details}
            status = next((item for item in ("found", "not_configured", "not_installed", "error") if item in statuses), "no_data")
            providers[name] = {
                "status": status,
                "calls": sum(detail["calls"] for detail in details),
                "found": sum(detail.get("found", 0) for detail in details),
                "errors": [error for detail in details for error in detail.get("errors", [])][:6],
            }
        with _CACHE_LOCK:
            _CACHE[key] = (time.monotonic(), copy.deepcopy(snapshots), copy.deepcopy(providers))

    result = _build_result(
        source=selected,
        query_start_date=start_date,
        query_date=query_date,
        order=order,
        frontend_node_by_id=frontend_node_by_id,
        snapshots=snapshots,
        providers=providers,
    )
    result["market_domains"] = list(domains)
    result["cache_hit"] = cache_hit
    return result
