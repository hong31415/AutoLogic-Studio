"""Exercise the model response contract without using a paid service or saved tasks."""
import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.main import generation_summary
from app.services.deepseek import generate_sections, refine_sections, grounded_numbers
from app.services.evidence_validation import check_prose
from app.services.hub_feeds import HOLDINGS, NEWS, QUOTE


def card(kind, symbol, fact, **metrics):
    return dict(status="found", evidence_kind=kind, endpoint=symbol, date="2026-12-11",
                canonical_fact_text=fact, key_metrics=metrics)


PRICE = card(QUOTE, "NVDA", "NVDA 162.85 → 127.53 USD (-21.69%)",
             currency="USD", open_close=162.85, end_close=127.53, pct_change=-21.69,
             first_date="2026-11-13", last_date="2026-12-11",
             period_high=171.5, high_date="2026-11-23", period_low=123.88,
             low_date="2026-12-11", volume_wow_pct=3.35)
HEADLINE = card(NEWS, "NVIDIA Jensen Huang", "2026-12-11 · Test | 2029-03-01: Shares up 46%?",
                same_date_change_pct=1.56, comparison_symbol="NVDA", previous_close_date="2026-12-10")
FUND = card(HOLDINGS, "QQQ", "QQQ holding", ticker="NVDA", weight_pct=5.36)
OTHER = card(HOLDINGS, "SPY", "SPY holding", ticker="NVDA", weight_pct=3.46)
MODEL = SimpleNamespace(request_timeout_seconds=3, active_generation_profile=lambda: {
    "provider":"test", "model":"fake", "base_url":"https://example.invalid", "api_key":"test"
})


def model_reply(entries, revise=False):
    materials = {key:{"evidence_bindings":bindings,"writing_focus":"Compare the observations."}
                 for key, bindings, _ in entries}
    drafts = [dict(node_id=key, label=key, order=i, content="\u672c\u5730\u8bc1\u636e\u6458\u8981", evidence_verified=True)
              for i, (key, _, _) in enumerate(entries, 1)]
    sections = [dict(node_id=key, label="\u6a21\u578b\u81ea\u5b9a\u6807\u9898", content=body) for key, _, body in entries if body is not None]
    response = {"choices":[{"message":{"content":json.dumps({"sections":sections}, ensure_ascii=False)}}]}
    args = dict(settings=MODEL, query="\u6d4b\u8bd5\u62a5\u544a", date="2026-12-11", materials=materials)
    with patch("app.services.deepseek.urlopen") as send:
        send.return_value.__enter__.return_value.read.return_value = json.dumps(response).encode()
        result = (refine_sections(**args, sections=drafts, instruction="\u8bf7\u6539\u5199") if revise
                  else generate_sections(**args, draft_sections=drafts))
        prompt = json.loads(json.loads(send.call_args.args[0].data)["messages"][-1]["content"])
        return result, prompt


def test_keep_original_prose_even_when_every_sentence_needs_review():
    facts = "\u636e\u62a5\u9053，\u516c\u53f8\u8fd1\u671f\u9762\u4e34\u653f\u7b56\u5173\u6ce8。\n\n\u62a5\u9053\u5f53\u65e5 NVDA \u4e0a\u6da81.56%，\u540c\u671f\u53d8\u5316\u65e0\u6cd5\u8bc1\u660e\u56e0\u679c。"
    fund = "QQQ \u6301\u6709 NVDA，\u6743\u91cd\u4e3a5.36%。\n\n\u8be5\u6743\u91cd\u53cd\u6620\u57fa\u91d1\u655e\u53e3，\u4e0d\u80fd\u5f53\u6210\u80a1\u7968\u6da8\u5e45。"
    price = "11\u670823\u65e5\u6700\u9ad8\u4ef7\u4e3a171.50\u7f8e\u5143，12\u670811\u65e5\u6700\u4f4e\u4ef7\u4e3a123.88\u7f8e\u5143。\u533a\u95f4\u4e0b\u8dcc\u4e8621.69%。\u8fd17\u65e5\u6210\u4ea4\u91cf\u73af\u6bd4\u4e0a\u53473.35%。"
    result, prompt = model_reply([
        ("1.2",[HEADLINE],facts),
        ("S2",[FUND,OTHER],fund),
        ("1.3",[PRICE],price+"\u672c\u6708\u6210\u4ea4\u91cf\u589e\u52a099%。"),
        ("1.4",[HEADLINE],"\u9ec4\u4ec1\u52cb\u5df2\u88ab\u514d\u804c。\u65b0\u95fb\u76f4\u63a5\u5bfc\u81f4\u80a1\u4ef7\u4e0b\u8dcc。"),
        ("1.5",[PRICE],None),
    ])
    assert [s["generation_quality"] for s in result] == ["ai","ai","ai","ai","safe_fallback"]
    assert [s["content"] for s in result] == [facts,fund,price+"\u672c\u6708\u6210\u4ea4\u91cf\u589e\u52a099%。","\u9ec4\u4ec1\u52cb\u5df2\u88ab\u514d\u804c。\u65b0\u95fb\u76f4\u63a5\u5bfc\u81f4\u80a1\u4ef7\u4e0b\u8dcc。","\u672c\u5730\u8bc1\u636e\u6458\u8981"]
    assert [s["label"] for s in result] == ["1.2","S2","1.3","1.4","1.5"]
    assert result[-1]["validation"]["fallback_reason"] == "missing_section"
    assert result[2]["validation"]["warnings"] == [{"sentence":4,"reason":"unsupported_number","text":"\u672c\u6708\u6210\u4ea4\u91cf\u589e\u52a099%。"}]
    assert all(s["validation"]["rejected"]==[] for s in result)
    summary = generation_summary(result,True)
    assert summary["model_sections"]==4 and summary["local_sections"]==1
    assert summary["filtered_sentences"]==0 and summary["review_flags"]==3
    assert summary["model_input"]["cards"]==4
    assert generation_summary(result[-2:],True)["model_sections"] == 1
    assert len(prompt["evidence_catalog"]) == 4
    assert prompt["sections"][0]["writing_focus"]
    assert prompt["sections"][0]["evidence_refs"] == prompt["sections"][3]["evidence_refs"]
    assert "99%" in result[2]["summary"]


