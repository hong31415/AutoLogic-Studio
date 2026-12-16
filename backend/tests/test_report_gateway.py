"""Offline tests for configurable report gateways, including the shared revision path."""
import json
import os
from unittest.mock import patch

import pytest

from app.config import Settings
from app.services.api_settings import normalize_api_settings_payload, public_api_settings, save_api_settings
from app.services.deepseek import generate_sections, refine_sections
from app.services.report_gateway import request_text


def profiles(provider):
    return Settings(
        generation_provider=provider,
        report_gateway_base_url="https://gateway.example.test:8443/v1/",
        gateway_claude_api_key="test-claude-only", gateway_claude_model="claude-sonnet-5",
        gateway_gpt_api_key="test-gpt-only", gateway_gpt_model="gpt-6.2-sol",
        openai_api_key="test-direct-only",
    )


def test_switch_keep_and_clear_credentials():
    settings = profiles("gateway_claude")
    public = public_api_settings(settings)["generation"]
    assert public["providers"]["gateway_claude"]["configured"]
    assert public["providers"]["gateway_gpt"]["configured"]
    assert public["providers"]["gateway_claude"]["label"] == "Claude / API"
    assert public["providers"]["gateway_gpt"]["label"] == "GPT / API"
    assert "gpt-6.3-astra" in public["providers"]["gateway_gpt"]["model_groups"]["chat/completions"]
    assert "test-" not in str(public)
    data = {"active_provider": "gateway_gpt", "providers": {
        "gateway_claude": {"api_key": ""},
        "gateway_gpt": {"model": "gpt-6-sol", "api_key": ""},
    }}
    with patch.dict(os.environ), patch("app.services.api_settings.write_env_updates") as write:
        result = save_api_settings({"generation": data}, settings)
        assert result["generation"]["model"] == "gpt-6-sol"
        assert settings.active_generation_profile()["api_key"] == "test-gpt-only"
        assert settings.gateway_claude_api_key == "test-claude-only"
        assert settings.openai_api_key == "test-direct-only"
        assert write.call_args.args[1]["GATEWAY_GPT_MODEL"] == "gpt-6-sol"
        data["providers"]["gateway_claude"] = {"clear_api_key": True}
        save_api_settings({"generation": data}, settings)
        assert not settings.gateway_claude_api_key
        assert settings.gateway_gpt_api_key == "test-gpt-only"


def test_gateway_address_is_server_only(tmp_path):
    settings = profiles("gateway_gpt")
    target = settings.report_gateway_base_url
    path = tmp_path / ".env"
    path.write_text(f"REPORT_GATEWAY_BASE_URL={target}\n", encoding="utf-8")
    with patch.dict(os.environ):
        before = public_api_settings(settings)
        after = save_api_settings({"generation": {"active_provider": "gateway_claude"}}, settings, path)
    for data in [before, after]:
        assert "gateway.example.test" not in json.dumps(data)
        for name in ("gateway_claude", "gateway_gpt"):
            profile = data["generation"]["providers"][name]
            assert profile["gateway_ready"] and profile["configured"]
            assert "base_url" not in profile
            assert profile["masked"] == "••••"
    assert path.read_text(encoding="utf-8").splitlines().count(f"REPORT_GATEWAY_BASE_URL={target}") == 1
    assert settings.active_generation_profile()["base_url"] == target


@pytest.mark.parametrize("url", [
    "", "http://gateway.example.test", "https://user@gateway.example.test",
    "https://gateway.example.test:abcd", "https://gateway.example.test:65536",
    "https://gateway.example.test/v1?token=demo", "https://gateway.example.test/#fragment",
    "https://gateway.example.test/a b", "https://[broken",
])
def test_no_request_without_valid_server_gateway(url):
    settings = profiles("gateway_gpt")
    settings.report_gateway_base_url = url
    assert not public_api_settings(settings)["generation"]["configured"]
    with patch("app.services.report_gateway.HTTPSConnection") as connection:
        with pytest.raises(ValueError, match="REPORT_GATEWAY_BASE_URL") as error:
            request_text(settings.active_generation_profile(), "system", "prompt", 1)
        assert "example.test" not in str(error.value)
        connection.assert_not_called()
    # A missing gateway must not prevent switching back to a direct profile.
    updates = normalize_api_settings_payload({"generation": {"active_provider": "deepseek"}}, settings)
    assert "REPORT_GATEWAY_BASE_URL" not in updates


