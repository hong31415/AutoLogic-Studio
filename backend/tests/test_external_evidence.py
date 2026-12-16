from __future__ import annotations

from unittest.mock import patch

from app.services.evidence_coverage import check_coverage
from app.services.external_evidence import fetch_external_snapshot


def test_macro_bindings_do_not_fill_a_gold_price_or_future_observation_gap():
    materials = {"S1": {"label": "\u7ed3\u8bba\u5224\u65ad", "evidence_bindings": [
        {"provider": "AkShare", "status": "found", "instrument": "\u4e2d\u56fdCPI", "records": [{"\u6708\u4efd": "2026-10", "\u540c\u6bd4": 0.7}]},
    ]}}
    gaps = check_coverage("\u56de\u987e\u91d1\u4ef7\u8d70\u52bf", "2026-06-01", "2027-01-31", "2026-12-06", materials, {})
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
    materials = {"S1": {"label": "\u6307\u6807\u5206\u6790", "evidence_bindings": [{**result, "status": "found"}]}}
    gaps = check_coverage("\u56de\u987e\u91d1\u4ef7", "2026-12-06", "2026-12-07", "2026-12-06", materials, {})
    assert [gap["code"] for gap in gaps] == ["future_period"]


def test_custom_forecast_label_is_kept_with_forecast_date_rules():
    feed = b'{"daily":{"time":["2026-12-06","2026-12-07"],"temp_max":[12,13]}}'
    with patch("app.services.external_evidence._fetch", return_value=(feed, "example.org")):
        snapshot = fetch_external_snapshot({
            "url": "https://example.org/forecast", "kind": "forecast", "kind_label": "\u7696\u5317\u9010\u65e5\u6c14\u6e29\u9884\u62a5",
            "records_path": "daily", "date_field": "time",
        }, "2026-12-06", "2026-12-07", "2026-12-06")
    assert snapshot["evidence_label"] == "\u7696\u5317\u9010\u65e5\u6c14\u6e29\u9884\u62a5"
    assert snapshot["evidence_kind"] == "forecast"
    assert [record["date"] for record in snapshot["records"]] == ["2026-12-06", "2026-12-07"]
