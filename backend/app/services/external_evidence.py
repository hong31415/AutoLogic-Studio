"""Read a user-supplied evidence feed without exposing local network services."""

from __future__ import annotations

import csv
import http.client
import ipaddress
import io
import json
import math
import os
import re
import socket
import ssl
from datetime import date
from threading import BoundedSemaphore
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


PUBLIC_HOSTS = {
    "api.open-meteo.com", "archive-api.open-meteo.com", "historical-forecast-api.open-meteo.com",
    "www.ncei.noaa.gov", "api.weather.gov", "api.fda.gov", "dailymed.nlm.nih.gov",
    "clinicaltrials.gov", "api.worldbank.org", "www.alphavantage.co", "api.twelvedata.com",
}
MAX_BYTES = 1024 * 1024
CONCURRENT_FETCHES = BoundedSemaphore(4)


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, address: str):
        self.address = address
        self.tls = ssl.create_default_context()
        super().__init__(host, timeout=8, context=self.tls)

    def connect(self) -> None:
        raw = socket.create_connection((self.address, 443), timeout=self.timeout)
        try:
            self.sock = self.tls.wrap_socket(raw, server_hostname=self.host)
        except Exception:
            raw.close()
            raise


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _read_limited(reply) -> bytes:
    body = bytearray()
    deadline = monotonic() + 10
    while len(body) <= MAX_BYTES:
        if monotonic() > deadline:
            raise TimeoutError("Evidence response deadline exceeded")
        chunk = reply.read1(min(65536, MAX_BYTES + 1 - len(body)))
        if not chunk:
            break
        body.extend(chunk)
    if len(body) > MAX_BYTES:
        raise ValueError("\u63a5\u53e3\u6570\u636e\u8d85\u8fc7 1 MB，\u8bf7\u7f29\u5c0f\u65e5\u671f\u8303\u56f4\u6216\u5728\u63a5\u53e3 URL \u4e2d\u9650\u5236\u8fd4\u56de\u6761\u6570。")
    return bytes(body)


def _fetch(url: str, key: str, auth: str, key_param: str) -> tuple[bytes, str]:
    if len(url) > 2500 or re.search(r"[\x00-\x20\x7f\\]", url):
        raise ValueError("\u63a5\u53e3 URL \u8fc7\u957f\u6216\u5305\u542b\u975e\u6cd5\u5b57\u7b26。")
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if parsed.scheme != "https" or parsed.netloc.lower() not in {host, f"{host}:443"} or parsed.fragment:
        raise ValueError("\u8bf7\u586b\u5199\u516c\u5f00 HTTPS \u63a5\u53e3，\u4f7f\u7528\u9ed8\u8ba4\u7aef\u53e3\u4e14\u4e0d\u5728\u5730\u5740\u4e2d\u5d4c\u5165\u767b\u5f55\u4fe1\u606f。")
    additional = {entry.strip().lower() for entry in os.environ.get("SUBDFA_EVIDENCE_ALLOWED_HOSTS", "").split(",") if entry.strip()}
    if host not in PUBLIC_HOSTS | additional:
        raise ValueError("\u8be5\u63a5\u53e3\u57df\u540d\u672a\u83b7\u6388\u6743。\u8bf7\u5728\u540e\u7aef\u914d\u7f6e SUBDFA_EVIDENCE_ALLOWED_HOSTS \u540e\u91cd\u542f。")
    if len(key) > 1000 or re.search(r"[^!-~]", key) or auth not in {"bearer", "x-api-key", "query"}:
        raise ValueError("API Key \u6216\u8ba4\u8bc1\u65b9\u5f0f\u65e0\u6548。")
    if auth == "query" and not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", key_param):
        raise ValueError("\u8bf7\u586b\u5199\u63a5\u53e3\u6587\u6863\u6307\u5b9a\u7684\u5bc6\u94a5\u53c2\u6570\u540d，\u4f8b\u5982 apikey。")
    headers = {"Accept": "application/json, text/csv", "User-Agent": "AutoLogicStudio/1.0 evidence"}
    if key and auth != "query":
        headers["Authorization" if auth == "bearer" else "X-API-Key"] = f"Bearer {key}" if auth == "bearer" else key
    query = parsed.query
    if key and auth == "query":
        query = "&".join(filter(None, (query, urlencode({key_param: key}))))
    if not CONCURRENT_FETCHES.acquire(blocking=False):
        raise ValueError("\u8865\u5145\u63a5\u53e3\u8bf7\u6c42\u8f83\u591a，\u8bf7\u7a0d\u540e\u91cd\u8bd5。")
    try:
        if host in PUBLIC_HOSTS:
            # Verified TLS to an exact built-in host can use the machine's normal
            # internet proxy. Credentials cannot follow a redirect.
            request = Request(urlunsplit(parsed._replace(query=query)), headers=headers)
            with build_opener(_NoRedirect()).open(request, timeout=8) as reply:
                return _read_limited(reply), host
        addresses = list(dict.fromkeys(row[4][0] for row in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)))
        if not addresses or any(not ipaddress.ip_address(ip).is_global or ipaddress.ip_address(ip).is_multicast for ip in addresses):
            raise ValueError("\u63a5\u53e3\u57df\u540d\u987b\u89e3\u6790\u5230\u516c\u7f51\u5730\u5740。")
        connection = _PinnedHTTPSConnection(host, next((ip for ip in addresses if ":" not in ip), addresses[0]))
        try:
            target = parsed.path or "/"
            if query:
                target += "?" + query
            connection.request("GET", target, headers=headers)
            with connection.getresponse() as reply:
                if not 200 <= reply.status < 300:
                    raise ValueError(f"\u63a5\u53e3\u8fd4\u56de HTTP {reply.status}，\u8bf7\u6838\u5bf9\u5730\u5740、\u6743\u9650\u6216\u989d\u5ea6。")
                return _read_limited(reply), host
        finally:
            connection.close()
    except HTTPError as exc:
        exc.close()
        raise ValueError(f"\u63a5\u53e3\u8fd4\u56de HTTP {exc.code}，\u8bf7\u6838\u5bf9\u5730\u5740、\u6743\u9650\u6216\u989d\u5ea6。") from None
    except (OSError, http.client.HTTPException):
        raise ValueError("\u63a5\u53e3\u8fde\u63a5\u6216\u8bfb\u53d6\u5931\u8d25，\u8bf7\u68c0\u67e5\u7f51\u7edc\u548c\u63a5\u53e3\u53ef\u7528\u6027。") from None
    finally:
        CONCURRENT_FETCHES.release()


