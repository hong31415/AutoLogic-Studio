"""Rebuild the bundled public feed extracts from the corresponding archived downloads."""
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
import sys

from app.services import hub_feeds as feed, hub_store as store


def build(folder):
    groups = defaultdict(list)
    for p in sorted(folder.iterdir()):
        symbol = p.stem.upper()
        if re.fullmatch(r"\d{8}\.json", p.name):
            for ticker, code in feed.METALS.items():
                groups["shfe",ticker].extend(feed.shfe_rows(p.read_bytes(),code))
        elif p.name.startswith("futures_zh_daily_sina"):
            ticker = p.stem.split("sina")[1]
            rows = json.loads(p.read_bytes())
            groups["ak_quote",ticker] = [dict(date=r["date"][:10], currency="CNY",
                **{k:r[k] for k in ("high","low","close","volume")}) for r in rows]
        elif p.name=="sw801050.data":
            groups["ak_quote","801050"] = [dict(date=r["\u65e5\u671f"][:10],currency="pts",high=r["\u6700\u9ad8"],
                low=r["\u6700\u4f4e"],close=r["\u6536\u76d8"],volume=r["\u6210\u4ea4\u91cf"]) for r in json.loads(p.read_bytes())]
        elif p.name.startswith("fund_etf_hist_em"):
            groups["ak_quote",symbol[-6:]] = [dict(date=r["\u65e5\u671f"][:10],currency="CNY",high=r["\u6700\u9ad8"],
                low=r["\u6700\u4f4e"],close=r["\u6536\u76d8"],volume=r["\u6210\u4ea4\u91cf"]) for r in json.loads(p.read_bytes())]
        elif p.name == "macro_usa_cpi_yoy.json":
            groups["us_macro","CPI"] = [dict(date=r["\u53d1\u5e03\u65e5\u671f"][:10],period=r["\u65f6\u95f4"][:7],value=r["\u73b0\u503c"])
                for r in json.loads(p.read_bytes()) if r["\u73b0\u503c"] is not None and r["\u53d1\u5e03\u65e5\u671f"]]
        elif p.name == "em_nfp":
            current = date.today().isoformat()
            latest = max((r for r in feed.em_rows(p.read_bytes()) if r["date"]<=current),key=lambda r:r["date"])
            groups["us_macro","NFP"] = [dict(latest,release_date=latest["date"],date=current)]
        elif p.name == "macro_usa_non_farm.json":
            groups["jin10","NFP"] = feed.payroll_rows(json.loads(p.read_bytes()))
        elif p.suffix==".json" and not p.name.startswith("macro_"):
            groups["yahoo",symbol] = feed.yahoo_rows(p.read_bytes())
        elif p.match("ts*.xml"):
            groups["treasury","DGS10"].extend(feed.treasury_rows(p.read_bytes()))
        elif re.fullmatch(r"\d{8}\.html",p.name):
            groups["fomc","FOMC"].extend(feed.fed_rows(p.read_bytes(),symbol))
        elif p.match("adp-*.html"):
            groups["adp","ADP"].extend(feed.adp_rows(p.read_bytes()))
        elif symbol in feed.FUNDS and p.suffix in (".xlsx",".html"):
            groups["holdings",symbol] = feed.fund_rows(symbol,p.read_bytes())
        elif p.suffix==".rss":
            key = feed.TOPICS[p.stem[:-10]]
            start = p.stem[-10:]
            end = {"2024-09-01":"2024-10-01","2025-04-01":"2025-04-30","2025-02-01":"2025-02-28",
                   "2025-06-01":"2025-06-30","2026-11-13":"2026-12-13"}[start]
            rows = [r for r in feed.news_rows(p.read_bytes()) if start<=r["date"]<=end]
            groups["news",key].extend(rows[:35])
    with store.database(store.SEED) as db:
        db.execute("DELETE FROM api_snapshot_cache WHERE is_seed_data=1")
        for (provider,ticker),values in groups.items():
            rows = {(r["date"],r.get("ticker"),r.get("title")):r for r in values
                    if "2024-01-01"<=r["date"]<=date.today().isoformat()}
            values = sorted(rows.values(),key=lambda r:r["date"])
            if values:
                store.put(db,provider,ticker,values[0]["date"],values[-1]["date"],values,True)
                if provider in ("adp","fomc","jin10","us_macro","shfe","news"):
                    print(provider,ticker,len(values),values[-1]["date"])
    print(len(groups),"series,",store.SEED.stat().st_size,"bytes")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
