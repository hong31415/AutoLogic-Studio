import json
import time
from unittest.mock import patch

import pytest

from app.services import hub_store, hub_retrieval
from app.services.deepseek import grounded_numbers
from app.services.hub_feeds import MACRO, NEWS, QUOTE, FILING, day, registry
from app.services.hub_context import resolve
from app.services.pipeline import build_analysis


@pytest.fixture(autouse=True)
def private_cache(monkeypatch,tmp_path):
    monkeypatch.setattr(hub_store,"DB",tmp_path/"test.db")
    monkeypatch.setenv("SUBDFA_DISABLED_CONNECTORS","tavily,fred")
    monkeypatch.setenv("SUBDFA_EVIDENCE_OFFLINE","0")


def analyze(q,**payload):
    return build_analysis(q,payload={"data_source":"demo","remote_embedding":False,"use_ai":False,**payload})


def cards(result):
    return [b for m in result["materials"].values() for b in m["evidence_bindings"]]


def test_equity_uses_original_template_selection_and_state_level_bindings():
    query = ("2026-11-13 \u81f3 2026-12-13 \u82f1\u4f1f\u8fbe（NVDA）\u80a1\u7968\u5206\u6790\u62a5\u544a，\u91cd\u70b9\u5206\u6790\u80a1\u4ef7\u8d70\u52bf、\u6210\u4ea4\u91cf\u53d8\u5316、"
             "\u516c\u53f8\u91cd\u5927\u65b0\u95fb、\u9ec4\u4ec1\u52cb\u76f8\u5173\u52a8\u6001、\u4eba\u5de5\u667a\u80fd\u4ea7\u4e1a\u53d1\u5c55、\u7f8e\u56fd\u653f\u7b56\u53ca\u5b8f\u89c2\u7ecf\u6d4e\u73af\u5883，\u7efc\u5408\u8bc4\u4f30\u672a\u6765\u5e02\u573a\u98ce\u9669。")
    a = analyze(query)
    assert a["runtime"]["domain_key"]=="general"
    assert a["ranked"] and a["matched"] and a["raw_subtree"]["query_processing_metadata"]
    nodes = {n["id"]:n for n in a["template"]["nodes"]}
    assert [nodes[i]["label"] for i in a["execution_order"]]==["\u80cc\u666f\u56de\u987e","\u5173\u952e\u4e8b\u5b9e","\u6307\u6807\u5206\u6790","\u7ed3\u8bba\u5224\u65ad","\u98ce\u9669\u63d0\u793a"]
    assert a["subdfa"]["edge_ids"] and all(e["label"]!="NEXT" for e in a["template"]["edges"])
    assert set(a["subdfa"]["edge_ids"]) <= {e["id"] for e in a["template"]["edges"]}
    actual = {}
    for i in a["execution_order"]:
        m = a["materials"][i]
        assert m["writing_focus"]
        assert all(b["node_id"]==i for b in m["evidence_bindings"])
        actual[nodes[i]["label"]] = {b["evidence_kind"] for b in m["evidence_bindings"]}
    assert actual["\u6307\u6807\u5206\u6790"]=={QUOTE} and actual["\u80cc\u666f\u56de\u987e"]=={MACRO}
    assert actual["\u5173\u952e\u4e8b\u5b9e"]=={NEWS,FILING} and actual["\u7ed3\u8bba\u5224\u65ad"]=={QUOTE,NEWS,MACRO,FILING}
    assert any(g["code"]=="news_topics" for g in a["evidence_summary"]["gaps"])
    strict = build_analysis(query,.99,dict(fallback_top_k=1,data_source="demo",remote_embedding=False))
    assert len(strict["matched"])==1 and len(strict["execution_order"])==1
    assert {c["evidence_kind"] for c in cards(strict)}=={QUOTE,NEWS,MACRO,FILING}
    override = analyze(query,domain="etf")
    assert override["runtime"]["domain_key"]=="etf" and override["ranked"]


