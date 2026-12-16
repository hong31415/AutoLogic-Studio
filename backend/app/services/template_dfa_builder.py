from __future__ import annotations

import base64
import csv
import html
import io
import json
import re
import threading
import time
import uuid
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Callable
from xml.etree import ElementTree

from app.config import BACKEND_ROOT
from app.database import archive_template_dfa as archive_template_dfa_db
from app.database import get_template_dfa, list_template_dfas, save_template_dfa


UPLOAD_ROOT = BACKEND_ROOT / "data" / "template_uploads"
MAX_FILE_COUNT = 20
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_TOTAL_BYTES = 40 * 1024 * 1024
MAX_EXTRACTED_BYTES = 25 * 1024 * 1024
MAX_EXTRACTED_CHARACTERS = 2_000_000
SUPPORTED_SUFFIXES = {".txt", ".md", ".csv", ".json", ".html", ".htm", ".docx", ".pptx", ".xlsx", ".pdf"}

DOMAIN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "precious_metals": ("\u9ec4\u91d1", "\u767d\u94f6", "\u8d35\u91d1\u5c5e", "\u6709\u8272", "\u94dc", "\u94dd", "\u91d1\u4ef7", "\u94f6\u4ef7", "gold", "silver", "copper", "aluminum"),
    "etf": ("etf", "\u57fa\u91d1", "\u7533\u8d2d", "\u8d4e\u56de", "\u4efd\u989d", "\u51c0\u503c", "\u6307\u6570\u57fa\u91d1"),
    "macro": ("\u5b8f\u89c2", "gdp", "pmi", "cpi", "ppi", "\u901a\u80c0", "\u5229\u7387", "\u6c47\u7387", "\u8d22\u653f", "\u8d27\u5e01\u653f\u7b56", "\u623f\u5730\u4ea7"),
    "cotton": ("\u68c9\u82b1", "\u68c9\u7eb1", "\u7eba\u7ec7", "\u90d1\u68c9", "cotton"),
    "agriculture": ("\u519c\u4ea7\u54c1", "\u7389\u7c73", "\u5927\u8c46", "\u8c46\u7c95", "\u767d\u7cd6", "\u751f\u732a", "\u5c0f\u9ea6", "agriculture"),
    "medical": ("\u9ad8\u8840\u538b", "\u7cd6\u5c3f\u75c5", "\u54ee\u5598", "\u8bca\u7597", "\u4e34\u5e8a\u75c7\u72b6", "\u5e76\u53d1\u75c7", "hypertension", "diabetes"),
    "legal": ("\u5224\u51b3", "\u6cd5\u5f8b\u9002\u7528", "\u539f\u544a", "\u88ab\u544a", "\u6cd5\u9662", "\u88c1\u5224\u8981\u65e8", "supreme court"),
    "weather": ("\u6c14\u8c61", "\u964d\u6c34\u91cf", "\u6c14\u6e29", "\u964d\u96ea", "\u6c14\u5019\u6708\u62a5", "precipitation"),
}
DOMAIN_ANCHORS: dict[str, tuple[str, ...]] = {
    "precious_metals": ("\u9ec4\u91d1", "\u767d\u94f6", "\u8d35\u91d1\u5c5e", "\u6709\u8272", "gold", "silver", "copper", "aluminum"),
    "etf": ("etf", "\u6307\u6570\u57fa\u91d1", "\u57fa\u91d1\u4efd\u989d"),
    "macro": ("\u5b8f\u89c2\u62a5\u544a", "gdp", "pmi", "cpi", "ppi"),
    "cotton": ("\u68c9\u82b1", "\u68c9\u7eb1", "\u90d1\u68c9", "cotton"),
    "agriculture": ("\u519c\u4ea7\u54c1", "\u7389\u7c73", "\u5927\u8c46", "\u8c46\u7c95", "\u767d\u7cd6", "\u751f\u732a", "\u5c0f\u9ea6"),
}

STATE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("\u6295\u8d44\u5efa\u8bae", ("\u6295\u8d44\u5efa\u8bae", "\u914d\u7f6e\u5efa\u8bae", "\u64cd\u4f5c\u5efa\u8bae", "\u7b56\u7565\u5efa\u8bae", "investment", "recommendation", "strategy")),
    ("\u884c\u4e1a\u89c2\u70b9", ("\u884c\u4e1a\u89c2\u70b9", "\u6838\u5fc3\u89c2\u70b9", "\u5e02\u573a\u89c2\u70b9", "\u89c2\u70b9", "view", "outlook")),
    ("\u884c\u60c5\u56de\u987e", ("\u884c\u60c5\u56de\u987e", "\u5e02\u573a\u56de\u987e", "\u4ef7\u683c\u56de\u987e", "\u5e02\u573a\u8868\u73b0", "\u672c\u5468\u8d70\u52bf", "\u884c\u60c5", "market review", "performance")),
    ("\u5b8f\u89c2\u4e0e\u653f\u7b56", ("\u5b8f\u89c2", "\u5229\u7387", "\u6c47\u7387", "\u7f8e\u5143", "\u901a\u80c0", "\u653f\u7b56", "macro", "interest rate", "policy", "inflation")),
    ("\u4f9b\u7ed9\u5206\u6790", ("\u4f9b\u7ed9", "\u4f9b\u5e94", "\u4ea7\u91cf", "\u4ea7\u80fd", "\u8fdb\u53e3", "\u77ff\u7aef", "supply", "production", "import")),
    ("\u9700\u6c42\u5206\u6790", ("\u9700\u6c42", "\u6d88\u8d39", "\u4e0b\u6e38", "\u91c7\u8d2d", "\u8ba2\u5355", "demand", "consumption")),
    ("\u5e93\u5b58\u5206\u6790", ("\u5e93\u5b58", "\u4ed3\u5355", "\u53bb\u5e93", "\u7d2f\u5e93", "inventory", "stock")),
    ("\u884c\u4e1a\u8ddf\u8e2a", ("\u884c\u4e1a\u8ddf\u8e2a", "\u4ea7\u4e1a\u8ddf\u8e2a", "\u57fa\u672c\u9762", "\u4ea7\u4e1a\u94fe", "industry tracking", "fundamentals")),
    ("\u98ce\u9669\u63d0\u793a", ("\u98ce\u9669", "\u4e0d\u786e\u5b9a", "\u4e0b\u884c", "\u6ce2\u52a8", "risk", "uncertainty")),
    ("\u7ed3\u8bba\u4e0e\u5c55\u671b", ("\u7ed3\u8bba", "\u603b\u7ed3", "\u5c55\u671b", "\u540e\u5e02", "conclusion", "summary")),
)

