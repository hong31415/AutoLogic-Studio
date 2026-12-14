from datetime import date
import pytest
from app.services import hub_store
from app.services.deepseek import grounded_numbers
from app.services.evidence_validation import check_prose
from app.services.hub_context import resolve
from app.services.hub_feeds import QUOTE, NEWS, MACRO, AGRI, FILING, adp_period
from app.services.pipeline import build_analysis, extract_date_range, market_binding_fact


@pytest.fixture(autouse=True)
def isolated(tmp_path,monkeypatch):
    monkeypatch.setattr(hub_store,"DB",tmp_path/"data.db")


def analyze(topic,disabled=()):
    return build_analysis("2026-11-13 至 2026-12-11，"+topic,.2,dict(
        data_source="demo",remote_embedding=False,use_ai=False,disabled_connectors=list(disabled)))


def rows(a,kind):
    result={}
    for section in a["materials"].values():
        for b in section["evidence_bindings"]:
            if b["evidence_kind"]==kind:
                result[b["endpoint"],b["canonical_fact_text"]]=b
    return list(result.values())


@pytest.mark.parametrize("query,expected",[
    ("美股甲骨文 ORCL 股价分析",["ORCL"]),
    ("美股 IBM 股票研究",["IBM"]),
    ("腾讯控股 00700.HK 对比恒生指数",["0700.HK","^HSI"]),
    ("贵州茅台 600519.SH 股价",["600519.SS"]),
    ("英伟达和标普500指数相对表现",["NVDA","^GSPC"]),
    ("苹果 AAPL 对比纳斯达克综合指数",["AAPL","^IXIC"]),
    ("纳斯达克100指数",["^NDX"]),
    ("伦敦现货黄金 XAU/USD 与 COMEX 黄金期货",["XAUUSD","GC=F"]),
    ("美股某公司个股分析",[]),
])
def test_explicit_instruments(query,expected):
    assert resolve(query,"global","general","2025-01-01","2025-01-10","zh")["quotes"]==expected


def test_news_aligns_to_second_company_and_numeric_claims_use_its_own_series():
    a=analyze("比较苹果 AAPL 和微软 MSFT 股价，并跟踪两家公司的新闻")
    news=[b for b in rows(a,NEWS) if "Microsoft" in b["endpoint"]]
    assert news and all(b["key_metrics"].get("comparison_symbol")=="MSFT" for b in news)
    quotes=rows(a,QUOTE)
    assert grounded_numbers("微软股价区间下跌16.03%。",quotes)
    assert not grounded_numbers("微软股价区间下跌4.95%。",quotes)
    assert quotes[0]["key_metrics"]["relative_return_pp"]==11.08


def test_date_boundary_and_single_session_baseline():
    assert extract_date_range("截至2025-04-13的有色金属周报",date(2026,12,13))[1]=="2025-04-13"
    a=build_analysis("2026-12-11 至 2026-12-11，英伟达当日涨跌幅与新闻",.2,dict(data_source="demo"))
    q=rows(a,QUOTE)[0]
    assert q["key_metrics"]["previous_close_date"]=="2026-12-10"
    assert q["key_metrics"]["same_date_change_pct"]==1.56
    assert q["record_count"]==1 and all(r["weight"]<1 for r in q["context_records"])


def test_unemployment_is_not_cpi_or_broad_equity_index():
    a=build_analysis("2025年2月美国就业数据研究报告，比较美国就业人数变化和失业率。",.2,dict(data_source="demo"))
    assert {b["endpoint"] for b in rows(a,MACRO)}=={"NFP","UNRATE"}
    assert not rows(a,QUOTE)
    assert grounded_numbers("失业率为4%。",rows(a,MACRO))
    assert not grounded_numbers("失业率为3%。",rows(a,MACRO))


def test_farm_estimates_are_dated_and_distinct_from_prices():
    a=analyze("郑棉价格、库存、进口和棉花供需月报")
    balance=rows(a,AGRI)
    assert rows(a,NEWS) and all(b["date"]>="2026-11-13" for b in rows(a,NEWS))
    assert len(balance)==1 and balance[0]["date"]=="2026-12-10"
    m=balance[0]["key_metrics"]
    assert m["forecast"] and m["season"]=="2026/27" and m["ending_stocks"]==35.17
    texts={s["label"]:s["content"] for s in a["report_sections"]}
    assert "期末库存" in texts["供给方面"] and "国内消费" in texts["需求方面"]
    assert "期末库存" not in texts["需求方面"]
    assert grounded_numbers("棉花期末库存预计为35.17百万包。",balance)
    assert not grounded_numbers("棉花期末库存预计为42百万包。",balance)
    assert not check_prose("棉花库存明显减少，进口量大幅增长。",balance)[0]
    missing=analyze("郑棉价格与棉花供需月报",["usda"])
    assert any(g["code"]=="farm_missing" for g in missing["evidence_summary"]["gaps"])
    assert not rows(missing,AGRI)
    assert not next(s["evidence_verified"] for s in missing["report_sections"] if s["label"]=="需求方面")


def test_crop_balance_survives_quote_outage_and_news_alone_is_insufficient():
    topic="中国棉花供需、产量与消费预测"
    a=analyze(topic,["ak_quote","sina"])
    assert a["report_status"]=="partial"
    assert rows(a,AGRI) and not rows(a,QUOTE)
    assert any(g["code"]=="missing_quote" for g in a["evidence_summary"]["gaps"])
    assert analyze(topic,["ak_quote","sina","usda"])["report_status"]=="blocked"


