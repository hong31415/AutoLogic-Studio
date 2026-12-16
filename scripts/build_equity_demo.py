"""Export two reproducible routing traces and an edited reading example. No model or private run."""
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.services import hub_store
from app.services.pipeline import build_analysis

QUERY = "Please prepare a stock analysis report on NVIDIA (NVDA) covering November 1 to December 11, 2026. Compare NVIDIA’s market performance with the Nasdaq Composite and examine the potential impact of changes in US 10-year Treasury yields and WTI crude oil prices on technology stock valuations. Focus on stock price movements and trading volume, incorporating major corporate news, developments in the artificial intelligence industry, US policy changes, and macroeconomic conditions. Identify the key drivers of unusual price fluctuations and assess market risks for the coming quarter."

# A human-readable example tied to the published seed. Preserve the distinction
# between editorial citations, programmatic branch decisions and the earlier video.
TEXT = {
    "S1": [
        ("The US 10-year Treasury yield rose from 4.91% on November 2 to 5.15% on November 13, then ended the period at 4.88% on December 11.", "E1"),
        ("A higher discount rate reduces the present value of distant earnings. The mid-November rise is therefore relevant to technology valuations, but the yield finished below its starting level. A persistent rise in yields cannot explain the full decline.", ""),
    ],
    "S2": [
        ("From the first trading close on November 2 to December 11, NVIDIA fell 36.89%, from $202.06 to $127.53. The Nasdaq Composite lost 6.26% over the same sessions.", "E2 E3"),
        ("On November 20, NVIDIA closed at $125.53 on 633.4 million shares, almost twice the previous session’s volume. On November 23 it rebounded 31.48% to $165.05 on 782.6 million shares. The Nasdaq gained 6.51% that day.", "E2 E3"),
        ("Both series moved in the same direction, but the size of the difference warrants a closer look at company events. The comparison uses closing prices and excludes dividends.", ""),
    ],
    "S4": [
        ("The archived Reuters headline on November 13 and the CNBC headline on November 23 describe a leadership change and a reported reversal.", "E5 E11"),
        ("The November 23 headline coincides with the sharp rebound. Closing prices alone cannot establish when investors first learned of the reported change or how much of the return it explains.", "E2 E11"),
        ("The sample does not quantify accelerator orders, shipments or customer spending on AI infrastructure. Testing whether demand weakened would require comparable bookings and capital spending disclosures.", ""),
    ],
    "S5": [
        ("December coverage discusses congressional scrutiny of chip exports and proposals to address chip diversion.", "E22 E28 E37"),
        ("Licensing delays could postpone overseas deliveries even if underlying demand were unchanged. To estimate the exposure, compare actual licensing decisions with overseas revenue and shipment dates. A headline about a proposal cannot establish a realized sales loss.", ""),
        ("WTI fell from $96.46 to $77.20 a barrel over the observation window, a decline of 19.97%.", "E4"),
    ],
    "S6": [
        ("The drop in crude prices could ease transport costs and energy-related inflation pressure. The oil series alone cannot establish a change in consumer inflation or the electricity costs of data centers.", "E4"),
        ("The 10-year yield closed at 4.92% on both November 20 and November 23, while NVIDIA moved from $125.53 to $165.05.", "E1 E2"),
        ("A stable closing yield alongside such a sharp rebound limits the explanatory power of a discount-rate argument for that move. The oil threshold determines whether to examine this channel. It does not estimate the effect on NVIDIA.", ""),
    ],
    "S7": [
        ("The November rebound faded. NVIDIA fell from $165.05 on November 23 to $127.53 on December 11.", "E2"),
        ("For the next quarter, monitor export licenses, reporting deadlines and orders from large customers. A December 4 headline raised a filing concern that should be checked against the issuer’s actual filing history.", "E30"),
        ("A recovery in orders alongside improving performance relative to the Nasdaq would weaken a demand-led explanation. New export restrictions paired with shipment delays would strengthen the case for a policy channel.", ""),
    ],
}


def fields(row, names):
    return {k: row[k] for k in names.split() if k in row}


