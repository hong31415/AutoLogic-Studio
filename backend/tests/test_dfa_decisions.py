"""Regression tests for matching failures and measured branches, using offline snapshots only."""
from shutil import copyfile

import pytest

from app.services import dfa_decisions as routing, hub_store, pipeline
from query_processing import select_execution_path


@pytest.fixture(autouse=True)
def isolated(monkeypatch,tmp_path):
    src=pipeline.domain_runtime_dir("general")
    target=tmp_path/"general"
    target.mkdir()
    for filename in ("global_template.json","state_index.json","run_manifest.json","induction_summary.json"):
        if (src/filename).is_file():
            copyfile(src/filename,target/filename)
    monkeypatch.setattr(hub_store,"DB",tmp_path/"test.db")
    monkeypatch.setattr(pipeline,"RUNTIME_ROOT",tmp_path)
    monkeypatch.setattr(pipeline,"find_dataset_dir",lambda *_:None)


def analyze(query,tau=.2,source="demo",**kwargs):
    return pipeline.build_analysis(query,tau,dict(data_source=source,remote_embedding=False,use_ai=False,**kwargs))


def dfa(tests,**params):
 nodes=[dict(id="s",type="root",label="\u5165\u53e3",level=0),dict(id="a",type="leaf",label="\u884c\u60c5\u56de\u987e",level=1)]
 edges=[dict(id="init",source="s",target="a",predicate="TRUE")]
 for i,(rule,priority) in enumerate(tests):
  target=f"t{i}"
  nodes.append(dict(id=target,type="leaf",label=f"\u60c5\u5f62{i}",level=2))
  edges.append(dict(id=f"b{i}",source="a",target=target,priority=priority,condition_label=rule,predicate="user.condition" if rule else "TRUE"))
 return dict(custom_dfa=dict(name="\u6761\u4ef6\u6d4b\u8bd5",nodes=nodes,edges=edges),dfa_source="user",**params)
nv="2026-11-13 \u81f3 2026-12-11 NVDA \u884c\u60c5\u56de\u987e"


def test_strict_mode_does_not_force_k_one():
    for source in ("demo","none"):
        a=analyze(nv,.99,source,fallback_top_k=0)
        assert not a["matched"] and a["ranked"]
        assert a["report_status"]=="blocked" and a["routing"]["stop"]["code"]=="no_match"
        assert not a["subdfa"]["node_ids"] and not a["evidence_summary"]["requested"]
    a=analyze(nv,.99,fallback_top_k=1)
    assert a["routing"]["match_mode"]=="fallback" and len(a["matched"])==1
    assert a["execution_order"]==["1.3"]


def test_out_of_domain_and_explicit_source():
    a=analyze("2024\u5e743\u6708\u7696\u5317\u5730\u533a\u5386\u53f2\u5929\u6c14\u7814\u7a76")
    assert a["routing"]["stop"]["code"]=="out_of_scope" and not a["report_sections"]
    b=analyze("2024\u5e743\u6708\u4e0a\u6d77\u5386\u53f2\u5929\u6c14",source="openmeteo")
    assert b["routing"]["stop"]["code"]=="weather_scope"
    c=analyze("\u76ae\u80a4\u75c5\u8bca\u65ad\u7efc\u8ff0",source="demo")
    assert not c["evidence_summary"]["found_bindings"]


def test_unreachable_state_does_not_create_a_report():
    options=dfa([("\u6da8\u8dcc\u5e45 > 3%",1)])
    options["custom_dfa"]["edges"].pop(0)
    a=analyze(nv,.8,**options)
    assert a["routing"]["stop"]["code"]=="unreachable"
    assert not a["report_sections"] and not a["execution_order"]


def test_active_branch_priority_and_default():
    a=analyze(nv,**dfa([("\u6da8\u8dcc\u5e45 < 0%",5),("\u6da8\u8dcc\u5e45 <= -15%",1)]))
    assert a["execution_order"]==["a","t1"]
    decision=a["evidence_steps"][1]["decision"]
    assert decision["mode"]=="overlap" and all(c["status"]=="true" for c in decision["checks"])
    assert {c["edge_id"] for c in decision["checks"]} <= set(a["raw_subdfa"]["edge_ids"])
    b=analyze(nv,**dfa([("\u6da8\u8dcc\u5e45 > 5%",1),("",2)]))
    assert b["execution_order"]==["a","t1"] and b["routing"]["issues"][0]["code"]=="default"


