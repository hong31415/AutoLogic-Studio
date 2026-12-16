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
    return build_analysis("2026-11-13 \u81f3 2026-12-11，"+topic,.2,dict(
        data_source="demo",remote_embedding=False,use_ai=False,disabled_connectors=list(disabled)))


def rows(a,kind):
    result={}
    for section in a["materials"].values():
        for b in section["evidence_bindings"]:
            if b["evidence_kind"]==kind:
                result[b["endpoint"],b["canonical_fact_text"]]=b
    return list(result.values())


@pytest.mark.parametrize("query,expected",[
    ("\u7f8e\u80a1\u7532\u9aa8\u6587 ORCL \u80a1\u4ef7\u5206\u6790",["ORCL"]),
    ("\u7f8e\u80a1 IBM \u80a1\u7968\u7814\u7a76",["IBM"]),
    ("\u817e\u8baf\u63a7\u80a1 00700.HK \u5bf9\u6bd4\u6052\u751f\u6307\u6570",["0700.HK","^HSI"]),
    ("\u8d35\u5dde\u8305\u53f0 600519.SH \u80a1\u4ef7",["600519.SS"]),
    ("\u82f1\u4f1f\u8fbe\u548c\u6807\u666e500\u6307\u6570\u76f8\u5bf9\u8868\u73b0",["NVDA","^GSPC"]),
    ("\u82f9\u679c AAPL \u5bf9\u6bd4\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570",["AAPL","^IXIC"]),
    ("\u7eb3\u65af\u8fbe\u514b100\u6307\u6570",["^NDX"]),
    ("\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1 XAU/USD \u4e0e COMEX \u9ec4\u91d1\u671f\u8d27",["XAUUSD","GC=F"]),
    ("\u7f8e\u80a1\u67d0\u516c\u53f8\u4e2a\u80a1\u5206\u6790",[]),
])
def test_explicit_instruments(query,expected):
    assert resolve(query,"global","general","2025-01-01","2025-01-10","zh")["quotes"]==expected


def test_news_aligns_to_second_company_and_numeric_claims_use_its_own_series():
    a=analyze("\u6bd4\u8f83\u82f9\u679c AAPL \u548c\u5fae\u8f6f MSFT \u80a1\u4ef7，\u5e76\u8ddf\u8e2a\u4e24\u5bb6\u516c\u53f8\u7684\u65b0\u95fb")
    news=[b for b in rows(a,NEWS) if "Microsoft" in b["endpoint"]]
    assert news and all(b["key_metrics"].get("comparison_symbol")=="MSFT" for b in news)
    quotes=rows(a,QUOTE)
    assert grounded_numbers("\u5fae\u8f6f\u80a1\u4ef7\u533a\u95f4\u4e0b\u8dcc16.03%。",quotes)
    assert not grounded_numbers("\u5fae\u8f6f\u80a1\u4ef7\u533a\u95f4\u4e0b\u8dcc4.95%。",quotes)
    assert quotes[0]["key_metrics"]["relative_return_pp"]==11.08


def test_date_boundary_and_single_session_baseline():
    assert extract_date_range("\u622a\u81f32025-04-13\u7684\u6709\u8272\u91d1\u5c5e\u5468\u62a5",date(2026,12,13))[1]=="2025-04-13"
    a=build_analysis("2026-12-11 \u81f3 2026-12-11，\u82f1\u4f1f\u8fbe\u5f53\u65e5\u6da8\u8dcc\u5e45\u4e0e\u65b0\u95fb",.2,dict(data_source="demo"))
    q=rows(a,QUOTE)[0]
    assert q["key_metrics"]["previous_close_date"]=="2026-12-10"
    assert q["key_metrics"]["same_date_change_pct"]==1.56
    assert q["record_count"]==1 and all(r["weight"]<1 for r in q["context_records"])


def test_unemployment_is_not_cpi_or_broad_equity_index():
    a=build_analysis("2025\u5e742\u6708\u7f8e\u56fd\u5c31\u4e1a\u6570\u636e\u7814\u7a76\u62a5\u544a，\u6bd4\u8f83\u7f8e\u56fd\u5c31\u4e1a\u4eba\u6570\u53d8\u5316\u548c\u5931\u4e1a\u7387。",.2,dict(data_source="demo"))
    assert {b["endpoint"] for b in rows(a,MACRO)}=={"NFP","UNRATE"}
    assert not rows(a,QUOTE)
    assert grounded_numbers("\u5931\u4e1a\u7387\u4e3a4%。",rows(a,MACRO))
    assert not grounded_numbers("\u5931\u4e1a\u7387\u4e3a3%。",rows(a,MACRO))


