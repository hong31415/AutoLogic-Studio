import json
from unittest.mock import patch

import duckdb
import pytest

from app.services.deepseek import build_prompt, review
from app.services.evidence_input import read_and_write
from app.services.external_evidence import fetch_external_snapshot
from app.services.hub_feeds import FILING, NEWS, QUOTE
from app.services.hub_retrieval import Retrieval


def test_no_rank_or_date_tail_loss_in_retrieval_and_model_input(monkeypatch):
    subject = "NVIDIA Jensen Huang"
    ctx = dict(start="2026-11-14",end="2026-12-14",offline=True,en=False,topics=[subject],
               quotes=["NVDA"],company_topics={subject:"NVDA"},filings=["NVDA"])
    stories = [dict(date="2026-12-11", publisher="Wire", title=f"Nvidia story {i}",
                    url=f"https://example.org/{i}") for i in range(98)]
    stories[50].update(date="2026-11-23",title="CEO reinstated")
    stories[78]["title"] = "Democrats and Republicans respond"
    stories.extend([dict(stories[0],url="https://other.org/0"),dict(stories[0]),
                    dict(stories[1],date="2026-12-15"),dict(stories[1],date="2026-11-12",title="CEO resigns")])
    quotes=[dict(date="2026-11-20",close=125.53,volume=12),dict(date="2026-11-23",close=165.05,volume=782593300)]
    forms=[dict(date="2026-11-23",form="8-K",ticker="NVDA",items="5.02",accession=str(i)) for i in range(11)]
    def get(conn, provider, *args):
        return {"news":stories,"yahoo":quotes,"sec":forms}.get(provider,[])
    monkeypatch.setenv("SUBDFA_DISABLED_CONNECTORS","tavily")
    with duckdb.connect(":memory:") as sql, patch("app.services.hub_store.get",side_effect=get):
        retrieval = Retrieval(ctx,None,object(),sql)
        news = retrieval.get(NEWS)
        cards = news + retrieval.get(QUOTE) + retrieval.get(FILING)
    assert len(news)==99 and len(cards)==111
    assert news[0]["key_metrics"]["same_date_change_pct"]==31.48
    assert news[0]["context_records"][0]["title"]=="CEO resigns"
    sections=[dict(label="Review",order=i,node_id=k,content="Local draft") for i,k in enumerate(["s","t"])]
    materials = {k:dict(evidence_bindings=cards) for k in ["s","t"]}
    prompt=build_prompt("review","2026-12-14",sections,materials)
    catalog=json.loads(prompt)["evidence_catalog"]
    assert len(catalog)==111
    assert "CEO reinstated" in prompt and "Democrats and Republicans" in prompt
    assert "CEO resigns" in prompt and "782593300" in prompt
    assert "2026-12-15" not in prompt


def test_baseline_and_daily_records_survive_both_summary_and_large_input(monkeypatch):
    monkeypatch.setenv("SUBDFA_PROMPT_BYTES","12000")
    rows = [dict(day=i,close=i,volume=i*888) for i in range(1000)]
    prior = [dict(day=-i,weight=.25) for i in range(1,100)]
    bindings = [dict(provider="test",status="found",records=rows,context_records=prior,
                     canonical_fact_text="summary",key_metrics={"highest":999}, api_key="secret-test")]
    mat={"x":dict(evidence_bindings=bindings)}
    prompt=build_prompt("test","2026-12-14",[dict(node_id="x",label="x",order=1,content="test")],mat)
    assert "secret-test" not in prompt
    seen,context=[],[]
    def sender(role,raw,temp):
        assert len(raw.encode())<=12000
        payload=json.loads(raw)
        if role=="final":
            assert len(payload["evidence_notes"])>1
            return "report"
        for entry in payload["evidence"]:
            seen.extend(entry.get("records",[]))
            context.extend(entry.get("pre_period_context",[]))
        return "model notes"
    text,stats=read_and_write(json.loads(prompt),"final",sender,0.2)
    assert text=="report" and stats["reading_batches"]>1
    assert seen==rows and context==prior


def test_unexpected_context_limit_retry_and_incomplete_batch_never_silently_skip():
    payload = dict(query="test",sections=[], requirements=[], evidence_catalog=[
        dict(evidence_id=f"E{i}",records=[{"text":"x"*5000}]) for i in range(6)])
    seen = []
    def sender(role,raw,temp):
        body=json.loads(raw)
        if "evidence_catalog" in body:
            raise RuntimeError("maximum context length exceeded")
        if "evidence_notes" in body:
            return "final"
        seen.extend(r["evidence_id"] for r in body["evidence"])
        return "notes"
    assert read_and_write(payload,"report",sender,.2)[0]=="final"
    assert seen==[f"E{i}" for i in range(6)]
    with pytest.raises(RuntimeError,match="\u672a\u8fd4\u56de\u672c\u6279"):
        read_and_write(payload,"report",lambda r,p,t:sender(r,p,t) and "",.2)


def test_custom_source_full_selected_fields_and_all_matching_rows():
    data = [{"n":i, "story":"\u5b57"*800, "other":"private"} for i in range(132)]
    with patch("app.services.external_evidence._fetch",return_value=(json.dumps(data).encode(),"example.org")):
        result = fetch_external_snapshot(dict(url="https://example.org",fields="n,story"),"","2026-12-14","2026-12-14")
    assert len(result["records"])==132
    assert result["records"][-1]==dict(n=131,story="\u5b57"*800)


def test_review_failure_is_advisory():
    with patch("app.services.deepseek.check_prose",side_effect=ValueError):
        assert review("text",[dict(status="found")])==[{"reason":"review_unavailable"}]
