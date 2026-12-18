from __future__ import annotations

import csv
import hashlib
import json
import os
import re
import sys
from dataclasses import dataclass, replace
from datetime import date as date_type, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from app.config import settings
from app.services import dfa_decisions
from app.services import equity_macro
from app.services.evidence_trace import index_sources, link_verbatim
from app.services.evidence_match import plans as plan_sources
from app.services.report_length import report_length_config, normalize_report_length


BACKEND_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_ROOT.parent
WORKSPACE_ROOT = PROJECT_ROOT.parent


def configured_path(env_name: str, default: Path) -> Path:
    raw = os.environ.get(env_name, "").strip()
    path = Path(raw).expanduser() if raw else default
    return (PROJECT_ROOT / path).resolve() if not path.is_absolute() else path.resolve()


LOGICRAG_CODE_ROOT = configured_path("LOGICRAG_CODE_ROOT", BACKEND_ROOT / "logicrag_core")
FINLDP_ROOT = configured_path(
    "FINLDP_ROOT",
    PROJECT_ROOT / "data" / "FinLDP-Bench-6E26",
)
RUNTIME_ROOT = configured_path("SUBDFA_RUNTIME_ROOT", BACKEND_ROOT / "logicrag_runtime")
FULL_CORPUS_CASE_LIMIT = int(os.environ.get("AUTOLOGIC_MAX_CASE_FILES", "10000"))
FULL_CORPUS_PROFILE = "full-corpus-condition-dfa/v2"

if str(LOGICRAG_CODE_ROOT) not in sys.path:
    sys.path.insert(0, str(LOGICRAG_CODE_ROOT))

from document_learner import (  # noqa: E402
    DEFAULT_EMBEDDING_BASE_URL,
    DEFAULT_EMBEDDING_BATCH_SIZE,
    DEFAULT_EMBEDDING_MODEL,
    EmbeddingProvider,
    StateMatch,
    build_embedding_index,
    build_global_template,
    node_sort_key,
    run_from_csv,
    save_json,
)
from autologic_learner import (  # noqa: E402
    AUTOLOGIC_SCHEMA_VERSION,
    induce_condition_labeled_dfa,
)
from query_processing import load_json, match_query, run_query_processing  # noqa: E402
from report_generator import get_template_nodes as get_report_nodes  # noqa: E402
from report_generator import is_executable_state  # noqa: E402
from ifind_data_plugin import run_data_plugin  # noqa: E402
from app.services.market_data import retrieve_market_materials  # noqa: E402
from app.services.evidence_coverage import GOLD_TOPIC, check_coverage, requested_gold_markets  # noqa: E402
from app.services.external_evidence import supplement_evidence  # noqa: E402
from app.services.weather_data import retrieve_weather_materials  # noqa: E402


DOMAIN_SPECS: dict[str, dict[str, Any]] = {
    "precious_metals": {
        "dataset": "Precious_Metals",
        "domain": "Precious Metals",
        "title": "\u8d35\u91d1\u5c5e/\u6709\u8272\u91d1\u5c5e",
        "match": 'precious|gold|silver|copper|aluminum|aluminium|metal|\u9ec4\u91d1|\u767d\u94f6|\u8d35\u91d1\u5c5e|\u6709\u8272|\u94dc|\u94dd|\u5de5\u4e1a\u91d1\u5c5e|\u91d1\u5c5e',
        "aliases": ["gold", "precious metals", "copper", "aluminum", "COMEX", "SHFE", "\u7f8e\u5143", "\u5229\u7387"],
    },
    "etf": {
        "dataset": "ETF",
        "domain": "ETF",
        "title": "ETF",
        "match": '\\bETF\\b|fund|index|tracking|holding|\u57fa\u91d1|\u6307\u6570|\u5bbd\u57fa|\u884c\u4e1aETF|\u8d44\u91d1\u6d41|\u6301\u4ed3|\u8ddf\u8e2a\u8bef\u5dee|\u878d\u8d44\u878d\u5238',
        "aliases": ["ETF", "fund flows", "index performance", "holdings", "valuation", "tracking error"],
    },
    "macro": {
        "dataset": "Macro",
        "domain": "Macro",
        "title": "\u5b8f\u89c2",
        "match": 'macro|GDP|CPI|PMI|inflation|employment|fiscal|monetary|\u5b8f\u89c2|\u7ecf\u6d4e|\u901a\u80c0|\u5c31\u4e1a|\u8d22\u653f|\u8d27\u5e01|\u793e\u878d|\u5730\u4ea7|\u5185\u9700|\u5916\u9700',
        "aliases": ["macro", "GDP", "CPI", "PMI", "inflation", "employment", "fiscal policy", "monetary policy"],
    },
    "cotton": {
        "dataset": "Cotton",
        "domain": "Cotton",
        "title": "\u68c9\u82b1",
        "match": 'cotton|\u68c9\u82b1|\u68c9\u7eb1|\u7eba\u7ec7|\u90d1\u68c9',
        "aliases": ["cotton", "price", "supply", "demand", "strategy", "inventory"],
    },
    "agriculture": {
        "dataset": "Agriculture",
        "domain": "Agriculture",
        "title": "\u519c\u4ea7\u54c1/\u519c\u4e1a",
        "match": 'agriculture|corn|soybean|sugar|hog|\u519c\u4ea7\u54c1|\u519c\u4e1a|\u7389\u7c73|\u5927\u8c46|\u767d\u7cd6|\u751f\u732a|\u517b\u6b96|\u79cd\u690d|\u9972\u6599',
        "aliases": ["agriculture", "commodity", "price", "supply", "demand", "inventory", "weather"],
    },
}

GENERAL_SPEC = {
    "dataset": "",
    "domain": "General Research",
    "title": "\u901a\u7528\u7814\u7a76",
    "match": r".*",
    "aliases": ["background", "facts", "metrics", "conclusion", "risk", "\u80cc\u666f", "\u4e8b\u5b9e", "\u6307\u6807", "\u7ed3\u8bba", "\u98ce\u9669"],
}

SECTION_ALIASES: dict[str, list[str]] = {
    "\u6295\u8d44\u5efa\u8bae": ["investment recommendation", "rating", "target price", "\u914d\u7f6e\u5efa\u8bae"],
    "\u884c\u4e1a\u89c2\u70b9": ["industry view", "sector view", "\u6838\u5fc3\u89c2\u70b9"],
    "\u884c\u60c5\u56de\u987e": ["market review", "performance review", "\u6da8\u8dcc\u5e45", "\u4ef7\u683c\u8d70\u52bf"],
    "\u884c\u4e1a\u8ddf\u8e2a": ["industry tracking", "copper", "aluminum", "gold", "\u4f9b\u9700", "\u5e93\u5b58"],
    "\u98ce\u9669\u63d0\u793a": ["risk warning", "downside risk", "\u4e0d\u53ca\u9884\u671f"],
    "\u5e02\u573a\u56de\u987e": ["market review", "price performance"],
    "\u884c\u4e1a\u4fe1\u606f": ["industry information", "supply demand", "news"],
    "\u4ef7\u683c\u65b9\u9762": ["price", "basis", "futures spot price"],
    "\u4f9b\u7ed9\u65b9\u9762": ["supply", "production", "import", "weather"],
    "\u9700\u6c42\u65b9\u9762": ["demand", "consumption", "inventory"],
    "\u603b\u7ed3\u548c\u7b56\u7565": ["summary", "strategy", "outlook"],
    "\u4e8c\u7ea7\u5e02\u573a\u6982\u51b5": ["secondary market", "index performance", "turnover"],
    "ETF \u4ea7\u54c1\u6982\u51b5": ["ETF products", "assets under management", "product overview"],
    "ETF \u8d44\u91d1\u6d41\u60c5\u51b5": ["ETF fund flows", "subscription", "redemption"],
    "ETF \u878d\u8d44\u878d\u5238\u60c5\u51b5": ["margin trading", "securities lending"],
    "ETF \u65b0\u53d1\u53ca\u4e0a\u5e02\u60c5\u51b5": ["new ETF issuance", "listing"],
    "\u9ad8\u9891\u6570\u636e\u89c2\u5bdf": ["high-frequency data", "macro tracking"],
    "\u5de5\u4e1a": ["industrial production", "PMI", "manufacturing"],
    "\u5730\u4ea7": ["real estate", "property sales", "investment"],
    "\u5185\u9700": ["domestic demand", "consumption", "investment"],
    "\u5916\u9700": ["external demand", "export", "trade"],
    "\u4ef7\u683c": ["price", "CPI", "PPI", "inflation"],
    "\u80cc\u666f\u56de\u987e": ["background", "context"],
    "\u5173\u952e\u4e8b\u5b9e": ["facts", "evidence"],
    "\u6307\u6807\u5206\u6790": ["metrics", "indicator"],
    "\u7ed3\u8bba\u5224\u65ad": ["conclusion", "outlook"],
}

GENERAL_COLUMNS = ["\u80cc\u666f\u56de\u987e", "\u5173\u952e\u4e8b\u5b9e", "\u6307\u6807\u5206\u6790", "\u7ed3\u8bba\u5224\u65ad", "\u98ce\u9669\u63d0\u793a"]

ENGLISH_STATE_LABELS = {
    "\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "Report Task Entry",
    "\u8d35\u91d1\u5c5e\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "Precious Metals Report Task Entry",
    "Macro\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "Macro Report Task Entry",
    "ETF\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "ETF Report Task Entry",
    "\u68c9\u82b1\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "Cotton Report Task Entry",
    "\u519c\u4ea7\u54c1\u62a5\u544a\u4efb\u52a1\u5165\u53e3": "Agriculture Report Task Entry",
    "\u9ad8\u9891\u6570\u636e\u89c2\u5bdf": "High-Frequency Indicators",
    "\u5de5\u4e1a": "Industrial Activity",
    "\u5730\u4ea7": "Real Estate",
    "\u5185\u9700": "Domestic Demand",
    "\u5916\u9700": "External Demand",
    "\u4ef7\u683c": "Prices and Inflation",
    "\u98ce\u9669\u63d0\u793a": "Risk Factors",
    "\u653f\u7b56\u8ddf\u8e2a": "Policy Tracking",
    "\u884c\u60c5\u56de\u987e": "Market Review",
    "\u5e02\u573a\u56de\u987e": "Market Review",
    "\u884c\u4e1a\u8ddf\u8e2a": "Industry Tracking",
    "\u884c\u4e1a\u4fe1\u606f": "Industry Information",
    "\u884c\u4e1a\u89c2\u70b9": "Industry View",
    "\u6295\u8d44\u5efa\u8bae": "Investment Recommendations",
    "\u4ef7\u683c\u65b9\u9762": "Price Trends",
    "\u4f9b\u7ed9\u65b9\u9762": "Supply",
    "\u9700\u6c42\u65b9\u9762": "Demand",
    "\u603b\u7ed3\u548c\u7b56\u7565": "Summary and Strategy",
    "\u4e8c\u7ea7\u5e02\u573a\u6982\u51b5": "Secondary Market Overview",
    "ETF \u4ea7\u54c1\u6982\u51b5": "ETF Product Overview",
    "ETF \u8d44\u91d1\u6d41\u60c5\u51b5": "ETF Fund Flows",
    "ETF \u878d\u8d44\u878d\u5238\u60c5\u51b5": "ETF Margin Financing and Securities Lending",
    "ETF \u65b0\u53d1\u53ca\u4e0a\u5e02\u60c5\u51b5": "New ETF Issuance and Listings",
    "\u80cc\u666f\u56de\u987e": "Background",
    "\u5173\u952e\u4e8b\u5b9e": "Key Facts",
    "\u6307\u6807\u5206\u6790": "Indicator Analysis",
    "\u7ed3\u8bba\u5224\u65ad": "Conclusions",
}


@dataclass(frozen=True)
class RuntimeOptions:
    theta: float = 0.5
    preview_top_k: int = 8
    fallback_top_k: int = 3
    force_relearn: bool = False
    source_learning: bool = False
    use_ifind: bool = False
    ifind_dry_run: bool = False
    data_source: str = "auto"
    local_embedding_only: bool = True
    domain_override: str = ""
    language: str = "zh"
    report_length: str = "standard"