def test_farm_estimates_are_dated_and_distinct_from_prices():
    a=analyze("\u90d1\u68c9\u4ef7\u683c、\u5e93\u5b58、\u8fdb\u53e3\u548c\u68c9\u82b1\u4f9b\u9700\u6708\u62a5")
    balance=rows(a,AGRI)
    assert rows(a,NEWS) and all(b["date"]>="2026-11-13" for b in rows(a,NEWS))
    assert len(balance)==1 and balance[0]["date"]=="2026-12-10"
    m=balance[0]["key_metrics"]
    assert m["forecast"] and m["season"]=="2026/27" and m["ending_stocks"]==35.17
    texts={s["label"]:s["content"] for s in a["report_sections"]}
    assert "\u671f\u672b\u5e93\u5b58" in texts["\u4f9b\u7ed9\u65b9\u9762"] and "\u56fd\u5185\u6d88\u8d39" in texts["\u9700\u6c42\u65b9\u9762"]
    assert "\u671f\u672b\u5e93\u5b58" not in texts["\u9700\u6c42\u65b9\u9762"]
    assert grounded_numbers("\u68c9\u82b1\u671f\u672b\u5e93\u5b58\u9884\u8ba1\u4e3a35.17\u767e\u4e07\u5305。",balance)
    assert not grounded_numbers("\u68c9\u82b1\u671f\u672b\u5e93\u5b58\u9884\u8ba1\u4e3a42\u767e\u4e07\u5305。",balance)
    assert not check_prose("\u68c9\u82b1\u5e93\u5b58\u660e\u663e\u51cf\u5c11，\u8fdb\u53e3\u91cf\u5927\u5e45\u589e\u957f。",balance)[0]
    missing=analyze("\u90d1\u68c9\u4ef7\u683c\u4e0e\u68c9\u82b1\u4f9b\u9700\u6708\u62a5",["usda"])
    assert any(g["code"]=="farm_missing" for g in missing["evidence_summary"]["gaps"])
    assert not rows(missing,AGRI)
    assert not next(s["evidence_verified"] for s in missing["report_sections"] if s["label"]=="\u9700\u6c42\u65b9\u9762")


def test_crop_balance_survives_quote_outage_and_news_alone_is_insufficient():
    topic="\u4e2d\u56fd\u68c9\u82b1\u4f9b\u9700、\u4ea7\u91cf\u4e0e\u6d88\u8d39\u9884\u6d4b"
    a=analyze(topic,["ak_quote","sina"])
    assert a["report_status"]=="partial"
    assert rows(a,AGRI) and not rows(a,QUOTE)
    assert any(g["code"]=="missing_quote" for g in a["evidence_summary"]["gaps"])
    assert analyze(topic,["ak_quote","sina","usda"])["report_status"]=="blocked"


def test_spot_never_uses_futures_and_respects_disabled_feed():
    a=analyze("\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1 XAU/USD \u4ef7\u683c\u53d8\u5316")
    assert [(r["endpoint"],r["key_metrics"]["unit"]) for r in rows(a,QUOTE)]==[("XAUUSD","USD/oz")]
    assert analyze("\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1\u4ef7\u683c",["sina_spot"])["report_status"]=="blocked"


def test_missing_benchmark_cannot_silently_succeed():
    a=analyze("\u6bd4\u8f83 NVDA \u548c ZZZZZ \u4e24\u53ea\u7f8e\u80a1\u80a1\u7968\u7684\u533a\u95f4\u8868\u73b0\u548c\u98ce\u9669")
    assert a["report_status"]=="blocked"
    assert any("ZZZZZ" in g["detail"] for g in a["evidence_summary"]["gaps"])


