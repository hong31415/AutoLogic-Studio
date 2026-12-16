"""Offline tests for task adaptation and state-scoped price decisions."""
from copy import deepcopy
from pathlib import Path

import pytest

from app.services import hub_store, pipeline
from app.services.hub_feeds import QUOTE
from app.services.hub_retrieval import Retrieval

QUERY = ("Analyze NVIDIA NVDA stock from November 1 to December 11, 2026. "
         "Compare with the Nasdaq Composite. Include WTI crude oil prices, US 10-year "
         "Treasury yields, corporate news, export policy and risk.")


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(hub_store, "DB", tmp_path / "evidence.db")
    monkeypatch.setenv("SUBDFA_EVIDENCE_OFFLINE", "1")
    monkeypatch.delenv("AUTOLOGIC_EQUITY_MOVE_PCT", raising=False)


def run(q=QUERY, language="en"):
    return pipeline.build_analysis(q, .2, dict(language=language, domain="macro", data_source="demo",
                                               remote_embedding=False, use_ai=False))


def decision(a):
    return next(step["decision"] for step in a["evidence_steps"] if step["state_id"] == "S5")


def test_equity_adapts_without_mutating_source(monkeypatch):
    path = Path(pipeline.domain_runtime_dir("macro")) / "global_template.json"
    original = path.read_bytes()
    a = run()
    assert a["run_status"] == "COMPLETED"
    assert "S3" not in a["raw_subdfa"]["node_ids"]
    assert "T006" in a["subdfa"]["edge_ids"]
    assert not any(n["label"] == "Real Estate" for n in a["template"]["nodes"])
    assert "Company Events and Demand" in [s["label"] for s in a["report_sections"]]
    assert decision(a)["mode"] == "measured"
    assert decision(a)["edge_id"] == "T010"
    checks = decision(a)["checks"]
    assert [c["status"] for c in checks] == ["true", "false"]
    assert all(c["value"] == -19.97 and c["subject"] == "CL=F" for c in checks)
    assert all(c["evidence_ids"] for c in checks)
    monkeypatch.setenv("AUTOLOGIC_EQUITY_MOVE_PCT", "25")
    b = run()
    assert decision(b)["edge_id"] == "T011"
    assert "S6" not in b["materials"]
    assert "S6" not in b["execution_order"]
    assert "S6" in b["raw_subdfa"]["node_ids"]
    assert [s["node_id"] for s in b["report_sections"]] == b["execution_order"]
    assert path.read_bytes() == original


@pytest.mark.parametrize("value,expected", [
    (-5, "T010"), (5, "T010"), (4.99, "T011"), (-2, "T011"), (0, "T011"),
    ("missing", None), ("conflict", None), ("wrong_window", None),
])
def test_only_the_bound_oil_measurement_changes(monkeypatch, value, expected):
    # Keep the query, threshold, equity and benchmark fixed. Intervene at the feed boundary.
    original = Retrieval.get

    def get(self, kind):
        rows = original(self, kind)
        if kind != QUOTE:
            return rows
        rows = deepcopy(rows)
        oil = next(row for row in rows if row["endpoint"] == "CL=F")
        if value == "missing":
            oil.update(records=[], key_metrics={})
        elif value == "wrong_window":
            oil["start_date"] = "2026-10-02"
        elif value == "conflict":
            other = deepcopy(oil)
            other["key_metrics"]["pct_change"] = 1.0
            rows.append(other)
        else:
            oil["key_metrics"]["pct_change"] = value
            oil["records"][-1]["close"] = oil["records"][0]["close"] * (1 + value / 100)
        return rows

    monkeypatch.setattr(Retrieval, "get", get)
    a = run()
    assert decision(a)["edge_id"] == expected
    if expected is None:
        assert a["report_status"] == "blocked"
        assert a["evidence_steps"][-1]["state_id"] == "S5"
    else:
        assert ("S6" in a["execution_order"]) == (expected == "T010")


def test_chinese_request_and_unrelated_macro_query():
    a = run("2026-11-01 \u81f3 2026-12-11 NVDA \u80a1\u4ef7 WTI \u539f\u6cb9\u548c\u7f8e\u503a\u6536\u76ca\u7387", "zh")
    assert "S3" not in a["execution_order"]
    assert decision(a)["mode"] == "measured"
    b = run("US CPI and unemployment from November 1 to December 11, 2026")
    assert "S3" in [n["id"] for n in b["template"]["nodes"]]
    assert not b.get("query_context", {}).get("equity_route")