def test_weekly_routes_and_numeric_replay():
    a=analyze("2025-03-02 \u4e1c\u5434\u6709\u8272\u91d1\u5c5e\u5468\u62a5")
    assert a["execution_order"]==["S2","S3","S4","S5"]
    assert [s["label"] for s in a["report_sections"]]==["\u884c\u4e1a\u89c2\u70b9","\u884c\u60c5\u56de\u987e","\u884c\u4e1a\u8ddf\u8e2a","\u98ce\u9669\u63d0\u793a"]
    assert a["matched"] and a["ranked"]
    assert a["constraints"]["start_date"]=="2025-02-23"
    copper=next(c for c in cards(a) if c["connector_id"]=="shfe" and c["instrument"]=="CU0")
    m=copper["key_metrics"]
    assert (m["latest_inventory"],m["inventory_change"],m["inventory_wow_pct"])==(157557,3472,2.25)
    assert "157557" in a["report_sections"][2]["content"]
    assert not grounded_numbers("\u94dc\u4ed3\u5355 157558 \u5428",[copper])
    assert grounded_numbers("\u5e93\u5b58 +2.25%",[copper])
    b=analyze("2025-04-13 \u4e1c\u5434\u6709\u8272\u91d1\u5c5e\u5468\u62a5")
    assert b["execution_order"]==["S2","S3","S4","macro","S5"]
    assert next(s for s in b["evidence_steps"] if s["state_id"]=="S4")["reason"]=="DGS10 +47 bp"
    hub_store.save_trace("test-run",b,b["report_sections"],100)
    trace=hub_store.trace("test-run")
    assert trace["realized_path"]==b["execution_order"]
    assert next(s for s in trace["steps"] if s["state_id"]=="S4")["next_state_id"]=="macro"


def test_english_and_time_filter():
    result=analyze("Write a weekly gold and copper market report ending 2025-03-02")
    assert {c["instrument"] for c in cards(result)} >= {"HG=F","GC=F"}
    result=analyze("2024-10-01 NVIDIA \u7f8e\u80a1\u5468\u62a5")
    assert cards(result)
    for c in cards(result):
        assert day(c["published_at"])<="2024-10-01"
        assert all(r["date"]<="2024-10-01" for r in c["records"]+c["context_records"])
        assert all(r["weight"]<1 and r["date"]<result["constraints"]["start_date"] for r in c["context_records"])
    future = [{"date":"2024-09-30","published":"2024-10-02","title":"a","url":"https://example.org"},
              {"title":"no date","url":"https://example.org"}]
    assert not hub_retrieval.window(future,NEWS,"2024-09-01","2024-10-01")


def test_historical_holdings_cannot_be_backfilled():
    a=analyze("2025-02-01 \u81f3 2025-02-28，\u54ea\u4e9b ETF \u6301\u6709\u82f1\u4f1f\u8fbe")
    assert a["report_status"]=="blocked" and not cards(a)
    b=analyze("2026-11-13 \u81f3 2026-12-13，SPY、XLK、QQQ \u662f\u5426\u6301\u6709\u82f1\u4f1f\u8fbe？\u9ec4\u4ec1\u52cb\u514d\u804c、\u590d\u804c？")
    holdings=[c for c in cards(b) if c["connector_id"]=="holdings"]
    assert {c["endpoint"] for c in holdings}=={"SPY","QQQ","XLK"}
    assert all(c["key_metrics"]["ticker"]=="NVDA" for c in holdings)
    assert any(g["code"]=="unconfirmed_event" for g in b["evidence_summary"]["gaps"])
    assert all(c["origin"]=="seed" for c in cards(b))


def test_macro_release_dates_and_units():
    a=analyze("\u7f8e\u56fd2025\u5e742\u6708\u5927\u519c\u5c0f\u519c\u4e0eCPI")
    seen={c["endpoint"]:c for c in cards(a)}
    assert seen["NFP"]["date"]=="2025-02-07" and seen["NFP"]["key_metrics"]["latest_value"]==143
    assert seen["ADP"]["date"]=="2025-02-05" and seen["ADP"]["key_metrics"]["latest_value"]==183
    assert seen["CPI"]["key_metrics"]["period"]=="2025-01" and seen["CPI"]["date"]=="2025-02-12"
    assert "FOMC" not in seen
    assert not cards(analyze("2025-02-01 \u81f3 2025-02-04 \u7f8e\u56fd\u5927\u975e\u519c"))


def test_conditions_without_matching_evidence_stop():
    dfa={"name":"\u6709\u8272","nodes":[{"id":"s","label":"\u5165\u53e3","level":0,"type":"root"},
        {"id":"a","label":"\u677f\u5757\u884c\u60c5","level":1},{"id":"b","label":"\u98ce\u9669\u63d0\u793a","level":2}],
        "edges":[{"source":"s","target":"a","predicate":"TRUE"},
                 {"source":"a","target":"b","condition_label":"\u677f\u5757\u5468\u6da8\u5e45 > 15%"}]}
    a=analyze("2025-03-02 \u4e1c\u5434\u6709\u8272\u91d1\u5c5e\u5468\u62a5",custom_dfa=dfa,dfa_source="user")
    assert a["run_status"]=="STOPPED_UNSUPPORTED_CONDITION"
    assert a["execution_order"]==["a"]
    assert a["evidence_summary"]["gaps"][-1]["code"]=="unsupported_transition"