def _rows(data: bytes, path: str) -> list[dict]:
    content = data.decode("utf-8-sig")
    if content.lstrip().startswith(("[", "{")):
        value = json.loads(content)
        for part in path.split(".") if path else []:
            value = value.get(part) if isinstance(value, dict) else None
        if isinstance(value, dict):
            columns = {name: column for name, column in value.items() if isinstance(column, list)}
            sizes = {len(column) for column in columns.values()}
            if columns and len(sizes) == 1 and all(all(not isinstance(item, (dict, list)) for item in column) for column in columns.values()):
                value = [dict(zip(columns, items)) for items in zip(*columns.values())]
        if not isinstance(value, list) or not all(isinstance(row, dict) for row in value):
            raise ValueError("\u6ca1\u6709\u627e\u5230\u8bb0\u5f55\u6570\u7ec4，\u8bf7\u586b\u5199\u6b63\u786e\u7684 JSON \u8bb0\u5f55\u8def\u5f84，\u4f8b\u5982 results \u6216 daily。")
        return value
    if path or "," not in content.split("\n", 1)[0] or content.lstrip().startswith("<"):
        raise ValueError("\u63a5\u53e3\u987b\u8fd4\u56de UTF-8 JSON \u6216\u5e26\u8868\u5934\u7684 CSV。")
    return list(csv.DictReader(io.StringIO(content)))


def _field_value(row: dict, field: str):
    if field in row:
        return row[field]
    value = row
    for part in field.split("."):
        value = value.get(part) if isinstance(value, dict) else None
    return value


