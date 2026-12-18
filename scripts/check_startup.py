"""Check a running local installation through its frontend, without provider calls."""
import argparse
import json
import time
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, build_opener


def check(port: int, timeout: int) -> None:
    base = f"http://127.0.0.1:{port}"
    client = build_opener(ProxyHandler({}))

    def get(path):
        with client.open(base + path, timeout=10) as response:
            return response.read()

    deadline = time.monotonic() + timeout
    while True:
        try:
            health = json.loads(get("/api/v1/health"))
            break
        except (URLError, TimeoutError, ConnectionError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)

    if not health["ok"] or health["service"] != "subdfa-report-backend":
        raise RuntimeError("The proxy did not reach a healthy AutoLogic API")
    if b"<title>AutoLogic Studio</title>" not in get("/") or not get("/app.js"):
        raise RuntimeError("Missing frontend")
    if not get("/assets/autologic-research-cover-4k.png").startswith(b"\x89PNG"):
        raise RuntimeError("Missing cover image")
    for path in ("/backend/.env", "/backend/requirements.txt", "/.git/config"):
        try:
            get(path)
        except HTTPError as error:
            if error.code == 404:
                continue
            raise
        raise RuntimeError(f"Unexpected public path: {path}")

    connectors = json.loads(get("/api/v1/connectors"))
    if not connectors["seed_available"] or not connectors["connectors"]:
        raise RuntimeError("Missing offline evidence or connector registry")
    graph = json.loads(get("/api/v1/writing-dfa?domain=macro&language=en"))["template"]
    if not graph["nodes"] or not graph["edges"]:
        raise RuntimeError("Macro graph is empty")
    print(f"{base} OK: frontend, API, offline evidence and Macro "
          f"({len(graph['nodes'])} states, {len(graph['edges'])} transitions)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8790)
    parser.add_argument("--timeout", type=int, default=30, help="Seconds to wait for startup")
    args = parser.parse_args()
    check(args.port, args.timeout)
