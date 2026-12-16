"""Historical, gridded weather evidence from Open-Meteo's ERA5 archive.

This is not an official station observation service or a forecast API.
"""

from __future__ import annotations

import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from statistics import mean
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
DAILY_FIELDS = (
    "temperature_2m_max",
    "temperature_2m_min",
    "temperature_2m_mean",
    "precipitation_sum",
    "snowfall_sum",
)
# City-centre coordinates returned by Open-Meteo geocoding for Anhui, China.
# Coordinates identify nearby ERA5 grid cells, not weather stations.
NORTH_ANHUI_CITIES = {
    "\u4eb3\u5dde": (33.88, 115.77, "Bozhou"),
    "\u961c\u9633": (32.90, 115.82, "Fuyang"),
    "\u6dee\u5317": (33.97, 116.79, "Huaibei"),
    "\u5bbf\u5dde": (33.64, 116.98, "Suzhou"),
    "\u868c\u57e0": (32.94, 117.36, "Bengbu"),
}


def select_cities(query: str) -> list[str]:
    lowered = query.lower()
    selected = [
        city for city, (_, _, english) in NORTH_ANHUI_CITIES.items()
        if city in query or english.lower() in lowered
    ]
    if selected:
        return selected
    if any(anchor in lowered for anchor in ("\u7696\u5317", "\u5b89\u5fbd\u5317\u90e8", "north anhui", "northern anhui")):
        return list(NORTH_ANHUI_CITIES)
    raise ValueError("\u5f53\u524d\u5386\u53f2\u5929\u6c14\u63a5\u53e3\u4ec5\u8986\u76d6\u7696\u5317\u4e94\u5e02，\u8bf7\u5728\u9700\u6c42\u4e2d\u5199\u660e\u4eb3\u5dde、\u961c\u9633、\u6dee\u5317、\u5bbf\u5dde、\u868c\u57e0\u6216‘\u7696\u5317’")


def archive_url(city: str, start: date, end: date) -> str:
    latitude, longitude, _ = NORTH_ANHUI_CITIES[city]
    return ARCHIVE_URL + "?" + urlencode({
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "daily": ",".join(DAILY_FIELDS),
        "timezone": "Asia/Shanghai",
        "models": "era5",
    })


def _average(values: list[float | None]) -> float | None:
    valid = [value for value in values if value is not None]
    return round(mean(valid), 1) if valid else None


def _total(values: list[float | None]) -> float | None:
    valid = [value for value in values if value is not None]
    return round(sum(valid), 1) if valid else None


def _extreme(rows: list[dict[str, Any]], key: str, *, highest: bool) -> dict[str, Any] | None:
    valid = [row for row in rows if row.get(key) is not None]
    if not valid:
        return None
    item = max(valid, key=lambda row: row[key]) if highest else min(valid, key=lambda row: row[key])
    return {"date": item["date"], key: item[key]}


def summarize_daily(payload: dict[str, Any], start: date, end: date) -> tuple[list[dict[str, Any]], int]:
    daily = payload.get("daily") or {}
    times = daily.get("time") or []
    expected = (end - start).days + 1
    if len(times) != expected or times[0] != start.isoformat() or times[-1] != end.isoformat():
        raise ValueError("\u5386\u53f2\u5929\u6c14\u63a5\u53e3\u672a\u8fd4\u56de\u5b8c\u6574\u7684\u8bf7\u6c42\u65e5\u671f\u8303\u56f4")
    if any(len(daily.get(field) or []) != expected for field in DAILY_FIELDS):
        raise ValueError("\u5386\u53f2\u5929\u6c14\u63a5\u53e3\u7f3a\u5c11\u5fc5\u8981\u7684\u9010\u65e5\u5b57\u6bb5")
    months: dict[str, list[dict[str, Any]]] = {}
    for index, day in enumerate(times):
        row = {"date": day}
        for field in DAILY_FIELDS:
            value = daily[field][index]
            row[field] = float(value) if value is not None else None
        months.setdefault(day[:7], []).append(row)

    records: list[dict[str, Any]] = []
    for month, rows in months.items():
        minimum = _extreme(rows, "temperature_2m_min", highest=False)
        maximum = _extreme(rows, "temperature_2m_max", highest=True)
        wettest = _extreme(rows, "precipitation_sum", highest=True)
        records.append({
            "month": month,
            "start_date": rows[0]["date"],
            "end_date": rows[-1]["date"],
            "days_covered": len(rows),
            "mean_temperature_c": _average([row["temperature_2m_mean"] for row in rows]),
            "minimum_temperature_c": minimum["temperature_2m_min"] if minimum else None,
            "minimum_date": minimum["date"] if minimum else None,
            "maximum_temperature_c": maximum["temperature_2m_max"] if maximum else None,
            "maximum_date": maximum["date"] if maximum else None,
            "precipitation_mm": _total([row["precipitation_sum"] for row in rows]),
            "wettest_day_mm": wettest["precipitation_sum"] if wettest else None,
            "wettest_date": wettest["date"] if wettest else None,
            "snowfall_cm": _total([row["snowfall_sum"] for row in rows]),
        })
    return records, expected