MATERIAL_RULES: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("\u4ef7\u683c\u8d70\u52bf", "market.price", ("\u4ef7\u683c", "\u884c\u60c5", "\u6da8\u8dcc", "\u7ed3\u7b97\u4ef7", "\u6536\u76d8", "price", "return")),
    ("\u6210\u4ea4\u4e0e\u6301\u4ed3", "market.liquidity", ("\u6210\u4ea4", "\u6301\u4ed3", "\u8d44\u91d1\u6d41", "\u7533\u8d2d", "\u8d4e\u56de", "volume", "liquidity")),
    ("\u4f9b\u7ed9\u53d8\u5316", "fundamentals.supply", ("\u4f9b\u7ed9", "\u4f9b\u5e94", "\u4ea7\u91cf", "\u8fdb\u53e3", "\u4ea7\u80fd", "supply")),
    ("\u9700\u6c42\u53d8\u5316", "fundamentals.demand", ("\u9700\u6c42", "\u6d88\u8d39", "\u4e0b\u6e38", "\u8ba2\u5355", "demand")),
    ("\u5e93\u5b58\u53d8\u5316", "fundamentals.inventory", ("\u5e93\u5b58", "\u4ed3\u5355", "\u53bb\u5e93", "\u7d2f\u5e93", "inventory")),
    ("\u5229\u7387\u4e0e\u6c47\u7387", "macro.rates_fx", ("\u5229\u7387", "\u6c47\u7387", "\u7f8e\u5143", "\u7f8e\u503a", "rates", "fx")),
    ("\u5b8f\u89c2\u589e\u957f", "macro.growth", ("gdp", "pmi", "cpi", "ppi", "\u589e\u957f", "\u901a\u80c0", "\u5236\u9020\u4e1a", "macro")),
    ("\u653f\u7b56\u4e8b\u4ef6", "policy.event", ("\u653f\u7b56", "\u76d1\u7ba1", "\u8d22\u653f", "\u8d27\u5e01", "\u5236\u88c1", "policy")),
    ("\u98ce\u9669\u4fe1\u53f7", "risk.signal", ("\u98ce\u9669", "\u6ce2\u52a8", "\u4e0d\u786e\u5b9a", "\u4e0b\u884c", "risk")),
    ("\u7b56\u7565\u4fe1\u53f7", "strategy.signal", ("\u5efa\u8bae", "\u914d\u7f6e", "\u8bc4\u7ea7", "\u76ee\u6807\u4ef7", "\u7b56\u7565", "recommendation")),
)


@dataclass
class ParsedDocument:
    name: str
    suffix: str
    text: str
    sections: list[tuple[str, str]]
    warnings: list[str] = field(default_factory=list)


_JOBS: dict[str, dict[str, Any]] = {}
_JOBS_LOCK = threading.Lock()


def _record_file(job_dir: Path) -> Path:
    return job_dir / "dfa_record.json"


def _save_file_record(
    job_dir: Path,
    graph: dict[str, Any],
    quality: dict[str, Any],
    files: list[dict[str, Any]],
) -> dict[str, Any]:
    now = datetime.now().isoformat(timespec="seconds")
    record = {
        "id": str(graph.get("id") or ""),
        "name": str(graph.get("name") or "\u4e0a\u4f20\u6a21\u677f DFA"),
        "domain": str(graph.get("baseDomain") or "macro"),
        "category": str(graph.get("category") or "\u672a\u5206\u7c7b\u6a21\u677f"),
        "origin": "uploaded-template",
        "graph": graph,
        "quality": quality,
        "files": files,
        "storage_path": str(job_dir.resolve()),
        "archived": False,
        "created_at": now,
        "updated_at": now,
    }
    _record_file(job_dir).write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    return record