def snapshot(threshold, catalog):
    with tempfile.TemporaryDirectory() as tmp, patch.object(hub_store, "DB", Path(tmp) / "demo.db"), patch.dict(
        os.environ, SUBDFA_EVIDENCE_OFFLINE="1", AUTOLOGIC_EQUITY_MOVE_PCT=str(threshold)
    ):
        a = build_analysis(QUERY, .2, {"language":"en", "domain":"macro", "data_source":"demo",
                                       "remote_embedding":False, "use_ai":False})
    assert a["run_status"] == "COMPLETED"
    out = fields(a, "tau date query domain ranked subdfa raw_subdfa matched routing template materials run_status constraints subtree_root report_status evidence_steps execution_order evidence_summary")
    out["runtime"] = fields(a["runtime"], "tau theta rebuilt language induction domain domain_key dfa_source data_source artifact_mode preview_top_k")
    out["runtime"]["evidence"] = fields(a["runtime"]["evidence"], "mode source requested enabled used providers_used status summary")
    out["query_context"] = fields(a["query_context"], "en start end quotes stocks comparison lookback domain_key macros equity_route")
    out["replay"] = dict(key="nvda", recorded_items=409, source="public seed", threshold=threshold)
    out["routing"]["issues"] = [dict(code="equity", label="Equity route",
        detail="The Macro template uses stock-specific sections. The WTI rule tests two possible successors of External Demand.")]
    assert all(g["code"] == "news_topics" for g in out["evidence_summary"]["gaps"])
    for g in out["evidence_summary"]["gaps"]:
        g.update(label="News coverage gap", detail="One hearing-specific news search returned no separate match.")
    for step in out["evidence_steps"]:
        step.pop("evidence_cards", None)
        step.pop("latency_ms", None)
    for key, m in a["materials"].items():
        refs = []
        for card in m.pop("evidence_bindings"):
            assert card["origin"] == "seed"
            safe = fields(card, "provider connector_id endpoint instrument evidence_kind evidence_type status origin quality_status source_url date published_at start_date end_date key_metrics records context_records record_count canonical_fact_text catalog_id story_group duplicate_of price_source_url")
            cid = safe["catalog_id"]
            assert catalog.setdefault(cid, safe) == safe
            refs.append(cid)
        m.pop("retrieved_facts", None)
        m["refs"] = refs
    assert [catalog[f"E{i}"]["endpoint"] for i in range(1,5)] == ["DGS10","NVDA","^IXIC","CL=F"]
    assert catalog["E4"]["key_metrics"]["pct_change"] == -19.97
    for ref, term in {"E5":"Reuters","E11":"reinstated","E22":"smuggled","E28":"senators",
                      "E37":"diversion","E30":"filing"}.items():
        assert term in catalog[ref]["canonical_fact_text"]
    sections = []
    for section in a["report_sections"]:
        row = fields(section, "node_id label order")
        paragraphs = TEXT[row["node_id"]]
        row["content"] = "\n\n".join(p[0] for p in paragraphs)
        row["summary"] = paragraphs[0][0]
        row["generation_quality"] = "edited example"
        row["citations"] = [dict(quote=text, evidence_ids=refs.split(), method="record")
                            for text, refs in paragraphs if refs]
        sections.append(row)
    out["report_sections"] = sections
    return out


if __name__ == "__main__":
    catalog = {}
    runs = {t:snapshot(t, catalog) for t in (5,25)}
    assert len(catalog) == 143
    pack = json.dumps([catalog, runs], ensure_ascii=False, separators=(",", ":"))
    assert not re.search(r"[\u3400-\u9fff]", pack)
    js = """// Generated by scripts/build_equity_demo.py. Only public source cards are included.
(() => {
  const [catalog, runs] = """ + pack + """;
  for (const a of Object.values(runs)) {
    for (const m of Object.values(a.materials)) {
      m.evidence_bindings = m.refs.map(id => ({...catalog[id], node_id:m.node_id, state_label:m.label}));
      delete m.refs;
    }
  }
  window.nvdaReplays = runs;
  window.nvdaReplay = runs[5];
})();
"""
    (ROOT/"frontend/nvda-replay.js").write_text(js, encoding="utf8", newline="\n")
