"""Point-in-time feed cache and replay. Only normalized, non-secret rows are cached."""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import time
from functools import lru_cache
from contextlib import contextmanager
from datetime import date
from pathlib import Path

from app.config import BACKEND_ROOT

DB = BACKEND_ROOT / "data" / "autologic_studio.db"
SEED = BACKEND_ROOT / "evidence" / "seed_evidence_cache.db"


@lru_cache(maxsize=1)
def public_extension():
    """Dated public extracts, separate from the user's cache and original examples."""
    try:
        return json.loads(SEED.with_name("public_extension_20261213.json").read_text(encoding="utf8"))
    except (OSError,ValueError):
        return {}
SCHEMA = """
CREATE TABLE IF NOT EXISTS connectors_registry(
 connector_id TEXT PRIMARY KEY, display_name TEXT, evidence_types_json TEXT,
 domains_json TEXT, enabled INTEGER, priority INTEGER, requires_api_key INTEGER);
CREATE TABLE IF NOT EXISTS api_snapshot_cache(
 cache_key TEXT PRIMARY KEY, connector_id TEXT, query_params_json TEXT,
 start_date TEXT, end_date TEXT, response_payload_json TEXT,
 is_seed_data INTEGER DEFAULT 0, created_at INTEGER, expires_at INTEGER);
CREATE TABLE IF NOT EXISTS execution_runs(
 run_id TEXT PRIMARY KEY, dfa_id TEXT, user_query TEXT, domain TEXT, start_date TEXT, end_date TEXT,
 status TEXT, realized_path_json TEXT, final_report_md TEXT, total_latency_ms INTEGER, created_at INTEGER);
CREATE TABLE IF NOT EXISTS execution_step_traces(
 id INTEGER PRIMARY KEY, run_id TEXT REFERENCES execution_runs(run_id) ON DELETE CASCADE,
 step_index INTEGER, state_id TEXT, state_label TEXT, evidence_bundle_json TEXT,
 generated_section_md TEXT, selected_condition TEXT, next_state_id TEXT, step_latency_ms INTEGER,
 UNIQUE(run_id,step_index));
"""


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False)


@contextmanager
def database(path=None, readonly=False):
    path = path or DB
    if not readonly:
        path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path.as_uri() + "?mode=ro" if readonly else path, uri=readonly, timeout=1)
    conn.row_factory = sqlite3.Row
    try:
        if not readonly:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.executescript(SCHEMA)
        with conn:
            yield conn
    finally:
        conn.close()


def signature(provider, subject, start, end):
    return hashlib.sha256(encode(["v2", provider, subject, start, end]).encode()).hexdigest()


def put(conn, provider, subject, start, end, rows, seed=False):
    now = int(time.time())
    expires = None if seed or end < date.today().isoformat() else now + 900
    conn.execute("INSERT OR REPLACE INTO api_snapshot_cache VALUES(?,?,?,?,?,?,?,?,?)", (
        signature(provider, subject, start, end), provider, encode(subject), start, end, encode(rows), int(seed), now, expires))


def get(conn, provider, subject, start, end, seed=False):
    if seed:
        row = conn.execute("SELECT response_payload_json FROM api_snapshot_cache WHERE connector_id=? AND query_params_json=? AND is_seed_data=1",
                           (provider, encode(subject))).fetchone()
        extra=public_extension().get(provider,{}).get(subject,[])
        # The same topic can occur in the original and later extracts in different
        # months. Window filtering and de-duplication happen after combining them.
        return (json.loads(row[0]) if row else [])+extra
    else:
        row = conn.execute("SELECT response_payload_json FROM api_snapshot_cache WHERE cache_key=? AND (expires_at IS NULL OR expires_at>?)",
                           (signature(provider, subject, start, end), int(time.time()))).fetchone()
    return json.loads(row[0]) if row else []


def save_trace(run_id, analysis, sections, elapsed):
    runtime = analysis["runtime"]
    steps = analysis.get("evidence_steps", [])
    if not steps or not run_id:
        return
    content = {s["node_id"]: s["content"] for s in sections}
    if analysis.get("report_status")=="blocked" and runtime.get("execution_mode")!="online":
        content = {}
        sections = []
    with database() as db:
        db.execute("INSERT OR REPLACE INTO execution_runs VALUES(?,?,?,?,?,?,?,?,?,?,?)", (
            str(run_id), (runtime.get("user_dfa") or {}).get("id") or runtime["domain_key"], analysis["query"],
            analysis["domain"], analysis["constraints"]["start_date"], analysis["date"], analysis.get("run_status", "COMPLETED"),
            encode(analysis["execution_order"]), "\n\n".join(f'## {s["label"]}\n{s["content"]}' for s in sections),
            elapsed, int(time.time())))
        for i, step in enumerate(steps):
            db.execute("""INSERT INTO execution_step_traces
                (run_id,step_index,state_id,state_label,evidence_bundle_json,generated_section_md,selected_condition,next_state_id,step_latency_ms)
                VALUES(?,?,?,?,?,?,?,?,?)""", (str(run_id), i, step["state_id"], step["state_label"], encode(step),
                content.get(step["state_id"], ""), step.get("selected_condition"), step.get("next_state_id"), step["latency_ms"]))


def trace(run_id):
    with database() as db:
        head = db.execute("SELECT * FROM execution_runs WHERE run_id=?", (run_id,)).fetchone()
        if not head:
            return None
        steps = db.execute("SELECT * FROM execution_step_traces WHERE run_id=? ORDER BY step_index", (run_id,))
        return {**dict(head), "realized_path": json.loads(head["realized_path_json"]),
                "steps": [{**json.loads(row["evidence_bundle_json"]), "generated_section_md": row["generated_section_md"]} for row in steps]}
