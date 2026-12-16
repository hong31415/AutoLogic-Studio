from __future__ import annotations

import unittest
from datetime import date
from unittest.mock import patch

from app.services.deepseek import build_prompt
from app.services.pipeline import DOMAIN_SPECS, extract_date_range, select_domain
from app.services.weather_data import retrieve_weather_materials, select_cities, summarize_daily


class HistoricalWeatherTests(unittest.TestCase):
    def test_weather_source_does_not_add_a_domain_or_override_original_detection(self) -> None:
        query = "2023-11-01 \u81f3 2024-03-31 \u7684\u7696\u5317\u5386\u53f2\u5929\u6c14，\u5173\u6ce8\u4eb3\u5dde、\u961c\u9633"
        self.assertNotIn("weather", DOMAIN_SPECS)
        self.assertEqual(select_domain(query)[0], "general")
        self.assertEqual(select_domain(query, "agriculture")[0], "agriculture")
        self.assertEqual(extract_date_range(query), ("2023-11-01", "2024-03-31"))
        self.assertEqual(select_cities(query), ["\u4eb3\u5dde", "\u961c\u9633"])

    def test_monthly_summary_uses_available_daily_values(self) -> None:
        payload = {"daily": {
            "time": ["2023-11-01", "2023-11-02"],
            "temperature_2m_max": [20.0, 18.0],
            "temperature_2m_min": [10.0, 8.0],
            "temperature_2m_mean": [15.0, 13.0],
            "precipitation_sum": [0.0, 2.5],
            "snowfall_sum": [0.0, 0.0],
        }}
        records, days = summarize_daily(payload, date(2023, 11, 1), date(2023, 11, 2))
        self.assertEqual(days, 2)
        self.assertEqual(records[0]["mean_temperature_c"], 14.0)
        self.assertEqual(records[0]["precipitation_mm"], 2.5)
        self.assertEqual(records[0]["minimum_date"], "2023-11-02")

    def test_unrelated_region_is_not_silently_mapped_to_north_anhui(self) -> None:
        with self.assertRaisesRegex(ValueError, "\u4ec5\u8986\u76d6\u7696\u5317\u4e94\u5e02"):
            select_cities("\u4e0a\u6d77 2023 \u5e74\u5386\u53f2\u5929\u6c14")

    def test_weather_query_keeps_the_original_generation_task(self) -> None:
        prompt = build_prompt("2023\u5e74\u5929\u6c14\u9884\u62a5", "2023-11-30", [], {})
        self.assertIn("financial research report state by state", prompt)
        self.assertNotIn("historical weather review state by state", prompt)

    @patch("app.services.weather_data._fetch_city")
    def test_bindings_preserve_source_and_reanalysis_warning(self, fetch_city) -> None:
        fetch_city.return_value = {
            "city": "\u4eb3\u5dde", "latitude": 33.88, "longitude": 115.77,
            "source_url": "https://archive-api.open-meteo.com/v1/archive?test=1",
            "records": [{"month": "2023-11", "precipitation_mm": 2.5}], "days": 30,
        }
        result = retrieve_weather_materials(
            query="\u4eb3\u5dde\u5386\u53f2\u5929\u6c14", start_date="2023-11-01", query_date="2023-11-30",
            order=["S1"], frontend_node_by_id={"S1": {"label": "\u6708\u5ea6\u6c14\u6e29\u53d8\u5316", "materials": []}},
        )
        self.assertEqual(result["mode"], "historical-weather")
        self.assertEqual(result["summary"]["found"], 1)
        binding = result["bindings_by_node"]["S1"][0]
        self.assertIn("open-meteo.com", binding["source_url"])
        self.assertEqual(binding["data_type"], "gridded_reanalysis_not_station_observation")


if __name__ == "__main__":
    unittest.main()