def _fetch_city(city: str, start: date, end: date) -> dict[str, Any]:
    url = archive_url(city, start, end)
    request = Request(url, headers={"User-Agent": "AutoLogicStudio/1.0 historical-weather"})
    with urlopen(request, timeout=25) as response:
        payload = json.load(response)
    records, days = summarize_daily(payload, start, end)
    latitude, longitude, _ = NORTH_ANHUI_CITIES[city]
    return {
        "city": city,
        "latitude": latitude,
        "longitude": longitude,
        "source_url": url,
        "records": records,
        "days": days,
    }


def weather_summary(label,bindings,language):
    cards=[b for b in bindings if b.get("provider")=="Open-Meteo ERA5" and b.get("records")]
    if not cards:
        return ""
    en=language=="en"
    cities=" / ".join(b["instrument"] for b in cards)
    if label in ("\u533a\u57df\u4e0e\u65f6\u6bb5\u6982\u89c8","\u80cc\u666f\u56de\u987e","Background Review"):
        return f"{cards[0]['start_date']} – {cards[0]['end_date']} · {cities} · ERA5 "+(
            "monthly aggregates of historical gridded reanalysis." if en else "\u5386\u53f2\u7f51\u683c\u518d\u5206\u6790，\u6309\u6708\u6c47\u603b\u9010\u65e5\u6e29\u5ea6、\u964d\u6c34\u548c\u964d\u96ea。")
    if label in ("\u98ce\u9669\u63d0\u793a","Risk Warning","Risk Disclosure"):
        return ("Grid estimates can differ from station observations and are not forecasts." if en else
                "\u7f51\u683c\u6570\u636e\u4e0e\u5177\u4f53\u6c14\u8c61\u7ad9\u53ef\u80fd\u5b58\u5728\u5dee\u5f02。\u6708\u5ea6\u6c47\u603b\u65e0\u6cd5\u53cd\u6620\u5355\u65e5\u707e\u5bb3\u8fc7\u7a0b，\u4e5f\u4e0d\u80fd\u7528\u6765\u9884\u6d4b\u672a\u6765\u5929\u6c14。")
    lines=[]
    for b in cards:
        rows=b["records"]
        if "\u964d\u6c34\u4e0e\u964d\u96ea" in label or "\u6307\u6807" in label or "indicator" in label.lower():
            fields=[("precipitation_mm","mm"),("snowfall_cm","cm")]
            title="Precipitation / snowfall" if en else "\u964d\u6c34\u91cf / \u964d\u96ea\u91cf"
        elif "\u663e\u8457\u5929\u6c14\u8fc7\u7a0b" in label or "\u7ed3\u8bba" in label or "conclusion" in label.lower():
            days=[r for r in rows if r.get("wettest_day_mm") is not None]
            if days:
                r=max(days,key=lambda r:r["wettest_day_mm"])
                lines.append(b["instrument"]+(" · wettest day " if en else " · \u5355\u65e5\u964d\u6c34\u6700\u591a\u7684\u662f ")+f"{r['wettest_date']} ({r['wettest_day_mm']} mm)")
            continue
        else:
            title="Mean temperature" if en else "\u6708\u5e73\u5747\u6c14\u6e29"
            fields=[("mean_temperature_c","℃")]
        lines.append(b["instrument"]+" · "+title+" · "+", ".join(r["month"]+" "+" / ".join(
            str(r[k])+u if r.get(k) is not None else "—" for k,u in fields) for r in rows))
    return "\n\n".join(lines)


