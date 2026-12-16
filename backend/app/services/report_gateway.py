"""Report model routes for the third-party API gateway."""
from __future__ import annotations

import json
from http.client import HTTPException, HTTPSConnection
from urllib.parse import SplitResult, urlsplit


# The same catalog populates the editor and decides how to send each request.
MODEL_GROUPS = {
    "gateway_claude": {
        "messages": [
            "claude-sonnet-5", "claude-haiku-5-5", "claude-opus-4-6", "claude-opus-4-7",
            "claude-opus-4-8", "claude-opus-5", "claude-opus-5-5",
            "claude-fable-5", "claude-fable-5-1", "claude-fable-5-2",
        ],
    },
    "gateway_gpt": {
        "responses": [
            "gpt-5.6-sol", "gpt-5.6-terra", "gpt-6", "gpt-6-astra",
            "gpt-6-luna", "gpt-6-sol", "gpt-6.1-sol", "codex-auto-review",
        ],
        "chat/completions": ["gpt-6.1-terra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.3-astra"],
    },
}


def gateway_target(base_url: str) -> SplitResult | None:
    """Accept only an operator-supplied HTTPS root with no inline credentials."""
    if not base_url or not base_url.isascii() or any(
        not ch.isprintable() or ch.isspace() or ch in "\\?#" for ch in base_url
    ):
        return None
    try:
        target = urlsplit(base_url.rstrip("/"))
        if (target.scheme != "https" or not target.hostname or target.username is not None
                or target.port == 0 or target.netloc.endswith(":")):
            return None
    except ValueError:
        return None
    return target


def endpoint_for(provider: str, model: str) -> str:
    for endpoint, models in MODEL_GROUPS[provider].items():
        if model in models:
            return endpoint
    raise ValueError("Select a listed model for this API profile.")


def _text(data: dict, endpoint: str) -> str:
    if endpoint == "messages":
        if data.get("stop_reason") == "model_context_window_exceeded":
            raise RuntimeError("Model context window exceeded.")
        if data.get("stop_reason") in {"max_tokens", "refusal"}:
            raise RuntimeError("Claude did not complete the report.")
        parts = [block["text"] for block in data["content"] if block.get("type") == "text"]
    elif endpoint == "responses":
        if data.get("status", "completed") != "completed":
            raise RuntimeError("GPT did not complete the report.")
        parts = [
            block["text"] for item in data["output"] if item.get("type") == "message"
            for block in item["content"] if block.get("type") == "output_text"
        ]
    else:
        choice = data["choices"][0]
        if choice.get("finish_reason") in {"length", "content_filter"}:
            raise RuntimeError("GPT did not complete the report.")
        parts = [choice["message"]["content"]]
    text = "".join(parts).strip()
    if not text:
        raise RuntimeError("The API returned no report text.")
    return text


def request_text(profile: dict[str, str], system: str, prompt: str, timeout: int) -> str:
    model = profile["model"]
    endpoint = endpoint_for(profile["provider"], model)
    key = profile["api_key"]
    gateway = gateway_target(profile["base_url"])
    if gateway is None:
        raise ValueError("Set a valid HTTPS REPORT_GATEWAY_BASE_URL on the server.")
    if not key:
        raise ValueError("The report gateway API key is missing.")
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    body = {"model": model}
    user = {"role": "user", "content": prompt}
    if endpoint == "messages":
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        body.update(system=system, messages=[user], max_tokens=12000)
    else:
        headers["Authorization"] = f"Bearer {key}"
        if endpoint == "responses":
            body.update(instructions=system, input=prompt, store=False, max_output_tokens=12000)
        else:
            body.update(messages=[{"role": "system", "content": system}, user], max_completion_tokens=12000)

    # Do not follow redirects or include gateway error bodies in logs or reports.
    conn = HTTPSConnection(gateway.hostname, port=gateway.port, timeout=timeout)
    try:
        conn.request("POST", f"{gateway.path}/{endpoint}", json.dumps(body, ensure_ascii=False).encode(), headers)
        response = conn.getresponse()
        if response.status in (400, 413, 422):
            detail = response.read(8192).lower()
            if response.status == 413 or any(token in detail for token in (
                    b"context_length", b"context window", b"maximum context", b"too many tokens",
                    b"prompt is too long", b"input is too long", "\u4e0a\u4e0b\u6587\u957f\u5ea6".encode())):
                raise RuntimeError("Model context window exceeded.")
        if response.status != 200:
            raise RuntimeError(f"API / {model} HTTP {response.status}")
        data = json.loads(response.read())
        text = _text(data, endpoint).replace(key, "[redacted]")
        return text.replace(gateway.geturl(), "[redacted]").replace(gateway.hostname, "[redacted]")
    except (OSError, HTTPException):
        raise RuntimeError(f"Could not connect to the API for {model}.") from None
    except (KeyError, IndexError, AttributeError, TypeError, ValueError):
        raise RuntimeError(f"The API for {model} returned an invalid response.") from None
    finally:
        conn.close()