def fetch_external_snapshot(config: dict, start_date: str, end_date: str, today: str) -> dict:
    url = str(config.get("url") or "").strip()
    url = url.replace("{start_date}", start_date or end_date).replace("{end_date}", end_date)
    path = str(config.get("records_path") or "").strip()
    date_field = str(config.get("date_field") or "").strip()
    fields = list(dict.fromkeys(field.strip() for field in str(config.get("fields") or "").split(",") if field.strip()))
    kind = str(config.get("kind") or "reference")
    if kind not in {"reference", "observed", "forecast", "gold_price"}:
        raise ValueError("\u8bf7\u9009\u62e9\u652f\u6301\u7684\u8bc1\u636e\u7c7b\u578b。")
    kind_label = str(config.get("kind_label") or "").strip()
    if len(kind_label) > 40 or re.search(r"[\x00-\x1f\x7f]", kind_label):
        raise ValueError("\u81ea\u5b9a\u4e49\u8bc1\u636e\u7c7b\u578b\u540d\u79f0\u987b\u4e3a 40 \u5b57\u4ee5\u5185\u7684\u5355\u884c\u6587\u5b57。")
    if len(path) > 150 or len(fields) > 15 or any(len(name) > 80 for name in [*fields, date_field]):
        raise ValueError("\u5b57\u6bb5\u8bbe\u7f6e\u8fc7\u957f，\u6700\u591a\u586b\u5199 15 \u4e2a\u5b57\u6bb5。")
    if kind != "reference" and not date_field:
        raise ValueError("\u65f6\u5e8f\u8bc1\u636e\u987b\u586b\u5199\u65e5\u671f\u5b57\u6bb5，\u4f8b\u5982 date \u6216 time。")
    price_field = str(config.get("price_field") or "").strip()
    instrument = str(config.get("instrument") or "").strip()[:100]
    if kind == "gold_price" and (not price_field or len(price_field) > 80 or not instrument):
        raise ValueError("\u9ec4\u91d1\u884c\u60c5\u9700\u586b\u5199\u4ef7\u683c\u5b57\u6bb5\u4ee5\u53ca\u6807\u7684、\u5e02\u573a\u548c\u5355\u4f4d。")
    key = str(config.get("api_key") or "")
    auth = str(config.get("auth") or "bearer")
    key_param = str(config.get("key_param") or "").strip()
    data, host = _fetch(url, key, auth, key_param)
    sensitive = {value for name, value in parse_qsl(urlsplit(url).query) if value and (
        name == key_param or name.lower() in {"apikey", "api_key", "token", "access_token", "key", "password"}
    )}
    if key:
        sensitive.add(key)
    try:
        rows = _rows(data, path)
    except (UnicodeError, csv.Error, json.JSONDecodeError):
        raise ValueError("\u65e0\u6cd5\u89e3\u6790\u63a5\u53e3\u54cd\u5e94，\u8bf7\u786e\u8ba4\u8fd4\u56de\u683c\u5f0f\u4e3a UTF-8 JSON \u6216 CSV。") from None
    records = []
    for row in rows:
        source_date = str(_field_value(row, date_field) or "")[:10] if date_field else ""
        if date_field:
            try:
                source_date = date.fromisoformat(source_date).isoformat()
            except ValueError:
                continue
            if source_date < start_date or source_date > end_date or (kind != "forecast" and source_date > today):
                continue
        selected = fields or list(row)[:15]
        record = {}
        for field in selected:
            value = _field_value(row, field)
            if isinstance(value, list) and value and isinstance(value[0], str):
                value = value[0]
            if isinstance(value, (str, int, float, bool)):
                name = field[:80]
                if any(secret in name or secret in str(value) for secret in sensitive):
                    continue
                if isinstance(value, float) and not math.isfinite(value):
                    continue
                record[name] = value
        if kind == "gold_price":
            try:
                price = float(_field_value(row, price_field))
                if not 0 < price < float("inf"):
                    continue
            except (TypeError, ValueError):
                continue
            record["close"] = price
        if record:
            if source_date:
                record["date"] = source_date
            records.append(record)
    if date_field:
        records.sort(key=lambda row: row["date"])
    # Model and history get only the selected data, not credentials or URL query strings.
    return {
        "provider": "\u81ea\u5b9a\u4e49\u63a5\u53e3",
        "endpoint": host,
        "instrument": instrument if instrument and not any(secret in instrument for secret in sensitive) else host,
        "records": records,
        "evidence_kind": kind,
        "evidence_label": kind_label if not any(secret in kind_label for secret in sensitive) else "",
    }


def supplement_evidence(base: dict, config: dict, start: str, end: str, today: str, order: list[str], nodes: dict) -> dict:
    if not config.get("url"):
        return base
    try:
        snapshot = fetch_external_snapshot(config, start, end, today)
        error = "" if snapshot["records"] else "\u63a5\u53e3\u8fd4\u56de\u4e86\u54cd\u5e94，\u4f46\u672a\u627e\u5230\u7b26\u5408\u65e5\u671f\u6216\u5b57\u6bb5\u8bbe\u7f6e\u7684\u8bb0\u5f55。"
    except ValueError as exc:
        snapshot, error = {}, str(exc)
    name = "\u81ea\u5b9a\u4e49\u63a5\u53e3"
    by_node = base.setdefault("bindings_by_node", {})
    found = 0
    if not error:
        for node_id in order:
            if node_id not in nodes:
                continue
            by_node.setdefault(node_id, []).insert(0, {
                **snapshot, "node_id": node_id, "state_label": nodes[node_id].get("label", ""),
                "required_material": ", ".join(nodes[node_id].get("materials", [])),
                "date": end, "start_date": start, "end_date": end,
                "status": "found", "error": "", "raw_text": f"\u81ea\u5b9a\u4e49\u63a5\u53e3\u8fd4\u56de {len(snapshot['records'])} \u6761\u8bb0\u5f55。",
            })
            found += 1
        base["providers_used"] = list(dict.fromkeys([*base.get("providers_used", []), name]))
        base["used"] = bool(found)
        base["status"] = "found" if base.get("status") != "partial" else "partial"
    base.setdefault("providers", {})[name] = {"status": "error" if error else "found", "calls": 1, "found": int(bool(found)), "errors": [error] if error else []}
    base["supplement_error"] = error
    if error and not base["summary"]["found"]:
        base["status"], base["error"] = "error", error
    base["enabled"] = base["requested"] = True
    base["summary"]["found"] += found
    base["summary"]["total"] += found
    return base