@pytest.mark.parametrize("rule,expected",[
    ("inventory_wow_pct > 1%","missing"),
    ("\u6c14\u6e29 > 30","unsupported"),
    ("\u6da8\u8dcc\u5e45 > -50% \u4e14\u6da8\u5e45 < -30%","unsupported"),
    ("\u5229\u7387\u53d8\u5316 > 10%","unsupported"),
    ("\u80a1\u4ef7\u4e0a\u6da8","unsupported"),
])
def test_unknown_does_not_trigger_default(rule,expected):
    a=analyze(nv,**dfa([(rule,1),("",2)]))
    assert a["report_status"]=="blocked" and a["execution_order"]==["a"]
    assert a["evidence_steps"][-1]["decision"]["mode"]==expected
    assert a["materials"]["a"]["evidence_bindings"]


def test_any_instrument_is_not_the_first_instrument():
    q=nv.replace("NVDA","NVDA \u548c AAPL")
    a=analyze(q,**dfa([("\u6da8\u8dcc\u5e45 < 0%",1)]))
    assert a["evidence_steps"][-1]["decision"]["mode"]=="ambiguous"
    b=analyze(q,**dfa([("NVDA.pct_change < 0%",1)]))
    assert b["execution_order"]==["a","t0"]


def test_cycle_is_not_a_successful_terminal():
    options=dfa([("\u6da8\u8dcc\u5e45 < 0%",1)])
    options["custom_dfa"]["edges"].append(dict(id="back",source="t0",target="a",predicate="TRUE"))
    a=analyze(nv,**options)
    assert a["report_status"]=="blocked" and a["evidence_steps"][-1]["decision"]["mode"]=="cycle"
    assert a["evidence_steps"][-1]["selected_condition"]=="STOP"


def test_tie_break_independent_of_storage_order():
    edges=[dict(id=k,source="s",target=k,priority=1,frequency=.5) for k in ("b","a")]
    for order in [edges,edges[::-1]]:
        path,ids=select_execution_path("s",["s","a","b"],["a","b"],order,
                                       [dict(node_id=k,similarity=.8) for k in "ab"])
        assert path==["s","a"] and ids==["a"]


def test_different_values_for_one_symbol_do_not_pick_a_source():
    edge=dict(id="e",target="x",condition_label="\u6da8\u8dcc\u5e45 >= 0%")
    cards=[dict(instrument="MSFT",key_metrics={"pct_change":v}) for v in (0,-3)]
    assert routing.check(edge,cards)["status"]=="conflict"
    assert routing.check(edge,cards[:1])["status"]=="true"
    assert routing.check(edge,[dict(instrument="MSFT",key_metrics={"pct_change":float("nan")})])["status"]=="missing"


def test_batch_source_also_checks_guards(monkeypatch):
    def snapshot(*args):
        return dict(instrument="NVDA",provider="\u81ea\u5b9a\u4e49\u63a5\u53e3",endpoint="test",evidence_kind="observed",
                    records=[dict(date="2026-11-13",close=100),dict(date="2026-12-11",close=90)])
    monkeypatch.setattr("app.services.external_evidence.fetch_external_snapshot",snapshot)
    a=analyze(nv,source="none",external_evidence={"url":"https://example.org"},
              **dfa([("\u6da8\u8dcc\u5e45 > 0%",1),("\u6da8\u8dcc\u5e45 <= 0%",2)]))
    assert a["execution_order"]==["a","t1"] and a["evidence_steps"][1]["decision"]["checks"][1]["value"]==-10
    b=analyze(nv,source="none",external_evidence={"url":"https://example.org"},
              **dfa([("\u6da8\u8dcc\u5e45 > 0%",1)]))
    assert b["report_status"]=="blocked" and b["evidence_steps"][-1]["decision"]["mode"]=="false"


