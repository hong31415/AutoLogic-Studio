"""Replay public examples in temporary storage. Never contact model or production DB."""
import base64
import json
from collections import Counter
from shutil import copyfile

import pytest

from app.services import hub_store, pipeline, template_dfa_builder as builder, writing_library as lib
from app.services.deepseek import build_prompt


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    for key in ("macro","general"):
        src=pipeline.domain_runtime_dir(key)
        dest=tmp_path/key
        dest.mkdir()
        for file in ("global_template.json","state_index.json","run_manifest.json","induction_summary.json"):
            if (src/file).is_file():
                copyfile(src/file,dest/file)
    monkeypatch.setattr(hub_store,"DB",tmp_path/"demo.db")
    monkeypatch.setattr(pipeline,"RUNTIME_ROOT",tmp_path)
    monkeypatch.setattr(builder,"UPLOAD_ROOT",tmp_path)
    monkeypatch.setattr(builder,"save_template_dfa",lambda **kw:None)


def analyze(name, query="", tau=.2, **kw):
    graph=lib.lookup("library:"+name)
    return pipeline.build_analysis(query or graph["example"],tau,dict(
        dfa_source="library",library_id=graph["id"],data_source="demo",
        use_ai=False,remote_embedding=False,**kw))


def test_observed_transitions():
    docs=0
    for g in lib.library()["graphs"]:
        if not g["samples"]:
            assert not any(e["support_documents"] for e in g["edges"])
            continue
        docs+=len(g["samples"])
        ids={n["label"]:n["id"] for n in g["nodes"]}
        counts=Counter()
        for sample in g["samples"]:
            assert sample["url"].startswith("https://")
            assert len(sample["anchors"])==len(sample["path"])
            path=["S0",*(ids[label] for label in sample["path"])]
            counts.update(sorted(set(zip(path,path[1:]))))
        assert counts=={(e["source"],e["target"]):e["support_documents"] for e in g["edges"]}
    assert docs==24


@pytest.mark.parametrize("key",["medical","legal","equity","weather","ecb","powell","nvidia","transmission","nvda"])
def test_example(key):
    a=analyze(key)
    assert a["report_status"] in ("ready","partial")
    assert a["runtime"]["library"]["id"]=="library:"+key
    assert len(a["report_sections"])>=4
    assert all(s["evidence_verified"] for s in a["report_sections"])
    timing=a["timing"]
    assert list(timing["stages_ms"])==["query","template","matching","evidence","draft"]
    assert timing["total_ms"]==round(sum(timing["stages_ms"].values()),3)
    if key in ("medical","legal","weather"):
        assert "query_context" not in a
        prompt=build_prompt(a["query"],a["date"],a["report_sections"],a["materials"])
        assert "financial research" not in prompt
        assert "SEC_FILING" not in prompt


def test_switch_dates_and_branch():
    a=analyze("nvda",language="en")
    assert a["execution_order"]==["S1","S2","S4","S5","S6","S7"]
    assert a["evidence_steps"][1]["decision"]["edge_id"]=="NV12"
    assert "-27 basis points" in a["report_sections"][2]["content"]
    assert "-15.53" in a["report_sections"][0]["content"]
    b=analyze("nvda",a["query"].replace("2026-11-13","2026-11-20").replace("2026-12-11","2026-11-23"))
    assert b["execution_order"][1]=="S3"
    assert b["evidence_steps"][1]["decision"]["edge_id"]=="NV13"
    assert b["evidence_steps"][1]["decision"]["checks"][0]["value"]==31.48


def test_nvda_replay_is_local_even_with_an_active_supplement(monkeypatch):
    def no_external(*args, **kwargs):
        pytest.fail("Offline replay attempted to fetch a supplement")
    monkeypatch.setattr(pipeline, "supplement_evidence", no_external)
    a = analyze("nvda", external_evidence={"url": "https://example.invalid/supplement"})
    assert a["query_context"]["offline"]
    assert a["execution_order"] == ["S1","S2","S4","S5","S6","S7"]


def test_explicit_macro_does_not_lose_the_stock():
    a=pipeline.build_analysis("2026-11-13 \u81f3 2026-12-11 \u82f1\u4f1f\u8fbe NVDA \u80a1\u4ef7\u548c\u7f8e\u56fd CPI",.2,
        {"domain":"macro","data_source":"demo","remote_embedding":False})
    assert a["runtime"]["domain_key"]=="macro"
    assert "NVDA" in a["query_context"]["quotes"]
    assert a["runtime"]["dfa_source"]=="system"


