from __future__ import annotations

import json
import secrets
import time
import re
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from app.config import settings
from app.database import health as database_health
from app.database import get_run, init_schema, save_run
from app.services.api_settings import public_api_settings, save_api_settings
from app.services.deepseek import generate_sections, refine_sections
from app.services.evidence_match import reanalyse
from app.services.market_data import provider_health
from app.services import hub_store
from app.services.hub_feeds import registry
from app.services.pipeline import build_analysis, build_steps, enrich_analysis_internal_dfa, read_system_writing_dfa
from app.services.template_dfa_builder import (
    archive_template_dfa_record,
    create_template_dfa_job,
    get_template_dfa_job,
    template_dfa_detail,
    template_dfa_library,
)


def response(handler: BaseHTTPRequestHandler, status: int, payload: dict[str, Any]) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    origin = handler.headers.get("Origin", "")
    handler.send_response(status)
    if origin in settings.cors_origins:
        handler.send_header("Access-Control-Allow-Origin", origin)
    else:
        handler.send_header("Access-Control-Allow-Origin", settings.cors_origins[0])
    handler.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Config-Token")
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def read_json(handler: BaseHTTPRequestHandler) -> dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0"))
    if length <= 0:
        return {}
    return json.loads(handler.rfile.read(length).decode("utf-8"))


def can_write_api_settings(handler: BaseHTTPRequestHandler, payload: dict[str, Any]) -> bool:
    if settings.config_admin_token:
        provided = str(handler.headers.get("X-Config-Token") or payload.get("admin_token") or "")
        return bool(provided) and secrets.compare_digest(provided, settings.config_admin_token)
    return settings.host.strip().lower() in {"127.0.0.1", "localhost", "::1"}


def generation_summary(sections,attempted,failed=False):
    kept = sum(s.get("generation_quality") in ("ai","ai_filtered","ai_refined") for s in sections)
    rejected = sum(len(s.get("validation",{}).get("rejected",[])) for s in sections)
    warnings = sum(len(s.get("validation",{}).get("warnings",[])) for s in sections)
    stats = next((s["model_input"] for s in sections if s.get("model_input")), None)
    return {"attempted":attempted,"model_sections":kept,"local_sections":len(sections)-kept,
            "review_flags":warnings,"model_input":stats,
            "filtered_sentences":rejected,"failed":failed}


