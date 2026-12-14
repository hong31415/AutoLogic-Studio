import json
from types import SimpleNamespace
from unittest.mock import patch

from app.services.deepseek import generate_sections, refine_sections
from app.services.evidence_input import catalog_for
from app.services.evidence_trace import index_sources, model_links, link_verbatim


def test_unique_model_spans_only_no_silent_substitution():
    s = {"content":"First. Again. Again. Last.", "citations":[
        {"quote":"First.", "evidence_ids":["E01","E2","E2","E0","E31",{},None]},
        {"quote":"Again.", "evidence_ids":["E1"]},
        {"quote":"Missing", "evidence_ids":["E2"]},
        {"quote":"Last.", "evidence_ids":["E3"]}, None, {}]}
    assert model_links(s, {"E1","E2"}) == [
        {"quote":"First.", "evidence_ids":["E1","E2"], "method":"model"}]


def test_catalog_alignment_and_verbatim():
    a = dict(status="found", endpoint="A", canonical_fact_text="Long observable from A")
    b = dict(a, endpoint="B", canonical_fact_text="Other observable from B")
    material = {"S1":{"evidence_bindings":[a,b]}, "S2":{"evidence_bindings":[b.copy()]}}
    index_sources(material, [])
    _, refs = catalog_for(dict(reversed(list(material.items()))))
    assert refs == {"S2":["E2"], "S1":["E1","E2"]}
    sections = [{"node_id":"S1","content":"Other observable from B. Further comment."}]
    link_verbatim(sections,material)
    assert sections[0]["citations"][0]["evidence_ids"] == ["E2"]


def test_model_revision_and_cross_section_refs():
    args = dict(settings=SimpleNamespace(active_generation_profile=lambda:{"provider":"mock","api_key":"mock"}),
                date="2026-12-11", query="query",
                materials={k:{"evidence_bindings":[dict(status="found", instrument=k, records=[{"close":2}])]}
                           for k in ["a","b"]})
    draft=[dict(node_id="a", order=1, label="A", content="Local",citations=[{"quote":"Local"}])]
    def respond(body, sources):
        return json.dumps({"sections":[{"node_id":"a","content":body,
            "citations":[{"quote":body, "evidence_ids":sources}]}]}), {}
    with patch("app.services.deepseek._write", side_effect=[respond("Across sections.",["E2"]),respond("New.",["E404"])]) as write:
        initial=generate_sections(**args, draft_sections=draft)
        assert initial[0]["citations"][0]["evidence_ids"]==["E2"]
        revised=refine_sections(**args, sections=initial, instruction="shorter")
        assert revised[0]["citations"]==[] and revised[0]["content"]=="New."
        assert all("evidence_ids" in str(c.args[2]["requirements"]) for c in write.call_args_list)