def test_no_endpoint_or_key_in_connection_errors_and_echoed_output():
    profile = profiles("gateway_claude").active_generation_profile()
    with patch("app.services.report_gateway.HTTPSConnection") as connection:
        conn = connection.return_value
        conn.request.side_effect = OSError(profile["base_url"])
        with pytest.raises(RuntimeError) as error:
            request_text(profile, "system", "prompt", 1)
        assert "gateway.example.test" not in str(error.value)
        conn.request.side_effect = None
        conn.getresponse.return_value.status = 200
        conn.getresponse.return_value.read.return_value = json.dumps({
            "content": [{"type": "text", "text": profile["base_url"] + profile["api_key"]}]
        }).encode()
        text = request_text(profile, "system", "prompt", 1)
        assert "gateway.example.test" not in text and profile["api_key"] not in text


@pytest.mark.parametrize("bad", [{"base_url": "https://example.com/v1"}, {"model": "claude-sonnet-5"}])
def test_gateway_and_model_cannot_be_mixed(bad):
    with pytest.raises(ValueError):
        normalize_api_settings_payload({"generation": {"providers": {"gateway_gpt": bad}}}, profiles("gateway_gpt"))


@pytest.mark.parametrize("revise", [False, True])
@pytest.mark.parametrize("provider,model,path", [
    ("gateway_claude", "claude-sonnet-5", "messages"),
    ("gateway_gpt", "gpt-6-sol", "responses"),
    ("gateway_gpt", "gpt-6.2-sol", "chat/completions"),
    ("gateway_gpt", "gpt-6.3-astra", "chat/completions"),
])
def test_write_and_revise(provider, model, path, revise):
    settings = profiles(provider)
    setattr(settings, provider + "_model", model)
    text = "\u5e02\u573a\u4ea4\u6613\u5e73\u7a33，\u540e\u7eed\u4ecd\u9700\u89c2\u5bdf。"
    content = json.dumps({"sections": [{"node_id": "s1", "content": text}]})
    response = {
        "messages": {"content": [{"type": "thinking"}, {"type": "text", "text": content}]},
        "responses": {"output": [{"type": "reasoning"}, {"type": "message", "content": [
            {"type": "output_text", "text": content},
        ]}], "status": "completed"},
        "chat/completions": {"choices": [{"message": {"content": content}, "finish_reason": "stop"}]},
    }[path]
    drafts = [{"label": "\u5e02\u573a", "order": 1, "node_id": "s1", "content": "\u521d\u7a3f", "evidence_verified": True}]
    card = {"status": "found", "canonical_fact_text": "\u5e02\u573a\u4ea4\u6613\u5e73\u7a33"}
    args = dict(settings=settings, query="\u5e02\u573a\u5468\u62a5", date="2026-12-14",
                materials={"s1": {"evidence_bindings": [card]}})
    with patch("app.services.report_gateway.HTTPSConnection") as connection:
        conn = connection.return_value
        conn.getresponse.return_value.status = 200
        conn.getresponse.return_value.read.return_value = json.dumps(response).encode()
        sections = (refine_sections(**args, sections=drafts, instruction="\u7cbe\u7b80")
                    if revise else generate_sections(**args, draft_sections=drafts))
        assert sections[0]["content"] == text
        assert sections[0]["generation_quality"] == ("ai_refined" if revise else "ai")
        assert connection.call_args.args == ("gateway.example.test",)
        assert connection.call_args.kwargs["port"] == 8443
        verb, url, raw, headers = conn.request.call_args.args
        assert (verb, url) == ("POST", "/v1/" + path)
        body = json.loads(raw)
        assert body["model"] == model
        assert "\u5e02\u573a\u4ea4\u6613\u5e73\u7a33" in raw.decode()
        assert "test-" not in raw.decode()
        if path == "messages":
            assert headers["x-api-key"] == "test-claude-only" and "Authorization" not in headers
            assert headers["anthropic-version"] == "2023-06-01"
            assert body["system"] and body["messages"][0]["role"] == "user"
        else:
            assert headers["Authorization"] == "Bearer test-gpt-only" and "x-api-key" not in headers
            if path == "responses":
                assert body["store"] is False and body["instructions"] and body["input"]
            else:
                assert body["max_completion_tokens"] > 0 and "temperature" not in body
        conn.close.assert_called_once()


def test_reject_redirect_and_truncation_without_exposing_key():
    profile = profiles("gateway_claude").active_generation_profile()
    assert profile["base_url"] == "https://gateway.example.test:8443/v1/"
    with patch("app.services.report_gateway.HTTPSConnection") as connection:
        response = connection.return_value.getresponse.return_value
        response.status = 302
        response.read.return_value = b"test-claude-only"
        with pytest.raises(RuntimeError, match="HTTP 302") as error:
            request_text(profile, "system", "prompt", 1)
        assert "test-claude-only" not in str(error.value)
        response.read.assert_not_called()
        response.status = 200
        response.read.return_value = b'{"stop_reason":"max_tokens","content":[{"type":"text","text":"{}"}]}'
        with pytest.raises(RuntimeError, match="did not complete"):
            request_text(profile, "system", "prompt", 1)
