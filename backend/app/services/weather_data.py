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
    "亳州": (33.88, 115.77, "Bozhou"),
    "阜阳": (32.90, 115.82, "Fuyang"),
    "淮北": (33.97, 116.79, "Huaibei"),
    "宿州": (33.64, 116.98, "Suzhou"),
    "蚌埠": (32.94, 117.36, "Bengbu"),
}


def select_cities(query: str) -> list[str]:
    lowered = query.lower()
    selected = [
        city for city, (_, _, english) in NORTH_ANHUI_CITIES.items()
        if city in query or english.lower() in lowered
    ]
    if selected:
        return selected
    if any(anchor in lowered for anchor in ("皖北", "安徽北部", "north anhui", "northern anhui")):
        return list(NORTH_ANHUI_CITIES)
    raise ValueError("当前历史天气接口仅覆盖皖北五市，请在需求中写明亳州、阜阳、淮北、宿州、蚌埠或‘皖北’")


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
        raise ValueError("历史天气接口未返回完整的请求日期范围")
    if any(len(daily.get(field) or []) != expected for field in DAILY_FIELDS):
        raise ValueError("历史天气接口缺少必要的逐日字段")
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
    if label in ("区域与时段概览","背景回顾","Background Review"):
        return f"{cards[0]['start_date']} – {cards[0]['end_date']} · {cities} · ERA5 "+(
            "monthly aggregates of historical gridded reanalysis." if en else "历史网格再分析，按月汇总逐日温度、降水和降雪。")
    if label in ("风险提示","Risk Warning","Risk Disclosure"):
        return ("Grid estimates can differ from station observations and are not forecasts." if en else
                "网格数据与具体气象站可能存在差异。月度汇总无法反映单日灾害过程，也不能用来预测未来天气。")
    lines=[]
    for b in cards:
        rows=b["records"]
        if "降水与降雪" in label or "指标" in label or "indicator" in label.lower():
            fields=[("precipitation_mm","mm"),("snowfall_cm","cm")]
            title="Precipitation / snowfall" if en else "降水量 / 降雪量"
        elif "显著天气过程" in label or "结论" in label or "conclusion" in label.lower():
            days=[r for r in rows if r.get("wettest_day_mm") is not None]
            if days:
                r=max(days,key=lambda r:r["wettest_day_mm"])
                lines.append(b["instrument"]+(" · wettest day " if en else " · 单日降水最多的是 ")+f"{r['wettest_date']} ({r['wettest_day_mm']} mm)")
            continue
        else:
            title="Mean temperature" if en else "月平均气温"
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
        raise ValueError("历史天气的开始日期不能晚于结束日期")
    if end > date.today() - timedelta(days=5):
        raise ValueError("Open-Meteo ERA5 历史数据通常有更新延迟，请选择至少五天前结束的日期；未来预报尚未接入")
    if (end - start).days > 366:
        raise ValueError("单次历史天气报告最多检索 367 天，请缩小时间范围")

    cities = select_cities(query)
    snapshots: list[dict[str, Any]] = []
    errors: list[str] = []
    if offline:
        data = json.loads(Path(__file__).with_name("era5_sample.json").read_text(encoding="utf8"))
        for city in cities:
            daily = data[city]
            if start.isoformat() not in daily["time"] or end.isoformat() not in daily["time"]:
                raise ValueError("离线 ERA5 仅覆盖 2023-11-01 至 2024-03-31。其他历史区间请使用自动检索。")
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
            "raw_text": f"{item['city']}附近 ERA5 网格历史天气；{start} 至 {end}；逐日覆盖 {item['days']} 天，以下为逐月汇总；不是气象站实测，也不是未来预报。",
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