@pytest.mark.parametrize("case",["18-956","21-869","17-571","18-1150"])
def test_case_branches(case):
    a=analyze("legal","\u7f8e\u56fd\u6700\u9ad8\u6cd5\u9662 "+case+" \u7248\u6743\u6848")
    assert a["report_status"]=="ready"
    sample=next(s for s in lib.lookup("library:legal")["samples"] if s["url"].endswith(case))
    assert [s["label"] for s in a["report_sections"]]==sample["path"]
    for m in a["materials"].values():
        assert m["evidence_bindings"][0]["source_url"]==sample["url"]


@pytest.mark.parametrize("kind,query",[("medical","\u9ad8\u8840\u538b\u62a5\u544a\u622a\u81f3 2024-05-01"),("medical","\u80bf\u7624\u7efc\u8ff0"),
    ("legal","\u5206\u6790\u4e2d\u56fd\u8457\u4f5c\u6743\u6cd5\u4e0b\u7684\u5408\u540c\u4e89\u8bae"),("weather","2024-01-01 \u81f3 2024-02-01 \u5e7f\u5dde\u6c14\u6e29")])
def test_missing_material_blocks(kind,query):
    a=analyze(kind,query)
    assert a["report_status"]=="blocked"
    assert a["evidence_summary"]["found_bindings"]==0


def test_no_guess_when_strict():
    a=analyze("medical","\u5206\u6790\u9ad8\u8840\u538b",tau=.85,fallback_top_k=0)
    assert a["routing"]["stop"]["code"]=="no_match"
    with pytest.raises(ValueError):
        pipeline.build_analysis("test",.2,{"dfa_source":"library","library_id":"missing"})


def test_upload_authorship_and_timings(tmp_path,monkeypatch):
    monkeypatch.setattr(builder,"_JOBS",{"test":{"status":"queued"}})
    encoded=base64.b64encode("# \u75c7\u72b6\n\u82e5\u5e72\u75c7\u72b6\u5728\u4e0d\u540c\u9636\u6bb5\u53ef\u80fd\u51fa\u73b0。\n# \u6cbb\u7597\n\u4e00\u822c\u7ba1\u7406\u539f\u5219\u7531\u533b\u62a4\u4eba\u5458\u89e3\u91ca。\n# \u9884\u9632\n\u4ecb\u7ecd\u4e2a\u4eba\u53ef\u4ee5\u91c7\u53d6\u7684\u65e5\u5e38\u884c\u52a8。".encode()).decode()
    payload={"subject_kind":"author","subject_name":"\u6d4b\u8bd5\u4f5c\u8005","domain":"medical",
             "files":[dict(name=f"sample{i}.md",content_base64=encoded) for i in range(2)]}
    builder._run_build("test",payload)
    record=json.loads((tmp_path/"test"/"dfa_record.json").read_text(encoding="utf8"))
    g=record["graph"]
    assert g["subjectKind"]=="author" and g["subjectName"]=="\u6d4b\u8bd5\u4f5c\u8005"
    assert len(g["documentPaths"])==2 and g["libraryOrigin"]=="library:medical"
    assert set(builder._JOBS["test"]["timing"]["stages_ms"])=={"parse","induction","save"}
    assert all(e["support_documents"]<=2 for e in g["edges"])


@pytest.mark.parametrize("language", ["zh","en"])
def test_nvda_linked_sources(language):
    a=analyze("nvda",language=language)
    sections={s["node_id"]:s for s in a["report_sections"]}
    catalog={b["catalog_id"]:b["endpoint"] for m in a["materials"].values() for b in m["evidence_bindings"]}
    def sources(id):
        return [[catalog[k] for k in citation["evidence_ids"]] for citation in sections[id]["citations"]]
    assert sources("S1")==[["NVDA"],["^IXIC"],["NVDA","^IXIC"]]
    assert sources("S4")==[["DGS10"]] and sources("S5")==[["CL=F"]]
    assert sources("S7")==[["DGS10","CL=F"]]
    assert all(c["quote"] in section["content"] for section in sections.values() for c in section["citations"])
    branch=a["evidence_steps"][1]["decision"]["checks"][0]
    assert [catalog[k] for k in branch["evidence_ids"]]==["NVDA"]
