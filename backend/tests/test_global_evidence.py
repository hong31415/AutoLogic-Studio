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
    query = ("2026-11-13 至 2026-12-13 英伟达（NVDA）股票分析报告，重点分析股价走势、成交量变化、"
             "公司重大新闻、黄仁勋相关动态、人工智能产业发展、美国政策及宏观经济环境，综合评估未来市场风险。")
    a = analyze(query)
    assert a["runtime"]["domain_key"]=="general"
    assert a["ranked"] and a["matched"] and a["raw_subtree"]["query_processing_metadata"]
    nodes = {n["id"]:n for n in a["template"]["nodes"]}
    assert [nodes[i]["label"] for i in a["execution_order"]]==["背景回顾","关键事实","指标分析","结论判断","风险提示"]
    assert a["subdfa"]["edge_ids"] and all(e["label"]!="NEXT" for e in a["template"]["edges"])
    assert set(a["subdfa"]["edge_ids"]) <= {e["id"] for e in a["template"]["edges"]}
    actual = {}
    for i in a["execution_order"]:
        m = a["materials"][i]
        assert m["writing_focus"]
        assert all(b["node_id"]==i for b in m["evidence_bindings"])
        actual[nodes[i]["label"]] = {b["evidence_kind"] for b in m["evidence_bindings"]}
    assert actual["指标分析"]=={QUOTE} and actual["背景回顾"]=={MACRO}
    assert actual["关键事实"]=={NEWS,FILING} and actual["结论判断"]=={QUOTE,NEWS,MACRO,FILING}
    assert any(g["code"]=="news_topics" for g in a["evidence_summary"]["gaps"])
    strict = build_analysis(query,.99,dict(fallback_top_k=1,data_source="demo",remote_embedding=False))
    assert len(strict["matched"])==1 and len(strict["execution_order"])==1
    assert {c["evidence_kind"] for c in cards(strict)}=={QUOTE,NEWS,MACRO,FILING}
    override = analyze(query,domain="etf")
    assert override["runtime"]["domain_key"]=="etf" and override["ranked"]


def test_weekly_routes_and_numeric_replay():
    a=analyze("2025-03-02 东吴有色金属周报")
    assert a["execution_order"]==["S2","S3","S4","S5"]
    assert [s["label"] for s in a["report_sections"]]==["行业观点","行情回顾","行业跟踪","风险提示"]
    assert a["matched"] and a["ranked"]
    assert a["constraints"]["start_date"]=="2025-02-23"
    copper=next(c for c in cards(a) if c["connector_id"]=="shfe" and c["instrument"]=="CU0")
    m=copper["key_metrics"]
    assert (m["latest_inventory"],m["inventory_change"],m["inventory_wow_pct"])==(157557,3472,2.25)
    assert "157557" in a["report_sections"][2]["content"]
    assert not grounded_numbers("铜仓单 157558 吨",[copper])
    assert grounded_numbers("库存 +2.25%",[copper])
    b=analyze("2025-04-13 东吴有色金属周报")
    assert b["execution_order"]==["S2","S3","S4","macro","S5"]
    assert next(s for s in b["evidence_steps"] if s["state_id"]=="S4")["reason"]=="DGS10 +47 bp"
    hub_store.save_trace("test-run",b,b["report_sections"],100)
    trace=hub_store.trace("test-run")
    assert trace["realized_path"]==b["execution_order"]
    assert next(s for s in trace["steps"] if s["state_id"]=="S4")["next_state_id"]=="macro"


def test_english_and_time_filter():
    result=analyze("Write a weekly gold and copper market report ending 2025-03-02")
    assert {c["instrument"] for c in cards(result)} >= {"HG=F","GC=F"}
    result=analyze("2024-10-01 NVIDIA 美股周报")
    assert cards(result)
    for c in cards(result):
        assert day(c["published_at"])<="2024-10-01"
        assert all(r["date"]<="2024-10-01" for r in c["records"]+c["context_records"])
        assert all(r["weight"]<1 and r["date"]<result["constraints"]["start_date"] for r in c["context_records"])
    future = [{"date":"2024-09-30","published":"2024-10-02","title":"a","url":"https://example.org"},
              {"title":"no date","url":"https://example.org"}]
    assert not hub_retrieval.window(future,NEWS,"2024-09-01","2024-10-01")