def test_spot_never_uses_futures_and_respects_disabled_feed():
    a=analyze("伦敦现货黄金 XAU/USD 价格变化")
    assert [(r["endpoint"],r["key_metrics"]["unit"]) for r in rows(a,QUOTE)]==[("XAUUSD","USD/oz")]
    assert analyze("伦敦现货黄金价格",["sina_spot"])["report_status"]=="blocked"


def test_missing_benchmark_cannot_silently_succeed():
    a=analyze("比较 NVDA 和 ZZZZZ 两只美股股票的区间表现和风险")
    assert a["report_status"]=="blocked"
    assert any("ZZZZZ" in g["detail"] for g in a["evidence_summary"]["gaps"])


def test_interval_extrema_and_record_only_validation():
    prices=[dict(date="2026-12-10",high=848,low=737,close=825),dict(date="2026-12-11",high=826,low=784,close=789)]
    b=dict(provider="AkShare",endpoint="futures_zh_daily_sina",instrument="AU0",records=prices,status="found")
    assert "848和737" in market_binding_fact(b,prices)
    assert not check_prose("沪金期末收盘价为99999元每克。",[b])[0]
    assert grounded_numbers("沪金期末收盘价为789元每克。",[b])
    station=dict(provider="Open-Meteo ERA5",instrument="阜阳",records=[dict(month="2024-03",mean_temperature_c=12.0)])
    assert not grounded_numbers("阜阳2024年3月平均气温为99℃。",[station])
    assert grounded_numbers("阜阳2024年3月平均气温为12℃。",[station])


def test_issuer_disclosures_cannot_swap_fields_or_assert_personnel_changes():
    a=analyze("英伟达 NVDA 的 SEC 公告和财报，区分营收与净利润。")
    docs=rows(a,FILING)
    assert len(docs)==4 and all(b["source_url"].startswith("https://www.sec.gov/Archives/") for b in docs)
    q=next(b for b in docs if b["key_metrics"]["form"]=="10-Q")
    assert q["key_metrics"]["period_end"]=="2026-10-25" and q["date"]=="2026-12-09"
    assert grounded_numbers("英伟达单季营收为1158.44亿美元，净利润为652.87亿美元。",docs)
    assert not grounded_numbers("英伟达单季营收为652.87亿美元。",docs)
    assert not grounded_numbers("英伟达净利润为1158.44亿美元。",docs)
    assert not grounded_numbers("苹果的营收为1158.44亿美元。",docs)
    assert not check_prose("黄仁勋已经被免职。",docs)[0]
    missing=analyze("英伟达财报和营收",["sec"])
    assert not rows(missing,FILING)
    assert any(g["code"]=="filing_missing" for g in missing["evidence_summary"]["gaps"])


def test_xbrl_does_not_take_ytd_prior_filing_or_non_usd_facts():
    from app.services.sec_filings import attach_financials
    row=dict(form="10-Q",date="2025-11-02",period_end="2025-09-30",accession="A")
    fact=dict(form="10-Q",filed=row["date"],end=row["period_end"],accn="A",start="2025-07-01",val=425)
    units={"USD":[dict(fact,start="2025-01-01",val=999),dict(fact,accn="B",val=100),fact],
           "EUR":[dict(fact,val=120)]}
    attach_financials([row],{"facts":{"us-gaap":{"NetIncomeLoss":{"units":units}}}})
    assert row["net_income_usd"]==425 and "revenue_usd" not in row and row["period_start"]=="2025-07-01"


def test_exchange_units_and_relative_return_direction():
    quotes=rows(analyze("比较英伟达与纳斯达克综合指数股价区间涨跌幅"),QUOTE)
    assert grounded_numbers("英伟达跑输纳斯达克综合指数15.53个百分点。",quotes)
    assert not grounded_numbers("英伟达跑赢纳斯达克综合指数15.53个百分点。",quotes)
    spot=rows(analyze("伦敦现货黄金 XAU/USD 价格变化"),QUOTE)
    assert grounded_numbers("现货黄金期末收盘价为3729.7美元/盎司。",spot)
    assert not grounded_numbers("现货黄金期末收盘价为3729.7美元/克。",spot)
    hk=rows(analyze("港股腾讯控股个股走势"),QUOTE)
    assert grounded_numbers("腾讯控股期末收盘价为347.2港元。",hk)
    assert not grounded_numbers("腾讯控股期末收盘价为347.2美元。",hk)


def test_month_from_adp_release_not_inferred_for_other_series():
    assert adp_period({"date":"2025-01-06","url":"https://mediacenter.adp.com/2025-01-06-Jobs-in-December"})["period"]=="2024-12"
    assert "period" not in adp_period({"date":"2025-01-06","url":"https://mediacenter.adp.com/"})


def test_financial_search_is_about_the_company_and_its_results():
    from app.services.hub_retrieval import rank_news
    rows=[dict(date="2024-05-02",title=t) for t in ["Apple executive visits Turkey","Microsoft Earnings", "Apple reports record revenue"]]
    assert rank_news("AAPL earnings",rows)==rows[-1:]
    assert not rank_news("ADP jobs report",[dict(date="2025-02-06",publisher="ADP Research",title="What’s in a name? - ADP Research")])
    assert not rank_news("US CPI inflation",[dict(date="2025-02-13",title="US PPI Wholesale Inflation Exceeds Forecast")])
    assert resolve("CBOT soybean meal prices","global","agriculture","2025-01-01","2025-02-01","en")["quotes"]==["ZM=F"]