def test_one_feed_multiple_prices_or_symbols():
    edge = dict(id="e", target="x", condition_label="\u6da8\u8dcc\u5e45 > 0%")
    rows = [dict(date="2026-11-13", symbol="NVDA", close=100),
            dict(date="2026-12-11", symbol="NVDA", close=98),
            dict(date="2026-12-11", symbol="NVDA", close=102)]
    card = dict(instrument="\u884c\u60c5", records=rows)
    assert routing.check(edge, [card])["status"] == "conflict"
    rows[-1]["symbol"] = "AAPL"
    rows.append(dict(date="2026-11-13", symbol="AAPL", close=99))
    assert routing.check(edge, [card])["status"] == "ambiguous"
    edge["condition_label"] = "NVDA.pct_change > 0%"
    assert routing.check(edge, [card])["value"] == -2
    assert routing.check(edge, [dict(card, evidence_kind="forecast")])["status"] == "missing"


def test_guard_at_entry_gets_data_without_writing_a_section(monkeypatch):
    def snapshot(*args):
        return dict(instrument="NVDA", provider="\u81ea\u5b9a\u4e49\u63a5\u53e3", endpoint="test", evidence_kind="observed",
                    records=[dict(date="2026-11-13", close=100), dict(date="2026-12-11", close=90)])
    monkeypatch.setattr("app.services.external_evidence.fetch_external_snapshot", snapshot)
    options = dfa([("\u6da8\u8dcc\u5e45 < 0%",1),("",2)])
    data = options["custom_dfa"]
    data["edges"].pop(0)
    for edge in data["edges"]:
        edge["source"] = "s"
    result = analyze("2026-11-13 \u81f3 2026-12-11 NVDA \u60c5\u5f620", source="none",
                     external_evidence={"url":"https://example.org"}, **options)
    assert result["evidence_steps"][0]["decision"]["mode"] == "measured"
    assert result["execution_order"] == ["t0"]
    assert "s" not in result["materials"]


def test_supplement_is_read_once_before_guards(monkeypatch):
    calls = []
    def snapshot(*args):
        calls.append(args)
        return dict(instrument="\u4ed3\u5355", provider="\u81ea\u5b9a\u4e49\u63a5\u53e3", endpoint="test", evidence_kind="observed",
                    records=[dict(date="2026-12-11", inventory_wow_pct=7)])
    monkeypatch.setattr("app.services.external_evidence.fetch_external_snapshot", snapshot)
    a = analyze(nv, external_evidence={"url":"https://example.org"},
                **dfa([("inventory_wow_pct > 1%",1),("",2)]))
    assert len(calls) == 1 and a["execution_order"] == ["a","t0"]
    assert a["evidence_steps"][1]["decision"]["checks"][0]["value"] == 7


def test_auto_weather_succeeds_and_fails_without_demo_replacement(monkeypatch):
    def snapshot(*args):
        return {"city":"\u4eb3\u5dde", "latitude":33.88, "longitude":115.77,
                "source_url":"https://archive-api.open-meteo.com/v1/archive?test=1",
                "records":[{"month":"2023-11", "precipitation_mm":2.5, "mean_temperature_c":10}], "days":30}
    def unavailable(*args):
        raise ValueError("offline")
    query = "2023-11-01 \u81f3 2023-11-30 \u4eb3\u5dde\u5386\u53f2\u5929\u6c14"
    monkeypatch.setattr("app.services.weather_data._fetch_city", snapshot)
    a = analyze(query, source="auto")
    assert a["runtime"]["domain_key"] == "general" and a["runtime"]["data_source"] == "openmeteo"
    assert a["report_status"] == "ready"
    monkeypatch.setattr("app.services.weather_data._fetch_city", unavailable)
    b = analyze(query, source="auto")
    assert b["report_status"] == "blocked" and b["routing"]["stop"]["action"] == "evidence"
    assert not b["evidence_summary"]["found_bindings"]


def test_disabled_source_and_unresolved_sibling_are_explained():
    a = analyze(nv, source="none")
    assert a["routing"]["stop"]["code"] == "no_evidence"
    b = analyze(nv, **dfa([("\u6da8\u8dcc\u5e45 < 0%",5),("inventory_wow_pct > 1%",1)]))
    assert b["execution_order"] == ["a","t0"]
    assert any(item["code"] == "undecided" for item in b["routing"]["issues"])
