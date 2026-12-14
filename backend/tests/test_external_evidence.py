from __future__ import annotations

from unittest.mock import patch

from app.services.evidence_coverage import check_coverage
from app.services.external_evidence import fetch_external_snapshot


def test_macro_bindings_do_not_fill_a_gold_price_or_future_observation_gap():
    materials = {"S1": {"label": "结论判断", "evidence_bindings": [
        {"provider": "AkShare", "status": "found", "instrument": "中国CPI", "records": [{"月份": "2026-10", "同比": 0.7}]},
    ]}}
    gaps = check_coverage("回顾金价走势", "2026-06-01", "2027-01-31", "2026-12-06", materials, {})
    assert {gap["code"] for gap in gaps} == {"gold_price", "date_coverage", "future_period"}


def test_gold_feed_uses_price_mapping_and_drops_future_rows_and_echoed_secret():
    fake_feed = b'{"data":{"day":["2026-12-06","2026-12-07"],"value":[2500,2600],"echo":["private-token","private-token"]}}'
    with patch("app.services.external_evidence._fetch", return_value=(fake_feed, "example.org")) as fetch:
        result = fetch_external_snapshot({
            "url": "https://example.org/prices?from={start_date}&to={end_date}",
            "api_key": "private-token", "kind": "gold_price", "records_path": "data",
            "date_field": "day", "price_field": "value", "instrument": "XAU/USD (USD/oz)",
        }, "2026-12-06", "2026-12-07", "2026-12-06")
    assert fetch.call_args.args[0].endswith("from=2026-12-06&to=2026-12-07")
    assert result["records"] == [{"day": "2026-12-06", "value": 2500, "date": "2026-12-06", "close": 2500.0}]
    materials = {"S1": {"label": "指标分析", "evidence_bindings": [{**result, "status": "found"}]}}
    gaps = check_coverage("回顾金价", "2026-12-06", "2026-12-07", "2026-12-06", materials, {})
    assert [gap["code"] for gap in gaps] == ["future_period"]


def test_custom_forecast_label_is_kept_with_forecast_date_rules():
    feed = b'{"daily":{"time":["2026-12-06","2026-12-07"],"temp_max":[12,13]}}'
    with patch("app.services.external_evidence._fetch", return_value=(feed, "example.org")):
        snapshot = fetch_external_snapshot({
            "url": "https://example.org/forecast", "kind": "forecast", "kind_label": "皖北逐日气温预报",
            "records_path": "daily", "date_field": "time",
        }, "2026-12-06", "2026-12-07", "2026-12-06")
    assert snapshot["evidence_label"] == "皖北逐日气温预报"
    assert snapshot["evidence_kind"] == "forecast"
    assert [record["date"] for record in snapshot["records"]] == ["2026-12-06", "2026-12-07"]