def test_interval_extrema_and_record_only_validation():
    prices=[dict(date="2026-12-10",high=848,low=737,close=825),dict(date="2026-12-11",high=826,low=784,close=789)]
    b=dict(provider="AkShare",endpoint="futures_zh_daily_sina",instrument="AU0",records=prices,status="found")
    assert "848\u548c737" in market_binding_fact(b,prices)
    assert not check_prose("\u6caa\u91d1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a99999\u5143\u6bcf\u514b。",[b])[0]
    assert grounded_numbers("\u6caa\u91d1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a789\u5143\u6bcf\u514b。",[b])
    station=dict(provider="Open-Meteo ERA5",instrument="\u961c\u9633",records=[dict(month="2024-03",mean_temperature_c=12.0)])
    assert not grounded_numbers("\u961c\u96332024\u5e743\u6708\u5e73\u5747\u6c14\u6e29\u4e3a99℃。",[station])
    assert grounded_numbers("\u961c\u96332024\u5e743\u6708\u5e73\u5747\u6c14\u6e29\u4e3a12℃。",[station])


def test_issuer_disclosures_cannot_swap_fields_or_assert_personnel_changes():
    a=analyze("\u82f1\u4f1f\u8fbe NVDA \u7684 SEC \u516c\u544a\u548c\u8d22\u62a5，\u533a\u5206\u8425\u6536\u4e0e\u51c0\u5229\u6da6。")
    docs=rows(a,FILING)
    assert len(docs)==4 and all(b["source_url"].startswith("https://www.sec.gov/Archives/") for b in docs)
    q=next(b for b in docs if b["key_metrics"]["form"]=="10-Q")
    assert q["key_metrics"]["period_end"]=="2026-10-25" and q["date"]=="2026-12-09"
    assert grounded_numbers("\u82f1\u4f1f\u8fbe\u5355\u5b63\u8425\u6536\u4e3a1158.44\u4ebf\u7f8e\u5143，\u51c0\u5229\u6da6\u4e3a652.87\u4ebf\u7f8e\u5143。",docs)
    assert not grounded_numbers("\u82f1\u4f1f\u8fbe\u5355\u5b63\u8425\u6536\u4e3a652.87\u4ebf\u7f8e\u5143。",docs)
    assert not grounded_numbers("\u82f1\u4f1f\u8fbe\u51c0\u5229\u6da6\u4e3a1158.44\u4ebf\u7f8e\u5143。",docs)
    assert not grounded_numbers("\u82f9\u679c\u7684\u8425\u6536\u4e3a1158.44\u4ebf\u7f8e\u5143。",docs)
    assert not check_prose("\u9ec4\u4ec1\u52cb\u5df2\u7ecf\u88ab\u514d\u804c。",docs)[0]
    missing=analyze("\u82f1\u4f1f\u8fbe\u8d22\u62a5\u548c\u8425\u6536",["sec"])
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
    quotes=rows(analyze("\u6bd4\u8f83\u82f1\u4f1f\u8fbe\u4e0e\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570\u80a1\u4ef7\u533a\u95f4\u6da8\u8dcc\u5e45"),QUOTE)
    assert grounded_numbers("\u82f1\u4f1f\u8fbe\u8dd1\u8f93\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u657015.53\u4e2a\u767e\u5206\u70b9。",quotes)
    assert not grounded_numbers("\u82f1\u4f1f\u8fbe\u8dd1\u8d62\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u657015.53\u4e2a\u767e\u5206\u70b9。",quotes)
    spot=rows(analyze("\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1 XAU/USD \u4ef7\u683c\u53d8\u5316"),QUOTE)
    assert grounded_numbers("\u73b0\u8d27\u9ec4\u91d1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a3729.7\u7f8e\u5143/\u76ce\u53f8。",spot)
    assert not grounded_numbers("\u73b0\u8d27\u9ec4\u91d1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a3729.7\u7f8e\u5143/\u514b。",spot)
    hk=rows(analyze("\u6e2f\u80a1\u817e\u8baf\u63a7\u80a1\u4e2a\u80a1\u8d70\u52bf"),QUOTE)
    assert grounded_numbers("\u817e\u8baf\u63a7\u80a1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a347.2\u6e2f\u5143。",hk)
    assert not grounded_numbers("\u817e\u8baf\u63a7\u80a1\u671f\u672b\u6536\u76d8\u4ef7\u4e3a347.2\u7f8e\u5143。",hk)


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