def bool_from_payload(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def options_from_payload(payload: dict[str, Any] | None = None) -> RuntimeOptions:
    payload = payload or {}
    remote_embedding_default = bool(settings.active_embedding_profile()["api_key"])
    remote_embedding = bool_from_payload(payload.get("remote_embedding"), remote_embedding_default)
    selected_source = str(payload.get("data_source", settings.market_data_source or "auto")).strip().lower()
    if selected_source not in {"auto", "global", "akshare", "tushare", "ifind", "openmeteo", "demo", "none"}:
        selected_source = "auto"
    legacy_ifind = bool_from_payload(payload.get("use_ifind"), False)
    if "data_source" not in payload and legacy_ifind:
        selected_source = "ifind"
    return RuntimeOptions(
        theta=float(payload.get("theta", 0.5)),
        preview_top_k=int(payload.get("preview_top_k", 8)),
        fallback_top_k=max(0,min(80,int(payload.get("fallback_top_k", 3)))),
        force_relearn=bool_from_payload(payload.get("force_relearn"), False),
        source_learning=bool_from_payload(payload.get("source_learning"), False),
        use_ifind=selected_source == "ifind" and settings.ifind_enabled,
        ifind_dry_run=bool_from_payload(payload.get("ifind_dry_run"), False),
        data_source=selected_source,
        local_embedding_only=not remote_embedding,
        domain_override=str(payload.get("domain", "")).strip(),
        language="en" if str(payload.get("language", "zh")).lower().startswith("en") else "zh",
        report_length=normalize_report_length(payload.get("report_length")),
    )


def embedding_runtime_config() -> dict[str, Any]:
    profile = settings.active_embedding_profile()
    return {
        "provider": profile["provider"],
        "model": profile["model"] or DEFAULT_EMBEDDING_MODEL,
        "base_url": profile["base_url"] or DEFAULT_EMBEDDING_BASE_URL,
        "batch_size": settings.embedding_batch_size or DEFAULT_EMBEDDING_BATCH_SIZE,
        "has_api_key": bool(profile["api_key"]),
    }


def desired_index_backend(options: RuntimeOptions) -> str:
    return "local-hash" if options.local_embedding_only else "api"


def make_embedding_provider(options: RuntimeOptions) -> EmbeddingProvider:
    embedding = embedding_runtime_config()
    return EmbeddingProvider(
        model=embedding["model"],
        base_url=embedding["base_url"],
        batch_size=embedding["batch_size"],
        allow_api=not options.local_embedding_only,
        local_dim=384,
    )


def _custom_dfa_text(value: Any, limit: int = 4000) -> str:
    return str(value or "").strip()[:limit]


def _custom_dfa_material_keys(materials: list[str]) -> list[str]:
    keys: list[str] = []
    for material in materials:
        match = re.search(r"\(([^()]+)\)\s*$", str(material))
        key = match.group(1).strip() if match else ""
        if key and key not in keys:
            keys.append(key)
    return keys or ["query.intent"]


def build_user_dfa_template(custom_dfa: dict[str, Any], domain_key: str, spec: dict[str, Any]) -> dict[str, Any]:
    """Validate a browser-authored DFA and convert it to the executable LogicRAG schema."""
    raw_nodes = custom_dfa.get("nodes", [])
    raw_edges = custom_dfa.get("edges", [])
    if not isinstance(raw_nodes, list) or not 2 <= len(raw_nodes) <= 80:
        raise ValueError("\u7528\u6237 DFA \u5fc5\u987b\u5305\u542b 2 \u81f3 80 \u4e2a\u72b6\u6001。")
    if not isinstance(raw_edges, list) or len(raw_edges) > 500:
        raise ValueError("\u7528\u6237 DFA \u7684\u72b6\u6001\u8f6c\u79fb\u4e0d\u80fd\u8d85\u8fc7 500 \u6761。")

    node_ids: list[str] = []
    for raw_node in raw_nodes:
        if not isinstance(raw_node, dict):
            raise ValueError("\u7528\u6237 DFA \u8282\u70b9\u683c\u5f0f\u65e0\u6548。")
        node_id = _custom_dfa_text(raw_node.get("id"), 64)
        if not node_id or node_id in node_ids:
            raise ValueError("\u7528\u6237 DFA \u8282\u70b9 ID \u4e0d\u80fd\u4e3a\u7a7a\u4e14\u4e0d\u80fd\u91cd\u590d。")
        node_ids.append(node_id)

    root_candidates = [n for n in raw_nodes if str(n.get("type","")).lower()=="root"]
    if not root_candidates:
        root_candidates = [n for n in raw_nodes if str(n.get("level"))=="0"]
    if len(root_candidates)>1:
        raise ValueError("\u7528\u6237 DFA \u53ea\u80fd\u6709\u4e00\u4e2a\u5165\u53e3\u72b6\u6001，\u8bf7\u68c0\u67e5\u8282\u70b9\u7c7b\u578b。")
    if not root_candidates:
        raise ValueError("\u7528\u6237 DFA \u7f3a\u5c11\u5165\u53e3\u72b6\u6001。")
    root_id = _custom_dfa_text(root_candidates[0].get("id"), 64)
    node_id_set = set(node_ids)
    nodes: list[dict[str, Any]] = []
    all_materials: set[str] = set()
    for index, raw_node in enumerate(raw_nodes):
        node_id = node_ids[index]
        is_root = node_id == root_id
        label = _custom_dfa_text(raw_node.get("label") or node_id, 120)
        materials = [
            _custom_dfa_text(item, 240)
            for item in (raw_node.get("materials", []) if isinstance(raw_node.get("materials", []), list) else [])
            if _custom_dfa_text(item, 240)
        ][:40]
        all_materials.update(materials)
        raw_children = raw_node.get("children", []) if isinstance(raw_node.get("children", []), list) else []
        children = [str(child) for child in raw_children if str(child) in node_id_set and str(child) != node_id]
        parent_value = raw_node.get("parent")
        parent = None if is_root else (str(parent_value) if str(parent_value) in node_id_set else root_id)
        nodes.append(
            {
                "node_id": node_id,
                "node_type": "root" if is_root else "leaf",
                "template_description": label,
                "level": 0 if is_root else max(1, int(raw_node.get("level") or index)),
                "parent": parent,
                "children": children,
                "content_guideline": _custom_dfa_text(raw_node.get("guideline"), 8000)
                or f"\u56f4\u7ed5“{label}”\u751f\u6210\u72ec\u7acb\u62a5\u544a\u6bb5\u843d，\u4f7f\u7528\u53ef\u6838\u9a8c\u6750\u6599\u5e76\u8bf4\u660e\u8bc1\u636e\u8fb9\u754c。",
                "required_materials": materials,
                "length": max(80, len(_custom_dfa_text(raw_node.get("guideline"), 8000))),
                "act": "route" if is_root else f"generate:{label}",
                "data": materials,
                "state_order": index,
                "state_frequency": max(0.0, min(1.0, float(raw_node.get("frequency") or 0.0))),
                "support_documents": max(0, int(raw_node.get("support_documents") or 0)),
                "index_exclude": is_root,
            }
        )

    transitions: list[dict[str, Any]] = []
    alphabet: list[dict[str, Any]] = []
    transition_function: list[dict[str, Any]] = []
    used_edge_ids: set[str] = set()
    for index, raw_edge in enumerate(raw_edges, start=1):
        if not isinstance(raw_edge, dict):
            continue
        source = _custom_dfa_text(raw_edge.get("source"), 64)
        target = _custom_dfa_text(raw_edge.get("target"), 64)
        if source not in node_id_set or target not in node_id_set or source == target:
            continue
        edge_id = _custom_dfa_text(raw_edge.get("id") or f"U{index:03d}", 64)
        while edge_id in used_edge_ids:
            edge_id += "_"
        priority = max(1,int(raw_edge.get("priority") or index))
        used_edge_ids.add(edge_id)
        label = _custom_dfa_text(raw_edge.get("condition_label") or "\u7528\u6237\u5b9a\u4e49\u8f6c\u79fb", 240)
        predicate = _custom_dfa_text(raw_edge.get("predicate") or "user.condition", 500)
        if predicate in ("user.condition","TRUE") and dfa_decisions.expression({"condition_label":label}):
            predicate=label
        symbol_token = re.sub(r"[^A-Za-z0-9]+", "_", f"{source}_{target}_{index}").strip("_").upper()
        symbol = f"USER_{symbol_token or index}"
        target_materials = next((node["required_materials"] for node in nodes if node["node_id"] == target), [])
        evidence_schema = _custom_dfa_material_keys(target_materials)
        support = max(0, int(raw_edge.get("support_documents") or 0))
        frequency = max(0.000001, min(1.0, float(raw_edge.get("frequency") or 1.0)))
        condition = {
            "symbol": symbol,
            "label": label,
            "predicate": predicate,
            "evidence_schema": evidence_schema,
            "mode": "user-defined",
            "direct": predicate.upper() == "TRUE",
            "priority": priority,
            "historical_support": support,
            "top_normalized_events": [],
        }
        transitions.append(
            {
                "id": edge_id,
                "source": source,
                "target": target,
                "condition_symbol": symbol,
                "condition_label": label,
                "condition": condition,
                "frequency": frequency,
                "support_documents": support,
                "priority": priority,
                "direct": condition["direct"],
            }
        )
        alphabet.append(condition)
        transition_function.append({"source": source, "condition": symbol, "target": target})

    if not transitions:
        raise ValueError("\u7528\u6237 DFA \u81f3\u5c11\u9700\u8981\u4e00\u6761\u6709\u6548\u72b6\u6001\u8f6c\u79fb。")
    outgoing = {edge["source"] for edge in transitions}
    final_states = [node_id for node_id in node_ids if node_id not in outgoing and node_id != root_id]
    name = _custom_dfa_text(custom_dfa.get("name") or "\u6211\u7684 DFA", 160)
    return {
        "template_id": f"user_{domain_key}_{hashlib.sha256(name.encode('utf-8')).hexdigest()[:12]}",
        "language": "zh",
        "template_description": f"{name} · \u7528\u6237\u81ea\u5b9a\u4e49 DFA",
        "structure_pattern": {
            "reasoning_logic": "\u6309\u7528\u6237\u81ea\u5b9a\u4e49\u7684\u6bb5\u843d\u72b6\u6001、\u6750\u6599\u89c4\u5219\u548c\u72b6\u6001\u8f6c\u79fb\u52a8\u6001\u6784\u5efa Query-Specific Sub-DFA。",
            "node_types": ["root", "leaf"],
            "transitions": transitions,
        },
        "node_template": {"nodes": nodes},
        "material_requirements_summary": sorted(all_materials),
        "dfa": {
            "kind": "condition-labeled-semantic-dfa",
            "states": node_ids,
            "alphabet": alphabet,
            "transition_function": transition_function,
            "initial_state": root_id,
            "final_states": final_states,
            "deterministic": True,
        },
        "usage_instruction": {
            "offline": "\u7528\u6237\u5728“\u6211\u7684 DFA”\u4e2d\u7f16\u8f91\u5e76\u4fdd\u5b58\u7ed3\u6784。",
            "online": "\u5bf9\u5f53\u524d\u95ee\u9898\u5339\u914d\u7528\u6237\u72b6\u6001，\u5e76\u6309\u7528\u6237\u8f6c\u79fb\u6784\u5efa\u786e\u5b9a\u6027\u6267\u884c\u987a\u5e8f。",
        },
        "logicrag_metadata": {
            "schema_version": "autologic-user-dfa/v1",
            "method": "user-authored-condition-dfa",
            "artifact_mode": "user-custom",
            "user_dfa_id": _custom_dfa_text(custom_dfa.get("id"), 160),
            "user_dfa_name": name,
            "base_domain": domain_key,
        },
    }


def ensure_user_dfa_artifacts(
    custom_dfa: dict[str, Any],
    domain_key: str,
    spec: dict[str, Any],
    options: RuntimeOptions,
) -> dict[str, Any]:
    canonical = json.dumps(custom_dfa, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(("guard-v3:"+canonical).encode("utf-8")).hexdigest()
    output_dir = RUNTIME_ROOT / "user_dfa" / digest[:24]
    template_path = output_dir / "global_template.json"
    index_path = output_dir / "state_index.json"
    rebuilt = not (template_path.exists() and index_path.exists())
    if rebuilt:
        template = build_user_dfa_template(custom_dfa, domain_key, spec)
        output_dir.mkdir(parents=True, exist_ok=True)
        save_json(template, template_path)
        save_json(build_embedding_index(template, make_embedding_provider(options)), index_path)
        save_json(
            {
                "artifact_mode": "user-custom",
                "domain_key": domain_key,
                "user_dfa_id": _custom_dfa_text(custom_dfa.get("id"), 160),
                "user_dfa_name": _custom_dfa_text(custom_dfa.get("name") or "\u6211\u7684 DFA", 160),
                "content_hash": digest,
                "outputs": {"global_template": str(template_path), "state_index": str(index_path)},
            },
            output_dir / "run_manifest.json",
        )
    template = load_json(template_path)
    return {
        "output_dir": output_dir,
        "artifact_mode": "user-custom",
        "learning_error": "",
        "rebuilt": rebuilt,
        "health": template_health(template),
    }


DOMAIN_SIGNAL_PATTERNS: dict[str, tuple[tuple[str, int], ...]] = {
    # Domain anchors carry more weight than generic words such as
    # "tracking" or "positioning". This prevents a precious-metals query
    # from being classified as ETF merely because it asks for industry tracking.
    "precious_metals": (
        ('\\b(?:gold|silver|comex|precious\\s+metals|non[- ]ferrous|copper|aluminum|aluminium)\\b|\u9ec4\u91d1|\u767d\u94f6|\u8d35\u91d1\u5c5e|\u6709\u8272|\u94dc|\u94dd', 4),
        ('\\bmetal(?:s)?\\b|\u91d1\u5c5e', 1),
    ),
    "etf": (
        ('\\b(?:ETF|fund|index)\\b|\u57fa\u91d1|\u6307\u6570', 5),
        ('\\b(?:tracking|holding|holdings|valuation|turnover)\\b|\u8ddf\u8e2a\u8bef\u5dee|\u8d44\u91d1\u6d41|\u6301\u4ed3', 1),
    ),
    "macro": (
        ('\\b(?:macro|GDP|CPI|PMI|inflation|employment|fiscal|monetary)\\b|\u5b8f\u89c2|\u7ecf\u6d4e|\u901a\u80c0|\u5c31\u4e1a|\u8d22\u653f|\u8d27\u5e01|\u793e\u878d|\u5730\u4ea7|\u5185\u9700|\u5916\u9700', 4),
    ),
    "cotton": (('\\bcotton\\b|\u68c9\u82b1|\u68c9\u7eb1|\u7eba\u7ec7|\u90d1\u68c9', 4),),
    "agriculture": (('\\b(?:agriculture|soybean|corn|hog|grain)\\b|\u519c\u4ea7\u54c1|\u5927\u8c46|\u8c46\u7c95|\u7389\u7c73|\u751f\u732a|\u7cae\u98df', 4),),
}


def _domain_signal_score(query: str, key: str) -> int:
    return sum(
        weight * len(re.findall(pattern, query, flags=re.I))
        for pattern, weight in DOMAIN_SIGNAL_PATTERNS.get(key, ())
    )


def select_domain(query: str, override: str = "") -> tuple[str, dict[str, Any]]:
    override = override.strip().lower()
    if override and override not in {"auto", "automatic", "\u81ea\u52a8\u8bc6\u522b"} and override in DOMAIN_SPECS:
        return override, DOMAIN_SPECS[override]
    # Use explicit anchors first and only fall back to the generic domain
    # matcher when no scored signal is present. Ties retain this stable order.
    candidates = ("precious_metals", "etf", "macro", "cotton", "agriculture")
    scores = {key: _domain_signal_score(query, key) for key in candidates}
    best_key = max(candidates, key=lambda key: scores[key])
    if scores[best_key] > 0:
        return best_key, DOMAIN_SPECS[best_key]
    return "general", GENERAL_SPEC


def select_market_domains(query: str, fallback: str) -> tuple[str, ...]:
    """Route evidence by the reported subject, independently of its writing DFA."""
    gold_topic = bool(GOLD_TOPIC.search(query))
    gold_markets = requested_gold_markets(query)
    domains = []
    if gold_topic and (not gold_markets or "shfe" in gold_markets):
        domains.append("gold_futures")
    for domain, signals in DOMAIN_SIGNAL_PATTERNS.items():
        if domain == "precious_metals" and gold_topic:
            matched = re.search('\u767d\u94f6|\u94dc|\u94dd|\\b(?:silver|copper|alumin[ui]um)\\b', query, re.I)
            domain = "other_metals"
        elif domain == "etf":
            matched = re.search('\\bETF\\d*\\b|\u4ea4\u6613\u578b\u5f00\u653e\u5f0f\u57fa\u91d1|\\b(?:510300|159915|512100)\\b', query, re.I)
        else:
            matched = any(weight >= 4 and re.search(pattern, query, re.I) for pattern, weight in signals)
        if matched:
            domains.append(domain)
    if domains or gold_topic or fallback == "general":
        return tuple(domains)
    return (fallback,)


def _valid_iso_date(year: int, month: int, day: int) -> str:
    try:
        return date_type(year, month, day).isoformat()
    except ValueError:
        return ""


def _explicit_month_range(query: str) -> tuple[str, str] | None:
    """Interpret month-only ranges as the first through last calendar day."""
    patterns = (
        '(?P<sy>20\\d{2})\\s*\u5e74\\s*(?P<sm>\\d{1,2})\\s*\u6708\\s*(?:\u81f3|\u5230|—|–|~|～|-)\\s*(?:(?P<ey>20\\d{2})\\s*\u5e74\\s*)?(?P<em>\\d{1,2})\\s*\u6708',
        '(?P<sy>20\\d{2})[-/.](?P<sm>\\d{1,2})(?![-/.]\\d)\\s*(?:\u81f3|\u5230|to|through|—|–|~|～|-)\\s*(?:(?P<ey>20\\d{2})[-/.])?(?P<em>\\d{1,2})(?![-/.]\\d)',
    )
    for pattern in patterns:
        match = re.search(pattern, query, flags=re.I)
        if not match:
            continue
        start_year, start_month = int(match.group("sy")), int(match.group("sm"))
        end_month = int(match.group("em"))
        end_year = int(match.group("ey") or start_year)
        if not match.group("ey") and end_month < start_month:
            end_year += 1
        try:
            start = date_type(start_year, start_month, 1)
            first_next_month = date_type(end_year + (end_month == 12), end_month % 12 + 1, 1)
        except ValueError:
            continue
        end = first_next_month - timedelta(days=1)
        if start <= end:
            return start.isoformat(), end.isoformat()
    return None


def extract_date(query: str, today: date_type | None = None) -> str:
    """Return the evidence cutoff date represented by a query.

    Date ranges use their end date because market-data retrieval is cutoff based.
    The original range remains in the query for the report-generation prompt.
    """
    anchor = today or date_type.today()
    month_range = _explicit_month_range(query)
    if month_range:
        return month_range[1]
    english_months = {
        "january": 1,
        "february": 2,
        "march": 3,
        "april": 4,
        "may": 5,
        "june": 6,
        "july": 7,
        "august": 8,
        "september": 9,
        "october": 10,
        "november": 11,
        "december": 12,
        "jan": 1,
        "feb": 2,
        "mar": 3,
        "apr": 4,
        "jun": 6,
        "jul": 7,
        "aug": 8,
        "sep": 9,
        "sept": 9,
        "oct": 10,
        "nov": 11,
        "dec": 12,
    }

    def month_end(year: int, month: int) -> str:
        if not 1 <= month <= 12:
            return ""
        next_month = date_type(year + (month == 12), month % 12 + 1, 1)
        return (next_month - timedelta(days=1)).isoformat()

    numeric_range = re.search(
        r"(?P<sy>20\d{2})[-/.](?P<sm>\d{1,2})[-/.](?P<sd>\d{1,2})\s*"
        '(?:\u81f3|\u5230|to|through|—|–|~|～|-)\\s*'
        r"(?:(?P<ey>20\d{2})[-/.])?(?P<em>\d{1,2})[-/.](?P<ed>\d{1,2})",
        query,
    )
    if numeric_range:
        start_year = int(numeric_range.group("sy"))
        start_month = int(numeric_range.group("sm"))
        end_month = int(numeric_range.group("em"))
        end_year = int(numeric_range.group("ey") or start_year)
        if not numeric_range.group("ey") and end_month < start_month:
            end_year += 1
        value = _valid_iso_date(end_year, end_month, int(numeric_range.group("ed")))
        if value:
            return value

    chinese_range = re.search(
        '(?P<sy>20\\d{2})\\s*\u5e74\\s*(?P<sm>\\d{1,2})\\s*\u6708\\s*(?P<sd>\\d{1,2})\\s*(?:\u65e5|\u53f7)?\\s*'
        '(?:\u81f3|\u5230|—|–|~|～|-)\\s*'
        '(?:(?P<ey>20\\d{2})\\s*\u5e74\\s*)?(?:(?P<em>\\d{1,2})\\s*\u6708\\s*)?(?P<ed>\\d{1,2})\\s*(?:\u65e5|\u53f7)?',
        query,
    )
    if chinese_range:
        start_year = int(chinese_range.group("sy"))
        start_month = int(chinese_range.group("sm"))
        end_month = int(chinese_range.group("em") or start_month)
        end_year = int(chinese_range.group("ey") or start_year)
        if not chinese_range.group("ey") and end_month < start_month:
            end_year += 1
        value = _valid_iso_date(end_year, end_month, int(chinese_range.group("ed")))
        if value:
            return value

    english_written_range = re.search(
        r"\b(?P<month>January|February|March|April|May|June|July|August|September|October|November|December|"
        r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+"
        r"(?P<start_day>\d{1,2})\s*(?:to|through|—|–|~|-)\s*(?P<end_day>\d{1,2}),?\s*(?P<year>20\d{2})\b",
        query,
        flags=re.I,
    )
    if english_written_range:
        value = _valid_iso_date(
            int(english_written_range.group("year")),
            english_months[english_written_range.group("month").lower()],
            int(english_written_range.group("end_day")),
        )
        if value:
            return value

    iso_matches = re.findall(r"(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)", query)
    for year, month, day in reversed(iso_matches):
        value = _valid_iso_date(int(year), int(month), int(day))
        if value:
            return value

    chinese_matches = re.findall('(20\\d{2})\\s*\u5e74\\s*(\\d{1,2})\\s*\u6708\\s*(\\d{1,2})\\s*(?:\u65e5|\u53f7)?', query)
    for year, month, day in reversed(chinese_matches):
        value = _valid_iso_date(int(year), int(month), int(day))
        if value:
            return value

    english_matches = re.findall(
        r"\b(January|February|March|April|May|June|July|August|September|October|November|December|"
        r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),\s*(20\d{2})\b",
        query,
        flags=re.I,
    )
    for month_name, day, year in reversed(english_matches):
        value = _valid_iso_date(int(year), english_months[month_name.lower()], int(day))
        if value:
            return value

    quarter_match = re.search(
        r"\b(?:(?P<year_first>20\d{2})\s*[-/]?\s*[Qq](?P<quarter_after>[1-4])|"
        r"[Qq](?P<quarter_first>[1-4])\s*[-/]?\s*(?P<year_after>20\d{2}))\b",
        query,
    )
    if quarter_match:
        year = int(quarter_match.group("year_first") or quarter_match.group("year_after"))
        quarter = int(quarter_match.group("quarter_after") or quarter_match.group("quarter_first"))
        quarter_end_month = quarter * 3
        next_month = date_type(year + (quarter_end_month == 12), quarter_end_month % 12 + 1, 1)
        return (next_month - timedelta(days=1)).isoformat()

    chinese_quarter_match = re.search('(20\\d{2})\\s*\u5e74?\\s*\u7b2c?\\s*([\u4e00\u4e8c\u4e09\u56db1-4])\\s*\u5b63\u5ea6', query)
    if chinese_quarter_match:
        quarter_map = {"\u4e00": 1, "\u4e8c": 2, "\u4e09": 3, "\u56db": 4}
        year = int(chinese_quarter_match.group(1))
        quarter_text = chinese_quarter_match.group(2)
        quarter = quarter_map.get(quarter_text, int(quarter_text) if quarter_text.isdigit() else 1)
        quarter_end_month = quarter * 3
        next_month = date_type(year + (quarter_end_month == 12), quarter_end_month % 12 + 1, 1)
        return (next_month - timedelta(days=1)).isoformat()

    numeric_month_match = re.search(r"\b(20\d{2})[-/.](\d{1,2})(?![-/.]\d)", query)
    if numeric_month_match:
        year = int(numeric_month_match.group(1))
        month = int(numeric_month_match.group(2))
        value = month_end(year, month)
        if value:
            return value

    chinese_month_match = re.search('(20\\d{2})\\s*\u5e74\\s*(\\d{1,2})\\s*\u6708(?!\\s*\\d)', query)
    if chinese_month_match:
        year = int(chinese_month_match.group(1))
        month = int(chinese_month_match.group(2))
        value = month_end(year, month)
        if value:
            return value

    english_month_match = re.search(
        r"\b(January|February|March|April|May|June|July|August|September|October|November|December|"
        r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(20\d{2})\b",
        query,
        flags=re.I,
    )
    if english_month_match:
        return month_end(
            int(english_month_match.group(2)),
            english_months[english_month_match.group(1).lower()],
        )

    current_week_start = anchor - timedelta(days=anchor.weekday())
    if re.search('\u4e0a\u4e0a\u5468|\u524d\u4e00\u4e2a\u5b8c\u6574\u5468', query):
        return (current_week_start - timedelta(days=8)).isoformat()
    if re.search('\u4e0a\u4e00\u5b8c\u6574(?:\u6570\u636e|\u81ea\u7136)?\u5468|\u4e0a\u4e2a\u5b8c\u6574(?:\u6570\u636e|\u81ea\u7136)?\u5468|\u4e0a\u5468', query):
        return (current_week_start - timedelta(days=1)).isoformat()
    if re.search('\u4e0a\u4e2a\u6708|\u4e0a\u6708', query):
        return (anchor.replace(day=1) - timedelta(days=1)).isoformat()
    return anchor.isoformat()


def extract_date_range(query: str, today: date_type | None = None) -> tuple[str, str]:
    """Return an explicit evidence range when the query contains one.

    The second value always remains the point-in-time cutoff used by existing
    callers.  The first value is empty for single-date and relative-date
    requests so legacy lookback behavior remains available.
    """
    month_range = _explicit_month_range(query)
    if month_range:
        return month_range
    numeric_range = re.search(
        r"(?P<sy>20\d{2})[-/.](?P<sm>\d{1,2})[-/.](?P<sd>\d{1,2})\s*"
        '(?:\u81f3|\u5230|to|through|—|–|~|～|-)\\s*'
        r"(?:(?P<ey>20\d{2})[-/.])?(?P<em>\d{1,2})[-/.](?P<ed>\d{1,2})",
        query,
        flags=re.I,
    )
    if numeric_range:
        start_year = int(numeric_range.group("sy"))
        start_month = int(numeric_range.group("sm"))
        end_month = int(numeric_range.group("em"))
        end_year = int(numeric_range.group("ey") or start_year)
        if not numeric_range.group("ey") and end_month < start_month:
            end_year += 1
        start = _valid_iso_date(start_year, start_month, int(numeric_range.group("sd")))
        end = _valid_iso_date(end_year, end_month, int(numeric_range.group("ed")))
        if start and end:
            return start, end

    chinese_range = re.search(
        '(?P<sy>20\\d{2})\\s*\u5e74\\s*(?P<sm>\\d{1,2})\\s*\u6708\\s*(?P<sd>\\d{1,2})\\s*(?:\u65e5|\u53f7)?\\s*'
        '(?:\u81f3|\u5230|—|–|~|～|-)\\s*'
        '(?:(?P<ey>20\\d{2})\\s*\u5e74\\s*)?(?:(?P<em>\\d{1,2})\\s*\u6708\\s*)?(?P<ed>\\d{1,2})\\s*(?:\u65e5|\u53f7)?',
        query,
    )
    if chinese_range:
        start_year = int(chinese_range.group("sy"))
        start_month = int(chinese_range.group("sm"))
        end_month = int(chinese_range.group("em") or start_month)
        end_year = int(chinese_range.group("ey") or start_year)
        if not chinese_range.group("ey") and end_month < start_month:
            end_year += 1
        start = _valid_iso_date(start_year, start_month, int(chinese_range.group("sd")))
        end = _valid_iso_date(end_year, end_month, int(chinese_range.group("ed")))
        if start and end:
            return start, end

    english_months = {
        name.lower(): index
        for index, names in enumerate(
            (
                (),
                ("January", "Jan"), ("February", "Feb"), ("March", "Mar"), ("April", "Apr"),
                ("May",), ("June", "Jun"), ("July", "Jul"), ("August", "Aug"),
                ("September", "Sep", "Sept"), ("October", "Oct"), ("November", "Nov"), ("December", "Dec"),
            )
        )
        for name in names
    }
    # In a range such as November 1 to December 11, 2026, the trailing
    # year applies to both dates unless the first month crosses New Year.
    months = "|".join(sorted(english_months, key=len, reverse=True))
    written = re.search(
        rf"\b(?P<sm>{months})\.?\s+(?P<sd>\d{{1,2}})(?:st|nd|rd|th)?"
        r"(?:,?\s+(?P<sy>20\d{2}))?\s*(?:to|through|—|–|~|-)\s*"
        rf"(?:(?P<em>{months})\.?\s+)?(?P<ed>\d{{1,2}})(?:st|nd|rd|th)?,?\s+(?P<ey>20\d{{2}})\b",
        query,
        flags=re.I,
    )
    if written:
        sm = english_months[written["sm"].lower()]
        em = english_months[(written["em"] or written["sm"]).lower()]
        ey = int(written["ey"])
        sy = int(written["sy"]) if written["sy"] else ey - int(sm > em)
        start = _valid_iso_date(sy, sm, int(written["sd"]))
        end = _valid_iso_date(ey, em, int(written["ed"]))
        if start and end and start <= end:
            return start, end

    return "", extract_date(query, today)


def safe_query_id(query: str) -> str:
    digest = hashlib.sha1(query.encode("utf-8")).hexdigest()[:12]
    return f"query_{digest}"


def domain_runtime_dir(domain_key: str) -> Path:
    return RUNTIME_ROOT / domain_key


def find_case_file(dataset: str) -> Path | None:
    if not dataset:
        return None
    data_dir = FINLDP_ROOT / dataset / "data"
    if not data_dir.exists():
        return None
    preferred = data_dir / "case_1.csv"
    if preferred.exists():
        return preferred
    files = sorted(data_dir.glob("case_*.csv"), key=lambda path: path.name)
    return files[0] if files else None


def find_dataset_dir(dataset: str) -> Path | None:
    if not dataset:
        return None
    data_dir = FINLDP_ROOT / dataset / "data"
    return data_dir if data_dir.exists() else None


def read_case_rows(path: Path | None) -> tuple[list[str], list[dict[str, str]]]:
    if path is None:
        return GENERAL_COLUMNS, []
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        rows = [{key: str(value or "") for key, value in row.items()} for row in reader]
        columns = [name for name in (reader.fieldnames or []) if name and name != "report_id"]
    return columns or GENERAL_COLUMNS, rows[:2]


def excerpt_for_column(rows: list[dict[str, str]], column: str) -> str:
    for row in rows:
        value = re.sub(r"\s+", " ", row.get(column, "")).strip()
        if value:
            return value[:220]
    return ""


def material_names(label: str, spec: dict[str, Any]) -> list[str]:
    values = [label, *SECTION_ALIASES.get(label, []), *spec.get("aliases", [])[:5]]
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        item = str(value).strip()
        if item and item not in seen:
            seen.add(item)
            result.append(item)
    return result


def sequence_from_csv_schema(document_id: str, columns: list[str], rows: list[dict[str, str]], spec: dict[str, Any]) -> dict[str, Any]:
    children = [f"1.{index}" for index in range(1, len(columns) + 1)]
    states: list[dict[str, Any]] = [
        {
            "node_id": "1",
            "node_type": "root",
            "template_description": f"{spec['title']}\u62a5\u544a\u7ed3\u6784",
            "level": 0,
            "parent": None,
            "children": children,
            "content_guideline": f"\u7ec4\u7ec7 {spec['domain']} \u62a5\u544a\u7684\u6574\u4f53\u5199\u4f5c\u903b\u8f91。",
            "required_materials": [],
            "length": 0,
        }
    ]
    for index, column in enumerate(columns, start=1):
        excerpt = excerpt_for_column(rows, column)
        states.append(
            {
                "node_id": f"1.{index}",
                "node_type": "leaf",
                "template_description": column,
                "level": 1,
                "parent": "1",
                "children": [],
                "content_guideline": (
                    f"\u56f4\u7ed5“{column}”\u751f\u6210 {spec['domain']} \u62a5\u544a\u6bb5\u843d。"
                    f"\u53ef\u4f7f\u7528\u7684\u72b6\u6001\u522b\u540d\u548c\u6750\u6599\u8981\u6c42\u5305\u62ec：{', '.join(material_names(column, spec))}。"
                    + (f" \u5386\u53f2\u6837\u4f8b\u7247\u6bb5：{excerpt}" if excerpt else "")
                ),
                "required_materials": material_names(column, spec),
                "length": max(80, len(excerpt)),
            }
        )
    return {
        "document_id": document_id,
        "language": "zh",
        "template_description": f"{spec['title']}\u62a5\u544a",
        "structure_pattern": {
            "reasoning_logic": "\u6309\u7167\u5386\u53f2\u62a5\u544a\u680f\u76ee\u987a\u5e8f\u7ec4\u7ec7：\u4e8b\u5b9e/\u6570\u636e -> \u5206\u6790 -> \u5224\u65ad/\u98ce\u9669。",
            "node_types": ["root", "child", "leaf"],
        },
        "state_sequence": states,
        "material_requirements_summary": sorted({item for node in states for item in node["required_materials"]}),
        "usage_instruction": {},
    }


def bootstrap_artifacts(
    output_dir: Path,
    domain_key: str,
    spec: dict[str, Any],
    reason: str,
    options: RuntimeOptions | None = None,
) -> dict[str, str]:
    output_dir.mkdir(parents=True, exist_ok=True)
    options = options or RuntimeOptions()
    csv_path = find_case_file(spec.get("dataset", ""))
    columns, rows = read_case_rows(csv_path)
    seq_a = sequence_from_csv_schema("schema_row_0", columns, rows[:1], spec)
    seq_b = sequence_from_csv_schema("schema_row_1", columns, rows[1:2] or rows[:1], spec)
    matches = [StateMatch(index, index, 1.0) for index in range(len(seq_a["state_sequence"]))]
    template = build_global_template(
        report_pair_id=f"{domain_key}_bootstrap",
        seq_a=seq_a,
        seq_b=seq_b,
        matches=matches,
        theta=1.0,
    )
    template.setdefault("logicrag_metadata", {})
    template["logicrag_metadata"].update(
        {
            "artifact_mode": "bootstrap",
            "bootstrap_reason": reason,
            "source_csv": str(csv_path) if csv_path else "",
            "note": "This cache uses LogicRAG document_learner builders but skips LLM state extraction because source learning was unavailable.",
        }
    )
    embedder = make_embedding_provider(options)
    index = build_embedding_index(template, embedder)
    paths = {
        "document_a_state_sequence": str(output_dir / "document_a_state_sequence.json"),
        "document_b_state_sequence": str(output_dir / "document_b_state_sequence.json"),
        "global_template": str(output_dir / "global_template.json"),
        "state_index": str(output_dir / "state_index.json"),
        "manifest": str(output_dir / "run_manifest.json"),
    }
    save_json(seq_a, paths["document_a_state_sequence"])
    save_json(seq_b, paths["document_b_state_sequence"])
    save_json(template, paths["global_template"])
    save_json(index, paths["state_index"])
    save_json(
        {
            "artifact_mode": "bootstrap",
            "domain_key": domain_key,
            "csv": str(csv_path) if csv_path else "",
            "fallback_reason": reason,
            "embedding_backend": index.get("embedding_backend", ""),
            "embedding_model": index.get("embedding_model", ""),
            "outputs": paths,
        },
        paths["manifest"],
    )
    return paths


def build_autologic_artifacts(
    output_dir: Path,
    domain_key: str,
    spec: dict[str, Any],
    options: RuntimeOptions,
    *,
    rebuild_reason: str,
) -> dict[str, str]:
    data_dir = find_dataset_dir(spec.get("dataset", ""))
    if data_dir is None:
        raise ValueError(f"No historical corpus found for {spec['domain']}.")

    frequency_threshold = float(os.environ.get("AUTOLOGIC_FREQUENCY_THRESHOLD", "0.03"))
    max_files = FULL_CORPUS_CASE_LIMIT
    template, induction_summary = induce_condition_labeled_dfa(
        data_dir=data_dir,
        domain=spec["domain"],
        domain_key=domain_key,
        frequency_threshold=frequency_threshold,
        max_files=max_files,
    )
    template.setdefault("logicrag_metadata", {})
    template["logicrag_metadata"].update(
        {
            "artifact_mode": "autologic-offline",
            "induction_profile": FULL_CORPUS_PROFILE,
            "case_file_limit": max_files,
            "rebuild_reason": rebuild_reason,
            "source_code": str(LOGICRAG_CODE_ROOT / "autologic_learner.py"),
        }
    )
    index = build_embedding_index(template, make_embedding_provider(options))
    output_dir.mkdir(parents=True, exist_ok=True)
    paths = {
        "global_template": str(output_dir / "global_template.json"),
        "state_index": str(output_dir / "state_index.json"),
        "induction_summary": str(output_dir / "induction_summary.json"),
        "manifest": str(output_dir / "run_manifest.json"),
    }
    save_json(template, paths["global_template"])
    save_json(index, paths["state_index"])
    save_json(induction_summary, paths["induction_summary"])
    save_json(
        {
            "artifact_mode": "autologic-offline",
            "schema_version": AUTOLOGIC_SCHEMA_VERSION,
            "induction_profile": FULL_CORPUS_PROFILE,
            "case_file_limit": max_files,
            "domain_key": domain_key,
            "historical_corpus": str(data_dir),
            "historical_document_count": induction_summary["document_count"],
            "historical_case_file_count": induction_summary["case_file_count"],
            "sequence_pattern_count": induction_summary["sequence_pattern_count"],
            "frequency_threshold": frequency_threshold,
            "embedding_backend": index.get("embedding_backend", ""),
            "embedding_model": index.get("embedding_model", ""),
            "rebuild_reason": rebuild_reason,
            "outputs": paths,
        },
        paths["manifest"],
    )
    return paths


def rebuild_state_index(output_dir: Path, template: dict[str, Any], options: RuntimeOptions, reason: str) -> dict[str, Any]:
    index = build_embedding_index(template, make_embedding_provider(options))
    save_json(index, output_dir / "state_index.json")
    manifest_path = output_dir / "run_manifest.json"
    manifest = load_json(manifest_path) if manifest_path.exists() else {}
    manifest["embedding_backend"] = index.get("embedding_backend", "")
    manifest["embedding_model"] = index.get("embedding_model", "")
    manifest["embedding_rebuilt_reason"] = reason
    save_json(manifest, manifest_path)
    return index


def index_backend(output_dir: Path) -> str:
    index_path = output_dir / "state_index.json"
    if not index_path.exists():
        return ""
    try:
        return str(load_json(index_path).get("embedding_backend", ""))
    except Exception:  # noqa: BLE001 - corrupt cache should be rebuilt by the caller.
        return ""


def artifact_paths(output_dir: Path) -> dict[str, Path]:
    return {
        "template": output_dir / "global_template.json",
        "index": output_dir / "state_index.json",
        "manifest": output_dir / "run_manifest.json",
    }


def artifacts_ready(output_dir: Path) -> bool:
    paths = artifact_paths(output_dir)
    return paths["template"].exists() and paths["index"].exists()


def template_health(template: dict[str, Any]) -> dict[str, Any]:
    nodes = template.get("node_template", {}).get("nodes", [])
    edges = template.get("structure_pattern", {}).get("transitions", [])
    if not isinstance(nodes, list):
        nodes = []
    if not isinstance(edges, list):
        edges = []
    roots = [node for node in nodes if node.get("parent") is None]
    roots_with_children = [node for node in roots if node.get("children")]
    labels = [node_label(node) for node in nodes]
    dfa = template.get("dfa", {}) if isinstance(template.get("dfa", {}), dict) else {}
    is_condition_dfa = dfa.get("kind") == "condition-labeled-semantic-dfa"
    outgoing_counts: dict[str, int] = {}
    for edge in edges:
        source = str(edge.get("source", ""))
        outgoing_counts[source] = outgoing_counts.get(source, 0) + 1
    branching_states = [state for state, count in outgoing_counts.items() if count > 1]
    issues = []
    if len(nodes) < 3:
        issues.append(f"only {len(nodes)} state(s)")
    if not edges:
        issues.append("no transitions")
    if not roots_with_children:
        issues.append("no root state with children")
    if is_condition_dfa:
        if not dfa.get("deterministic"):
            issues.append("DFA is not marked deterministic")
        if not dfa.get("initial_state"):
            issues.append("missing initial state")
        if not dfa.get("final_states"):
            issues.append("missing final states")
        if any(not edge.get("condition_symbol") for edge in edges):
            issues.append("transition without normalized condition")
        transition_keys = [(str(edge.get("source")), str(edge.get("condition_symbol"))) for edge in edges]
        if len(transition_keys) != len(set(transition_keys)):
            issues.append("non-deterministic state-condition pair")
    return {
        "ok": not issues,
        "state_count": len(nodes),
        "transition_count": len(edges),
        "root_count": len(roots),
        "branching_state_count": len(branching_states),
        "condition_count": len(dfa.get("alphabet", [])) if is_condition_dfa else 0,
        "schema_version": template.get("logicrag_metadata", {}).get("schema_version", ""),
        "method": template.get("logicrag_metadata", {}).get("method", ""),
        "deterministic": bool(dfa.get("deterministic")) if is_condition_dfa else False,
        "labels": labels,
        "issues": issues,
    }


def repair_with_bootstrap(
    output_dir: Path,
    domain_key: str,
    spec: dict[str, Any],
    reason: str,
    *,
    options: RuntimeOptions | None = None,
    source_template: dict[str, Any] | None = None,
    source_index: dict[str, Any] | None = None,
) -> None:
    if source_template:
        save_json(source_template, output_dir / "global_template.source_degenerate.json")
    if source_index:
        save_json(source_index, output_dir / "state_index.source_degenerate.json")

    paths = bootstrap_artifacts(output_dir, domain_key, spec, reason, options=options)
    template = load_json(paths["global_template"])
    template.setdefault("logicrag_metadata", {})
    template["logicrag_metadata"]["artifact_mode"] = "source-repaired"
    template["logicrag_metadata"]["source_repair_reason"] = reason
    save_json(template, paths["global_template"])

    manifest = load_json(paths["manifest"])
    manifest["artifact_mode"] = "source-repaired"
    manifest["fallback_reason"] = reason
    manifest["source_repaired"] = True
    save_json(manifest, paths["manifest"])


def ensure_artifacts(domain_key: str, spec: dict[str, Any], options: RuntimeOptions) -> dict[str, Any]:
    output_dir = domain_runtime_dir(domain_key)
    dataset_available = find_dataset_dir(spec.get("dataset", "")) is not None
    rebuild_requested = options.force_relearn or options.source_learning

    if artifacts_ready(output_dir) and not rebuild_requested:
        manifest = load_json(output_dir / "run_manifest.json") if (output_dir / "run_manifest.json").exists() else {}
        template = load_json(output_dir / "global_template.json")
        metadata = template.get("logicrag_metadata", {})
        schema_current = metadata.get("schema_version") == AUTOLOGIC_SCHEMA_VERSION
        health = template_health(template)

        profile_current = metadata.get("induction_profile") == FULL_CORPUS_PROFILE
        corpus_complete = int(manifest.get("historical_case_file_count") or 0) >= FULL_CORPUS_CASE_LIMIT
        if dataset_available and (not schema_current or not health["ok"] or not profile_current or not corpus_complete):
            legacy_path = output_dir / "global_template.legacy.json"
            if not legacy_path.exists():
                save_json(template, legacy_path)
            reasons = []
            if not schema_current:
                reasons.append(f"cached schema is {metadata.get('schema_version') or 'legacy'}")
            if not health["ok"]:
                reasons.append(", ".join(health["issues"]))
            if not profile_current:
                reasons.append("cached DFA uses the sampled induction profile")
            if not corpus_complete:
                reasons.append(
                    f"cached DFA covers {manifest.get('historical_case_file_count') or 0} case files, expected {FULL_CORPUS_CASE_LIMIT}"
                )
            reason = "AutoLogic cache migration: " + "; ".join(reasons)
            build_autologic_artifacts(output_dir, domain_key, spec, options, rebuild_reason=reason)
            rebuilt_template = load_json(output_dir / "global_template.json")
            return {
                "output_dir": output_dir,
                "artifact_mode": "autologic-offline",
                "learning_error": "",
                "rebuilt": True,
                "health": template_health(rebuilt_template),
            }

        desired_backend = desired_index_backend(options)
        current_backend = index_backend(output_dir)
        if current_backend != desired_backend:
            reason = f"Cached state_index embedding backend is {current_backend or 'missing'}, expected {desired_backend}."
            rebuilt_index = rebuild_state_index(output_dir, template, options, reason)
            return {
                "output_dir": output_dir,
                "artifact_mode": metadata.get("artifact_mode") or manifest.get("artifact_mode") or "cache",
                "learning_error": reason if rebuilt_index.get("embedding_backend") != desired_backend else "",
                "rebuilt": True,
                "health": health,
            }
        return {
            "output_dir": output_dir,
            "artifact_mode": metadata.get("artifact_mode") or manifest.get("artifact_mode") or "cache",
            "learning_error": "",
            "rebuilt": False,
            "health": health,
        }

    if dataset_available:
        reason = "User requested offline DFA re-induction." if rebuild_requested else "No current AutoLogic DFA cache was found."
        build_autologic_artifacts(output_dir, domain_key, spec, options, rebuild_reason=reason)
        template = load_json(output_dir / "global_template.json")
        return {
            "output_dir": output_dir,
            "artifact_mode": "autologic-offline",
            "learning_error": "",
            "rebuilt": True,
            "health": template_health(template),
        }

    reason = "No historical corpus is available for the general domain; using the generic compatibility DFA."
    bootstrap_artifacts(output_dir, domain_key, spec, reason, options=options)
    return {
        "output_dir": output_dir,
        "artifact_mode": "generic-compatibility",
        "learning_error": reason,
        "rebuilt": True,
        "health": template_health(load_json(output_dir / "global_template.json")),
    }


def query_for_language(query: str, options: RuntimeOptions) -> str:
    if options.language != "en":
        return query
    lowered = query.lower()
    matched_labels = [
        chinese for chinese, english in ENGLISH_STATE_LABELS.items()
        if any(token in lowered for token in re.findall(r"[a-z]{4,}", english.lower()))
    ]
    return query if not matched_labels else f"{query}\nSemantic state aliases: {'、'.join(matched_labels)}"


def run_query_stage(query: str, tau: float, output_dir: Path, options: RuntimeOptions, *, template=None, intents=None, rank_only=False) -> dict[str, Any]:
    output_path = output_dir / f"{safe_query_id(query)}_query_subtree.json"
    embedding = embedding_runtime_config()
    stage_args = SimpleNamespace(
        rank_only=rank_only,
        query=query_for_language(query, options),
        tau=tau,
        template=str(output_dir / "global_template.json"),
        index=str(output_dir / "state_index.json"),
        output=str(output_path),
        preview_top_k=options.preview_top_k,
        fallback_top_k=options.fallback_top_k,
        allow_empty_match=True,
        embedding_model=embedding["model"],
        embedding_base_url=embedding["base_url"],
        embedding_batch_size=embedding["batch_size"],
        local_embedding_only=options.local_embedding_only,
    )
    if template is not None:
        # Avoid overwriting a shared embedding index when a local demo and a live task run together.
        embedder = make_embedding_provider(options)
        path = output_dir / "state_index.json"
        index = load_json(path) if path.is_file() else {}
        if (index.get("embedding_backend") != desired_index_backend(options)
                or (not options.local_embedding_only and index.get("embedding_model")!=embedding["model"])):
            index = build_embedding_index(template,embedder)
        if index["embedding_backend"]=="local-hash":
            embedder.allow_api = False
            embedder.local_dim = index["embedding_dimension"]
        vector = embedder.embed_texts([stage_args.query])[0]
        if embedder.backend != index["embedding_backend"] or len(vector)!=index["embedding_dimension"]:
            embedder.allow_api = False
            index = build_embedding_index(template,embedder)
            vector = embedder.embed_texts([stage_args.query])[0]
        subtree = match_query(stage_args,template,index,vector,intents)
        subtree["query_processing_metadata"]["embedding_backend"] = index["embedding_backend"]
        return subtree
    return run_query_processing(stage_args)


def english_label(value: str) -> str:
    output = str(value)
    label_phrases = {
        **ENGLISH_STATE_LABELS,
        "\u6709\u8272\u91d1\u5c5e": "Base Metals",
        "\u8d35\u91d1\u5c5e": "Precious Metals",
        "\u519c\u4ea7\u54c1": "Agriculture",
        "\u68c9\u82b1": "Cotton",
        "\u5b8f\u89c2": "Macro",
    }
    for chinese, english in sorted(label_phrases.items(), key=lambda item: len(item[0]), reverse=True):
        output = output.replace(chinese, english)
    return re.sub(r"(?<=[A-Za-z])(?=Report Task Entry)", " ", output)


def english_condition(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    output = value
    phrases = {
        "\u7528\u6237\u610f\u56fe\u8981\u6c42": "User intent requests ",
        "\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Supply conditions weaken or decline; transition to ",
        "\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Supply conditions strengthen or increase; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u51fa\u73b0，\u8f6c\u5165": "A price trend emerges; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Prices strengthen or increase; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Prices weaken or decline; transition to ",
        "Price Trend\u51fa\u73b0，\u8f6c\u5165": "A price trend emerges; transition to ",
        "Macro Growth\u51fa\u73b0，\u8f6c\u5165": "Macro growth is present; transition to ",
        "Strategy Signal\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Strategy signal strengthens; transition to ",
        "Market Liquidity\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Market liquidity strengthens; transition to ",
        "Supply Change\u51fa\u73b0，\u8f6c\u5165": "A supply change is present; transition to ",
        "\u5b8f\u89c2\u589e\u957f\u51fa\u73b0，\u8f6c\u5165": "Macro growth is present; transition to ",
        "Macro\u589e\u957f\u51fa\u73b0，\u8f6c\u5165": "Macro growth is present; transition to ",
        "\u7b56\u7565\u4fe1\u53f7\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Strategy signal strengthens; transition to ",
        "\u5e02\u573a\u6d41\u52a8\u6027\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Market liquidity strengthens; transition to ",
        "\u4f9b\u7ed9\u53d8\u5316\u51fa\u73b0，\u8f6c\u5165": "A supply change is present; transition to ",
        "\u98ce\u9669\u4fe1\u53f7\u6ce2\u52a8/\u4e0d\u786e\u5b9a，\u8f6c\u5165": "Risk signals fluctuate or remain uncertain; transition to ",
        "\u9700\u6c42\u53d8\u5316\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Demand conditions weaken or decline; transition to ",
        "\u9700\u6c42\u53d8\u5316\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Demand conditions strengthen or increase; transition to ",
        "\u7a33\u5b9a\u8f6c\u79fb": "Stable transition",
        "\u552f\u4e00\u7a33\u5b9a\u540e\u7ee7，\u76f4\u63a5\u8f6c\u79fb": "Only stable successor; direct transition",
        "\u7528\u6237\u5b9a\u4e49\u8f6c\u79fb": "User-defined transition",
    }
    for chinese, english in sorted(phrases.items(), key=lambda item: len(item[0]), reverse=True):
        output = output.replace(chinese, english)
    for chinese, english in sorted(ENGLISH_STATE_LABELS.items(), key=lambda item: len(item[0]), reverse=True):
        output = output.replace(chinese, english)
    return output


def english_internal_text(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    output = value
    phrases = {
        "\u7528\u6237\u610f\u56fe": "User Intent", "\u9700\u6c42\u8303\u56f4": "Scope",
        "\u65f6\u95f4\u8303\u56f4": "Time Window", "\u9608\u503c\u914d\u7f6e": "Thresholds",
        "\u9700\u6c42\u53d8\u5316\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Demand conditions strengthen or increase; transition to ",
        "\u9700\u6c42\u53d8\u5316\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Demand conditions weaken or decline; transition to ",
        "\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Supply conditions strengthen or increase; transition to ",
        "\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Supply conditions weaken or decline; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Prices strengthen or increase; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Prices weaken or decline; transition to ",
        "\u4ef7\u683c\u8d70\u52bf\u51fa\u73b0，\u8f6c\u5165": "A price trend emerges; transition to ",
        "\u5b8f\u89c2\u589e\u957f\u51fa\u73b0，\u8f6c\u5165": "Macro growth is present; transition to ",
        "\u7b56\u7565\u4fe1\u53f7\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Strategy signal strengthens; transition to ",
        "\u5e02\u573a\u6d41\u52a8\u6027\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Market liquidity strengthens; transition to ",
        "\u4f9b\u7ed9\u53d8\u5316\u51fa\u73b0，\u8f6c\u5165": "A supply change is present; transition to ",
        "\u98ce\u9669\u4fe1\u53f7\u6ce2\u52a8/\u4e0d\u786e\u5b9a，\u8f6c\u5165": "Risk signals fluctuate or remain uncertain; transition to ",
        "\u8bc1\u636e\u6c47\u5408\u4e0e\u5b8c\u6574\u6027\u6821\u9a8c": "Evidence Aggregation and Completeness Validation",
        "\u6bb5\u843d\u8f93\u51fa\u4e0e\u6458\u8981\u4f20\u9012": "Section Output and Summary Handoff",
        "\u63a5\u6536": "Receive ",
        "\u7684\u4e0a\u6e38\u6458\u8981、\u7528\u6237\u7ea6\u675f\u548c\u8fd0\u884c\u53c2\u6570": " upstream summaries, user constraints, and runtime parameters",
        "\u5408\u5e76\u72b6\u6001\u6750\u6599，\u68c0\u67e5\u6765\u6e90、\u622a\u6b62\u65e5\u671f、\u7f3a\u5931\u503c\u548c\u8bb0\u5f55\u5b8c\u6574\u6027": "Merge state materials and validate sources, cutoff dates, missing values, and record completeness",
        "\u6309\u7167\u72b6\u6001\u5199\u4f5c\u89c4\u5219\u7ec4\u7ec7\u4e8b\u5b9e、\u5224\u65ad\u548c\u8fb9\u754c\u8bf4\u660e": "Organize facts, judgments, and limitations according to the state writing rules",
        "\u590d\u6838\u6570\u5b57、\u6765\u6e90、\u65f6\u95f4\u53e3\u5f84\u53ca\u76f8\u4e92\u51b2\u7a81\u7684\u8bc1\u636e": "Validate figures, sources, time conventions, and conflicting evidence",
        "\u8f93\u51fa\u5b8c\u6574\u6bb5\u843d，\u53ea\u5411\u540e\u7ee7\u72b6\u6001\u4f20\u9012\u7ed3\u8bba\u548c\u8bc1\u636e\u8fb9\u754c": "Output the complete section and pass only conclusions and evidence limitations to successor states",
        "\u72b6\u6001\u5165\u53e3": "State Entry",
        "\u8bc1\u636e\u6821\u9a8c": "Evidence Validation",
        "\u6458\u8981\u4f20\u9012": "Summary Handoff",
        "\u9700\u6c42\u53d8\u5316": "Demand Change",
        "\u7b56\u7565\u4fe1\u53f7": "Strategy Signal",
        "\u4f9b\u7ed9\u53d8\u5316": "Supply Change",
        "\u5b8f\u89c2\u589e\u957f": "Macro Growth",
        "\u5229\u7387\u4e0e\u6c47\u7387": "Rates and FX",
        "\u4ef7\u683c\u8d70\u52bf": "Price Trend",
        "\u98ce\u9669\u4fe1\u53f7": "Risk Signal",
        "\u5e02\u573a\u6d41\u52a8\u6027": "Market Liquidity",
        "\u76f8\u5173\u4e8b\u5b9e\u4e0e\u6570\u636e": " Supporting Facts and Data",
        "\u653f\u7b56\u4e0e\u4e8b\u4ef6": "Policy and Events",
        "\u5e93\u5b58\u53d8\u5316": "Inventory Change",
        "\u51fa\u73b0 / \u88ab\u63d0\u53ca": "Present / Mentioned",
        "\u8d70\u5f3a / \u589e\u52a0": "Strengthening / Increasing",
        "\u8d70\u5f31 / \u51cf\u5c11": "Weakening / Decreasing",
        "\u6ce2\u52a8 / \u4e0d\u786e\u5b9a": "Volatile / Uncertain",
        "\u8fdb\u5165\u6761\u4ef6": "Entry Condition",
        "\u79bb\u5f00\u6761\u4ef6": "Exit Condition",
        "\u751f\u6210": "Generate ",
        "\u5f15\u7528\u4e0e\u51b2\u7a81\u590d\u6838": "Citation and Conflict Review",
    }
    for chinese, english in sorted(phrases.items(), key=lambda item: len(item[0]), reverse=True):
        output = output.replace(chinese, english)
    return english_condition(output).replace("。", ".")


def localize_frontend_template(template: dict[str, Any], language: str) -> dict[str, Any]:
    if language != "en":
        return template
    for node in template.get("nodes", []):
        node["label"] = english_label(str(node.get("label", "")))
        node["guideline"] = (
            f"Write a standalone {node['label']} section using verifiable state-level evidence. "
            "Follow the semantic pattern learned from the source corpus; source-language examples remain preserved in the training cache."
        )
        if isinstance(node.get("materials"), list):
            node["materials"] = [english_internal_text(item) for item in node["materials"]]
        internal_dfa = node.get("internal_dfa")
        if isinstance(internal_dfa, dict):
            for internal_state in internal_dfa.get("states", []) if isinstance(internal_dfa.get("states"), list) else []:
                internal_state["label"] = english_internal_text(internal_state.get("label", ""))
                internal_state["detail"] = english_internal_text(internal_state.get("detail", ""))
            for transition in internal_dfa.get("transitions", []) if isinstance(internal_dfa.get("transitions"), list) else []:
                transition["condition"] = english_internal_text(transition.get("condition", ""))
            for pattern in internal_dfa.get("sequence_patterns", []) if isinstance(internal_dfa.get("sequence_patterns"), list) else []:
                if isinstance(pattern.get("states"), list):
                    pattern["states"] = [english_label(str(item)) for item in pattern["states"]]
    transition_sets = [
        template.get("structure_pattern", {}).get("transitions", []),
        template.get("edges", []),
    ]
    seen_transition_ids: set[int] = set()
    for edge in [item for transition_set in transition_sets if isinstance(transition_set, list) for item in transition_set]:
        if id(edge) in seen_transition_ids:
            continue
        seen_transition_ids.add(id(edge))
        for key in ("condition_label", "label", "predicate"):
            if key in edge:
                edge[key] = english_condition(edge.get(key))
        condition = edge.get("condition")
        if isinstance(condition, dict):
            for key in ("label", "predicate"):
                if key in condition:
                    condition[key] = english_condition(condition.get(key))
            if isinstance(condition.get("top_normalized_events"), list):
                condition["top_normalized_events"] = [english_condition(item) for item in condition["top_normalized_events"]]
    return template


def node_label(node: dict[str, Any]) -> str:
    return str(node.get("template_description") or node.get("label") or node.get("node_id") or "")


def logicrag_edges(template: dict[str, Any]) -> list[dict[str, Any]]:
    edges = template.get("structure_pattern", {}).get("transitions", [])
    return edges if isinstance(edges, list) else []


def edge_id(edge: dict[str, Any], index: int) -> str:
    return str(edge.get("id") or f"E{index}")


def internal_event_label(event: str) -> str:
    parts = str(event).split(".")
    subject_key = ".".join(parts[:-1]) if len(parts) > 1 else str(event)
    signal_key = parts[-1] if parts else "present"
    subjects = {
        "market.price": "\u4ef7\u683c\u8d70\u52bf",
        "fundamentals.demand": "\u9700\u6c42\u53d8\u5316",
        "fundamentals.supply": "\u4f9b\u7ed9\u53d8\u5316",
        "macro.rates_fx": "\u5229\u7387\u4e0e\u6c47\u7387",
        "macro.growth": "\u5b8f\u89c2\u589e\u957f",
        "risk.signal": "\u98ce\u9669\u4fe1\u53f7",
        "strategy.signal": "\u7b56\u7565\u4fe1\u53f7",
        "query.intent": "\u7528\u6237\u610f\u56fe",
    }
    signals = {
        "up": "\u8d70\u5f3a / \u589e\u52a0",
        "down": "\u8d70\u5f31 / \u51cf\u5c11",
        "volatile": "\u6ce2\u52a8 / \u4e0d\u786e\u5b9a",
        "present": "\u51fa\u73b0 / \u88ab\u63d0\u53ca",
        "stable": "\u7a33\u5b9a",
    }
    return f"{subjects.get(subject_key, subject_key)} · {signals.get(signal_key, signal_key)}"


def build_internal_dfa(
    node: dict[str, Any],
    edges: list[dict[str, Any]],
    induction_summary: dict[str, Any] | None = None,
) -> dict[str, Any]:
    node_id = str(node.get("node_id", ""))
    node_name = node_label(node)
    node_support = int(node.get("support_documents") or 0)
    adjacent_edges = [
        edge for edge in edges
        if str(edge.get("source", "")) == node_id or str(edge.get("target", "")) == node_id
    ]
    states: list[dict[str, Any]] = [
        {
            "id": "I00",
            "stage": "entry",
            "label": "\u72b6\u6001\u5165\u53e3",
            "detail": f"\u63a5\u6536“{node_name}”\u7684\u4e0a\u6e38\u6458\u8981、\u7528\u6237\u7ea6\u675f\u548c\u8fd0\u884c\u53c2\u6570。",
            "support_documents": node_support,
        }
    ]
    transitions: list[dict[str, Any]] = []

    materials = list(node.get("required_materials", []) or [])
    if not materials and (node.get("node_type") == "root" or int(node.get("level") or 0) == 0):
        materials = ["\u7528\u6237\u610f\u56fe (query.intent)", "\u9700\u6c42\u8303\u56f4 (query.scope)", "\u65f6\u95f4\u8303\u56f4 (query.time_range)", "\u9608\u503c\u914d\u7f6e (runtime.thresholds)"]
    material_ids: list[str] = []
    for index, material in enumerate(materials, start=1):
        state_id = f"M{index:02d}"
        material_ids.append(state_id)
        states.append(
            {
                "id": state_id,
                "stage": "material",
                "label": str(material).split(" (")[0],
                "detail": str(material),
                "support_documents": node_support,
            }
        )
        transitions.append({"source": "I00", "target": state_id, "condition": "required binding", "support_documents": node_support})

    states.append(
        {
            "id": "V00",
            "stage": "evidence",
            "label": "\u8bc1\u636e\u6c47\u5408\u4e0e\u5b8c\u6574\u6027\u6821\u9a8c",
            "detail": "\u5408\u5e76\u72b6\u6001\u6750\u6599，\u68c0\u67e5\u6765\u6e90、\u622a\u6b62\u65e5\u671f、\u7f3a\u5931\u503c\u548c\u8bb0\u5f55\u5b8c\u6574\u6027。",
            "support_documents": node_support,
        }
    )
    if material_ids:
        transitions.extend(
            {"source": state_id, "target": "V00", "condition": "binding ready", "support_documents": node_support}
            for state_id in material_ids
        )
    else:
        transitions.append({"source": "I00", "target": "V00", "condition": "context ready", "support_documents": node_support})

    event_support: dict[str, int] = {}
    for edge in adjacent_edges:
        condition = edge.get("condition", {}) if isinstance(edge.get("condition", {}), dict) else {}
        support = int(edge.get("support_documents") or condition.get("historical_support") or 0)
        for event in condition.get("top_normalized_events", []) or []:
            event_name = str(event)
            event_support[event_name] = max(event_support.get(event_name, 0), support)

    event_ids: list[str] = []
    for index, (event, support) in enumerate(event_support.items(), start=1):
        state_id = f"E{index:02d}"
        event_ids.append(state_id)
        states.append(
            {
                "id": state_id,
                "stage": "event",
                "label": internal_event_label(event),
                "detail": event,
                "support_documents": support,
            }
        )
        transitions.append({"source": "V00", "target": state_id, "condition": event, "support_documents": support})

    condition_ids: list[str] = []
    for index, edge in enumerate(adjacent_edges, start=1):
        condition = edge.get("condition", {}) if isinstance(edge.get("condition", {}), dict) else {}
        state_id = f"C{index:02d}"
        condition_ids.append(state_id)
        support = int(edge.get("support_documents") or condition.get("historical_support") or 0)
        direction = "\u8fdb\u5165" if str(edge.get("target", "")) == node_id else "\u79bb\u5f00"
        states.append(
            {
                "id": state_id,
                "stage": "condition",
                "label": f"{direction}\u6761\u4ef6 · {edge.get('condition_label') or condition.get('label') or '\u7a33\u5b9a\u8f6c\u79fb'}",
                "detail": condition.get("predicate") or ("TRUE" if edge.get("direct") else condition.get("mode", "historical condition")),
                "support_documents": support,
            }
        )
        transitions.append({"source": "V00", "target": state_id, "condition": condition.get("predicate") or "TRUE", "support_documents": support})

    states.extend(
        [
            {
                "id": "G00",
                "stage": "generation",
                "label": f"\u751f\u6210“{node_name}”",
                "detail": "\u6309\u7167\u72b6\u6001\u5199\u4f5c\u89c4\u5219\u7ec4\u7ec7\u4e8b\u5b9e、\u5224\u65ad\u548c\u8fb9\u754c\u8bf4\u660e。",
                "support_documents": node_support,
            },
            {
                "id": "Q00",
                "stage": "validation",
                "label": "\u5f15\u7528\u4e0e\u51b2\u7a81\u590d\u6838",
                "detail": "\u590d\u6838\u6570\u5b57、\u6765\u6e90、\u65f6\u95f4\u53e3\u5f84\u53ca\u76f8\u4e92\u51b2\u7a81\u7684\u8bc1\u636e。",
                "support_documents": node_support,
            },
            {
                "id": "O00",
                "stage": "output",
                "label": "\u6bb5\u843d\u8f93\u51fa\u4e0e\u6458\u8981\u4f20\u9012",
                "detail": "\u8f93\u51fa\u5b8c\u6574\u6bb5\u843d，\u53ea\u5411\u540e\u7ee7\u72b6\u6001\u4f20\u9012\u7ed3\u8bba\u548c\u8bc1\u636e\u8fb9\u754c。",
                "support_documents": node_support,
            },
        ]
    )
    branch_ids = event_ids + condition_ids
    if branch_ids:
        transitions.extend(
            {"source": state_id, "target": "G00", "condition": "branch accepted", "support_documents": next((int(item.get("support_documents") or 0) for item in states if item["id"] == state_id), 0)}
            for state_id in branch_ids
        )
    else:
        transitions.append({"source": "V00", "target": "G00", "condition": "evidence ready", "support_documents": node_support})
    transitions.extend(
        [
            {"source": "G00", "target": "Q00", "condition": "draft ready", "support_documents": node_support},
            {"source": "Q00", "target": "O00", "condition": "validation passed", "support_documents": node_support},
        ]
    )

    induction_summary = induction_summary or {}
    related_sequences = [
        sequence for sequence in induction_summary.get("top_sequences", []) or []
        if node_name in (sequence.get("states", []) or [])
    ]
    return {
        "states": states,
        "transitions": transitions,
        "sequence_patterns": related_sequences,
        "source_case_files": int(induction_summary.get("case_file_count") or 0),
        "source_documents": int(induction_summary.get("document_count") or 0),
    }


def graph_positions(nodes: list[dict[str, Any]]) -> dict[str, tuple[int, int]]:
    sorted_nodes = sorted(nodes, key=lambda node: node_sort_key(str(node.get("node_id", ""))))
    levels: dict[int, list[dict[str, Any]]] = {}
    for node in sorted_nodes:
        level = int(node.get("level") or str(node.get("node_id", "")).count("."))
        levels.setdefault(level, []).append(node)

    positions: dict[str, tuple[int, int]] = {}
    x_gap = 230
    y_gap = 112
    for level, level_nodes in sorted(levels.items()):
        total = len(level_nodes)
        start_y = max(48, 280 - ((total - 1) * y_gap) // 2)
        for index, node in enumerate(level_nodes):
            node_id = str(node["node_id"])
            positions[node_id] = (60 + level * x_gap, start_y + index * y_gap)
    return positions


def template_to_frontend(template: dict[str, Any], induction_summary: dict[str, Any] | None = None) -> dict[str, Any]:
    nodes = get_report_nodes(template)
    source_edges = logicrag_edges(template)
    positions = graph_positions(nodes)
    frontend_nodes = []
    for node in nodes:
        node_id = str(node["node_id"])
        x, y = positions.get(node_id, (80, 80))
        frontend_nodes.append(
            {
                "id": node_id,
                "label": node_label(node),
                "type": node.get("node_type", ""),
                "x": x,
                "y": y,
                "guideline": node.get("content_guideline", ""),
                "materials": node.get("required_materials", []),
                "children": [str(child) for child in node.get("children", [])],
                "parent": str(node["parent"]) if node.get("parent") is not None else None,
                "level": node.get("level", 0),
                "support": node.get("support", []),
                "frequency": node.get("state_frequency"),
                "support_documents": node.get("support_documents"),
                "internal_dfa": build_internal_dfa(node, source_edges, induction_summary),
            }
        )

    frontend_edges = []
    for index, edge in enumerate(source_edges):
        condition = edge.get("condition", {}) if isinstance(edge.get("condition", {}), dict) else {}
        frontend_edges.append(
            {
                "id": edge_id(edge, index),
                "source": str(edge.get("source", "")),
                "target": str(edge.get("target", "")),
                "label": edge.get("condition_label") or condition.get("label") or f"{edge.get('source')} -> {edge.get('target')}",
                "condition_symbol": edge.get("condition_symbol") or condition.get("symbol"),
                "condition_label": edge.get("condition_label") or condition.get("label"),
                "predicate": condition.get("predicate"),
                "condition_mode": condition.get("mode"),
                "direct": bool(edge.get("direct") or condition.get("direct")),
                "priority": edge.get("priority") or condition.get("priority"),
                "frequency": edge.get("frequency"),
                "support_documents": edge.get("support_documents"),
                "evidence_schema": condition.get("evidence_schema", []),
                "top_normalized_events": condition.get("top_normalized_events", []),
            }
        )
    max_x = max((node["x"] for node in frontend_nodes), default=900) + 210
    max_y = max((node["y"] for node in frontend_nodes), default=500) + 120
    induction_summary = induction_summary or {}
    return {
        "nodes": frontend_nodes,
        "edges": frontend_edges,
        "viewport": [0, 0, max(980, max_x), max(560, max_y)],
        "induction": {
            "document_count": int(induction_summary.get("document_count") or 0),
            "case_file_count": int(induction_summary.get("case_file_count") or 0),
            "sequence_pattern_count": int(induction_summary.get("sequence_pattern_count") or 0),
            "top_sequences": induction_summary.get("top_sequences", []) or [],
        },
    }


def read_system_writing_dfa(domain_key: str, language: str) -> dict[str, Any]:
    """Read a published system template without running query processing or training."""
    if domain_key not in DOMAIN_SPECS or language not in {"zh", "en"}:
        raise ValueError("Unsupported writing DFA domain or language.")
    output_dir = domain_runtime_dir(domain_key)
    template = load_json(output_dir / "global_template.json")
    summary_path = output_dir / "induction_summary.json"
    summary = load_json(summary_path) if summary_path.is_file() else {}
    metadata = template.get("logicrag_metadata", {})
    dfa = template.get("dfa", {})
    frontend = template_to_frontend(template, summary)
    if language == "en":
        source_guidelines = {node["id"]: node["guideline"] for node in frontend["nodes"]}
        frontend = localize_frontend_template(frontend, language)
        for node in frontend["nodes"]:
            node["source_guideline"] = source_guidelines[node["id"]]
        frontend["induction"]["top_sequences"] = [
            {**pattern, "states": [english_label(str(state)) for state in pattern.get("states", [])]}
            for pattern in frontend["induction"]["top_sequences"]
        ]
    return {
        "domain": domain_key,
        "template": frontend,
        "source": "system-cache",
        "automaton": {
            "initial_state": dfa.get("initial_state"),
            "final_states": dfa.get("final_states", []),
            "deterministic": dfa.get("deterministic"),
        },
        "training": {
            "documents": summary.get("document_count", metadata.get("historical_document_count")),
            "case_files": summary.get("case_file_count", metadata.get("historical_case_file_count")),
            "sequence_count": summary.get("sequence_pattern_count"),
            "threshold": metadata.get("frequency_threshold"),
        },
    }


def edge_lookup(template: dict[str, Any]) -> dict[tuple[str, str], str]:
    return {
        (str(edge.get("source", "")), str(edge.get("target", ""))): edge_id(edge, index)
        for index, edge in enumerate(logicrag_edges(template))
    }


def node_maps(template: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], dict[str, list[str]]]:
    nodes = get_report_nodes(template)
    by_id = {str(node["node_id"]): node for node in nodes}
    children = {node_id: [str(child) for child in node.get("children", [])] for node_id, node in by_id.items()}
    for node_id, node in by_id.items():
        parent = node.get("parent")
        if parent is not None and str(parent) in children and node_id not in children[str(parent)]:
            children[str(parent)].append(node_id)
    return by_id, children


def ancestor_closure(template: dict[str, Any], raw_node_ids: list[str]) -> list[str]:
    by_id, _ = node_maps(template)
    included: set[str] = set()
    for node_id in raw_node_ids:
        current = node_id
        while current and current in by_id and current not in included:
            included.add(current)
            parent = by_id[current].get("parent")
            current = str(parent) if parent is not None else ""
    ordered = [str(node["node_id"]) for node in get_report_nodes(template) if str(node["node_id"]) in included]
    return ordered or raw_node_ids


def subtree_node_ids(subtree: dict[str, Any]) -> list[str]:
    return [str(node["node_id"]) for node in get_report_nodes(subtree)]


def edge_ids_for_nodes(template: dict[str, Any], node_ids: list[str]) -> list[str]:
    included = set(node_ids)
    ids = []
    for index, edge in enumerate(logicrag_edges(template)):
        if str(edge.get("source", "")) in included and str(edge.get("target", "")) in included:
            ids.append(edge_id(edge, index))
    return ids


def raw_subtree_edge_ids(template: dict[str, Any], subtree: dict[str, Any]) -> list[str]:
    lookup = edge_lookup(template)
    ids = []
    for edge in logicrag_edges(subtree):
        found = lookup.get((str(edge.get("source", "")), str(edge.get("target", ""))))
        if found:
            ids.append(found)
    return ids


def ranked_to_frontend(ranked: list[dict[str, Any]]) -> list[dict[str, Any]]:
    result = []
    for item in ranked:
        score = float(item.get("similarity", 0.0))
        result.append(
            {
                "id": str(item.get("node_id")),
                "node_id": str(item.get("node_id")),
                "label": item.get("label", ""),
                "desc": item.get("desc", ""),
                "similarity": item.get("semantic_similarity",round(score,6)),
                "match_reason": item.get("match_reason","semantic"),
                "score": round(max(0.0, min(1.0, score)), 6),
            }
        )
    return result


def execution_order(subtree: dict[str, Any]) -> list[str]:
    nodes = get_report_nodes(subtree)
    requested_order = subtree.get("query_processing_metadata", {}).get("execution_order", [])
    if isinstance(requested_order, list) and requested_order:
        node_by_id = {str(node["node_id"]): node for node in nodes}
        ordered = [
            str(node_id)
            for node_id in requested_order
            if str(node_id) in node_by_id and is_executable_state(node_by_id[str(node_id)], generate_internal=False)
        ]
        if ordered:
            return ordered
    executable = [str(node["node_id"]) for node in nodes if is_executable_state(node, generate_internal=False)]
    return executable or [str(node["node_id"]) for node in nodes]


def materials_for(node_id: str, frontend_node: dict[str, Any], runtime: dict[str, Any]) -> dict[str, Any]:
    materials = frontend_node.get("materials", [])
    return {
        "node_id": node_id,
        "label": frontend_node["label"],
        "required_materials": materials,
        "retrieved_facts": [
            f"\u72b6\u6001\u6765\u6e90：{runtime['artifact_mode']} artifact / {runtime['domain']}",
            f"\u72b6\u6001\u6750\u6599\u8981\u6c42：{', '.join(materials) if materials else '\u65e0\u663e\u5f0f\u6750\u6599\u8981\u6c42'}",
            "\u5f53\u524d\u9636\u6bb5\u5c55\u793a\u5199\u4f5c DFA \u4e0e\u72b6\u6001\u7ea7\u7ed1\u5b9a；\u63a5\u5165 iFinD \u540e\u53ef\u66ff\u6362\u4e3a\u771f\u5b9e\u68c0\u7d22\u6570\u636e。",
        ],
    }


def sanitize_error(message: Any) -> str:
    text = str(message or "")
    generation_secrets = [
        settings.deepseek_api_key,
        settings.openai_api_key,
        settings.kimi_api_key,
        settings.doubao_api_key,
        settings.custom_generation_api_key,
    ]
    embedding_secrets = [
        settings.embedding_api_key,
        settings.dashscope_embedding_api_key,
        settings.openai_embedding_api_key,
        settings.doubao_embedding_api_key,
        settings.zhipu_embedding_api_key,
        settings.custom_embedding_api_key,
    ]
    for secret in (
        settings.ifind_username,
        settings.ifind_password,
        settings.tushare_token,
        *generation_secrets,
        *embedding_secrets,
    ):
        if secret:
            text = text.replace(secret, "***")
    return text


def valid_ifind_date(date: str) -> str:
    return date if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", str(date or "")) else ""


def summarize_ifind_bindings(bindings: list[dict[str, Any]]) -> dict[str, Any]:
    counts: dict[str, int] = {}
    found = 0
    for binding in bindings:
        status = str(binding.get("status", "unknown"))
        counts[status] = counts.get(status, 0) + 1
        if status == "found":
            found += 1
    return {"total": len(bindings), "found": found, "status_counts": counts}


def retrieve_ifind_materials(
    *,
    query: str,
    date: str,
    query_subtree_path: Path,
    output_dir: Path,
    options: RuntimeOptions,
) -> dict[str, Any]:
    config = {
        "enabled": options.use_ifind,
        "requested": options.use_ifind,
        "used": False,
        "has_credentials": bool(settings.ifind_username and settings.ifind_password),
        "mode": "iFinDPy",
        "dictionary": str(LOGICRAG_CODE_ROOT / "domain_dictionary.csv"),
    }
    empty_summary = {"total": 0, "found": 0, "status_counts": {}}
    if not options.use_ifind:
        return {**config, "status": "disabled", "bindings_by_node": {}, "summary": empty_summary}
    if not config["has_credentials"]:
        return {
            **config,
            "status": "not_configured",
            "error": "IFIND_USERNAME/IFIND_PASSWORD are not configured.",
            "bindings_by_node": {},
            "summary": empty_summary,
        }

    materials_dir = output_dir / "ifind_materials" / safe_query_id(query)
    args = SimpleNamespace(
        query=query,
        query_subtree=str(query_subtree_path),
        dictionary=str(LOGICRAG_CODE_ROOT / "domain_dictionary.csv"),
        output_dir=str(materials_dir),
        date=valid_ifind_date(date),
        asset_name="",
        username=settings.ifind_username,
        password=settings.ifind_password,
        dry_run=options.ifind_dry_run,
    )
    try:
        result = run_data_plugin(args)
    except Exception as exc:  # noqa: BLE001 - data retrieval should not block visualization.
        return {
            **config,
            "status": "error",
            "error": sanitize_error(exc),
            "bindings_by_node": {},
            "summary": {"total": 0, "found": 0, "status_counts": {"error": 1}},
            "output_dir": str(materials_dir),
        }

    bindings = list(result.get("bindings", []))
    for binding in bindings:
        if binding.get("error"):
            binding["error"] = sanitize_error(binding["error"])
    by_node: dict[str, list[dict[str, Any]]] = {}
    for binding in bindings:
        by_node.setdefault(str(binding.get("node_id", "")), []).append(binding)
    summary = summarize_ifind_bindings(bindings)
    status = "found" if summary["found"] else ("planned" if options.ifind_dry_run else "no_data")
    if summary["status_counts"].get("error") and not summary["found"]:
        status = "error"
    elif summary["status_counts"].get("unresolved") and not summary["found"]:
        status = "unresolved"
    first_error = next((sanitize_error(binding.get("error")) for binding in bindings if binding.get("error")), "")
    return {
        **config,
        "status": status,
        "used": summary["found"] > 0,
        "dry_run": options.ifind_dry_run,
        "summary": summary,
        "error": first_error,
        "query_date": result.get("query_date", date),
        "output_dir": str(materials_dir),
        "outputs": result.get("outputs", {}),
        "bindings_by_node": by_node,
    }


def historical_demo_text(node: dict[str, Any]) -> str:
    guideline = str(node.get("guideline", "")).strip()
    marker = "\u5386\u53f2\u6837\u4f8b\u8bed\u4e49："
    if marker in guideline:
        sample = guideline.split(marker, 1)[1].strip()
    else:
        sample = guideline
    sample = re.sub(r"\s+", " ", sample).strip()
    if sample:
        return f"\u79bb\u7ebf\u5386\u53f2\u6837\u4f8b（\u4ec5\u7528\u4e8e\u6f14\u793a\u6d41\u7a0b，\u4e0d\u4ee3\u8868\u5b9e\u65f6\u5e02\u573a）：{sample[:1400]}"
    return f"\u79bb\u7ebf\u6f14\u793a\u8bc1\u636e：\u5df2\u5b8c\u6210“{node.get('label', '\u5199\u4f5c\u72b6\u6001')}”\u7684\u72b6\u6001\u7ea7\u6750\u6599\u7ed1\u5b9a；\u8be5\u5185\u5bb9\u4e0d\u4ee3\u8868\u5b9e\u65f6\u5e02\u573a。"


def build_demo_materials(
    *,
    date: str,
    order: list[str],
    frontend_node_by_id: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    by_node: dict[str, list[dict[str, Any]]] = {}
    for node_id in order:
        node = frontend_node_by_id.get(node_id)
        if not node:
            continue
        by_node[node_id] = [
            {
                "node_id": node_id,
                "state_label": node.get("label", ""),
                "required_material": "cached historical demonstration evidence",
                "date": date,
                "provider": "demo",
                "status": "found",
                "error": "",
                "records": [],
                "raw_text": historical_demo_text(node),
            }
        ]
    count = len(by_node)
    return {
        "enabled": True,
        "requested": True,
        "used": bool(count),
        "has_credentials": False,
        "mode": "demo-snapshot",
        "status": "found" if count else "no_data",
        "summary": {"total": count, "found": count, "status_counts": {"found": count} if count else {}},
        "query_date": date,
        "bindings_by_node": by_node,
        "demo_notice": "Historical cached examples for interface demonstration; not live market data.",
    }


def first_record_value(record: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        value = record.get(key)
        if value not in (None, ""):
            return value
    return None


def numeric_value(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number else None


def display_number(value: Any, decimals: int = 2) -> str:
    number = numeric_value(value)
    if number is None:
        return str(value or "")
    if abs(number) >= 10000:
        return f"{number:,.0f}"
    rendered = f"{number:.{decimals}f}"
    return rendered.rstrip("0").rstrip(".")


def display_date(value: Any) -> str:
    text = str(value or "").strip()
    match = re.fullmatch(r"(20\d{2})-(\d{2})-(\d{2})", text)
    if match:
        return f"{match.group(1)}\u5e74{int(match.group(2))}\u6708{int(match.group(3))}\u65e5"
    return text


def change_description(metric: str, period: str, value: Any, growth_word: str = "\u4e0a\u6da8") -> str:
    number = numeric_value(value)
    if number is None:
        return f"{metric}{period}{display_number(value)}%"
    if number > 0:
        direction = growth_word
    elif number < 0:
        direction = "\u4e0b\u964d"
    else:
        direction = "\u6301\u5e73"
    amount = "" if number == 0 else f"{abs(number):g}%"
    return f"{metric}{period}{direction}{amount}"


def market_binding_fact(
    binding: dict[str, Any],
    records: list[dict[str, Any]],
    baseline: dict[str, Any] | None = None,
) -> str:
    latest = records[-1]
    previous = baseline or (records[-2] if len(records) > 1 else {})
    instrument = str(binding.get("instrument", "\u76f8\u5173\u6807\u7684"))
    date = display_date(first_record_value(latest, "date", "trade_date", "\u65e5\u671f", "\u6708\u4efd"))
    close = first_record_value(latest, "close", "\u6536\u76d8")
    previous_close = first_record_value(previous, "close", "\u6536\u76d8")
    high = max((v for r in records if (v:=numeric_value(first_record_value(r,"high","\u6700\u9ad8"))) is not None),default=None)
    low = min((v for r in records if (v:=numeric_value(first_record_value(r,"low","\u6700\u4f4e"))) is not None),default=None)
    volume = first_record_value(latest, "volume", "vol", "\u6210\u4ea4\u91cf")
    hold = first_record_value(latest, "hold", "oi", "\u6301\u4ed3\u91cf")
    parts = [f"{instrument}{f'\u5728{date}' if date else ''}\u6536\u76d8\u4ef7\u4e3a{display_number(close)}"]
    close_number = numeric_value(close)
    previous_number = numeric_value(previous_close)
    if close_number is not None and previous_number not in (None, 0):
        change = (close_number / previous_number - 1) * 100
        direction = "\u4e0a\u6da8" if change > 0 else "\u4e0b\u8dcc" if change < 0 else "\u6301\u5e73"
        comparison = "\u8f83\u533a\u95f4\u524d\u57fa\u51c6" if baseline else "\u8f83\u4e0a\u4e00\u671f"
        parts.append(f"{comparison}{direction}{abs(change):.2f}%")
    if high is not None and low is not None:
        parts.append(f"\u671f\u5185\u9ad8\u4f4e\u70b9\u4e3a{display_number(high)}\u548c{display_number(low)}")
    if volume is not None:
        parts.append(f"\u6210\u4ea4\u91cf{display_number(volume, 0)}")
    if hold is not None:
        parts.append(f"\u6301\u4ed3\u91cf{display_number(hold, 0)}")
    return "，".join(parts)


def macro_binding_fact(binding: dict[str, Any], records: list[dict[str, Any]]) -> str:
    latest = records[-1]
    endpoint = str(binding.get("endpoint", "")).lower()
    instrument = str(binding.get("instrument", "\u5b8f\u89c2\u6307\u6807"))
    date = display_date(first_record_value(latest, "\u6708\u4efd", "\u5b63\u5ea6", "month", "quarter", "date", "trade_date"))
    prefix = f"{date}，" if date else ""
    if "cpi" in endpoint:
        yoy = first_record_value(latest, "\u5168\u56fd-\u540c\u6bd4\u589e\u957f", "nt_yoy", "cpi_yoy")
        mom = first_record_value(latest, "\u5168\u56fd-\u73af\u6bd4\u589e\u957f", "nt_mom", "cpi_mom")
        index = first_record_value(latest, "\u5168\u56fd-\u5f53\u6708", "nt_val")
        parts = [change_description("\u5168\u56fdCPI", "\u540c\u6bd4", yoy) if yoy is not None else f"\u5168\u56fdCPI\u6307\u6570\u4e3a{display_number(index)}"]
        if mom is not None:
            parts.append(change_description("", "\u73af\u6bd4", mom))
        return prefix + "，".join(parts)
    if "ppi" in endpoint:
        yoy = first_record_value(latest, "\u5f53\u6708\u540c\u6bd4\u589e\u957f", "ppi_yoy")
        index = first_record_value(latest, "\u5f53\u6708", "ppi")
        return prefix + (change_description("PPI", "\u540c\u6bd4", yoy) if yoy is not None else f"PPI\u6307\u6570\u4e3a{display_number(index)}")
    if "pmi" in endpoint:
        manufacturing = first_record_value(latest, "\u5236\u9020\u4e1a-\u6307\u6570", "pmi010000", "manufacturing_pmi")
        non_manufacturing = first_record_value(latest, "\u975e\u5236\u9020\u4e1a-\u6307\u6570", "pmi020000", "non_manufacturing_pmi")
        parts = []
        if manufacturing is not None:
            level = "\u6269\u5f20" if (numeric_value(manufacturing) or 0) >= 50 else "\u6536\u7f29"
            parts.append(f"\u5236\u9020\u4e1aPMI\u4e3a{display_number(manufacturing)}，\u5904\u4e8e{level}\u533a\u95f4")
        if non_manufacturing is not None:
            level = "\u6269\u5f20" if (numeric_value(non_manufacturing) or 0) >= 50 else "\u6536\u7f29"
            parts.append(f"\u975e\u5236\u9020\u4e1aPMI\u4e3a{display_number(non_manufacturing)}，\u5904\u4e8e{level}\u533a\u95f4")
        return prefix + ("，".join(parts) if parts else f"{instrument}\u5df2\u53d6\u5f97\u6700\u65b0\u89c2\u6d4b\u503c")
    if "gdp" in endpoint:
        yoy = first_record_value(latest, "\u56fd\u5185\u751f\u4ea7\u603b\u503c-\u540c\u6bd4\u589e\u957f", "gdp_yoy")
        secondary = first_record_value(latest, "\u7b2c\u4e8c\u4ea7\u4e1a-\u540c\u6bd4\u589e\u957f", "si_yoy")
        tertiary = first_record_value(latest, "\u7b2c\u4e09\u4ea7\u4e1a-\u540c\u6bd4\u589e\u957f", "ti_yoy")
        parts = [change_description("GDP", "\u540c\u6bd4", yoy, "\u589e\u957f") if yoy is not None else "GDP\u5df2\u53d6\u5f97\u6700\u65b0\u89c2\u6d4b\u503c"]
        if secondary is not None:
            parts.append(change_description("\u7b2c\u4e8c\u4ea7\u4e1a", "\u540c\u6bd4", secondary, "\u589e\u957f"))
        if tertiary is not None:
            parts.append(change_description("\u7b2c\u4e09\u4ea7\u4e1a", "\u540c\u6bd4", tertiary, "\u589e\u957f"))
        return prefix + "，".join(parts)

    ignored = {"date", "trade_date", "\u65e5\u671f", "\u6708\u4efd", "\u5b63\u5ea6", "ts_code", "code"}
    metrics = [(key, value) for key, value in latest.items() if key not in ignored and numeric_value(value) is not None][:4]
    detail = "，".join(f"{key}\u4e3a{display_number(value)}" for key, value in metrics)
    return prefix + (f"{instrument}{detail}" if detail else f"{instrument}\u5df2\u53d6\u5f97\u6700\u65b0\u89c2\u6d4b\u503c")


def binding_to_fact(binding: dict[str, Any]) -> str:
    if binding.get("canonical_fact_text"):
        return binding["canonical_fact_text"]
    if binding.get("provider") == "demo":
        return str(binding.get("raw_text", "")).strip()[:1200]
    if binding.get("evidence_kind"):
        records = binding.get("records", [])
        label = binding.get("evidence_label")
        prefix = f"{label} · " if label else ""
        return prefix + f"{binding['instrument']}（{binding['endpoint']}）：" + "；".join(
            "，".join(f"{key}={value}" for key, value in row.items()) for row in records[-3:]
        )[:1200]
    if binding.get("provider") == "Open-Meteo ERA5":
        records = [record for record in binding.get("records", []) if isinstance(record, dict)]
        city = str(binding.get("instrument") or "\u76ee\u6807\u5730\u533a")
        details = [
            f"{row.get('month')}\u5e73\u5747\u6c14\u6e29{row.get('mean_temperature_c')}℃、"
            f"\u7d2f\u8ba1\u964d\u6c34{row.get('precipitation_mm')}\u6beb\u7c73、\u964d\u96ea{row.get('snowfall_cm')}\u5398\u7c73"
            for row in records
        ]
        return f"{city}\u9644\u8fd1 ERA5 \u7f51\u683c\u5386\u53f2\u5929\u6c14：" + "；".join(details) + "。\u6570\u636e\u4e3a\u7f51\u683c\u518d\u5206\u6790，\u975e\u6c14\u8c61\u7ad9\u5b9e\u6d4b\u6216\u672a\u6765\u9884\u62a5。"
    records = [record for record in binding.get("records", []) if isinstance(record, dict)]
    context_items = [item for item in binding.get("context_records", []) if isinstance(item, dict)]
    baseline = next(
        (
            item.get("record")
            for item in reversed(context_items)
            if isinstance(item.get("record"), dict)
        ),
        None,
    )
    if records:
        category = str(binding.get("endpoint", "")).lower()
        if any(token in category for token in ("macro", "cpi", "ppi", "pmi", "gdp", "cn_")):
            return macro_binding_fact(binding, records)
        return market_binding_fact(binding, records, baseline=baseline)
    raw_text = re.sub(r"\s+", " ", str(binding.get("raw_text", "")).strip())
    if raw_text and not raw_text.startswith(("{", "[")):
        return raw_text[:900]
    return f"{binding.get('instrument') or binding.get('provider') or '\u6570\u636e\u6e90'}\u5df2\u8fd4\u56de\u53ef\u6838\u9a8c\u8bb0\u5f55"


def section_bindings(label: str, bindings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    endpoint_rules = {
        "\u5de5\u4e1a": ("pmi", "ppi", "gdp"),
        "\u5730\u4ea7": ("gdp", "ppi", "pmi"),
        "\u5185\u9700": ("cpi", "gdp", "pmi"),
        "\u5916\u9700": ("pmi", "gdp"),
        "\u4ef7\u683c": ("cpi", "ppi"),
    }
    tokens = endpoint_rules.get(label)
    if not tokens:
        return bindings[:4]
    selected = [binding for binding in bindings if any(token in str(binding.get("endpoint", "")).lower() for token in tokens)]
    return (selected or bindings)[:3]


def section_closing(label: str) -> str:
    closings = {
        "\u9ad8\u9891\u6570\u636e\u89c2\u5bdf": "\u8fd9\u4e9b\u6307\u6807\u5171\u540c\u523b\u753b\u4e86\u5f53\u524d\u589e\u957f、\u666f\u6c14\u4e0e\u4ef7\u683c\u73af\u5883，\u540e\u7eed\u5224\u65ad\u4ecd\u9700\u7ed3\u5408\u66f4\u65b0\u9891\u7387\u66f4\u9ad8\u7684\u9700\u6c42\u548c\u91d1\u878d\u6761\u4ef6\u6570\u636e。",
        "\u5de5\u4e1a": "\u73b0\u6709\u8bc1\u636e\u80fd\u591f\u53cd\u6620\u5de5\u4e1a\u666f\u6c14\u548c\u4ef7\u683c\u73af\u5883，\u4f46\u5c1a\u4e0d\u8db3\u4ee5\u66ff\u4ee3\u4ea7\u91cf、\u5e93\u5b58\u53ca\u8ba2\u5355\u7b49\u884c\u4e1a\u6570\u636e。",
        "\u5730\u4ea7": "\u73b0\u6709\u5b8f\u89c2\u6307\u6807\u53ea\u80fd\u63d0\u4f9b\u95f4\u63a5\u53c2\u7167，\u623f\u5730\u4ea7\u9500\u552e、\u6295\u8d44\u4e0e\u5f00\u5de5\u6570\u636e\u4ecd\u9700\u5355\u72ec\u6838\u9a8c。",
        "\u5185\u9700": "\u7269\u4ef7、\u666f\u6c14\u548c\u589e\u957f\u6307\u6807\u53ef\u7528\u4e8e\u89c2\u5bdf\u5185\u9700\u65b9\u5411，\u4f46\u6d88\u8d39\u4e0e\u6295\u8d44\u7684\u7ed3\u6784\u6027\u5dee\u5f02\u4ecd\u9700\u8fdb\u4e00\u6b65\u62c6\u5206。",
        "\u5916\u9700": "\u5f53\u524d\u8bc1\u636e\u672a\u76f4\u63a5\u8986\u76d6\u8fdb\u51fa\u53e3\u548c\u6d77\u5916\u8ba2\u5355，\u56e0\u6b64\u5bf9\u5916\u9700\u4ec5\u4f5c\u5ba1\u614e\u5224\u65ad。",
        "\u4ef7\u683c": "CPI\u4e0ePPI\u5206\u522b\u53cd\u6620\u6d88\u8d39\u7aef\u548c\u751f\u4ea7\u7aef\u4ef7\u683c\u53d8\u5316，\u53ef\u4f5c\u4e3a\u901a\u80c0\u4e0e\u5de5\u4e1a\u54c1\u5b9a\u4ef7\u73af\u5883\u7684\u4e3b\u8981\u89c2\u5bdf\u4f9d\u636e。",
        "\u98ce\u9669\u63d0\u793a": "\u6570\u636e\u4fee\u8ba2、\u653f\u7b56\u53d8\u5316\u548c\u5916\u90e8\u51b2\u51fb\u5747\u53ef\u80fd\u4f7f\u540e\u7eed\u8d70\u52bf\u504f\u79bb\u5f53\u524d\u89c2\u6d4b。",
    }
    return closings.get(label, "\u4ee5\u4e0a\u6570\u636e\u6784\u6210\u672c\u8282\u7684\u91cf\u5316\u4f9d\u636e，\u672a\u8986\u76d6\u90e8\u5206\u4ecd\u9700\u8865\u5145\u4e13\u9879\u6570\u636e\u540e\u518d\u4f5c\u5224\u65ad。")


def materials_for(
    node_id: str,
    frontend_node: dict[str, Any],
    runtime: dict[str, Any],
    evidence_bindings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    materials = frontend_node.get("materials", [])
    evidence_bindings = evidence_bindings or []
    facts = [
        f"State source: {runtime['artifact_mode']} artifact / {runtime['domain']}",
        f"Required materials: {', '.join(materials) if materials else 'none'}",
    ]
    if evidence_bindings:
        facts.extend(binding_to_fact(binding) for binding in evidence_bindings)
    elif runtime.get("evidence", {}).get("enabled"):
        facts.append(f"Evidence retrieval produced no binding for this state; status={runtime.get('evidence', {}).get('status')}.")
    else:
        facts.append("Writing-DFA state-level material binding is active, but no external evidence source is enabled.")
    return {
        "node_id": node_id,
        "label": frontend_node["label"],
        "required_materials": materials,
        "retrieved_facts": facts,
        "evidence_bindings": evidence_bindings,
        **({} if runtime.get("evidence", {}).get("mode") == "global-evidence" else {"ifind_bindings": evidence_bindings}),
    }


def single_contract_summary(label, binding):
    """Give each general section its own observation when one domestic contract is available."""
    rows = binding.get("records",[])
    if binding.get("provider") not in ("AkShare","Tushare") or not rows or binding.get("evidence_kind"):
        return ""
    if not all(isinstance(r,dict) and r.get("date") and numeric_value(r.get("close")) is not None for r in rows):
        return ""
    name = binding.get("instrument","")
    first,last = rows[0],rows[-1]
    if label=="\u80cc\u666f\u56de\u987e":
        return f"{name} \u7684\u884c\u60c5\u8986\u76d6 {first['date']} \u81f3 {last['date']}，\u5171\u53d6\u5f97 {len(rows)} \u4e2a\u4ea4\u6613\u65e5\u7684\u8bb0\u5f55。"
    if label=="\u5173\u952e\u4e8b\u5b9e":
        parts=[f"{name} \u5728 {last['date']} \u6536\u76d8\u62a5 {display_number(last['close'])}"]
        for key,title in (("volume","\u6210\u4ea4\u91cf"),("hold","\u6301\u4ed3\u91cf")):
            if numeric_value(last.get(key)) is not None:
                parts.append(title+display_number(last[key],0))
        return "，".join(parts)+"。"
    if label=="\u6307\u6807\u5206\u6790":
        if all(numeric_value(r.get(f)) is not None for r in rows for f in ("high","low")):
            high=max(rows,key=lambda r:numeric_value(r["high"]))
            low=min(rows,key=lambda r:numeric_value(r["low"]))
            return (f"{name} \u5728 {high['date']} \u89e6\u53ca\u533a\u95f4\u6700\u9ad8\u4ef7 {display_number(high['high'])}，"
                    f"\u5728 {low['date']} \u89e6\u53ca\u533a\u95f4\u6700\u4f4e\u4ef7 {display_number(low['low'])}。")
    if label=="\u7ed3\u8bba\u5224\u65ad" and len(rows)>1 and numeric_value(first["close"]):
        change=(numeric_value(last["close"])/numeric_value(first["close"])-1)*100
        return (f"{name} \u7684\u6536\u76d8\u4ef7\u4ece {display_number(first['close'])} \u53d8\u4e3a {display_number(last['close'])}，"
                f"\u6309\u533a\u95f4\u9996\u5c3e\u6536\u76d8\u4ef7\u8ba1\u7b97，\u6da8\u8dcc\u5e45\u4e3a {change:+.2f}%。")
    if label=="\u98ce\u9669\u63d0\u793a":
        return "\u8fde\u7eed\u5408\u7ea6\u7684\u4ef7\u683c\u53ef\u80fd\u53d7\u4e3b\u529b\u6362\u6708\u5f71\u54cd。\u884c\u60c5\u672c\u8eab\u65e0\u6cd5\u89e3\u91ca\u4ef7\u683c\u53d8\u5316\u7684\u539f\u56e0，\u4ecd\u9700\u6838\u5bf9\u5404\u5408\u7ea6\u62a5\u4ef7\u548c\u540c\u671f\u62ab\u9732。" if re.search("\u8fde\u7eed|\u4e3b\u529b",name) else "\u5355\u4e00\u884c\u60c5\u5e8f\u5217\u53ea\u80fd\u8bf4\u660e\u4ef7\u683c\u8868\u73b0，\u65e0\u6cd5\u636e\u6b64\u786e\u8ba4\u6ce2\u52a8\u539f\u56e0。"
    return ""


def draft_section(
    node_id: str,
    order: int,
    date: str,
    node: dict[str, Any],
    material: dict[str, Any],
    language: str = "zh",
) -> dict[str, Any]:
    verified_bindings = [
        binding
        for binding in material.get("evidence_bindings", material.get("ifind_bindings", []))
        if isinstance(binding, dict)
        and binding.get("status") == "found"
        and not binding.get("error")
        and (binding.get("records") or str(binding.get("raw_text") or binding.get("canonical_fact_text") or "").strip() or binding.get("key_metrics"))
    ]
    selected_bindings = section_bindings(str(node.get("label", "")), verified_bindings)
    facts = [binding_to_fact(binding).rstrip("。；") for binding in selected_bindings]
    if facts:
        demo_evidence = any(binding.get("provider") == "demo" for binding in verified_bindings)
        if language == "en":
            content = (
                f"As of {date}, provider-bound evidence for {node['label']} includes: "
                + "; ".join(facts)
                + ". The signals should be interpreted within the stated data cutoff and evidence coverage."
            )
        elif demo_evidence:
            content = f"{node['label']}（\u79bb\u7ebf\u6f14\u793a）：" + "；".join(facts)
        elif len(selected_bindings)==1 and (summary:=single_contract_summary(node["label"],selected_bindings[0])):
            content = summary
        else:
            content = f"\u622a\u81f3 {date}，\u53ef\u6838\u9a8c\u6570\u636e\u663e\u793a：" + "；".join(facts) + "。" + section_closing(str(node.get("label", "")))
    elif language == "en":
        content = (
            f"As of {date}, the available evidence is insufficient to form a reliable quantitative conclusion for “{node['label']}”. "
            "This section remains pending until the required market data and verifiable facts are available."
        )
    else:
        content = (
            f"\u622a\u81f3 {date}，\u5f53\u524d\u53ef\u7528\u8bc1\u636e\u5c1a\u4e0d\u8db3\u4ee5\u5bf9“{node['label']}”\u5f62\u6210\u53ef\u9760\u7684\u91cf\u5316\u5224\u65ad。"
            "\u672c\u8282\u4fdd\u7559\u4e3a\u5f85\u8865\u5145\u9879，\u53d1\u5e03\u524d\u9700\u8865\u5145\u5bf9\u5e94\u5e02\u573a\u6570\u636e\u4e0e\u53ef\u6838\u9a8c\u4e8b\u5b9e。"
        )
    return {
        "node_id": node_id,
        "label": node["label"],
        "order": order,
        "content": content,
        "evidence_verified": bool(verified_bindings),
        "evidence_status": (
            "demo"
            if any(binding.get("provider") == "demo" for binding in verified_bindings)
            else "verified" if verified_bindings else "missing"
        ),
    }


def incoming_edge(node_id: str, edges: list[dict[str, Any]], included: set[str]) -> str | None:
    for edge in edges:
        if edge["target"] == node_id and edge["source"] in included:
            return edge["id"]
    return None


def build_steps(analysis: dict[str, Any], report_sections: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # The actual records live in analysis.materials. Do not serialize the same
    # complete catalogs again for every preview, step and revision.
    material_index = {
        key: {**{k: value.get(k) for k in ("node_id","label","required_materials","writing_focus")},
              "binding_count":len(value.get("evidence_bindings", []))}
        for key,value in analysis["materials"].items()
    }
    ranked_preview = [
        {"node_id": item["id"], "label": item["label"], "similarity": item["similarity"]}
        for item in analysis["ranked"][: analysis["runtime"]["preview_top_k"]]
    ]
    matched_states = [
        {"node_id": item["id"], "label": item["label"], "similarity": item["similarity"]}
        for item in analysis["matched"]
    ]
    subdfa = analysis["subdfa"]
    edges = analysis["template"]["edges"]
    using_user_dfa = analysis.get("runtime", {}).get("dfa_source") in ("user", "library")
    user_dfa_name = analysis.get("runtime", {}).get("user_dfa", {}).get("name", "\u6211\u7684 DFA") if using_user_dfa else ""
    steps = [
        {
            "title": "\u63a5\u6536 Query",
            "description": "\u89e3\u6790\u7528\u6237\u8f93\u5165、\u9886\u57df、\u9608\u503c\u548c\u8fd0\u884c\u53c2\u6570。",
            "active_nodes": [],
            "active_edges": [],
            "detail": {"query": analysis["query"], "constraints": analysis["constraints"]},
        },
        {
            "title": "\u8bfb\u53d6\u5199\u4f5c DFA" if using_user_dfa else "AutoLogic \u79bb\u7ebf\u8bf1\u5bfc",
            "description": (
                f"\u8bfb\u53d6\u672c\u6b21\u9009\u7528\u7684“{user_dfa_name}”，\u4f7f\u7528\u5176\u6bb5\u843d\u72b6\u6001、\u6750\u6599\u8981\u6c42\u4e0e\u8f6c\u79fb\u7ed3\u6784\u6784\u5efa\u672c\u6b21 Query-Specific Sub-DFA。"
                if using_user_dfa
                else "\u4ece\u540c\u9886\u57df\u5386\u53f2\u62a5\u544a\u5bf9\u9f50\u8bed\u4e49\u72b6\u6001、\u7edf\u8ba1\u7a33\u5b9a\u8f6c\u79fb\u5e76\u8bf1\u5bfc\u5f52\u4e00\u5316\u8bc1\u636e\u6761\u4ef6，\u751f\u6210\u6216\u8bfb\u53d6\u5168\u5c40\u5199\u4f5c DFA。"
            ),
            "active_nodes": [node["id"] for node in analysis["template"]["nodes"]],
            "active_edges": [edge["id"] for edge in edges],
            "detail": {
                "artifact_mode": analysis["runtime"]["artifact_mode"],
                "rebuilt": analysis["runtime"]["rebuilt"],
                "learning_error": analysis["runtime"]["learning_error"],
                "dfa_health": analysis["runtime"].get("dfa_health", {}),
                "global_template": analysis["runtime"]["global_template"],
                "state_index": analysis["runtime"]["state_index"],
                "dfa_source": analysis["runtime"].get("dfa_source", "system"),
                "user_dfa": analysis["runtime"].get("user_dfa"),
            },
        },
        {
            "title": "Query Processing",
            "description": "\u8c03\u7528 LogicRAG \u6e90\u7801\u7684 run_query_processing，\u5bf9 query embedding \u4e0e state index \u505a\u76f8\u4f3c\u5ea6\u6392\u5e8f。",
            "active_nodes": [item["node_id"] for item in ranked_preview],
            "active_edges": [],
            "detail": {"top_ranked_preview": ranked_preview},
        },
        {
            "title": "Matched States",
            "description": "\u5e94\u7528 select_matched_states，\u4fdd\u7559 similarity > tau \u7684\u72b6\u6001；\u5fc5\u8981\u65f6\u4f7f\u7528\u6e90\u7801\u652f\u6301\u7684 fallback_top_k。",
            "active_nodes": [item["node_id"] for item in matched_states],
            "active_edges": [],
            "detail": {"tau": analysis["tau"], "fallback_top_k": analysis["runtime"]["fallback_top_k"], "matched_states": matched_states},
        },
        {
            "title": "\u5019\u9009 Sub-DFA",
            "description": "\u4ece\u521d\u59cb\u72b6\u6001\u5230\u5404\u547d\u4e2d\u72b6\u6001\u5bfb\u627e\u5386\u53f2\u652f\u6301\u5ea6\u6700\u9ad8\u7684\u8def\u5f84，\u5e76\u5408\u5e76\u4e3a\u5019\u9009 Sub-DFA。",
            "active_nodes": analysis["raw_subdfa"]["node_ids"],
            "active_edges": analysis["raw_subdfa"]["edge_ids"],
            "detail": {
                "subtree_root": analysis["subtree_root"],
                "raw_subtree_nodes": analysis["raw_subdfa"]["node_ids"],
                "raw_subtree_edges": analysis["raw_subdfa"]["edge_ids"],
            },
        },
        {
            "title": "Query-Specific Sub-DFA",
            "description": "\u6839\u636e\u5f53\u524d\u5bf9\u8bdd\u548c\u6761\u4ef6\u4f18\u5148\u7ea7，\u4ece\u5019\u9009 Sub-DFA \u4e2d\u9009\u62e9\u786e\u5b9a\u6027\u7684\u53ef\u6267\u884c\u8def\u5f84。",
            "active_nodes": subdfa["node_ids"],
            "active_edges": subdfa["edge_ids"],
            "detail": {"visual_nodes": subdfa["node_ids"], "visual_edges": subdfa["edge_ids"]},
        },
        {
            "title": "Material Binding",
            "description": "\u6309 report_generator \u7684\u53ef\u6267\u884c\u72b6\u6001\u987a\u5e8f\u7ed1\u5b9a required_materials。",
            "active_nodes": analysis["execution_order"],
            "active_edges": subdfa["edge_ids"],
            "materials_ready": True,
            "detail": {"data_retrieval": analysis["runtime"].get("evidence", {}), "materials_index": list(material_index.values())},
        },
    ]
    included = set(subdfa["node_ids"])
    for index, section in enumerate(report_sections):
        edge = incoming_edge(section["node_id"], edges, included)
        steps.append(
            {
                "title": f"\u751f\u6210\u7247\u6bb5 {index + 1}: {section['label']}",
                "description": "\u6309\u7167 Query-Specific Sub-DFA \u7684\u786e\u5b9a\u6027\u987a\u5e8f\u9010\u72b6\u6001\u751f\u6210，\u5e76\u53ea\u5411\u4e0b\u4e00\u72b6\u6001\u4f20\u9012\u6458\u8981。",
                "active_nodes": [section["node_id"]],
                "active_edges": [edge] if edge else [],
                "generated_until": index + 1,
                "detail": {"section": section, "materials": material_index.get(section["node_id"])},
            }
        )
    steps.append(
        {
            "title": "Report Trace \u5b8c\u6210",
            "description": "\u8f93\u51fa query_subtree、\u72b6\u6001\u6750\u6599、\u751f\u6210\u987a\u5e8f\u548c\u6700\u7ec8\u62a5\u544a\u7247\u6bb5。",
            "active_nodes": subdfa["node_ids"],
            "active_edges": subdfa["edge_ids"],
            "generated_until": len(report_sections),
            "detail": {"report_sections": report_sections, "query_subtree": analysis["runtime"]["query_subtree"]},
        }
    )
    return steps


def build_analysis(query: str, tau: float = 0.5, payload: dict[str, Any] | None = None, emit=None, *, online=None) -> dict[str, Any]:
    from app.services.stage_clock import StageClock
    clock = StageClock()
    from app.services import evidence_hub, hub_context, writing_library as library
    payload = payload or {}
    options = options_from_payload(payload)
    domain_key, spec = select_domain(query, options.domain_override)
    custom_dfa = payload.get("custom_dfa") if payload.get("dfa_source") == "user" else None
    if custom_dfa is not None and not isinstance(custom_dfa, dict):
        raise ValueError("custom_dfa must be an object when dfa_source is user.")
    built_in = payload.get("dfa_source") == "library"
    origin = payload.get("library_id") if built_in else (custom_dfa or {}).get("libraryOrigin")
    graph = library.lookup(origin) if origin or built_in else None
    profile = graph["id"].split(":")[-1] if graph else ""
    specialty = profile in library.SPECIALTIES
    if graph:
        if built_in:
            custom_dfa = graph
        domain_key = graph["baseDomain"]
        spec = {**DOMAIN_SPECS.get(domain_key, GENERAL_SPEC), "domain": (custom_dfa.get("nameEn") if options.language=="en" else None) or custom_dfa.get("name") or graph["name"]}
        if options.data_source == "demo":
            options = replace(options,local_embedding_only=True)
    start_date, date = extract_date_range(query)
    custom_evidence = payload.get("external_evidence")
    # A replay of the built-in NVDA snapshot must not send data to a previously
    # selected supplemental endpoint. Other templates still allow supplements.
    if built_in and profile == "nvda" and options.data_source == "demo":
        custom_evidence = None
    has_custom_evidence = isinstance(custom_evidence, dict) and bool(custom_evidence.get("url"))
    if (options.data_source=="auto" and domain_key=="general" and
            re.search('\u5929\u6c14|\u6c14\u6e29|\u964d\u6c34|\u964d\u96ea|\u6c14\u8c61|weather|rainfall|temperature',query,re.I) and
            re.search('\u7696\u5317|\u5b89\u5fbd\u5317\u90e8|\u4eb3\u5dde|\u961c\u9633|\u6dee\u5317|\u5bbf\u5dde|\u868c\u57e0|north(?:ern)? anhui',query,re.I)
            and not has_custom_evidence):
        options=replace(options,data_source="openmeteo")
    ref, ref_issue = None, ""
    archive = False
    if specialty and options.data_source != "none":
        if profile == "weather":
            archive = options.data_source == "openmeteo" or not has_custom_evidence
            if archive and options.data_source!="demo":
                options = replace(options,data_source="openmeteo")
        else:
            ref, ref_issue = library.find_reference(graph,query,date)
            if not has_custom_evidence and start_date and ref and ref["date"] < start_date:
                ref,ref_issue = None,"\u5185\u7f6e\u6587\u732e\u7684\u53d1\u5e03\u65e5\u671f\u65e9\u4e8e\u8bf7\u6c42\u533a\u95f4，\u8bf7\u8865\u5145\u671f\u5185\u8d44\u6599\u6216\u53d6\u6d88\u65f6\u95f4\u8303\u56f4。"
    if built_in and profile=="nvidia" and options.data_source=="demo":
        quarter = library.library()["references"]["nvda4"]
        if (start_date and start_date <= quarter["date"] <= date and start_date[:7]==date[:7]
                and re.search(quarter["pattern"],query,re.I) and re.search("\u8d22\u62a5|\u4e1a\u7ee9|earnings",query,re.I)):
            ref = {**graph["samples"][-1], **quarter}
    ctx = None if specialty or ref else hub_context.resolve(query,options.data_source,domain_key,start_date,date,options.language)
    if ctx and has_custom_evidence and not evidence_hub.requested(ctx):
        ctx=None
    if ctx and not custom_dfa and options.domain_override.lower() in ("","auto","automatic","\u81ea\u52a8\u8bc6\u522b"):
        if ctx["holdings"]:
            domain_key = "etf"
        elif ctx["stocks"] or any(s.startswith("^") for s in ctx["quotes"]):
            domain_key = "general"
        elif (not ctx["quotes"] or set(ctx["quotes"]) <= {"DX-Y.NYB","CNY=X"}) and ctx["macros"]:
            domain_key = "macro"
        spec = DOMAIN_SPECS.get(domain_key,GENERAL_SPEC)
    if ctx and (ctx["offline"] or not embedding_runtime_config()["has_api_key"]):
        options = replace(options,local_embedding_only=True)
    clock.mark("query")
    if custom_dfa is not None:
        artifacts = ensure_user_dfa_artifacts(custom_dfa, domain_key, spec, options)
    elif ctx and artifacts_ready(domain_runtime_dir(domain_key)) and not (options.force_relearn or options.source_learning):
        output_dir = domain_runtime_dir(domain_key)
        cached = load_json(output_dir / "global_template.json")
        artifacts = dict(output_dir=output_dir,artifact_mode=cached.get("logicrag_metadata",{}).get("artifact_mode","cache"),
                         rebuilt=False,learning_error="",health=template_health(cached))
    else:
        artifacts = ensure_artifacts(domain_key, spec, options)
    output_dir = Path(artifacts["output_dir"])
    template = load_json(output_dir / "global_template.json")
    induction_summary_path = output_dir / "induction_summary.json"
    induction_summary = load_json(induction_summary_path) if induction_summary_path.exists() else {}
    clock.mark("template")
    if ctx:
        ctx["domain_key"] = domain_key
    if graph:
        if built_in:
            match_template,intents = library.match_plan(graph,template,query,ref,archive)
        else:
            match_template = template
            intents = {} if re.search("\u53ef\u9009\u5199\u4f5c\u72b6\u6001\u7ea6\u675f|Optional writing-state constraints",query) else {
                n["template_description"]:.44 for n in template["node_template"]["nodes"] if n["node_type"]!="root"}
        subtree = run_query_stage(query,tau,output_dir,options,template=match_template,intents=intents,rank_only=bool(online))
        for group in ("top_ranked_preview","matched_states"):
            for item in subtree["query_processing_metadata"].get(group,[]):
                if item.get("match_reason") == "evidence-intent":
                    item["match_reason"] = "template-prior"
    elif ctx:
        intents = evidence_hub.intent_scores(ctx,query) if not custom_dfa else {}
        if online and domain_key == "macro" and not custom_dfa:
            from app.services.online_execution import macro_intents
            intents = macro_intents(query, ctx)
        if not online and not custom_dfa:
            template = equity_macro.prepare(template, ctx)
        subtree = run_query_stage(query,tau,output_dir,options,template=template,intents=intents,rank_only=bool(online))
    elif online:
        subtree = run_query_stage(query,tau,output_dir,options,template=template,rank_only=True)
    else:
        subtree = run_query_stage(query,tau,output_dir,options)
    frontend_template = localize_frontend_template(template_to_frontend(template,induction_summary),options.language)
    if online:
        original = {n["node_id"]: n.get("content_guideline", "") for n in template["node_template"]["nodes"]}
        user_actions = {n["id"]: n.get("guideline", "") for n in (custom_dfa or {}).get("nodes", [])}
        for n in frontend_template["nodes"]:
            n["action"] = user_actions.get(n["id"]) or original.get(n["id"]) or n["guideline"]
    if ctx and ctx.get("equity_route"):
        equity_macro.specialize(frontend_template, ctx)
        equity_macro.refresh_internal(frontend_template, build_internal_dfa, localize_frontend_template,
                                      options.language)
    frontend_node_by_id = {node["id"]: node for node in frontend_template["nodes"]}

    metadata = subtree.get("query_processing_metadata", {})
    ranked = ranked_to_frontend(metadata.get("top_ranked_preview", []))
    matched = ranked_to_frontend(metadata.get("matched_states", []))
    if online or ctx and ctx.get("equity_route"):
        for row in ranked + matched:
            row["label"] = frontend_node_by_id[row["id"]]["label"]
    routing = dfa_decisions.route_info(metadata,frontend_template,domain_key,custom_dfa,ctx,query,options)
    selected_node_ids = (metadata.get("selected_node_ids") or subtree_node_ids(subtree)) if matched and not online else []
    selected_edge_ids = [] if online else metadata.get("selected_edge_ids") or raw_subtree_edge_ids(template, subtree)
    raw_node_ids = list(metadata.get("candidate_node_ids") or selected_node_ids)
    raw_edge_ids = list(metadata.get("candidate_edge_ids") or selected_edge_ids)
    visual_node_ids = [str(node_id) for node_id in selected_node_ids]
    visual_edge_ids = [str(edge_id_value) for edge_id_value in selected_edge_ids]
    order = execution_order(subtree) if not online and matched and not routing["stop"] else []
    if custom_dfa and matched and not routing["stop"] and metadata.get("execution_order"):
        # Editor children are graph successors, not subheadings. A writing state
        # can have outgoing transitions and still contribute its own paragraph.
        order = [str(i) for i in metadata["execution_order"] if str(i) in frontend_node_by_id]
    order = [i for i in order if frontend_node_by_id[i]["type"]!="root"]
    if not online and not routing["stop"] and not order:
        routing["stop"]=dict(code="empty_route",label="\u5b50\u56fe\u4e2d\u6ca1\u6709\u53ef\u5199\u72b6\u6001",
                             detail="\u8bf7\u68c0\u67e5\u5165\u53e3\u4e0e\u5199\u4f5c\u72b6\u6001\u4e4b\u95f4\u7684\u8fde\u7ebf。",action="edit" if custom_dfa else "template")
    recognized_market=select_market_domains(query,"general") or select_domain(query)[0]!="general"
    if ref_issue and not has_custom_evidence and not routing["stop"]:
        routing["stop"] = dict(code="reference_scope",label="\u6ca1\u6709\u5339\u914d\u7684\u516c\u5f00\u8d44\u6599",detail=ref_issue,action="evidence")
    if archive and not routing["stop"]:
        routing["issues"].append(dict(code="archive_scope",label="\u6309\u5386\u53f2\u5929\u6c14\u8d44\u6599\u9009\u62e9\u7ae0\u8282",
            detail="ERA5 \u63d0\u4f9b\u6c14\u6e29、\u964d\u6c34\u548c\u964d\u96ea。\u707e\u5bb3\u635f\u5931、\u5e72\u65f1\u8bc4\u4f30\u4e0e\u9884\u62a5\u7ae0\u8282\u9700\u8981\u72ec\u7acb\u8d44\u6599。"))
    if (not specialty and not ref and not ctx and not has_custom_evidence and options.data_source not in ("openmeteo","ifind","none")
            and not routing["stop"] and (not recognized_market or options.data_source=="demo" and custom_dfa)):
        weather=routing.get("weather_hint")
        routing["stop"]=dict(code="out_of_scope",label="\u5f53\u524d\u63a5\u53e3\u672a\u8986\u76d6\u8be5\u95ee\u9898",
            detail=("\u7696\u5317\u4e94\u5e02\u5386\u53f2\u5929\u6c14\u53ef\u9009\u62e9 Open-Meteo ERA5，\u9700\u5199\u660e\u57ce\u5e02\u548c\u5386\u53f2\u65e5\u671f。\u8be5\u63a5\u53e3\u4e0d\u63d0\u4f9b\u672a\u6765\u9884\u62a5。" if weather else
                    "\u8bf7\u660e\u786e\u7814\u7a76\u6807\u7684\u548c\u65f6\u95f4，\u6216\u63a5\u5165\u8be5\u9886\u57df\u7684\u6570\u636e\u6e90。\u4ec5\u6709\u5199\u4f5c\u6a21\u677f\u4e0d\u80fd\u8bc1\u660e\u4e8b\u5b9e。"),action="evidence")
    if (not specialty and not ref and not ctx and options.data_source=="demo" and not has_custom_evidence and not routing["stop"]):
        routing["issues"].append(dict(code="illustration",label="\u4ec5\u4f9b\u67e5\u770b\u5199\u4f5c\u7ed3\u6784",detail="\u5f53\u524d\u662f\u5386\u53f2\u793a\u4f8b，\u672a\u6838\u9a8c\u672c\u6b21\u95ee\u9898\u7684\u4e8b\u5b9e。"))
    evidence_steps,hub_gaps,run_status=[],[],"COMPLETED"
    batch_edges=None
    if not online and custom_dfa and not built_in and not ctx and not routing["stop"]:
        active,expanded=dfa_decisions.expand(frontend_template,visual_node_ids,visual_edge_ids)
        if any(dfa_decisions.expression(e) for e in expanded) or len(expanded)>len(visual_edge_ids):
            batch_edges=expanded
            # A conditional entry may need measurements, but is never itself a report section.
            guarded = {e["source"] for e in expanded if dfa_decisions.expression(e)}
            order = [i for i in active if frontend_node_by_id[i]["type"] != "root" or i in guarded]
    today = date_type.today().isoformat()
    length_config = report_length_config(options.report_length, options.language)
    runtime = {
        "embedding": {
            **embedding_runtime_config(),
            "mode": "local-hash" if options.local_embedding_only else "semantic-api",
            "remote_embedding": not options.local_embedding_only,
            "state_index_backend": index_backend(output_dir),
        },
        "domain_key": domain_key,
        "domain": spec["domain"],
        "language": options.language,
        "report_length": length_config,
        "artifact_mode": artifacts["artifact_mode"],
        "dfa_source": "user" if isinstance(custom_dfa, dict) else "system",
        "user_dfa": {
            "id": _custom_dfa_text(custom_dfa.get("id"), 160),
            "name": _custom_dfa_text(custom_dfa.get("name") or "\u6211\u7684 DFA", 160),
            "base_domain": _custom_dfa_text(custom_dfa.get("baseDomain") or domain_key, 80),
        } if isinstance(custom_dfa, dict) else None,
        "rebuilt": artifacts["rebuilt"],
        "learning_error": artifacts["learning_error"],
        "theta": options.theta,
        "tau": tau,
        "preview_top_k": options.preview_top_k,
        "fallback_top_k": options.fallback_top_k,
        "source_learning": options.source_learning,
        "force_relearn": options.force_relearn,
        "local_embedding_only": options.local_embedding_only,
        "dfa_health": artifacts.get("health", {}),
        "logicrag_code_root": str(LOGICRAG_CODE_ROOT),
        "document_learner": str(LOGICRAG_CODE_ROOT / "autologic_learner.py"),
        "query_processing": str(LOGICRAG_CODE_ROOT / "query_processing.py"),
        "global_template": str(output_dir / "global_template.json"),
        "state_index": str(output_dir / "state_index.json"),
        "query_subtree": str(output_dir / f"{safe_query_id(query)}_query_subtree.json"),
    }
    manifest_path = output_dir / "run_manifest.json"
    if manifest_path.exists():
        manifest = load_json(manifest_path)
        runtime["induction"] = {
            "profile": manifest.get("induction_profile", "sampled-legacy"),
            "documents": manifest.get("historical_document_count", 0),
            "case_files": manifest.get("historical_case_file_count", 0),
            "frequency_threshold": manifest.get("frequency_threshold"),
            "sequence_patterns": manifest.get("sequence_pattern_count", 0),
        }
    if graph:
        runtime["writing_profile"] = profile
        if built_in:
            runtime["user_dfa"]["name"]=spec["domain"]
            runtime.update(dfa_source="library",query_subtree="in-memory",
                           library=dict(id=graph["id"],category=graph["category"],name=spec["domain"],
                                        documents=len(graph["samples"]),method=graph["method"]))
    clock.mark("matching")
    if routing["stop"]:
        order,visual_node_ids,visual_edge_ids=[],[],[]
        evidence_result = dict(mode="not-run",requested=False,enabled=False,status="not_run",
                               summary={"found":0,"total":0},bindings_by_node={})
        run_status="STOPPED_ROUTING"
    elif online:
        from app.services.online_execution import candidates, execute_with_sources
        root = str(metadata["subtree_root"])
        candidate = candidates(frontend_template, root, matched, bool(custom_dfa), ranked)
        raw_node_ids = [n["id"] for n in candidate["nodes"]]
        raw_edge_ids = [e["id"] for e in candidate["edges"]]
        if ctx:
            start_date, date = ctx["start"], ctx["end"]
            runtime["query_context"] = ctx
        evidence_result = execute_with_sources(
            online, candidate, root, query, start_date, date, options, ctx, bool(custom_dfa),
            length_config, payload.get("disabled_connectors", []),
            custom_evidence if has_custom_evidence else None, ref, graph, archive, custom_dfa,
            domain_key, template)
        evidence_steps, visual_edge_ids = online.steps, online.path
        visual_node_ids = [s["state_id"] for s in evidence_steps]
        order = [s["node_id"] for s in online.sections]
        run_status = evidence_hub.STOP if online.stop else "COMPLETED"
        if online.stop:
            hub_gaps.append(online.stop)
        # Never export a heuristic preview order as if it were the actual run.
        subtree = {"query_processing_metadata": {**metadata,
                    "candidate_node_ids":raw_node_ids, "candidate_edge_ids":raw_edge_ids,
                    "selected_node_ids":visual_node_ids, "selected_edge_ids":visual_edge_ids,
                    "execution_order":order}}
    elif ctx:
        backend = metadata["embedding_backend"]
        runtime["embedding"].update(mode="local-hash" if backend=="local-hash" else "semantic-api",
                                    remote_embedding=backend=="api",state_index_backend=backend)
        runtime.update(query_subtree="in-memory",local_embedding_only=backend=="local-hash")
        start_date,date = ctx["start"],ctx["end"]
        if start_date>date:
            start_date,date=ctx["start"],ctx["requested_end"]
        disabled = payload.get("disabled_connectors",[])
        disabled = [i for i in disabled if isinstance(i,str)] if isinstance(disabled,list) else []
        frontend_template, result = evidence_hub.run(ctx,frontend_template,bool(custom_dfa),emit,disabled,
                                                    visual_node_ids,visual_edge_ids,order,custom_evidence if has_custom_evidence else None)
        evidence_result,order,visual_edge_ids,evidence_steps,hub_gaps,run_status = result
        frontend_node_by_id = {node["id"]:node for node in frontend_template["nodes"]}
        visual_node_ids = [s["state_id"] for s in evidence_steps]
        raw_node_ids = list(dict.fromkeys([*raw_node_ids,*visual_node_ids]))
        raw_edge_ids = list(dict.fromkeys([*raw_edge_ids,*visual_edge_ids]))
        runtime["query_context"] = ctx
    elif (specialty or ref) and not archive and options.data_source!="none":
        evidence_result = library.public_materials(ref,order,frontend_node_by_id,graph,start_date,custom_dfa)
    elif archive or options.data_source == "openmeteo":
        try:
            evidence_result = retrieve_weather_materials(
                query=query,start_date=start_date,query_date=date,order=order,frontend_node_by_id=frontend_node_by_id,
                **({"offline":True} if archive and options.data_source=="demo" else {}))
        except ValueError as exc:
            routing["stop"]=dict(code="weather_scope",label="\u5386\u53f2\u5929\u6c14\u8bf7\u6c42\u8d85\u51fa\u63a5\u53e3\u8303\u56f4",
                                 detail=str(exc),action="query")
            run_status="STOPPED_ROUTING"
            evidence_result=dict(mode="historical-weather",requested=True,enabled=True,status="no_data",
                                 summary={"found":0,"total":0},bindings_by_node={},error=str(exc))
    elif options.data_source == "ifind":
        evidence_result = retrieve_ifind_materials(
            query=query,
            date=date,
            query_subtree_path=Path(runtime["query_subtree"]),
            output_dir=output_dir,
            options=options,
        )
        evidence_result["source"] = "ifind"
        evidence_result["providers_used"] = ["iFinD"] if evidence_result.get("summary", {}).get("found") else []
    elif options.data_source == "demo":
        evidence_result = build_demo_materials(
            date=date,
            order=order,
            frontend_node_by_id=frontend_node_by_id,
        )
    elif options.data_source == "none":
        evidence_result = {
            "enabled": False,
            "requested": False,
            "used": False,
            "mode": "disabled",
            "source": "none",
            "status": "disabled",
            "providers_used": [],
            "summary": {"total": 0, "found": 0, "status_counts": {}},
            "bindings_by_node": {},
        }
    elif not start_date or start_date <= today:
        evidence_result = retrieve_market_materials(
            source=options.data_source,
            query=query,
            domain_keys=select_market_domains(query, domain_key),
            start_date=start_date,
            query_date=min(date, today),
            order=order,
            frontend_node_by_id=frontend_node_by_id,
        )
    else:
        evidence_result = {
            "enabled": True, "requested": True, "mode": "market-data", "status": "no_data",
            "source": options.data_source, "providers_used": [], "bindings_by_node": {},
            "summary": {"total": 0, "found": 0, "status_counts": {}},
        }
    if not online and has_custom_evidence and not routing["stop"] and "supplement_error" not in evidence_result:
        if evidence_result.get("mode") == "demo-snapshot":
            evidence_result = {
                "enabled": True, "requested": True, "mode": "external-evidence", "status": "no_data",
                "source": "custom", "providers_used": [], "bindings_by_node": {},
                "summary": {"total": 0, "found": 0, "status_counts": {}},
            }
        evidence_result = supplement_evidence(evidence_result, custom_evidence, start_date, date, today, order, frontend_node_by_id)
    if batch_edges is not None and not routing["stop"]:
        by_state=evidence_result.get("bindings_by_node",{})
        evidence_steps,visual_edge_ids,order=dfa_decisions.walk_bindings(
            frontend_template,batch_edges,str(metadata["subtree_root"]),by_state)
        visual_node_ids=[s["state_id"] for s in evidence_steps]
        evidence_result["bindings_by_node"]={i:by_state.get(i,[]) for i in order}
        evidence_result["summary"].update(total=sum(max(1,len(by_state.get(i,[]))) for i in order),
            found=sum(1 for i in order for b in by_state.get(i,[]) if b.get("status")=="found"))
        if evidence_steps and evidence_steps[-1].get("stop_reason"):
            run_status=evidence_hub.STOP
    for step in evidence_steps:
        for check in step.get("decision",{}).get("checks",[]):
            if check["edge_id"] not in raw_edge_ids:
                raw_edge_ids.append(check["edge_id"])
            if check["target"] not in raw_node_ids:
                raw_node_ids.append(check["target"])
    raw_node_ids=list(dict.fromkeys([*raw_node_ids,*visual_node_ids]))
    raw_edge_ids=list(dict.fromkeys([*raw_edge_ids,*visual_edge_ids]))
    dfa_decisions.finish_info(routing,frontend_template,matched,visual_node_ids,visual_edge_ids,raw_edge_ids,evidence_steps)
    runtime["data_source"] = options.data_source
    runtime["evidence"] = {key: value for key, value in evidence_result.items() if key != "bindings_by_node"}
    runtime["ifind"] = runtime["evidence"]
    evidence_by_node = evidence_result.get("bindings_by_node", {})
    if not online and not ctx and evidence_result.get("mode")=="market-data":
        # A price series by itself cannot fill a supply, consumption or property chapter.
        for node_id,items in list(evidence_by_node.items()):
            label = frontend_node_by_id[node_id]["label"]
            if re.search("\u4f9b\u7ed9\u65b9\u9762|\u9700\u6c42\u65b9\u9762|\u4f9b\u7ed9\u5206\u6790|\u9700\u6c42\u5206\u6790|supply side|demand side|^\u5730\u4ea7$|^real estate$",label,re.I):
                evidence_by_node[node_id] = [b for b in items if b.get("provider") not in ("AkShare","Tushare")
                    or re.search('\u5e93\u5b58|\u4ea7\u91cf|\u623f\u5730\u4ea7|\u6d88\u8d39\u91cf|\u5f00\u5de5\u7387|inventory|real.estate',str(b.get("instrument","")),re.I)]
    materials = {
        node_id: materials_for(node_id, frontend_node_by_id[node_id], runtime, evidence_by_node.get(node_id, []))
        for node_id in order
        if node_id in frontend_node_by_id
    }
    index_sources(materials, evidence_steps)
    if online:
        materials = online.materials
    preferred = {} if online else plan_sources(materials,frontend_template,evidence_steps,ctx,query)
    if ctx and ctx.get("equity_route"):
        for mid, material in materials.items():
            node = frontend_node_by_id[mid]
            if node.get("equity_role"):
                material["writing_focus"] = node["guideline"]
    # Preserve the full retrieval catalog for revisions, while drafting from assigned sources only.
    writing_materials = {mid: ({**m, "evidence_bindings":preferred[mid]} if mid in preferred else m)
                         for mid,m in materials.items()}
    clock.mark("evidence")
    report_sections = online.sections if online else [
        draft_section(node_id, index + 1, date, frontend_node_by_id[node_id], writing_materials[node_id], options.language)
        for index, node_id in enumerate(order)
        if node_id in frontend_node_by_id
    ]
    if not online and evidence_result.get("mode")=="historical-weather":
        from app.services.weather_data import weather_summary
        for section in report_sections:
            mid=section["node_id"]
            content=weather_summary(section["label"],evidence_by_node.get(mid,[]),options.language)
            if content:
                section["content"]=content
                materials[mid]["writing_focus"]="Historical weather reanalysis only. Describe the named cities, period and meteorological units. No market commentary or forecasts."
    if ctx and not online:
        for section in report_sections:
            node_id = section["node_id"]
            node = frontend_node_by_id[node_id]
            mat=materials[node_id]
            mat["writing_focus"] = mat.get("writing_focus") or node.get("writing_focus") or node.get("guideline","")
            plan=mat.get("evidence_plan",{})
            role=plan.get("profile") or node.get("evidence_role")
            chosen=preferred.get(node_id, evidence_by_node.get(node_id,[]))
            text = evidence_hub.section_text(role,[b for b in chosen if b.get("connector_id")],ctx)
            if plan.get("needs_direct"):
                text=("No direct indicator for this section. The following material provides context only." if options.language=="en"
                      else "\u5c1a\u65e0\u672c\u6bb5\u7684\u76f4\u63a5\u6307\u6807，\u4ee5\u4e0b\u6750\u6599\u4ec5\u7528\u4e8e\u8bf4\u660e\u80cc\u666f。")+("\n\n"+text if text else "")
            if text:
                section["content"] = text
        if evidence_result.get("supplement_error"):
            hub_gaps.append({"code":"custom_source","label":"\u81ea\u5b9a\u4e49\u63a5\u53e3\u672a\u8fd4\u56de\u53ef\u7528\u8bb0\u5f55","detail":evidence_result["supplement_error"]})
    if not online and built_in and profile=="nvda" and ctx:
        library.market_summary(report_sections, materials, options.language)
    if graph and not online:
        for section in report_sections:
            mid = section["node_id"]
            material = materials[mid]
            material["writing_profile"] = profile
            guideline = next((n.get("guideline") for n in custom_dfa["nodes"] if n["id"]==mid),None) or frontend_node_by_id[mid].get("guideline","")
            if guideline and guideline not in material.get("writing_focus",""):
                material["writing_focus"]=(guideline+" "+material.get("writing_focus","")).strip()
            if (specialty or ref) and evidence_result.get("mode") != "historical-weather":
                facts = [b.get("canonical_fact_text") or binding_to_fact(b)
                         for b in material["evidence_bindings"] if b.get("status")=="found"]
                section["content"] = "\n\n".join(facts) or ("No matching source." if options.language=="en" else "\u6b64\u8282\u6682\u7f3a\u53ef\u6838\u5bf9\u7684\u8d44\u6599。")
    if not online:
        link_verbatim(report_sections, materials)
    verified_sections = sum(1 for section in report_sections if section.get("evidence_verified"))
    gaps = hub_gaps if ctx else ([] if routing["stop"] else check_coverage(query, start_date, date, today, materials, evidence_result))
    if routing["stop"] and not any(g["code"]==routing["stop"]["code"] for g in gaps):
        gaps.append(routing["stop"])
    if not routing["stop"] and not verified_sections and not gaps:
        disabled = evidence_result.get("status") == "disabled"
        gaps.append(dict(code="no_evidence",label="\u8bc1\u636e\u68c0\u7d22\u672a\u542f\u7528" if disabled else "\u672a\u53d6\u5f97\u53ef\u5199\u5165\u6b63\u6587\u7684\u8bc1\u636e",
                         detail="\u8bf7\u9009\u62e9\u4e0e\u95ee\u9898\u5339\u914d\u7684\u8bc1\u636e\u63a5\u53e3\u6216\u8865\u5145\u5e26\u65e5\u671f\u7684\u8bb0\u5f55，\u6838\u5bf9\u6807\u7684\u548c\u65f6\u95f4\u540e\u518d\u8bd5。"))
    if not routing["stop"] and not verified_sections and gaps:
        blocker=next((g for g in reversed(gaps) if g["code"] in ("future_period","unknown_target","no_evidence")),gaps[0])
        routing["stop"]={**blocker,"action":"query" if blocker["code"] in ("future_period","unknown_target") else "evidence"}
    providers_used = evidence_result.get("providers_used", [])
    if evidence_result.get("mode") == "demo-snapshot":
        providers_used = ["demo"]
    evidence_summary = {
        "provider": " + ".join(providers_used) if providers_used else options.data_source,
        "providers": providers_used,
        "requested": bool(evidence_result.get("requested",options.data_source!="none")),
        "status": evidence_result.get("status", "unknown"),
        "priority_bindings": sum(len(b) for b in preferred.values()),
        "total_bindings": evidence_result.get("summary", {}).get("total", 0),
        "found_bindings": evidence_result.get("summary", {}).get("found", 0),
        "sections_total": len(report_sections),
        "sections_verified": verified_sections,
        "error": sanitize_error(evidence_result.get("error", "")),
        "gaps": gaps,
    }
    analysis = {
        "query": query,
        "tau": tau,
        "date": date,
        "domain": spec["domain"],
        "runtime": runtime,
        "logicrag_source": {
            "document_learner": runtime["document_learner"],
            "query_processing": runtime["query_processing"],
            "algorithm": "historical state alignment -> frequency filtering -> condition induction -> candidate paths -> deterministic execution order",
        },
        "constraints": {
            "date": date,
            "start_date": start_date,
            "end_date": date,
            "time_range": f"{start_date} to {date}" if start_date else date,
            "report_type": "query-specific report",
            "domain": spec["domain"],
            "artifact_mode": artifacts["artifact_mode"],
            "output": "state-by-state report",
            "report_length": length_config,
        },
        "template": frontend_template,
        "routing": routing,
        "raw_subtree": subtree,
        "raw_subdfa": {"node_ids": raw_node_ids, "edge_ids": raw_edge_ids},
        "subtree_root": str(metadata.get("subtree_root", "")),
        "ranked": ranked,
        "matched": matched,
        "subdfa": {"node_ids": visual_node_ids, "edge_ids": visual_edge_ids},
        "execution_order": order,
        "materials": materials,
        "report_sections": report_sections,
        "report_status": (
            "partial" if verified_sections and (gaps or evidence_result.get("status") == "partial")
            else "ready" if verified_sections else "blocked"
        ),
        "evidence_summary": evidence_summary,
    }
    if ctx or evidence_steps or run_status!="COMPLETED":
        analysis.update(run_status=run_status,evidence_steps=evidence_steps)
    if routing["stop"] or run_status==evidence_hub.STOP:
        analysis["report_status"]="blocked"
    if ctx:
        analysis["query_context"]=ctx
        if not custom_dfa and options.domain_override in ("","auto","automatic","\u81ea\u52a8\u8bc6\u522b"):
            label = ("Global markets" if ctx["en"] else "\u5168\u7403\u5e02\u573a") if not ctx["metals"] else spec["domain"]
            analysis["domain"] = runtime["domain"] = analysis["constraints"]["domain"] = label
            analysis["logicrag_source"]["algorithm"] = "Writing DFA → state matching and path selection → state-level global evidence → condition checks"
    analysis["steps"] = build_steps(analysis, report_sections)
    clock.mark("draft")
    analysis["timing"] = clock.snapshot()
    runtime["execution_mode"] = "online" if online else "preview-or-legacy"
    if online:
        analysis["logicrag_source"]["algorithm"] = "Retrieve -> Write -> Check -> Move"
        runtime["state_model_calls"] = online.calls
        timing = analysis["timing"]["stages_ms"]
        timing["model"] = round(online.model_ms, 3)
        timing["evidence"] = max(0, round(timing["evidence"] - timing["model"], 3))
        analysis["timing"]["total_ms"] = round(sum(timing.values()), 3)
    return analysis


def enrich_analysis_internal_dfa(analysis: dict[str, Any]) -> dict[str, Any]:
    """Attach the current full internal DFA to stored runs created by older UI versions."""
    nodes = analysis.get("template", {}).get("nodes", []) if isinstance(analysis.get("template", {}), dict) else []
    if nodes and all(node.get("internal_dfa", {}).get("states") for node in nodes):
        return analysis
    template_path_value = analysis.get("runtime", {}).get("global_template", "")
    if not template_path_value:
        return analysis
    template_path = Path(str(template_path_value))
    if not template_path.exists():
        return analysis
    induction_path = template_path.parent / "induction_summary.json"
    induction_summary = load_json(induction_path) if induction_path.exists() else {}
    analysis["template"] = template_to_frontend(load_json(template_path), induction_summary)
    return analysis
