from __future__ import annotations

import unittest
from datetime import date
from unittest.mock import patch

from app.services.evidence_coverage import check_coverage
from app.services.market_data import _record_partitions_from_frame, _records_from_frame, retrieve_market_materials
from app.services.pipeline import select_domain, select_market_domains


class FakeFrame:
    empty = False

    def __init__(self, rows: list[dict[str, object]]) -> None:
        self.rows = rows

    def to_dict(self, orient: str = "records") -> list[dict[str, object]]:
        if orient != "records":
            raise ValueError(orient)
        return self.rows


class MarketDataRangeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.frame = FakeFrame([
            {"date": "2025-05-29", "close": 0.8},
            {"date": "2025-05-30", "close": 0.9},
            {"date": "2025-06-03", "close": 1},
            {"date": "2025-06-04", "close": 2},
            {"date": "2025-06-05", "close": 3},
            {"date": "2025-06-06", "close": 4},
            {"date": "2025-06-09", "close": 5},
        ])

    def test_explicit_range_keeps_every_available_record(self) -> None:
        records = _records_from_frame(
            self.frame,
            target=date(2025, 6, 8),
            endpoint="futures_zh_daily_sina",
            start=date(2025, 6, 2),
        )
        self.assertEqual([item["date"] for item in records], [
            "2025-06-03", "2025-06-04", "2025-06-05", "2025-06-06",
        ])

    def test_cutoff_only_retains_legacy_last_three_records(self) -> None:
        records = _records_from_frame(
            self.frame,
            target=date(2025, 6, 8),
            endpoint="futures_zh_daily_sina",
        )
        self.assertEqual([item["date"] for item in records], [
            "2025-06-04", "2025-06-05", "2025-06-06",
        ])

    def test_pre_period_records_are_kept_as_lower_weight_baseline(self) -> None:
        records, context = _record_partitions_from_frame(
            self.frame,
            target=date(2025, 6, 8),
            endpoint="futures_zh_daily_sina",
            start=date(2025, 6, 2),
        )
        self.assertEqual(len(records), 4)
        self.assertEqual([item["record"]["date"] for item in context], ["2025-05-29", "2025-05-30"])
        self.assertTrue(all(0.2 <= item["weight"] < 1.0 for item in context))
        self.assertGreater(context[-1]["weight"], context[0]["weight"])


def test_gold_and_macro_evidence_are_routed_independently_of_the_dfa():
    query = "金价波动与 CPI 的关系"
    writing_domain, _ = select_domain(query, "macro")
    assert writing_domain == "macro"
    assert select_market_domains(query, writing_domain) == ("gold_futures", "macro")
    assert select_market_domains("分析金价走势", "general") == ("gold_futures",)
    assert select_market_domains("分析基金价格", "etf") == ("etf",)
    assert select_market_domains("皖北历史降水", "general") == ()
    assert select_market_domains("对比伦敦金和沪铜", "precious_metals") == ("other_metals",)


def test_historical_shfe_quotes_do_not_cover_requested_international_spot_prices():
    query = "分析 XAU/USD 国际金价"
    assert select_market_domains(query, "precious_metals") == ()
    materials = {"S1": {"label": "价格", "evidence_bindings": [{
        "instrument": "AU0", "status": "found", "provider": "AkShare",
        "records": [{"date": "2025-06-06", "close": 800}],
    }]}}
    gaps = check_coverage(query, "2025-06-03", "2025-06-06", "2025-06-10", materials, {})
    assert [gap["code"] for gap in gaps] == ["gold_price"]
    assert "XAU/USD" in gaps[0]["detail"]


def test_cached_market_data_is_bound_to_current_writing_states():
    snapshot = {"provider": "AkShare", "endpoint": "futures_zh_daily_sina", "instrument": "AU0",
                "category": "market", "records": [{"date": "2025-06-06", "close": 800}]}
    provider_result = ([snapshot], {"status": "found", "calls": 1, "found": 1, "errors": []})
    params = {"source": "akshare", "domain_keys": ("gold_futures",), "query_date": "2025-06-06"}
    with (
        patch("app.services.market_data._CACHE", {}),
        patch("app.services.market_data.settings.akshare_enabled", True),
        patch("app.services.market_data._akshare_snapshots", return_value=provider_result) as fetch,
    ):
        first = retrieve_market_materials(**params, order=["S1"], frontend_node_by_id={"S1": {"label": "背景"}})
        second = retrieve_market_materials(**params, order=["S2"], frontend_node_by_id={"S2": {"label": "行情"}})
    assert fetch.call_count == 1
    assert first["bindings_by_node"]["S1"][0]["instrument"] == "AU0"
    assert second["cache_hit"] is True
    assert list(second["bindings_by_node"]) == ["S2"]
    assert second["bindings_by_node"]["S2"][0]["state_label"] == "行情"


if __name__ == "__main__":
    unittest.main()
