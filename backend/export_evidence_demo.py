"""Bundle only the six public offline examples, never server profiles, paths, or private runs."""
from pathlib import Path
import json

from app.services.pipeline import build_analysis
from app.services.hub_store import encode

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"


def export():
    examples = json.loads((FRONTEND/"hub-examples.js").read_text(encoding="utf-8").split("=",1)[1].strip().rstrip(";"))
    demo = {}
    for _,_,zh,en in examples:
        for lang,q in (("zh",zh),("en",en)):
            a = build_analysis(q,payload=dict(data_source="demo",remote_embedding=False,language=lang))
            assert a.get("run_status")=="COMPLETED", (q,a["evidence_summary"].get("gaps"))
            for k in ("steps","raw_subtree","logicrag_source"):
                a.pop(k,None)
            a["runtime"] = {k:v for k,v in a["runtime"].items() if k in (
                "domain_key","language","domain","report_length","artifact_mode","dfa_source","rebuilt","fallback_top_k","evidence")}
            for s in a["evidence_steps"]:
                s.pop("evidence_cards",None)
            for m in a["materials"].values():
                m.pop("evidence_bindings",None)
                m.pop("retrieved_facts",None)
                for b in m["ifind_bindings"]:
                    assert b["origin"]=="seed"
                    b.pop("raw_text",None)
                    b["records"] = b["records"][-1:]
                    b["context_records"] = b["context_records"][-1:]
            a["report_status"] = "partial" if a["evidence_summary"]["gaps"] else "complete"
            demo[q] = a
    (FRONTEND/"hub-snapshots.js").write_text("window.hubSnapshots = "+encode(demo)+";\n",encoding="utf-8")


if __name__=="__main__":
    export()
