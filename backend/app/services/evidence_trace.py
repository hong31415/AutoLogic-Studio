"""Record what can be traced without treating a citation as independent verification."""
import re

from app.services import dfa_decisions
from app.services.evidence_input import binding_rows, catalog_for, review_sources, section_sources

CITATION_RULE = (
    'Include citations in each section, e.g. "citations":[{"quote":"exact claim from content","evidence_ids":["E1"]}]. '
    'For each factual claim, quote its shortest unique contiguous sentence or clause exactly as written in content. '
    'Use only relevant supplied evidence IDs, including all inputs for a comparison. Do not cite an entire '
    'bundle of available sources. Use [] for unsupported interpretations. Keep IDs outside content and summary. '
    'When evidence_tiers are present, prioritize core evidence. Support is indirect. Background is context only. '
    'If missing_direct_data, explain the limits of proxies. Never infer local demand, industrial output or property sales from general market prices. '
    'Do not count duplicate_of or similar story_group coverage as independent confirmation. Cite only the specific records used.'
)


def index_sources(materials, steps):
    """Number the actual model catalog and link the exact observation behind a guard."""
    catalog_for(materials, assign_ids=True)
    for step in steps:
        cards = binding_rows(materials.get(step["state_id"], {}))
        for test in step.get("decision", {}).get("checks", []):
            if test.get("status") not in ("true", "false") or not test.get("metric"):
                continue
            # Replay the same metric evaluator, including date and weekly constraints.
            matches = []
            for card in cards:
                if test.get("absolute") and not dfa_decisions.usable_period(card, test):
                    continue
                if test.get("weekly"):
                    start, end = card.get("start_date"), card.get("end_date")
                    if not dfa_decisions.weekly_window(start, end):
                        continue
                if (test["subject"], test["value"]) in dfa_decisions.metric_observations(card, test["metric"]):
                    matches.append(card["catalog_id"])
            test["evidence_ids"] = list(dict.fromkeys(matches))


def model_links(section, allowed):
    """Reject unlocatable annotations, never discard or rewrite the underlying report."""
    content = section.get("content")
    entries = section.get("citations")
    if not isinstance(content, str) or not isinstance(entries, list):
        return []
    grouped = {}
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        quote, ids = entry.get("quote"), entry.get("evidence_ids")
        if not isinstance(quote, str) or not isinstance(ids, list):
            continue
        quote = quote.strip()
        if not quote or content.find(quote) < 0 or content.find(quote) != content.rfind(quote):
            continue
        for value in ids:
            if not isinstance(value, str) or not re.fullmatch(r"E[0-9]{1,9}", value):
                continue
            key = f"E{int(value[1:])}"
            if key in allowed:
                grouped.setdefault(quote, {})[key] = None
    return [dict(quote=text, evidence_ids=list(keys), method="model")
            for text, keys in grouped.items()]


def local_link(section, quote, sources, method="calculation"):
    ids = list(dict.fromkeys(c["catalog_id"] for c in sources if c.get("catalog_id")))
    if ids and quote.strip():
        section.setdefault("citations", []).append(
            dict(quote=quote.strip(), evidence_ids=ids, method=method))


def link_verbatim(sections, materials):
    """Other local templates sometimes render source text directly. Require a unique full match."""
    sources=review_sources(materials)
    for section in sections:
        if section.get("citations"):
            continue
        section["citations"] = []
        text = section.get("content") or ""
        facts = {}
        for card in section_sources(materials.get(section["node_id"], {}),sources):
            fact = (card.get("canonical_fact_text") or "").strip()
            if len(fact) >= 12 and text.count(fact) == 1:
                facts.setdefault(fact, []).append(card)
        for fact, cards in facts.items():
            if len({c["catalog_id"] for c in cards}) == 1:
                local_link(section, fact, cards, "verbatim")