def retrieve_weather_materials(
    *,
    query: str,
    start_date: str,
    query_date: str,
    order: list[str],
    frontend_node_by_id: dict[str, dict[str, Any]],
    offline: bool = False,
) -> dict[str, Any]:
    end = datetime.strptime(query_date, "%Y-%m-%d").date()
    start = datetime.strptime(start_date, "%Y-%m-%d").date() if start_date else end - timedelta(days=29)
    if start > end:
        raise ValueError("\u5386\u53f2\u5929\u6c14\u7684\u5f00\u59cb\u65e5\u671f\u4e0d\u80fd\u665a\u4e8e\u7ed3\u675f\u65e5\u671f")
    if end > date.today() - timedelta(days=5):
        raise ValueError("Open-Meteo ERA5 \u5386\u53f2\u6570\u636e\u901a\u5e38\u6709\u66f4\u65b0\u5ef6\u8fdf，\u8bf7\u9009\u62e9\u81f3\u5c11\u4e94\u5929\u524d\u7ed3\u675f\u7684\u65e5\u671f；\u672a\u6765\u9884\u62a5\u5c1a\u672a\u63a5\u5165")
    if (end - start).days > 366:
        raise ValueError("\u5355\u6b21\u5386\u53f2\u5929\u6c14\u62a5\u544a\u6700\u591a\u68c0\u7d22 367 \u5929，\u8bf7\u7f29\u5c0f\u65f6\u95f4\u8303\u56f4")

    cities = select_cities(query)
    snapshots: list[dict[str, Any]] = []
    errors: list[str] = []
    if offline:
        data = json.loads(Path(__file__).with_name("era5_sample.json").read_text(encoding="utf8"))
        for city in cities:
            daily = data[city]
            if start.isoformat() not in daily["time"] or end.isoformat() not in daily["time"]:
                raise ValueError("\u79bb\u7ebf ERA5 \u4ec5\u8986\u76d6 2023-11-01 \u81f3 2024-03-31。\u5176\u4ed6\u5386\u53f2\u533a\u95f4\u8bf7\u4f7f\u7528\u81ea\u52a8\u68c0\u7d22。")
            i,j = daily["time"].index(start.isoformat()),daily["time"].index(end.isoformat())+1
            records,days = summarize_daily({"daily":{k:v[i:j] for k,v in daily.items()}},start,end)
            lat,lon,_ = NORTH_ANHUI_CITIES[city]
            snapshots.append(dict(city=city,latitude=lat,longitude=lon,source_url=archive_url(city,start,end),
                                  records=records,days=days))
    else:
        with ThreadPoolExecutor(max_workers=min(5, len(cities))) as executor:
            futures = {executor.submit(_fetch_city, city, start, end): city for city in cities}
            for future in as_completed(futures):
                try:
                    snapshots.append(future.result())
                except Exception as exc:
                    errors.append(f"{futures[future]}：{str(exc)[:180]}")
    snapshots.sort(key=lambda item: cities.index(item["city"]))

    by_node: dict[str, list[dict[str, Any]]] = {}
    for node_id in order:
        node = frontend_node_by_id.get(node_id)
        if not node:
            continue
        by_node[node_id] = [{
            "node_id": node_id,
            "state_label": node.get("label", ""),
            "required_material": ", ".join(node.get("materials", [])) or "historical weather",
            "date": end.isoformat(),
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "provider": "Open-Meteo ERA5",
            "endpoint": "archive/daily/era5",
            "origin": "offline-archive" if offline else "live-archive",
            "instrument": item["city"],
            "latitude": item["latitude"],
            "longitude": item["longitude"],
            "source_url": item["source_url"],
            "data_type": "gridded_reanalysis_not_station_observation",
            "status": "found",
            "error": "",
            "records": item["records"],
            "context_records": [],
            "weighting": {"in_range_weight": 1.0, "pre_period_role": "none"},
            "raw_text": f"{item['city']}\u9644\u8fd1 ERA5 \u7f51\u683c\u5386\u53f2\u5929\u6c14；{start} \u81f3 {end}；\u9010\u65e5\u8986\u76d6 {item['days']} \u5929，\u4ee5\u4e0b\u4e3a\u9010\u6708\u6c47\u603b；\u4e0d\u662f\u6c14\u8c61\u7ad9\u5b9e\u6d4b，\u4e5f\u4e0d\u662f\u672a\u6765\u9884\u62a5。",
        } for item in snapshots]
    found = sum(len(items) for items in by_node.values())
    status = "partial" if found and errors else "found" if found else "error" if errors else "no_data"
    return {
        "enabled": True,
        "requested": True,
        "used": bool(found),
        "mode": "historical-weather",
        "source": "openmeteo",
        "status": status,
        "providers_requested": ["Open-Meteo ERA5"],
        "providers_used": ["Open-Meteo ERA5"] if found else [],
        "providers": {"Open-Meteo ERA5": {"status": status, "cities": cities, "found": len(snapshots), "errors": errors}},
        "summary": {"total": len(cities) * len(by_node), "found": found, "status_counts": {status: found or 1}},
        "error": errors[0] if errors else "",
        "query_date": end.isoformat(),
        "query_start_date": start.isoformat(),
        "query_end_date": end.isoformat(),
        "coverage": {"requested_cities": cities, "returned_cities": [item["city"] for item in snapshots]},
        "attribution": "Open-Meteo Historical Weather API, ERA5 gridded reanalysis; not official station observations.",
        "bindings_by_node": by_node,
    }
