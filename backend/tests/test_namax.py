"""Offline tests for N.ai report providers, including the shared revision path."""
import json
import os
from unittest.mock import patch

import pytest

from app.config import NAMAX_BASE_URL, Settings
from app.services.api_settings import normalize_api_settings_payload, public_api_settings, save_api_settings
from app.services.deepseek import generate_sections, refine_sections
from app.services.namax import request_text


def profiles(provider):
    return Settings(
        generation_provider=provider,
        namax_claude_api_key="test-claude-only", namax_claude_model="claude-sonnet-5",
        namax_gpt_api_key="test-gpt-only", namax_gpt_model="gpt-6.2-sol",
        openai_api_key="test-direct-only",
    )


def test_switch_keep_and_clear_credentials():
    settings = profiles("namax_claude")
    public = public_api_settings(settings)["generation"]
    assert public["providers"]["namax_claude"]["configured"]
    assert public["providers"]["namax_gpt"]["configured"]
    assert public["providers"]["namax_claude"]["label"] == "Claude / API"
    assert public["providers"]["namax_gpt"]["label"] == "GPT / API"
    assert "gpt-6.3-astra" in public["providers"]["namax_gpt"]["model_groups"]["chat/completions"]
    assert "test-" not in str(public)
    data = {"active_provider": "namax_gpt", "providers": {
        "namax_claude": {"api_key": ""},
        "namax_gpt": {"model": "gpt-6-sol", "api_key": ""},
    }}
    with patch.dict(os.environ), patch("app.services.api_settings.write_env_updates") as write:
        result = save_api_settings({"generation": data}, settings)
        assert result["generation"]["model"] == "gpt-6-sol"
        assert settings.active_generation_profile()["api_key"] == "test-gpt-only"
        assert settings.namax_claude_api_key == "test-claude-only"
        assert settings.openai_api_key == "test-direct-only"
        assert write.call_args.args[1]["NAMAX_GPT_MODEL"] == "gpt-6-sol"
        data["providers"]["namax_claude"] = {"clear_api_key": True}
        save_api_settings({"generation": data}, settings)
        assert not settings.namax_claude_api_key
        assert settings.namax_gpt_api_key == "test-gpt-only"


@pytest.mark.parametrize("bad", [{"base_url": "https://example.com/v1"}, {"model": "claude-sonnet-5"}])
def test_gateway_and_model_cannot_be_mixed(bad):
    with pytest.raises(ValueError):
        normalize_api_settings_payload({"generation": {"providers": {"namax_gpt": bad}}}, profiles("namax_gpt"))


@pytest.mark.parametrize("revise", [False, True])
@pytest.mark.parametrize("provider,model,path", [
    ("namax_claude", "claude-sonnet-5", "messages"),
    ("namax_gpt", "gpt-6-sol", "responses"),
    ("namax_gpt", "gpt-6.2-sol", "chat/completions"),
    ("namax_gpt", "gpt-6.3-astra", "chat/completions"),
])
def test_write_and_revise(provider, model, path, revise):
    settings = profiles(provider)
    setattr(settings, provider + "_model", model)
    text = "市场交易平稳，后续仍需观察。"
    content = json.dumps({"sections": [{"node_id": "s1", "content": text}]})
    response = {
        "messages": {"content": [{"type": "thinking"}, {"type": "text", "text": content}]},
        "responses": {"output": [{"type": "reasoning"}, {"type": "message", "content": [
            {"type": "output_text", "text": content},
        ]}], "status": "completed"},
        "chat/completions": {"choices": [{"message": {"content": content}, "finish_reason": "stop"}]},
    }[path]
    drafts = [{"label": "市场", "order": 1, "node_id": "s1", "content": "初稿", "evidence_verified": True}]
    card = {"status": "found", "canonical_fact_text": "市场交易平稳"}
    args = dict(settings=settings, query="市场周报", date="2026-12-14",
                materials={"s1": {"evidence_bindings": [card]}})
    with patch("app.services.namax.HTTPSConnection") as connection:
        conn = connection.return_value
        conn.getresponse.return_value.status = 200
        conn.getresponse.return_value.read.return_value = json.dumps(response).encode()
        sections = (refine_sections(**args, sections=drafts, instruction="精简")
                    if revise else generate_sections(**args, draft_sections=drafts))
        assert sections[0]["content"] == text
        assert sections[0]["generation_quality"] == ("ai_refined" if revise else "ai")
        assert connection.call_args.args == ("www.namax.ai",)
        verb, url, raw, headers = conn.request.call_args.args
        assert (verb, url) == ("POST", "/v1/" + path)
        body = json.loads(raw)
        assert body["model"] == model
        assert "市场交易平稳" in raw.decode()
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
    profile = profiles("namax_claude").active_generation_profile()
    assert profile["base_url"] == NAMAX_BASE_URL
    with patch("app.services.namax.HTTPSConnection") as connection:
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
