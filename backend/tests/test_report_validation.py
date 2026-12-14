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
    drafts = [dict(node_id=key, label=key, order=i, content="本地证据摘要", evidence_verified=True)
              for i, (key, _, _) in enumerate(entries, 1)]
    sections = [dict(node_id=key, label="模型自定标题", content=body) for key, _, body in entries if body is not None]
    response = {"choices":[{"message":{"content":json.dumps({"sections":sections}, ensure_ascii=False)}}]}
    args = dict(settings=MODEL, query="测试报告", date="2026-12-11", materials=materials)
    with patch("app.services.deepseek.urlopen") as send:
        send.return_value.__enter__.return_value.read.return_value = json.dumps(response).encode()
        result = (refine_sections(**args, sections=drafts, instruction="请改写") if revise
                  else generate_sections(**args, draft_sections=drafts))
        prompt = json.loads(json.loads(send.call_args.args[0].data)["messages"][-1]["content"])
        return result, prompt


def test_keep_original_prose_even_when_every_sentence_needs_review():
    facts = "据报道，公司近期面临政策关注。\n\n报道当日 NVDA 上涨1.56%，同期变化无法证明因果。"
    fund = "QQQ 持有 NVDA，权重为5.36%。\n\n该权重反映基金敞口，不能当成股票涨幅。"
    price = "11月23日最高价为171.50美元，12月11日最低价为123.88美元。区间下跌了21.69%。近7日成交量环比上升3.35%。"
    result, prompt = model_reply([
        ("1.2",[HEADLINE],facts),
        ("S2",[FUND,OTHER],fund),
        ("1.3",[PRICE],price+"本月成交量增加99%。"),
        ("1.4",[HEADLINE],"黄仁勋已被免职。新闻直接导致股价下跌。"),
        ("1.5",[PRICE],None),
    ])
    assert [s["generation_quality"] for s in result] == ["ai","ai","ai","ai","safe_fallback"]
    assert [s["content"] for s in result] == [facts,fund,price+"本月成交量增加99%。","黄仁勋已被免职。新闻直接导致股价下跌。","本地证据摘要"]
    assert [s["label"] for s in result] == ["1.2","S2","1.3","1.4","1.5"]
    assert result[-1]["validation"]["fallback_reason"] == "missing_section"
    assert result[2]["validation"]["warnings"] == [{"sentence":4,"reason":"unsupported_number","text":"本月成交量增加99%。"}]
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
    "NVDA 上涨21.69%。","最低价171.5美元。","最高价123.88美元。","最高价171.5元。",
    "成交量上升21.69%。","成交量下降3.35%。","成交量增加3.35万股。","股价上涨3.35%。",
    "2026年12月11日触及区间高点171.50美元。","期末收盘为162.85美元。",
    "2026年12月12日收盘127.53美元。","本月涨幅为46%。",
])
def test_reject_wrong_sign_unit_metric_or_date(text):
    assert not grounded_numbers(text,[PRICE])


def test_mixed_card_identity_and_news_boundaries():
    cards = [PRICE,FUND,OTHER,HEADLINE]
    assert grounded_numbers("QQQ 持有 NVDA，权重为5.36%。",cards)
    assert not grounded_numbers("SPY 持有 NVDA，权重为5.36%。",cards)
    assert not grounded_numbers("QQQ 持有 AAPL，权重为5.36%。",cards)
    assert not grounded_numbers("XLK 持有 NVDA，权重为5.36%。",cards)
    assert not grounded_numbers("基金权重为3.35%。",cards)
    assert not grounded_numbers("NVDA 涨幅为46%。",[HEADLINE])
    assert not grounded_numbers("2029-03-01 发生变动。",[HEADLINE])
    assert not grounded_numbers("2026-12-10 当天 NVDA 上涨1.56%。",cards)
    assert not grounded_numbers("本期下跌21.69%。",[HEADLINE])
    keep, bad = check_prose("未列出不代表零持仓。该基金未持有。消息尚未核实，董事长已被免职。",cards)
    assert keep=="未列出不代表零持仓。"
    assert [r["reason"] for r in bad]==["unverified_absence","unverified_personnel"]


def test_revision_uses_the_shared_catalog_and_preserves_flagged_text():
    text = "这段时期股价下跌21.69%。"
    result, prompt = model_reply([("A",[PRICE],text+"期末收盘为980美元。"),
                                  ("B",[HEADLINE],"该消息引发了股价暴跌。")],revise=True)
    assert prompt["evidence_catalog"][0]["key_metrics"]["period_high"] == 171.5
    assert result[0]["content"]==text+"期末收盘为980美元。" and result[0]["generation_quality"]=="ai_refined"
    assert result[1]["content"]=="该消息引发了股价暴跌。" and result[1]["generation_quality"]=="ai_refined"
    assert result[1]["validation"]["warnings"][0]["reason"]=="unsupported_causality"
