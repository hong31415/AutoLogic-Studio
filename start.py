"""Run the local frontend and API together. No process or PID files to manage."""
from __future__ import annotations

import os
import signal
import socket
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "backend"))

from app.main import ApiHandler, init_schema, settings
from frontend import server as frontend


class LocalServer(ThreadingHTTPServer):
    # On Windows SO_REUSEADDR can attach a second service to a live port.
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def listen(name, host, port, handler):
    try:
        return LocalServer((host, port), handler)
    except OSError as exc:
        raise SystemExit(f"Cannot start {name} at {host}:{port}: {exc}") from exc


def main() -> None:
    # Only the frontend needs a published port in Docker.
    host = os.environ.get("SUBDFA_FRONTEND_HOST", "127.0.0.1")
    port = int(os.environ.get("SUBDFA_FRONTEND_PORT", "8790"))
    settings.host = "127.0.0.1"
    # Keep requests containing local settings out of system HTTP proxies.
    bypass = os.environ.get("no_proxy", os.environ.get("NO_PROXY", ""))
    if bypass != "*":
        os.environ["no_proxy"] = ",".join(filter(None, (bypass, "127.0.0.1", "localhost")))
    handler = partial(frontend.FrontendHandler, directory=str(ROOT / "frontend"))
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())

    with listen("API", settings.host, settings.port, ApiHandler) as api, \
            listen("frontend", host, port, handler) as web:
        frontend.BACKEND_BASE = f"http://127.0.0.1:{api.server_port}"
        init_schema()
        servers = (api, web)
        for server in servers:
            threading.Thread(target=server.serve_forever, daemon=True).start()
        print(f"AutoLogic Studio listening on http://{host}:{web.server_port}/", flush=True)
        try:
            stop.wait()
        finally:
            for server in servers:
                server.shutdown()


if __name__ == "__main__":
    main()