def test_historical_holdings_cannot_be_backfilled():
    a=analyze("2025-02-01 至 2025-02-28，哪些 ETF 持有英伟达")
    assert a["report_status"]=="blocked" and not cards(a)
    b=analyze("2026-11-13 至 2026-12-13，SPY、XLK、QQQ 是否持有英伟达？黄仁勋免职、复职？")
    holdings=[c for c in cards(b) if c["connector_id"]=="holdings"]
    assert {c["endpoint"] for c in holdings}=={"SPY","QQQ","XLK"}
    assert all(c["key_metrics"]["ticker"]=="NVDA" for c in holdings)
    assert any(g["code"]=="unconfirmed_event" for g in b["evidence_summary"]["gaps"])
    assert all(c["origin"]=="seed" for c in cards(b))


def test_macro_release_dates_and_units():
    a=analyze("美国2025年2月大农小农与CPI")
    seen={c["endpoint"]:c for c in cards(a)}
    assert seen["NFP"]["date"]=="2025-02-07" and seen["NFP"]["key_metrics"]["latest_value"]==143
    assert seen["ADP"]["date"]=="2025-02-05" and seen["ADP"]["key_metrics"]["latest_value"]==183
    assert seen["CPI"]["key_metrics"]["period"]=="2025-01" and seen["CPI"]["date"]=="2025-02-12"
    assert "FOMC" not in seen
    assert not cards(analyze("2025-02-01 至 2025-02-04 美国大非农"))


def test_conditions_without_matching_evidence_stop():
    dfa={"name":"有色","nodes":[{"id":"s","label":"入口","level":0,"type":"root"},
        {"id":"a","label":"板块行情","level":1},{"id":"b","label":"风险提示","level":2}],
        "edges":[{"source":"s","target":"a","predicate":"TRUE"},
                 {"source":"a","target":"b","condition_label":"板块周涨幅 > 15%"}]}
    a=analyze("2025-03-02 东吴有色金属周报",custom_dfa=dfa,dfa_source="user")
    assert a["run_status"]=="STOPPED_UNSUPPORTED_CONDITION"
    assert a["execution_order"]==["a"]
    assert a["evidence_summary"]["gaps"][-1]["code"]=="unsupported_transition"


def test_numeric_guard_can_follow_a_longer_alternative_path():
    nodes = [dict(id=i,label=label,level=level,type="root" if not level else "leaf")
             for i,label,level in [("s","入口",0),("a","行情回顾",1),("b","上涨情景",2),
                                    ("c","下行情景",2),("d","新闻",3),("e","风险提示",4)]]
    edges = [dict(source=i,target=j,condition_label=condition,predicate=condition)
             for i,j,condition in [("s","a","TRUE"),("a","b","涨跌幅 > 0%"),("a","c","涨跌幅 <= 0%"),
                                   ("c","d","TRUE"),("d","e","TRUE")]]
    a = build_analysis("2026-11-13 至 2026-12-13 NVDA 行情回顾 上涨情景",.7,
                       dict(data_source="demo",remote_embedding=False,dfa_source="user",
                            custom_dfa=dict(name="情景测试",nodes=nodes,edges=edges)))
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
        a=analyze("2025-02-01 至 "+today+" NVDA",data_source="global")
        assert time.monotonic()-start<.85
        assert any(c["origin"]=="seed" and c["evidence_type"]==QUOTE for c in cards(a))


def test_disabled_feeds_skip_snapshots_and_secrets():
    a=analyze("2026-11-13 至 2026-12-13 持有NVDA的ETF",disabled_connectors=["holdings"])
    assert a["report_status"]=="blocked" and not cards(a)
    ctx=resolve("美国政党、特朗普、战争和霍尔木兹海峡 private-555","auto","macro","","2025-06-30","zh")
    assert "private-555" not in json.dumps(ctx)
    assert set(ctx["quotes"]) >= {"CL=F","BZ=F"}
    assert any("Trump" in topic for topic in ctx["topics"])


def test_new_york_daylight_saving_and_headline_comparison():
    from app.services.hub_feeds import yahoo_rows
    chart = {"meta":{"exchangeTimezoneName":"America/New_York","gmtoffset":-18000},"timestamp":[1748836800],
             "indicators":{"quote":[{"close":[62.52]}]}}
    assert yahoo_rows(json.dumps({"chart":{"result":[chart]}}))[0]["date"]=="2025-06-02"
    result=analyze("2025-06-01 至 2025-06-30，WTI、战争与霍尔木兹海峡新闻")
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
