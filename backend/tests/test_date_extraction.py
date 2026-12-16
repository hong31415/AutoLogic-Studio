from __future__ import annotations

import unittest
from datetime import date

from app.services.pipeline import extract_date, extract_date_range


class ExtractDateTests(unittest.TestCase):
    def test_three_homepage_examples_use_historical_cutoffs(self) -> None:
        examples = {
            "2025-06-02 to 2025-06-08": "2025-06-08",
            "2025-06-02 \u81f3 2025-06-08": "2025-06-08",
            "January 2026": "2026-01-31",
        }
        for text, expected in examples.items():
            with self.subTest(text=text):
                self.assertEqual(extract_date(f"Time range: {text}", date(2026, 8, 25)), expected)

    def test_all_time_range_presets_are_supported(self) -> None:
        examples = {
            "2025/11/24-2025/11/30": "2025-11-30",
            "Dec 1–7, 2025": "2025-12-07",
            "Q1 2026": "2026-03-31",
            "2026 Q1": "2026-03-31",
            "As of 2026-03-31": "2026-03-31",
            "2026\u5e741\u6708": "2026-01-31",
            "2026\u5e74\u7b2c\u4e00\u5b63\u5ea6": "2026-03-31",
        }
        for text, expected in examples.items():
            with self.subTest(text=text):
                self.assertEqual(extract_date(text, date(2026, 8, 25)), expected)

    def test_explicit_ranges_preserve_both_boundaries(self) -> None:
        examples = {
            "2025-06-02 to 2025-06-08": ("2025-06-02", "2025-06-08"),
            "2025-06-02 \u81f3 2025-06-08": ("2025-06-02", "2025-06-08"),
            "2025\u5e746\u67082\u65e5\u81f36\u67088\u65e5": ("2025-06-02", "2025-06-08"),
            "June 2–8, 2025": ("2025-06-02", "2025-06-08"),
            "NVDA covering November 1 to December 11, 2026. Compare": ("2026-11-01", "2026-12-11"),
            "Dec. 30 through Jan. 2, 2026": ("2025-12-30", "2026-01-02"),
            "Nov 1st, 2025 to Dec 11th, 2026": ("2025-11-01", "2026-12-11"),
        }
        for text, expected in examples.items():
            with self.subTest(text=text):
                self.assertEqual(extract_date_range(text, date(2026, 8, 25)), expected)

    def test_single_cutoff_keeps_legacy_empty_start(self) -> None:
        self.assertEqual(
            extract_date_range("As of 2026-03-31", date(2026, 8, 25)),
            ("", "2026-03-31"),
        )

    def test_month_only_range_covers_full_months(self) -> None:
        query = "\u751f\u62102023\u5e7411\u6708\u52302024\u5e743\u6708\u5b89\u5fbd\u7696\u5317\u4e00\u5e26\u7684\u5929\u6c14\u9884\u62a5"
        self.assertEqual(extract_date_range(query), ("2023-11-01", "2024-03-31"))
        self.assertEqual(extract_date(query), "2024-03-31")


if __name__ == "__main__":
    unittest.main()