class ApiHandler(BaseHTTPRequestHandler):
    server_version = "SubDFAPlatformBackend/1.0"

    def do_OPTIONS(self) -> None:
        response(self, 204, {})

    def do_GET(self) -> None:
        url = urlparse(self.path)
        path = url.path
        if path == f"{settings.api_prefix}/connectors":
            descriptors = registry.describe()
            try:
                with hub_store.database() as db:
                    db.executemany("INSERT OR REPLACE INTO connectors_registry VALUES(?,?,?,?,?,?,?)",[
                        (r["connector_id"],r["display_name"],hub_store.encode(r["evidence_types"]),
                         hub_store.encode(r["domains"]),r["enabled"],r["priority"],r["requires_api_key"]) for r in descriptors])
            except (sqlite3.Error,OSError):
                pass
            response(self,200,{"connectors":descriptors,"seed_available":hub_store.SEED.is_file()})
            return
        trace_match = re.fullmatch(re.escape(settings.api_prefix)+r"/runs/([a-zA-Z0-9_-]{1,100})/trace",path)
        if trace_match:
            result = hub_store.trace(trace_match[1])
            response(self,200 if result else 404,result or {"error":"Trace not found"})
            return
        if path == f"{settings.api_prefix}/writing-dfa":
            params = parse_qs(url.query)
            domain = params.get("domain", ["precious_metals"])[0]
            language = params.get("language", ["zh"])[0]
            try:
                artifact = read_system_writing_dfa(domain, language)
            except FileNotFoundError:
                response(self, 404, {"error": "No cached writing DFA is available for this domain."})
            except json.JSONDecodeError:
                response(self, 503, {"error": "The cached writing DFA is temporarily unreadable."})
            except ValueError as exc:
                response(self, 400, {"error": str(exc)})
            except OSError:
                response(self, 503, {"error": "The cached writing DFA is temporarily unavailable."})
            else:
                response(self, 200, artifact)
            return
        if path == f"{settings.api_prefix}/writing-library":
            from app.services.writing_library import library
            response(self, 200, {"graphs": library()["graphs"]})
            return
        if path == f"{settings.api_prefix}/health":
            generation = settings.active_generation_profile()
            embedding = settings.active_embedding_profile()
            response(
                self,
                200,
                {
                    "ok": True,
                    "service": "subdfa-report-backend",
                    "model": generation["model"],
                    "model_provider": generation["provider"],
                    "has_api_key": bool(generation["api_key"]),
                    "demo_mode": settings.demo_mode,
                    "embedding": {
                        "provider": embedding["provider"],
                        "has_api_key": bool(embedding["api_key"]),
                        "model": embedding["model"],
                        "base_url": embedding["base_url"],
                    },
                    "ifind": {
                        "enabled": settings.ifind_enabled,
                        "has_credentials": bool(settings.ifind_enabled and settings.ifind_username and settings.ifind_password),
                        "mode": "iFinDPy",
                        "status": (
                            "configured_unverified"
                            if settings.ifind_enabled and settings.ifind_username and settings.ifind_password
                            else "disabled" if not settings.ifind_enabled else "not_configured"
                        ),
                    },
                    "data_sources": provider_health(),
                    "database": database_health(),
                },
            )
            return
        if path == f"{settings.api_prefix}/settings/api":
            response(self, 200, public_api_settings(settings))
            return
        run_prefix = f"{settings.api_prefix}/runs/"
        if path.startswith(run_prefix):
            run_id_text = path.removeprefix(run_prefix).strip("/")
            if not run_id_text.isdigit():
                response(self, 400, {"error": "Invalid run id"})
                return
            run = get_run(int(run_id_text))
            if not run:
                response(self, 404, {"error": "History run not found"})
                return
            if isinstance(run.get("analysis"), dict):
                reanalyse(run["analysis"])
                run["analysis"] = enrich_analysis_internal_dfa(run["analysis"])
            response(self, 200, run)
            return
        if path == f"{settings.api_prefix}/template-dfas":
            response(self, 200, {"items": template_dfa_library()})
            return
        job_prefix = f"{settings.api_prefix}/template-dfa-jobs/"
        if path.startswith(job_prefix):
            job_id = path.removeprefix(job_prefix).strip("/")
            job = get_template_dfa_job(job_id)
            if not job:
                response(self, 404, {"error": "Template DFA build job not found"})
                return
            response(self, 200, job)
            return
        template_prefix = f"{settings.api_prefix}/template-dfas/"
        if path.startswith(template_prefix):
            dfa_id = path.removeprefix(template_prefix).strip("/")
            item = template_dfa_detail(dfa_id)
            if not item:
                response(self, 404, {"error": "Uploaded template DFA not found"})
                return
            response(self, 200, item)
            return
        response(self, 404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        streaming = False
        finished = threading.Event()
        write_lock = threading.Lock()
        def emit(event,data):
            if streaming:
                with write_lock:
                    self.wfile.write(f"event: {event}\ndata: {hub_store.encode(data)}\n\n".encode())
                    self.wfile.flush()
        def keep_alive():
            while not finished.wait(15):
                try:
                    emit("heartbeat",{})
                except ConnectionError:
                    return
        try:
            payload = read_json(self)
            generation = settings.active_generation_profile()
            if path == f"{settings.api_prefix}/settings/api":
                if not can_write_api_settings(self, payload):
                    response(
                        self,
                        403,
                        {
                            "error": (
                                "\u670d\u52a1\u5668\u90e8\u7f72\u5fc5\u987b\u8bbe\u7f6e SUBDFA_CONFIG_ADMIN_TOKEN，"
                                "\u5e76\u5728 API \u914d\u7f6e\u9875\u9762\u8f93\u5165\u76f8\u540c\u7684\u7ba1\u7406\u4ee4\u724c。"
                            )
                        },
                    )
                    return
                response(self, 200, {"saved": True, "settings": save_api_settings(payload, settings)})
                return
            if path == f"{settings.api_prefix}/template-dfa-jobs":
                response(self, 202, create_template_dfa_job(payload))
                return
            if path == f"{settings.api_prefix}/template-dfas/archive":
                dfa_id = str(payload.get("id") or "").strip()
                if not dfa_id:
                    response(self, 400, {"error": "Template DFA id is required"})
                    return
                archived = archive_template_dfa_record(dfa_id)
                response(self, 200 if archived else 404, {"archived": archived, "id": dfa_id})
                return
            query = str(payload.get("query", "")).strip()
            tau = float(payload.get("tau", 0.42))
            if not query:
                response(self, 400, {"error": "query is required"})
                return
            # The external endpoint and its credentials are scoped to this request.
            history_payload = {key: value for key, value in payload.items() if key != "external_evidence"}

            if path == f"{settings.api_prefix}/pipeline/preview":
                analysis = build_analysis(query, tau, payload)
                run_id = save_run(
                    run_type="preview",
                    query=query,
                    payload=history_payload,
                    analysis=analysis,
                    report_sections=analysis.get("report_sections", []),
                    model_name=generation["model"],
                )
                response(self, 200, {"analysis": analysis, "run_id": run_id})
                return

            if path in (f"{settings.api_prefix}/reports/generate",f"{settings.api_prefix}/runs/stream"):
                started = time.monotonic()
                streaming = path.endswith("/stream")
                if streaming:
                    self.send_response(200)
                    self.send_header("Content-Type","text/event-stream; charset=utf-8")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("X-Accel-Buffering","no")
                    self.send_header("Connection","close")
                    self.end_headers()
                    self.close_connection = True
                    threading.Thread(target=keep_alive,daemon=True).start()
                from app.services.online_execution import Execution, Model
                # Saved offline examples stay offline unless the caller explicitly
                # opts into using a model with the published evidence seed.
                mode = payload.get("execution_mode", "auto")
                if mode not in ("auto", "online", "legacy"):
                    raise ValueError("Unknown execution_mode")
                online = None
                if mode == "online" or (mode == "auto" and payload.get("use_ai", True)
                                         and payload.get("data_source") != "demo"):
                    if not generation["api_key"]:
                        raise ValueError("Online execution requires a report model. Configure API Settings or select an offline example.")
                    online = Execution(Model(settings), emit)
                analysis = build_analysis(query, tau, payload, emit=emit, online=online)
                emit("analysis_ready",{"analysis":analysis})
                sections = analysis["report_sections"]
                ai_used = False
                ai_error = ""
                has_evidence = any(section.get("evidence_verified") for section in sections)
                blocked = analysis.get("report_status")=="blocked"
                attempted = bool(online.calls) if online else bool(payload.get("use_ai", True) and has_evidence and not blocked and generation["api_key"]
                                 and not analysis.get("query_context",{}).get("offline"))
                model_started = time.perf_counter()
                if online and online.stop and online.stop["code"] in ("write_failed", "check_failed"):
                    ai_error = online.stop["detail"]
                if attempted and not online:
                    try:
                        sections = generate_sections(
                            settings=settings,
                            query=query,
                            date=analysis["date"],
                            draft_sections=sections,
                            materials=analysis["materials"],
                            language=str(payload.get("language", "zh")),
                            report_length=analysis.get("constraints", {}).get("report_length"),
                            evidence_gaps=analysis.get("evidence_summary", {}).get("gaps", []),
                        )
                    except Exception as exc:  # noqa: BLE001 - API returns controlled fallback.
                        ai_error = str(exc)

                timing = analysis.get("timing")
                if timing and attempted and not online:
                    timing["stages_ms"]["model"] = round(1000*(time.perf_counter()-model_started),3)
                    timing["total_ms"] = round(sum(timing["stages_ms"].values()),3)
                quality = generation_summary(sections,attempted,bool(ai_error))
                if ai_error:
                    status = re.search(r"HTTP (\d{3})", ai_error)
                    quality["failure_code"] = status[1] if status else "request_failed"
                if not attempted:
                    quality["skip_reason"] = (
                        "blocked" if blocked or not has_evidence else
                        "offline" if analysis.get("query_context",{}).get("offline") else
                        "disabled" if not payload.get("use_ai",True) else "missing_key"
                    )
                ai_used = quality["model_sections"]>0
                analysis["generation_summary"] = quality
                by_id = {s["node_id"]:s for s in sections}
                for step in analysis.get("evidence_steps",[]):
                    section = by_id.get(step["state_id"],{})
                    if section:
                        step["generation_quality"] = section.get("generation_quality","local")
                        step["validation"] = section.get("validation",{})
                        step["model_input"] = section.get("model_input")
                verified_sections = sum(1 for section in sections if section.get("evidence_verified"))
                if blocked:
                    report_status = "blocked"
                elif verified_sections and (analysis.get("report_status") == "partial" or attempted and quality["local_sections"]):
                    report_status = "partial"
                elif sections and verified_sections == len(sections):
                    report_status = "complete"
                elif verified_sections:
                    report_status = "partial"
                else:
                    report_status = "blocked"
                analysis["report_sections"] = sections
                analysis["report_status"] = report_status
                analysis.setdefault("evidence_summary", {})["sections_verified"] = verified_sections
                analysis["steps"] = build_steps(analysis, sections)
                persistence_status = "fallback" if ai_error else report_status
                run_id = save_run(
                    run_type="report",
                    query=query,
                    payload=history_payload,
                    analysis=analysis,
                    report_sections=sections,
                    ai_used=ai_used,
                    model_name=generation["model"],
                    status=persistence_status,
                    error_text=ai_error,
                )
                elapsed = round((time.monotonic()-started)*1000)
                trace_id = str(run_id or secrets.token_hex(16))
                if analysis.get("evidence_steps"):
                    try:
                        hub_store.save_trace(trace_id,analysis,sections,elapsed)
                    except (sqlite3.Error,OSError):
                        trace_id = None
                else:
                    trace_id = None
                result = {
                        "analysis": analysis,"total_latency_ms":elapsed,"trace_id":trace_id,
                        "report_sections": sections,
                        "ai_used": ai_used,
                        "ai_error": ai_error,
                        "report_status": report_status,
                        "evidence_summary": analysis.get("evidence_summary", {}),
                        "model": generation["model"],
                        "model_provider": generation["provider"],
                        "run_id": run_id or trace_id,
                    }
                if streaming:
                    if not blocked and not online:
                        for section in sections:
                            emit("state_writing_chunk",{"state_id":section["node_id"],"delta_text":section["content"]})
                    emit("run_stopped_unsupported" if blocked else "run_completed", result)
                else:
                    response(self,200,result)
                return

            if path == f"{settings.api_prefix}/reports/refine":
                instruction = str(payload.get("instruction", "")).strip()
                sections = payload.get("sections", [])
                if not instruction or not isinstance(sections, list) or not sections:
                    response(self, 400, {"error": "instruction and sections are required"})
                    return
                if not generation["api_key"]:
                    response(self, 503, {"error": "\u62a5\u544a\u5fae\u8c03\u9700\u8981\u914d\u7f6e\u5f53\u524d\u6b63\u6587\u751f\u6210\u6a21\u578b\u7684 API Key"})
                    return
                refined = refine_sections(
                    settings=settings,
                    query=query,
                    date=str(payload.get("date", "")),
                    sections=sections,
                    materials=payload.get("materials", {}) if isinstance(payload.get("materials", {}), dict) else {},
                    instruction=instruction,
                    language=str(payload.get("language", "zh")),
                    report_length=payload.get("report_length"),
                )
                response(
                    self,
                    200,
                    {
                        "report_sections": refined,
                        "ai_used": any(s.get("generation_quality")=="ai_refined" for s in refined),
                        "model": generation["model"],
                        "model_provider": generation["provider"],
                    },
                )
                return

            response(self, 404, {"error": "Not found"})
        except (ConnectionResetError,BrokenPipeError,ConnectionAbortedError):
            return
        except Exception as exc:  # noqa: BLE001 - keep local API debuggable.
            if streaming:
                emit("run_error",{"error":str(exc)})
                return
            response(self, 500, {"error": str(exc)})
        finally:
            finished.set()


def run() -> None:
    init_schema()
    httpd = ThreadingHTTPServer((settings.host, settings.port), ApiHandler)
    print(f"SubDFA backend listening on http://{settings.host}:{settings.port}{settings.api_prefix}")
    httpd.serve_forever()


if __name__ == "__main__":
    run()