@pytest.mark.parametrize("text", [
    "NVDA \u4e0a\u6da821.69%。","\u6700\u4f4e\u4ef7171.5\u7f8e\u5143。","\u6700\u9ad8\u4ef7123.88\u7f8e\u5143。","\u6700\u9ad8\u4ef7171.5\u5143。",
    "\u6210\u4ea4\u91cf\u4e0a\u534721.69%。","\u6210\u4ea4\u91cf\u4e0b\u964d3.35%。","\u6210\u4ea4\u91cf\u589e\u52a03.35\u4e07\u80a1。","\u80a1\u4ef7\u4e0a\u6da83.35%。",
    "2026\u5e7412\u670811\u65e5\u89e6\u53ca\u533a\u95f4\u9ad8\u70b9171.50\u7f8e\u5143。","\u671f\u672b\u6536\u76d8\u4e3a162.85\u7f8e\u5143。",
    "2026\u5e7412\u670812\u65e5\u6536\u76d8127.53\u7f8e\u5143。","\u672c\u6708\u6da8\u5e45\u4e3a46%。",
])
def test_reject_wrong_sign_unit_metric_or_date(text):
    assert not grounded_numbers(text,[PRICE])


def test_mixed_card_identity_and_news_boundaries():
    cards = [PRICE,FUND,OTHER,HEADLINE]
    assert grounded_numbers("QQQ \u6301\u6709 NVDA，\u6743\u91cd\u4e3a5.36%。",cards)
    assert not grounded_numbers("SPY \u6301\u6709 NVDA，\u6743\u91cd\u4e3a5.36%。",cards)
    assert not grounded_numbers("QQQ \u6301\u6709 AAPL，\u6743\u91cd\u4e3a5.36%。",cards)
    assert not grounded_numbers("XLK \u6301\u6709 NVDA，\u6743\u91cd\u4e3a5.36%。",cards)
    assert not grounded_numbers("\u57fa\u91d1\u6743\u91cd\u4e3a3.35%。",cards)
    assert not grounded_numbers("NVDA \u6da8\u5e45\u4e3a46%。",[HEADLINE])
    assert not grounded_numbers("2029-03-01 \u53d1\u751f\u53d8\u52a8。",[HEADLINE])
    assert not grounded_numbers("2026-12-10 \u5f53\u5929 NVDA \u4e0a\u6da81.56%。",cards)
    assert not grounded_numbers("\u672c\u671f\u4e0b\u8dcc21.69%。",[HEADLINE])
    keep, bad = check_prose("\u672a\u5217\u51fa\u4e0d\u4ee3\u8868\u96f6\u6301\u4ed3。\u8be5\u57fa\u91d1\u672a\u6301\u6709。\u6d88\u606f\u5c1a\u672a\u6838\u5b9e，\u8463\u4e8b\u957f\u5df2\u88ab\u514d\u804c。",cards)
    assert keep=="\u672a\u5217\u51fa\u4e0d\u4ee3\u8868\u96f6\u6301\u4ed3。"
    assert [r["reason"] for r in bad]==["unverified_absence","unverified_personnel"]


def test_revision_uses_the_shared_catalog_and_preserves_flagged_text():
    text = "\u8fd9\u6bb5\u65f6\u671f\u80a1\u4ef7\u4e0b\u8dcc21.69%。"
    result, prompt = model_reply([("A",[PRICE],text+"\u671f\u672b\u6536\u76d8\u4e3a980\u7f8e\u5143。"),
                                  ("B",[HEADLINE],"\u8be5\u6d88\u606f\u5f15\u53d1\u4e86\u80a1\u4ef7\u66b4\u8dcc。")],revise=True)
    assert prompt["evidence_catalog"][0]["key_metrics"]["period_high"] == 171.5
    assert result[0]["content"]==text+"\u671f\u672b\u6536\u76d8\u4e3a980\u7f8e\u5143。" and result[0]["generation_quality"]=="ai_refined"
    assert result[1]["content"]=="\u8be5\u6d88\u606f\u5f15\u53d1\u4e86\u80a1\u4ef7\u66b4\u8dcc。" and result[1]["generation_quality"]=="ai_refined"
    assert result[1]["validation"]["warnings"][0]["reason"]=="unsupported_causality"