def test_numeric_guard_can_follow_a_longer_alternative_path():
    nodes = [dict(id=i,label=label,level=level,type="root" if not level else "leaf")
             for i,label,level in [("s","\u5165\u53e3",0),("a","\u884c\u60c5\u56de\u987e",1),("b","\u4e0a\u6da8\u60c5\u666f",2),
                                    ("c","\u4e0b\u884c\u60c5\u666f",2),("d","\u65b0\u95fb",3),("e","\u98ce\u9669\u63d0\u793a",4)]]
    edges = [dict(source=i,target=j,condition_label=condition,predicate=condition)
             for i,j,condition in [("s","a","TRUE"),("a","b","\u6da8\u8dcc\u5e45 > 0%"),("a","c","\u6da8\u8dcc\u5e45 <= 0%"),
                                   ("c","d","TRUE"),("d","e","TRUE")]]
    a = build_analysis("2026-11-13 \u81f3 2026-12-13 NVDA \u884c\u60c5\u56de\u987e \u4e0a\u6da8\u60c5\u666f",.7,
                       dict(data_source="demo",remote_embedding=False,dfa_source="user",
                            custom_dfa=dict(name="\u60c5\u666f\u6d4b\u8bd5",nodes=nodes,edges=edges)))
    assert a["runtime"]["dfa_source"]=="user"
    assert a["execution_order"]==["a","c","d","e"]
    assert a["materials"]["d"]["evidence_bindings"][0]["evidence_kind"]==NEWS


def test_slow_adapter_falls_back_within_budget(monkeypatch):
    from datetime import date
    monkeypatch.setattr(hub_retrieval,"TIMEOUT",.15)
    def slow(*args):
        time.sleep(.9)
        return []
    today = date.today().isoformat()
    with patch.object(registry.items["yahoo"],"fetch",side_effect=slow):
        start=time.monotonic()
        a=analyze("2025-02-01 \u81f3 "+today+" NVDA",data_source="global")
        assert time.monotonic()-start<.85
        assert any(c["origin"]=="seed" and c["evidence_type"]==QUOTE for c in cards(a))


def test_disabled_feeds_skip_snapshots_and_secrets():
    a=analyze("2026-11-13 \u81f3 2026-12-13 \u6301\u6709NVDA\u7684ETF",disabled_connectors=["holdings"])
    assert a["report_status"]=="blocked" and not cards(a)
    ctx=resolve("\u7f8e\u56fd\u653f\u515a、\u7279\u6717\u666e、\u6218\u4e89\u548c\u970d\u5c14\u6728\u5179\u6d77\u5ce1 private-555","auto","macro","","2025-06-30","zh")
    assert "private-555" not in json.dumps(ctx)
    assert set(ctx["quotes"]) >= {"CL=F","BZ=F"}
    assert any("Trump" in topic for topic in ctx["topics"])


def test_new_york_daylight_saving_and_headline_comparison():
    from app.services.hub_feeds import yahoo_rows
    chart = {"meta":{"exchangeTimezoneName":"America/New_York","gmtoffset":-18000},"timestamp":[1748836800],
             "indicators":{"quote":[{"close":[62.52]}]}}
    assert yahoo_rows(json.dumps({"chart":{"result":[chart]}}))[0]["date"]=="2025-06-02"
    result=analyze("2025-06-01 \u81f3 2025-06-30，WTI、\u6218\u4e89\u4e0e\u970d\u5c14\u6728\u5179\u6d77\u5ce1\u65b0\u95fb")
    crude=next(c for c in cards(result) if c["endpoint"]=="CL=F")
    assert crude["start_date"]=="2025-06-02"
    assert crude["key_metrics"]["pct_change"]==4.14
    aligned=[c for c in cards(result) if "same_date_change_pct" in c["key_metrics"]]
    assert aligned and all(c["key_metrics"]["previous_close_date"]<c["date"] for c in aligned)


def test_optional_keys_are_masked_and_clearable(monkeypatch):
    import secrets
    from app.services.api_settings import normalize_api_settings_payload,public_api_settings
    from app.config import Settings
    config=Settings()
    for k in ("fred","tavily"):
        key=k.upper()+"_API_KEY"
        secret = secrets.token_hex(16)
        monkeypatch.setenv(key,secret)
        info=public_api_settings(config)["evidence"][k]
        assert info["configured"] and secret not in json.dumps(info)
        assert key not in normalize_api_settings_payload({"evidence":{k:{"api_key":""}}},config)
        assert normalize_api_settings_payload({"evidence":{k:{"clear_key":True}}},config)[key]==""