def _file_records(*, include_archived: bool = False) -> list[dict[str, Any]]:
    if not UPLOAD_ROOT.exists():
        return []
    records: list[dict[str, Any]] = []
    for path in UPLOAD_ROOT.glob("*/dfa_record.json"):
        try:
            item = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(item, dict) and (include_archived or not item.get("archived")):
                records.append(item)
        except (OSError, json.JSONDecodeError):
            continue
    records.sort(key=lambda item: str(item.get("updated_at") or ""), reverse=True)
    return records


def _safe_name(value: str) -> str:
    name = Path(str(value or "template")).name
    name = re.sub(r"[^\w.\-()（）\u4e00-\u9fff ]+", "_", name, flags=re.UNICODE).strip(" ._")
    return name[:160] or "template.txt"


def _clean_text(value: str) -> str:
    value = html.unescape(str(value or "")).replace("\x00", "")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()


def _decode_text(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "gb18030", "big5"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _xml_text(data: bytes, paragraph_tags: tuple[str, ...]) -> str:
    root = ElementTree.fromstring(data)
    blocks: list[str] = []
    for element in root.iter():
        if not any(element.tag.endswith(tag) for tag in paragraph_tags):
            continue
        texts = [child.text or "" for child in element.iter() if child.tag.endswith(("}t", "}v"))]
        line = "".join(texts).strip()
        if line:
            blocks.append(line)
    return "\n\n".join(blocks)


def _checked_zip_names(archive: zipfile.ZipFile, names: list[str]) -> list[str]:
    info_by_name = {item.filename: item for item in archive.infolist()}
    selected = [name for name in names if name in info_by_name]
    expanded_size = sum(info_by_name[name].file_size for name in selected)
    if expanded_size > MAX_EXTRACTED_BYTES:
        raise ValueError("\u538b\u7f29\u6a21\u677f\u5c55\u5f00\u540e\u8d85\u8fc7 25 MB \u5b89\u5168\u9650\u5236")
    return selected


def _extract_docx(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = _checked_zip_names(archive, ["word/document.xml"])
        if not names:
            raise ValueError("DOCX \u4e2d\u6ca1\u6709\u627e\u5230\u6b63\u6587\u5185\u5bb9")
        return _xml_text(archive.read(names[0]), ("}p",))


def _extract_pptx(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = sorted(name for name in archive.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", name))
        names = _checked_zip_names(archive, names)
        return "\n\n".join(_xml_text(archive.read(name), ("}p",)) for name in names)


def _extract_xlsx(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names_to_read = [name for name in archive.namelist() if name == "xl/sharedStrings.xml" or re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name)]
        allowed_names = set(_checked_zip_names(archive, names_to_read))
        shared: list[str] = []
        if "xl/sharedStrings.xml" in allowed_names:
            root = ElementTree.fromstring(archive.read("xl/sharedStrings.xml"))
            for item in root:
                shared.append("".join(node.text or "" for node in item.iter() if node.tag.endswith("}t")))
        rows: list[str] = []
        sheet_names = sorted(name for name in allowed_names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name))
        for name in sheet_names:
            root = ElementTree.fromstring(archive.read(name))
            for row in (node for node in root.iter() if node.tag.endswith("}row")):
                values: list[str] = []
                for cell in (node for node in row if node.tag.endswith("}c")):
                    value_node = next((node for node in cell.iter() if node.tag.endswith("}v")), None)
                    value = value_node.text if value_node is not None and value_node.text else ""
                    if cell.attrib.get("t") == "s" and value.isdigit() and int(value) < len(shared):
                        value = shared[int(value)]
                    if value.strip():
                        values.append(value.strip())
                if values:
                    rows.append(" | ".join(values))
        return "\n".join(rows)


def _extract_pdf(data: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ModuleNotFoundError as exc:
        raise ValueError("PDF \u89e3\u6790\u7ec4\u4ef6\u5c1a\u672a\u5b89\u88c5，\u8bf7\u5b89\u88c5 requirements.txt \u540e\u91cd\u8bd5。") from exc
    reader = PdfReader(io.BytesIO(data))
    if len(reader.pages) > 300:
        raise ValueError("PDF \u8d85\u8fc7 300 \u9875\u5b89\u5168\u9650\u5236，\u8bf7\u62c6\u5206\u540e\u4e0a\u4f20")
    return "\n\n".join(page.extract_text() or "" for page in reader.pages)


def _extract_raw_text(name: str, data: bytes) -> str:
    suffix = Path(name).suffix.lower()
    if suffix in {".txt", ".md", ".csv", ".json"}:
        return _decode_text(data)
    if suffix in {".html", ".htm"}:
        source = _decode_text(data)
        source = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", source, flags=re.I | re.S)
        return re.sub(r"<[^>]+>", "\n", source)
    if suffix == ".docx":
        return _extract_docx(data)
    if suffix == ".pptx":
        return _extract_pptx(data)
    if suffix == ".xlsx":
        return _extract_xlsx(data)
    if suffix == ".pdf":
        return _extract_pdf(data)
    raise ValueError(f"\u4e0d\u652f\u6301\u7684\u6587\u4ef6\u683c\u5f0f：{suffix or '\u672a\u77e5'}")


def _looks_like_heading(line: str) -> bool:
    stripped = line.strip().strip("#* ")
    if not stripped or len(stripped) > 70:
        return False
    if re.match('^(#{1,6}\\s+|\u7b2c[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\\d]+[\u7ae0\u8282\u90e8\u5206]|[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+[、.]|\\d+(?:\\.\\d+)*[、.．)）\\s])', line.strip(), re.I):
        return True
    if stripped.endswith(("：", ":")) and len(stripped) <= 36:
        return True
    if stripped.endswith(("。", "！", "？", ".", "!", "?", "；", ";")):
        return False
    compact = re.sub(r"\s+", "", stripped)
    return len(compact) <= 18 and any(keyword in compact.lower() for _, aliases in STATE_RULES for keyword in aliases)


def _sectionize(name: str, text: str) -> list[tuple[str, str]]:
    suffix = Path(name).suffix.lower()
    if suffix == ".json":
        try:
            value = json.loads(text)
            candidates = value.get("sections") if isinstance(value, dict) and isinstance(value.get("sections"), list) else value
            sections: list[tuple[str, str]] = []
            if isinstance(candidates, list):
                for index, item in enumerate(candidates, start=1):
                    if isinstance(item, dict):
                        title = next((str(item.get(key) or "").strip() for key in ("title", "name", "label", "section") if item.get(key)), f"\u5185\u5bb9\u5355\u5143 {index}")
                        content = next((item.get(key) for key in ("content", "text", "body", "value") if item.get(key) is not None), item)
                    else:
                        title, content = f"\u5185\u5bb9\u5355\u5143 {index}", item
                    rendered = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False, default=str)
                    if rendered.strip():
                        sections.append((title[:80], rendered.strip()[:8000]))
            elif isinstance(candidates, dict):
                for key, item in candidates.items():
                    rendered = item if isinstance(item, str) else json.dumps(item, ensure_ascii=False, default=str)
                    if rendered.strip():
                        sections.append((str(key)[:80], rendered.strip()[:8000]))
            if len(sections) >= 2:
                return sections[:30]
        except json.JSONDecodeError:
            pass

    if suffix == ".csv":
        reader = csv.DictReader(io.StringIO(text))
        fields = [field.strip() for field in (reader.fieldnames or []) if field and field.strip().lower() not in {"report_id", "id"}]
        rows = list(reader)
        sections = []
        for field in fields:
            content = "\n".join(str(row.get(field) or "").strip() for row in rows if str(row.get(field) or "").strip())
            if content:
                sections.append((field, content[:8000]))
        if sections:
            return sections

    if suffix == ".xlsx":
        rows = [[cell.strip() for cell in line.split("|")] for line in text.splitlines() if line.strip()]
        rows = [row for row in rows if any(row)]
        if len(rows) >= 2 and len(rows[0]) >= 2:
            width = max(len(row) for row in rows)
            sections = []
            for column in range(width):
                title = rows[0][column] if column < len(rows[0]) and rows[0][column] else f"\u5b57\u6bb5 {column + 1}"
                content = "\n".join(row[column] for row in rows[1:] if column < len(row) and row[column])
                if content:
                    sections.append((title[:80], content[:8000]))
            if len(sections) >= 2:
                return sections[:30]
        row_sections = [(row[0][:80], " | ".join(row[1:])[:8000]) for row in rows if len(row) >= 2 and row[0] and any(row[1:])]
        if len(row_sections) >= 2:
            return row_sections[:30]

    lines = [line.strip() for line in text.splitlines()]
    sections: list[tuple[str, str]] = []
    current_title = ""
    buffer: list[str] = []
    for line in lines:
        if _looks_like_heading(line):
            if current_title and any(item.strip() for item in buffer):
                sections.append((current_title, "\n".join(buffer).strip()))
            current_title = re.sub('^(#{1,6}\\s+|\u7b2c[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\\d]+[\u7ae0\u8282\u90e8\u5206]\\s*|[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+[、.]\\s*|\\d+(?:\\.\\d+)*[、.．)）\\s]*)', "", line).strip(" ：:")
            buffer = []
        elif line:
            buffer.append(line)
    if current_title and buffer:
        sections.append((current_title, "\n".join(buffer).strip()))
    if len(sections) >= 2:
        return sections[:30]

    paragraphs = [item.strip() for item in re.split(r"\n\s*\n|(?<=[。！？.!?])\s*\n", text) if len(item.strip()) >= 16]
    if not paragraphs:
        paragraphs = [text]
    chunk_size = max(1, (len(paragraphs) + 7) // 8)
    fallback: list[tuple[str, str]] = []
    for index in range(0, len(paragraphs), chunk_size):
        chunk = "\n".join(paragraphs[index:index + chunk_size]).strip()
        first = re.split(r"[。！？.!?\n]", chunk)[0].strip()
        fallback.append((first[:28] or f"\u5185\u5bb9\u5355\u5143 {len(fallback) + 1}", chunk[:8000]))
    return fallback[:10]


def _canonical_label(label: str, content: str) -> str:
    haystack = f"{label} {content[:600]}".lower()
    for canonical, aliases in STATE_RULES:
        if any(alias.lower() in haystack for alias in aliases):
            return canonical
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", "", label, flags=re.UNICODE)
    cleaned = re.sub('^(\u7b2c?[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\\d]+)(\u7ae0\u8282\u90e8\u5206)?', "", cleaned)
    return (cleaned[:24] or "\u5185\u5bb9\u5206\u6790").strip()


def _merge_label(label: str, existing: list[str]) -> str:
    normalized = re.sub(r"[^\w\u4e00-\u9fff]+", "", label.lower())
    for candidate in existing:
        other = re.sub(r"[^\w\u4e00-\u9fff]+", "", candidate.lower())
        if normalized == other or SequenceMatcher(None, normalized, other).ratio() >= 0.86:
            return candidate
    return label


def _infer_materials(label: str, content: str) -> list[str]:
    haystack = f"{label} {content[:1600]}".lower()
    found = [f"{title} ({key})" for title, key, aliases in MATERIAL_RULES if any(alias.lower() in haystack for alias in aliases)]
    return found[:6] or [f"{label}\u76f8\u5173\u4e8b\u5b9e\u4e0e\u6570\u636e"]


def _classify_domain(documents: list[ParsedDocument], hint: str) -> tuple[str, dict[str, int]]:
    if hint in DOMAIN_KEYWORDS:
        return hint, {hint: 100}
    text = " ".join(f"{doc.name} {doc.text[:8000]}" for doc in documents).lower()
    scores = {
        domain: sum(text.count(keyword.lower()) for keyword in keywords)
        + 3 * sum(text.count(keyword.lower()) for keyword in DOMAIN_ANCHORS.get(domain, ()))
        for domain, keywords in DOMAIN_KEYWORDS.items()
    }
    domain = max(scores, key=scores.get) if any(scores.values()) else "macro"
    return domain, scores


def _parse_uploaded_file(file_item: dict[str, Any], job_dir: Path) -> ParsedDocument:
    name = _safe_name(str(file_item.get("name") or "template.txt"))
    suffix = Path(name).suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise ValueError(f"{name}：\u6682\u4e0d\u652f\u6301 {suffix or '\u672a\u77e5'} \u683c\u5f0f")
    try:
        data = base64.b64decode(str(file_item.get("content_base64") or ""), validate=True)
    except ValueError as exc:
        raise ValueError(f"{name}：\u6587\u4ef6\u5185\u5bb9\u7f16\u7801\u65e0\u6548") from exc
    if not data:
        raise ValueError(f"{name}：\u6587\u4ef6\u4e3a\u7a7a")
    if len(data) > MAX_FILE_BYTES:
        raise ValueError(f"{name}：\u6587\u4ef6\u8d85\u8fc7 10 MB \u9650\u5236")
    stored_name = f"{uuid.uuid4().hex[:10]}-{name}"
    (job_dir / stored_name).write_bytes(data)
    text = _clean_text(_extract_raw_text(name, data))
    if len(text) > MAX_EXTRACTED_CHARACTERS:
        raise ValueError(f"{name}：\u63d0\u53d6\u6587\u672c\u8d85\u8fc7 200 \u4e07\u5b57\u7b26，\u8bf7\u62c6\u5206\u540e\u4e0a\u4f20")
    if len(text) < 20:
        raise ValueError(f"{name}：\u6ca1\u6709\u63d0\u53d6\u5230\u8db3\u591f\u7684\u53ef\u8bfb\u6587\u672c")
    return ParsedDocument(name=name, suffix=suffix, text=text, sections=_sectionize(name, text))


def _build_graph(documents: list[ParsedDocument], name: str, domain: str, category: str, threshold: float) -> tuple[dict[str, Any], dict[str, Any]]:
    sequences: list[list[str]] = []
    paths = []
    specialist = domain in {"medical","legal","weather"}
    state_docs: Counter[str] = Counter()
    state_examples: dict[str, list[str]] = defaultdict(list)
    state_materials: dict[str, Counter[str]] = defaultdict(Counter)
    state_positions: dict[str, list[int]] = defaultdict(list)
    known_labels: list[str] = []

    for document in documents:
        sequence: list[str] = []
        seen: set[str] = set()
        for position, (raw_label, content) in enumerate(document.sections, start=1):
            label = raw_label.strip()[:48] if specialist else _canonical_label(raw_label, content)
            canonical = _merge_label(label or "\u5185\u5bb9\u5206\u6790", known_labels)
            if canonical not in known_labels:
                known_labels.append(canonical)
            if sequence and sequence[-1] == canonical:
                continue
            sequence.append(canonical)
            state_positions[canonical].append(position)
            if len(state_examples[canonical]) < 3:
                state_examples[canonical].append(content[:320])
            state_materials[canonical].update([f"{canonical}\u76f8\u5173\u8d44\u6599"] if specialist else _infer_materials(canonical, content))
            if canonical not in seen:
                state_docs[canonical] += 1
                seen.add(canonical)
        if sequence:
            sequences.append(sequence)
            paths.append({"title":document.name,"path":sequence})

    document_count = len(sequences)
    if not document_count:
        raise ValueError("\u4e0a\u4f20\u6587\u4ef6\u4e2d\u6ca1\u6709\u8bc6\u522b\u51fa\u53ef\u7528\u7684\u5199\u4f5c\u72b6\u6001\u5e8f\u5217")
    retained = [label for label in known_labels if state_docs[label] / document_count >= threshold]
    if len(retained) < 2:
        retained = sorted(known_labels, key=lambda item: (-state_docs[item], sum(state_positions[item]) / len(state_positions[item])))[:max(2, min(8, len(known_labels)))]
    retained_set = set(retained)
    ordered = sorted(retained, key=lambda item: (sum(state_positions[item]) / max(1, len(state_positions[item])), -state_docs[item], item))
    state_ids = {label: f"S{index:02d}" for index, label in enumerate(ordered, start=1)}

    transition_counts: Counter[tuple[str, str]] = Counter()
    start_counts: Counter[str] = Counter()
    for sequence in sequences:
        filtered = [label for label in sequence if label in retained_set]
        if not filtered:
            continue
        start_counts[filtered[0]] += 1
        transition_counts.update(sorted(set((a,b) for a,b in zip(filtered, filtered[1:]) if a != b)))

    nodes: list[dict[str, Any]] = [{
        "id": "S0", "label": "\u4efb\u52a1\u5165\u53e3", "type": "root", "level": 0, "parent": None,
        "children": [], "guideline": "\u6839\u636e\u7528\u6237\u610f\u56fe\u548c\u4e0a\u4f20\u6a21\u677f\u5f52\u7eb3\u7684\u7ed3\u6784\u9009\u62e9\u7b2c\u4e00\u4e2a\u5199\u4f5c\u72b6\u6001。",
        "materials": [], "support_documents": document_count, "frequency": 1.0,
    }]
    for index, label in enumerate(ordered, start=1):
        materials = [item for item, _ in state_materials[label].most_common(6)]
        examples = [] if specialist else state_examples[label]
        nodes.append({
            "id": state_ids[label], "label": label, "type": "leaf", "level": index, "parent": "S0", "children": [],
            "guideline": f"\u6309\u7167\u4e0a\u4f20\u6a21\u677f\u4e2d“{label}”\u7684\u7a33\u5b9a\u8bed\u4e49\u529f\u80fd\u5b8c\u6210\u8be5\u6bb5\u843d。" + (f" \u53c2\u8003\u8868\u8fbe：{examples[0][:180]}" if examples else ""),
            "materials": materials, "support_documents": state_docs[label],
            "frequency": round(state_docs[label] / document_count, 6),
        })

    edge_specs: list[tuple[str, str, int]] = []
    for label, count in start_counts.items():
        if label in retained_set:
            edge_specs.append(("S0", state_ids[label], count))
    for (source, target), count in transition_counts.items():
        if source in retained_set and target in retained_set and count / document_count >= threshold:
            edge_specs.append((state_ids[source], state_ids[target], count))

    reachable = {"S0"}
    changed = True
    while changed:
        changed = False
        for source, target, _ in edge_specs:
            if source in reachable and target not in reachable:
                reachable.add(target)
                changed = True
    for label in ordered:
        node_id = state_ids[label]
        if node_id not in reachable:
            edge_specs.append(("S0", node_id, 0))
            reachable.add(node_id)

    outgoing: dict[str, list[tuple[str, str, int]]] = defaultdict(list)
    for spec in edge_specs:
        outgoing[spec[0]].append(spec)
    edges: list[dict[str, Any]] = []
    seen_edges: set[tuple[str, str]] = set()
    label_by_id = {node["id"]: node["label"] for node in nodes}
    for source, target, count in edge_specs:
        if (source, target) in seen_edges:
            continue
        seen_edges.add((source, target))
        branching = len({item[1] for item in outgoing[source]}) > 1
        target_label = label_by_id[target]
        condition_label = f"\u7528\u6237\u610f\u56fe\u6216\u6a21\u677f\u8bc1\u636e\u9700\u8981“{target_label}”" if branching or source == "S0" else "\u552f\u4e00\u7a33\u5b9a\u540e\u7ee7，\u76f4\u63a5\u8f6c\u79fb"
        predicate = f"evidence.supports('{target_label}')" if branching or source == "S0" else "TRUE"
        edges.append({
            "id": f"T{len(edges) + 1:03d}", "source": source, "target": target,
            "condition_label": condition_label, "predicate": predicate,
            "support_documents": count, "frequency": round(count / document_count, 6), "origin": "uploaded-template",
        })
    root = nodes[0]
    root["children"] = [edge["target"] for edge in edges if edge["source"] == "S0"]
    for node in nodes[1:]:
        node["children"] = [edge["target"] for edge in edges if edge["source"] == node["id"]]

    graph_id = f"upload-{uuid.uuid4().hex[:20]}"
    graph = {
        "id": graph_id,
        "name": name,
        "baseDomain": domain,
        "category": category or "\u672a\u5206\u7c7b\u6a21\u677f",
        "origin": "uploaded-template",
        "nodes": nodes,
        "edges": edges,
        "sourceFiles": [document.name for document in documents],
        "documentPaths": [dict(title=item["title"], path=[s for s in item["path"] if s in retained_set],
                               anchors=[]) for item in paths],
        **({"libraryOrigin":"library:"+domain} if specialist else {}),
        "createdAt": datetime.now().isoformat(timespec="seconds"),
        "updatedAt": datetime.now().isoformat(timespec="seconds"),
    }
    state_coverage = sum(state_docs[label] for label in retained) / max(1, document_count * len(retained))
    quality = {
        "document_count": document_count,
        "recognized_section_count": sum(len(document.sections) for document in documents),
        "state_count": len(nodes) - 1,
        "transition_count": len(edges),
        "frequency_threshold": threshold,
        "average_state_coverage": round(state_coverage, 4),
        "confidence": "high" if document_count >= 3 and state_coverage >= 0.6 else "medium" if len(nodes) >= 3 else "low",
        "warnings": [warning for document in documents for warning in document.warnings],
    }
    return graph, quality


def _update_job(job_id: str, **updates: Any) -> None:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return
        if "message" in updates:
            job.setdefault("logs", []).append({"time": datetime.now().strftime("%H:%M:%S"), "message": updates["message"]})
        job.update(updates)
        job["updated_at"] = datetime.now().isoformat(timespec="seconds")


def _run_build(job_id: str, payload: dict[str, Any]) -> None:
    from app.services.stage_clock import StageClock
    clock = StageClock()
    try:
        files = payload.get("files") or []
        job_dir = UPLOAD_ROOT / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        _update_job(job_id, status="running", progress=8, stage="validating", message="\u5df2\u9a8c\u8bc1\u4e0a\u4f20\u6e05\u5355，\u5f00\u59cb\u8bfb\u53d6\u6a21\u677f\u6587\u4ef6。")

        documents: list[ParsedDocument] = []
        errors: list[str] = []
        _update_job(job_id, progress=18, stage="extracting", message=f"\u6b63\u5728\u89e3\u6790 {len(files)} \u4e2a\u6a21\u677f\u6587\u4ef6。")
        for index, file_item in enumerate(files, start=1):
            try:
                document = _parse_uploaded_file(file_item, job_dir)
                documents.append(document)
                _update_job(job_id, progress=min(42, 18 + round(index / len(files) * 24)), message=f"\u5df2\u89e3\u6790 {document.name}，\u8bc6\u522b {len(document.sections)} \u4e2a\u5185\u5bb9\u5355\u5143。")
            except Exception as exc:  # noqa: BLE001 - report individual file failures without losing valid files.
                errors.append(str(exc))
                _update_job(job_id, message=f"\u8df3\u8fc7\u6587\u4ef6：{exc}")
        if not documents:
            raise ValueError("\u6240\u6709\u6587\u4ef6\u5747\u89e3\u6790\u5931\u8d25：" + "；".join(errors[:5]))

        clock.mark("parse")
        _update_job(job_id, progress=50, stage="classifying", message="\u6b63\u5728\u8bc6\u522b\u62a5\u544a\u9886\u57df\u548c\u6a21\u677f\u7c7b\u522b。")
        domain, domain_scores = _classify_domain(documents, str(payload.get("domain") or "auto"))
        _update_job(job_id, progress=62, stage="aligning", message="\u6b63\u5728\u5bf9\u9f50\u4e0d\u540c\u6587\u4ef6\u4e2d\u7684\u540c\u4e49\u5199\u4f5c\u72b6\u6001。")
        _update_job(job_id, progress=74, stage="inducing", message="\u6b63\u5728\u7edf\u8ba1\u72b6\u6001\u9891\u7387\u548c\u76f8\u90bb\u8f6c\u79fb，\u5f52\u7eb3\u7a33\u5b9a\u7ed3\u6784。")
        graph, quality = _build_graph(
            documents,
            str(payload.get("name") or "\u4e0a\u4f20\u6a21\u677f DFA").strip()[:120] or "\u4e0a\u4f20\u6a21\u677f DFA",
            domain,
            str(payload.get("category") or "\u672a\u5206\u7c7b\u6a21\u677f").strip()[:80],
            max(0.05, min(0.95, float(payload.get("frequency_threshold") or 0.3))),
        )
        clock.mark("induction")
        graph["subjectKind"] = payload.get("subject_kind", "domain")
        graph["subjectName"] = str(payload.get("subject_name") or "").strip()[:60]
        graph["method"] = "\u6309\u672c\u6279\u4e0a\u4f20\u6587\u4ef6\u7684\u7ae0\u8282\u987a\u5e8f\u5f52\u7eb3，\u6837\u672c\u5f52\u5c5e\u7531\u4e0a\u4f20\u8005\u6307\u5b9a。\u652f\u6301\u6570\u4e3a 0 \u7684\u5165\u53e3\u8fde\u7ebf\u4ec5\u7528\u4e8e\u4fdd\u8bc1\u53ef\u8fbe\u6027。"
        quality["domain_scores"] = domain_scores
        quality["file_errors"] = errors
        _update_job(job_id, progress=88, stage="validating_graph", message="\u6b63\u5728\u68c0\u67e5\u5165\u53e3、\u53ef\u8fbe\u6027、\u8f6c\u79fb\u552f\u4e00\u6027\u548c\u6750\u6599\u89c4\u5219。")
        if not graph["nodes"] or not graph["edges"]:
            raise ValueError("\u6784\u5efa\u7ed3\u679c\u7f3a\u5c11\u53ef\u6267\u884c\u72b6\u6001\u6216\u8f6c\u79fb")
        _update_job(job_id, progress=95, stage="saving", message="\u7ed3\u6784\u68c0\u67e5\u901a\u8fc7，\u6b63\u5728\u6309\u9886\u57df\u4e0e\u7c7b\u522b\u5f52\u6863。")
        file_summaries = [
            {"name": document.name, "suffix": document.suffix, "section_count": len(document.sections), "text_length": len(document.text)}
            for document in documents
        ]
        _save_file_record(job_dir, graph, quality, file_summaries)
        try:
            saved_id = save_template_dfa(
                graph=graph,
                quality=quality,
                files=file_summaries,
                storage_path=str(job_dir.resolve()),
            )
        except Exception as exc:  # noqa: BLE001 - local file archive remains available if the database is offline.
            saved_id = None
            quality.setdefault("warnings", []).append(f"\u6570\u636e\u5e93\u5f52\u6863\u6682\u4e0d\u53ef\u7528，\u5df2\u4fdd\u5b58\u5230\u672c\u5730\u6587\u4ef6：{exc}")
            _save_file_record(job_dir, graph, quality, file_summaries)
            _update_job(job_id, message="\u6570\u636e\u5e93\u5f52\u6863\u6682\u4e0d\u53ef\u7528，\u5df2\u81ea\u52a8\u5207\u6362\u5230\u672c\u5730\u6587\u4ef6\u4fdd\u5b58。")
        if saved_id:
            graph["serverId"] = saved_id
        clock.mark("save")
        _update_job(
            job_id,
            status="complete",
            progress=100,
            stage="complete",
            timing=clock.snapshot(),
            message=f"\u6784\u5efa\u5b8c\u6210：{len(graph['nodes']) - 1} \u4e2a\u5199\u4f5c\u72b6\u6001、{len(graph['edges'])} \u6761\u8f6c\u79fb。",
            result_dfa_id=saved_id or graph["id"],
            result=graph,
            quality=quality,
        )
    except Exception as exc:  # noqa: BLE001 - surfaced to the progress UI.
        _update_job(job_id, status="error", stage="error", error=str(exc), message=f"\u6784\u5efa\u5931\u8d25：{exc}")


def create_template_dfa_job(payload: dict[str, Any]) -> dict[str, Any]:
    kind = payload.get("subject_kind","domain")
    if kind not in ("domain","institution","author"):
        raise ValueError("\u8bf7\u9009\u62e9\u9886\u57df、\u673a\u6784\u6216\u4f5c\u8005。")
    if kind != "domain" and not str(payload.get("subject_name") or "").strip():
        raise ValueError("\u8bf7\u6ce8\u660e\u540c\u6279\u6587\u6863\u6240\u5c5e\u7684\u4f5c\u8005\u6216\u673a\u6784。")
    files = payload.get("files")
    if not isinstance(files, list) or not files:
        raise ValueError("\u8bf7\u81f3\u5c11\u4e0a\u4f20\u4e00\u4e2a\u6a21\u677f\u6587\u4ef6")
    if len(files) > MAX_FILE_COUNT:
        raise ValueError(f"\u4e00\u6b21\u6700\u591a\u4e0a\u4f20 {MAX_FILE_COUNT} \u4e2a\u6587\u4ef6")
    estimated_total = sum(max(0, len(str(item.get("content_base64") or "")) * 3 // 4) for item in files if isinstance(item, dict))
    if estimated_total > MAX_TOTAL_BYTES:
        raise ValueError("\u672c\u6b21\u4e0a\u4f20\u5185\u5bb9\u8d85\u8fc7 40 MB \u9650\u5236")
    job_id = uuid.uuid4().hex
    now = datetime.now().isoformat(timespec="seconds")
    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "job_id": job_id,
            "status": "queued",
            "progress": 2,
            "stage": "queued",
            "name": str(payload.get("name") or "\u4e0a\u4f20\u6a21\u677f DFA")[:120],
            "logs": [{"time": datetime.now().strftime("%H:%M:%S"), "message": "\u6784\u5efa\u4efb\u52a1\u5df2\u521b\u5efa，\u7b49\u5f85\u5904\u7406。"}],
            "created_at": now,
            "updated_at": now,
        }
    threading.Thread(target=_run_build, args=(job_id, payload), name=f"template-dfa-{job_id[:8]}", daemon=True).start()
    return get_template_dfa_job(job_id) or {}


def get_template_dfa_job(job_id: str) -> dict[str, Any] | None:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        return json.loads(json.dumps(job, ensure_ascii=False, default=str)) if job else None


def template_dfa_library() -> list[dict[str, Any]]:
    try:
        database_items = list_template_dfas()
    except Exception:  # noqa: BLE001 - use durable local records while the database is unavailable.
        database_items = []
    items_by_id = {str(item.get("id") or ""): item for item in _file_records()}
    for item in database_items:
        items_by_id[str(item.get("id") or "")] = item
    return sorted(
        (item for key, item in items_by_id.items() if key),
        key=lambda item: (str(item.get("domain") or ""), str(item.get("category") or ""), str(item.get("updated_at") or "")),
        reverse=True,
    )


def template_dfa_detail(dfa_id: str) -> dict[str, Any] | None:
    try:
        item = get_template_dfa(dfa_id)
    except Exception:  # noqa: BLE001 - local records are the availability fallback.
        item = None
    if item:
        return item
    return next((record for record in _file_records() if str(record.get("id") or "") == dfa_id), None)


def archive_template_dfa_record(dfa_id: str) -> bool:
    archived = False
    try:
        archived = archive_template_dfa_db(dfa_id)
    except Exception:  # noqa: BLE001 - the file record is independently archivable.
        archived = False
    for record in _file_records(include_archived=True):
        if str(record.get("id") or "") != dfa_id or record.get("archived"):
            continue
        record["archived"] = True
        record["updated_at"] = datetime.now().isoformat(timespec="seconds")
        Path(str(record.get("storage_path") or ""), "dfa_record.json").write_text(
            json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        archived = True
        break
    return archived
