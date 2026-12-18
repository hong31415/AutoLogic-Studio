"""Export the English global DFA, independently of any recorded report."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.services.pipeline import read_system_writing_dfa


def export():
    macro = read_system_writing_dfa("macro", "en")
    for node in macro["template"]["nodes"]:
        node.pop("source_guideline", None)
        for item in node.get("internal_dfa", {}).get("states", []):
            item["label"] = item["label"].replace("Intent\u8981\u6c42", "Intent requests ")
    data = json.dumps(macro, ensure_ascii=False, separators=(",", ":"))
    if re.search(r"[\u3400-\u9fff]|(?:[A-Za-z]:\\)|api_key", data):
        raise ValueError("Check English export and metadata")
    (ROOT / "frontend/macro-graph.js").write_text("window.macroGraph=" + data + ";\n", encoding="utf-8")


if __name__ == "__main__":
    export()

