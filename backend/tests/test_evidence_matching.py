"""Public data fixtures. Nothing is sent to external services."""
import copy
import json

from app.services.evidence_input import catalog_for, read_and_write
from app.services.evidence_match import plans, reanalyse, concepts
from app.services.evidence_trace import index_sources, link_verbatim
from app.services.deepseek import build_prompt
from app.services.hub_feeds import NEWS, QUOTE, MACRO, FILING


def card(kind, symbol, title="", date="2026-11-12", publisher="Wire", sid=""):
    record={"date":date, "close":100}
    if kind==NEWS:
        record=dict(date=date,title=title,publisher=publisher)
    return dict(evidence_kind=kind, status="found", endpoint=symbol, provider="test",
                date=date, source_url="https://example.org/"+(sid or title or symbol),
                canonical_fact_text=title or symbol+" closing price series", records=[record])


def scenario():
    nodes=[("S1","\u9ad8\u9891\u6570\u636e\u89c2\u5bdf","macro"),("S2","\u5de5\u4e1a","review"),("S3","\u5730\u4ea7","review"),
           ("S4","\u5185\u9700","review"),("S5","\u5916\u9700","review"),("S6","\u4ef7\u683c","price"),("S7","\u98ce\u9669\u63d0\u793a","risk")]
    template={"nodes":[dict(id=k,label=l,evidence_role=r) for k,l,r in nodes]}
    materials={k:dict(label=l,evidence_bindings=[card(QUOTE,"NVDA")]) for k,l,_ in nodes}
    materials["S1"]["evidence_bindings"]=[card(MACRO,"DGS10"),card(FILING,"NVDA")]
    materials["S7"]["evidence_bindings"]=[
        card(NEWS,"topic","Nvidia chip export controls tighten after congressional hearing"),
        card(NEWS,"other","Nvidia chip export controls tighten after congressional hearing"),
        card(NEWS,"second","Nvidia chip export controls tighten after congressional hearing","2026-11-13","Press"),
        card(NEWS,"factory","Nvidia chip manufacturing capacity expansion"),
        card(NEWS,"property","Brent crude rebounds after OPEC meeting"),
        card(NEWS,"build","Nvidia data center infrastructure plans"),
        card(NEWS,"domestic","US consumer demand for Nvidia chips increases"),
        card(NEWS,"unrelated","Garden party this afternoon")]
    return dict(query="NVDA stock performance, policy and risk",materials=materials,template=template,
                query_context=dict(stocks=["NVDA"]),evidence_steps=[dict(state_id=k) for k,_,_ in nodes])


def test_priorities_and_archive_are_different():
    a=scenario()
    reanalyse(a)
    def links(mid,tier=None):
        return [x["id"] for x in a["materials"][mid]["evidence_plan"]["links"] if not tier or x["tier"]==tier]
    assert "E1" in links("S1","core")
    assert "E7" in links("S2","core")
    assert "E3" not in links("S3") and "E8" not in links("S3")
    assert "E9" in links("S3","support") and not links("S3","core")
    assert a["materials"]["S3"]["evidence_plan"]["needs_direct"]
    assert "E10" in links("S4","core")
    assert "E4" in links("S5","core") and "E4" in links("S7")
    assert "E3" in links("S6","core")
    catalog,refs=catalog_for(a["materials"])
    assert len(catalog)==11 and all("E11" not in ids for ids in refs.values())
    assert catalog[4]["duplicate_of"]=="E4" and catalog[5]["story_group"]=="E4"
    assert not any({"E5","E6"} & set(v) for v in refs.values())
    assert refs["S5"]==links("S5")
    assert "property" not in concepts("Brent oil") and "production" not in concepts("satisfactory")


def test_history_only_recomputes_assignment():
    a=scenario()
    a["report_sections"]=[dict(node_id="S3",content="Historical wording.")]
    a["evidence_steps"][2].update(next_state_id="S4",selected_condition="Continue")
    reanalyse(a)
    assert a["report_sections"]==[dict(node_id="S3",content="Historical wording.")]
    assert a["materials"]["S3"]["evidence_plan"]["historical"]
    assert a["evidence_steps"][2]["next_state_id"]=="S4"
    before=copy.deepcopy(a)
    reanalyse(a)
    assert before==a


def test_cross_section_facts_and_batched_priority_refs(monkeypatch):
    a=scenario()
    mats=a["materials"]
    for c in mats["S7"]["evidence_bindings"]:
        c["records"][0]["snippet"]="z"*2100
    index_sources(mats,a["evidence_steps"])
    plans(mats,a["template"],a["evidence_steps"],a["query_context"],a["query"])
    sections=[dict(node_id="S5",label="\u5916\u9700",order=1,content=mats["S7"]["evidence_bindings"][0]["canonical_fact_text"])]
    link_verbatim(sections,mats)
    assert sections[0]["citations"][0]["evidence_ids"]==["E4"]
    prompt=json.loads(build_prompt("NVDA","2026-12-11",sections,mats))
    expected=prompt["sections"][0]["evidence_tiers"]
    assert "E4" in expected["core"] and "E5" not in expected["core"]
    monkeypatch.setenv("SUBDFA_PROMPT_BYTES","13000")
    seen=[]
    def send(system,body,temp):
        msg=json.loads(body)
        assert len(body.encode())<=13000
        if system=="final":
            assert msg["sections"][0]["evidence_tiers"]==expected
            return "report"
        assert msg["focus"][0]["evidence_tiers"]==expected
        seen.extend(item["evidence_id"] for item in msg["evidence"])
        return "notes"
    report,stats=read_and_write(prompt,"final",send,0.2)
    assert report=="report" and stats["reading_batches"]>1 and len(set(seen))==11


def test_direction_change_and_same_day_numeric_conflict_never_merged():
    a=scenario()
    a["materials"]["S7"]["evidence_bindings"]=[
        card(NEWS,"one","Nvidia board confirms CEO removed after hearing"),
        card(NEWS,"two","Nvidia board confirms CEO reinstated after hearing"),
        card(NEWS,"three","Nvidia board confirms CEO bonus 45 million after hearing"),
        card(NEWS,"four","Nvidia board confirms CEO bonus 50 million after hearing")]
    reanalyse(a)
    assert len({b["story_group"] for b in a["materials"]["S7"]["evidence_bindings"]})==4


def test_decision_input_survives_priority_matching():
    a=scenario()
    mats=a["materials"]
    index_sources(mats,a["evidence_steps"])
    a["evidence_steps"][2]["decision"]={"edge_id":"d","checks":[{"status":"true","edge_id":"d","evidence_ids":["E3"]}]}
    plans(mats,a["template"],a["evidence_steps"],a["query_context"],a["query"])
    links=mats["S3"]["evidence_plan"]["links"]
    assert {"id":"E3","reason":"guard","tier":"core"} in links
