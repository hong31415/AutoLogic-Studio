"""Small public-data adapters. Each row carries its observation and availability date."""
from __future__ import annotations

import io
import calendar
import json
import math
import os
import re
import time
import xml.etree.ElementTree as ET
from abc import ABC, abstractmethod
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from fractions import Fraction
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup
from openpyxl import load_workbook

from app.config import settings

QUOTE, MACRO, NEWS, SUPPLY, HOLDINGS = "MARKET_QUOTE", "MACRO_SIGNAL", "POLICY_RISK_NEWS", "SUPPLY_DEMAND", "ETF_HOLDINGS"
AGRI = "FARM_BALANCE"
FILING = "SEC_FILING"
SSGA = {"SPY", "XLK", "SPYG", "SPYM", "DIA", "XLE", "XLV", "XLC"}
FUNDS = SSGA | {"QQQ", "VOO", "IVV", "VTI", "SMH", "SOXX", "SCHG", "VGT", "GLD", "USO"}
METALS = {"CU0": "cu", "AL0": "al", "AG0": "ag", "AU0": "au"}
CONTRACTS = {*METALS, "CF0", "CY0", "C0", "M0", "Y0", "LH0", "SR0"}
TOPICS = {
    "nvda": "NVIDIA Jensen Huang", "earnings": "Nvidia earnings", "executive": "Jensen Huang CEO NVIDIA",
    "politics": "Trump tariffs Republican Democrats", "trump": "Trump trade policy", "party": "Republicans Democrats Congress policy",
    "fed": "Federal Reserve interest rates", "powell": "Jerome Powell Federal Reserve", "cpi": "US CPI inflation",
    "nfp": "US nonfarm payrolls jobs", "adp": "ADP jobs report", "oil": "crude oil Strait of Hormuz",
    "war": "war conflict oil prices", "strait": "Strait of Hormuz shipping", "taiwan": "Taiwan Strait markets",
    "metals": "copper gold tariffs", "tesla": "Tesla Elon Musk", "energy": "Brent WTI oil OPEC",
    "china": "China macroeconomic policy", "cotton": "cotton supply USDA", "agriculture": "corn soybean USDA",
    "etf": "US ETF market", "stocks": "US stocks markets", "ukraine": "Ukraine Russia oil sanctions",
    "iran": "Iran Israel conflict oil", "tariffs": "US tariffs trade", "biden": "Joe Biden markets",
}
CPI_URL = "https://data.eastmoney.com/cjsj/foreign_0_12.html"
NFP_URL = "https://data.eastmoney.com/cjsj/foreign_0_2.html"
FED_BASE = "https://www.federalreserve.gov/newsevents/pressreleases/monetary"
ADP_BASE = "https://mediacenter.adp.com/press-releases"
TREASURY = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
SHFE = "https://www.shfe.com.cn/data/tradedata/future/dailydata/"
SSGA_URL = "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-"
STOCK_URL = "https://stockanalysis.com/etf/"
FRED_URL = "https://fred.stlouisfed.org/series/"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/132.0.0.0 Safari/537.36"}


def day(value):
    return date.fromisoformat(str(value)[:10]).isoformat()


def shift(value, days):
    return (date.fromisoformat(value) + timedelta(days=days)).isoformat()


def number(value):
    try:
        x = float(value)
        return x if math.isfinite(x) else None
    except (ValueError, TypeError):
        return None


def https(url):
    parts = urlsplit(url)
    return parts.scheme == "https" and bool(parts.hostname) and not parts.username and not parts.password


def get(url, *, params=None, body=None, deadline=None, headers=None, max_bytes=5_000_000):
    remaining = min(12, deadline - time.monotonic()) if deadline else 2.8
    if remaining < .08:
        raise TimeoutError
    with requests.request("POST" if body else "GET", url, params=params, json=body, headers={**UA,**(headers or {})},
                          timeout=remaining, stream=True, allow_redirects=False) as response:
        if response.status_code != 200:
            raise ValueError(f"HTTP {response.status_code}")
        data = bytearray()
        for chunk in response.iter_content(65536):
            if deadline and time.monotonic() > deadline:
                raise TimeoutError
            data.extend(chunk)
            if len(data) > max_bytes:
                raise ValueError("Oversize response")
        return bytes(data)


class BaseEvidenceConnector(ABC):
    key = ""
    priority = 10
    domains = ["global"]
    def available(self):
        return not self.key or bool(os.getenv(self.key))
    @abstractmethod
    def fetch(self, subject, start, end, deadline):
        """Return non-secret normalized rows. Dates are validated again at binding time."""


def yahoo_rows(data):
    chart = json.loads(data)["chart"]["result"][0]
    quotes = chart["indicators"]["quote"][0]
    currency = chart["meta"].get("currency", "")
    # The current exchange offset is different from that of past daylight-saving sessions.
    exchange = chart["meta"].get("exchangeTimezoneName")
    zone = ZoneInfo(exchange) if exchange else timezone(timedelta(seconds=chart["meta"].get("gmtoffset",0)))
    result = []
    for i, stamp in enumerate(chart["timestamp"]):
        if number(quotes["close"][i]) is None:
            continue
        record = {k: number(values[i]) for k, values in quotes.items() if k in ("high", "low", "close", "volume", "open")}
        record.update(date=datetime.fromtimestamp(stamp,zone).date().isoformat(), currency=currency)
        result.append(record)
    return result


class YahooChart(BaseEvidenceConnector):
    id, label, kind = "yahoo", "Yahoo Finance", QUOTE
    def fetch(self, subject, start, end, deadline):
        def epoch(d):
            return int(datetime.fromisoformat(d).replace(tzinfo=timezone.utc).timestamp())
        url = "https://query1.finance.yahoo.com/v8/finance/chart/" + quote(subject, safe="=.")
        return yahoo_rows(get(url, params={"period1": epoch(shift(start, -1)), "period2": epoch(shift(end, 1)), "interval":"1d"}, deadline=deadline))


class SinaQuote(BaseEvidenceConnector):
    id, label, kind = "sina", "Sina Futures", QUOTE
    def fetch(self, subject, start, end, deadline):
        url = "https://stock.finance.sina.com.cn/futures/api/jsonp.php/var%20_/InnerFuturesNewService.getDailyKLine"
        raw = get(url, params={"symbol": subject}, deadline=deadline).decode()
        rows = json.loads(raw[raw.index("["):raw.rindex("]")+1])
        return [{"date": i["d"], "currency":"CNY", **{k:number(i.get(v)) for k,v in
                 (("close","c"),("high","h"),("low","l"),("volume","v"))}} for i in rows if start <= i["d"] <= end]


class SpotGold(BaseEvidenceConnector):
    id, label, kind = "sina_spot", "Sina · XAU/USD", QUOTE
    domains = ["precious_metals"]
    def fetch(self,subject,start,end,deadline):
        if subject!="XAUUSD":
            return []
        api = "https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_x=/GlobalFuturesService.getGlobalFuturesDailyKLine"
        raw = get(api,params={"symbol":"XAU","source":"web"},deadline=deadline).decode()
        rows = json.loads(raw[raw.index("["):raw.rindex("]")+1])
        return [{"date":day(r["date"]),"currency":"USD","url":"https://finance.sina.com.cn/futures/quotes/XAU.shtml",
                 **{k:number(r.get(k)) for k in ("open","close","high","low")}}
                for r in rows if start<=r["date"]<=end]


class Wasde(BaseEvidenceConnector):
    id, label, kind = "usda", "USDA · WASDE", AGRI
    domains = ["agriculture","cotton"]
    def fetch(self,subject,start,end,deadline):
        from app.services.wasde import load_month
        return load_month(end,deadline,get)


class SecFilings(BaseEvidenceConnector):
    id, label, kind = "sec", "SEC · EDGAR", FILING
    def fetch(self,subject,start,end,deadline):
        from app.services.sec_filings import filings
        return filings(subject,start,end,deadline,get)


class AKQuote(BaseEvidenceConnector):
    id, label, kind = "ak_quote", "AkShare", QUOTE
    domains = ["precious_metals","cotton","agriculture","etf"]
    def available(self):
        return settings.akshare_enabled
    def fetch(self, subject, start, end, deadline):
        import akshare as ak
        if subject in CONTRACTS:
            frame = ak.futures_zh_daily_sina(symbol=subject)
        elif subject == "801050":
            frame = ak.index_hist_sw(symbol="801050",period="day")
        else:
            frame = ak.fund_etf_hist_em(symbol=subject[:6],start_date=start.replace("-",""),end_date=end.replace("-",""))
        rows = frame.rename(columns={"\u65e5\u671f":"date","\u6700\u9ad8":"high","\u6700\u4f4e":"low","\u6536\u76d8":"close","\u6210\u4ea4\u91cf":"volume"}).to_dict("records")
        return [{"date":day(i["date"]), "currency":"CNY", **{k:number(i.get(k)) for k in ("close","high","low","volume")}}
                for i in rows if start <= str(i["date"])[:10] <= end]


def shfe_rows(data, code):
    raw = json.loads(data)
    d = day(raw["o_tradingday"])
    return [{"date":d, "inventory":number(row["WRTWGHTS"]), "url":SHFE+d.replace("-","")+"dailystock.dat"}
            for row in raw["o_cursor"] if row["VARID"].strip().lower()==code and row["WHABBRNAME"].split("$$")[0]=="\u603b\u8ba1"]


class SHFEInventory(BaseEvidenceConnector):
    id, label, kind = "shfe", "SHFE", SUPPLY
    domains = ["precious_metals"]
    def fetch(self, subject, start, end, deadline):
        return shfe_rows(get(SHFE+end.replace("-","")+"dailystock.dat",deadline=deadline), METALS[subject])


def fund_rows(ticker, data):
    if ticker in SSGA:
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        try:
            rows = list(workbook.active.values)
        finally:
            workbook.close()
        if rows[1][1] != ticker or rows[4][4] != "Weight":
            return []
        d = datetime.strptime(str(rows[2][1]), "As of %d-%b-%Y").date().isoformat()
        return [{"date":d,"ticker":r[1],"company":r[0],"weight_pct":number(r[4]),"url":SSGA_URL+ticker.lower()+".xlsx"}
                for r in rows[5:] if r[1] and number(r[4]) is not None]
    soup = BeautifulSoup(data,"html.parser")
    stamp = re.search(r"Holdings Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})"," ".join(soup.stripped_strings))
    if not stamp:
        return []
    d = datetime.strptime(stamp[1],"%b %d, %Y").date().isoformat()
    records = []
    for tr in soup.select("table tbody tr"):
        cells = [td.get_text(strip=True) for td in tr.select("td")]
        if len(cells)>=4 and cells[3].endswith("%") and number(cells[3][:-1]) is not None:
            records.append({"date":d,"ticker":cells[1],"company":cells[2],"weight_pct":float(cells[3][:-1]),"url":STOCK_URL+ticker.lower()+"/holdings/"})
    return records


class Holdings(BaseEvidenceConnector):
    id, label, kind = "holdings", "State Street / Stock Analysis", HOLDINGS
    domains = ["etf"]
    def fetch(self, subject, start, end, deadline):
        url = SSGA_URL+subject.lower()+".xlsx" if subject in SSGA else STOCK_URL+subject.lower()+"/holdings/"
        return fund_rows(subject,get(url,deadline=deadline))


def treasury_rows(data):
    rows = []
    for item in ET.fromstring(data).findall(".//{*}properties"):
        value = number(item.findtext("{*}BC_10YEAR"))
        if value is not None:
            d = day(item.findtext("{*}NEW_DATE"))
            rows.append({"date":d,"value":value,"url":TREASURY+"?data=daily_treasury_yield_curve&field_tdr_date_value="+d[:4]})
    return rows


class Treasury(BaseEvidenceConnector):
    id, label, kind = "treasury", "U.S. Treasury", MACRO
    def fetch(self, subject, start, end, deadline):
        return treasury_rows(get(TREASURY,params={"data":"daily_treasury_yield_curve","field_tdr_date_value":end[:4]},deadline=deadline))


class Fred(BaseEvidenceConnector):
    id, label, kind, key = "fred", "FRED / ALFRED", MACRO, "FRED_API_KEY"
    def fetch(self, subject, start, end, deadline):
        # Vintage observations, not the latest revision of a historical series.
        params = dict(series_id=subject, observation_start=start, observation_end=end, realtime_start=start,
                      realtime_end=end,output_type=4,api_key=os.environ[self.key],file_type="json")
        result = json.loads(get("https://api.stlouisfed.org/fred/series/observations",params=params,deadline=deadline))
        return [{"date":day(i["realtime_start"]),"period":day(i["date"]),"value":number(i["value"]),"url":FRED_URL+subject}
                for i in result["observations"] if number(i["value"]) is not None]


def em_rows(data):
    return [{"date":day(i["PUBLISH_DATE"]), "period":str(i["REPORT_DATE"])[:7], "value":number(i["VALUE"])}
            for i in json.loads(data)["result"]["data"] if i.get("PUBLISH_DATE") and number(i.get("VALUE")) is not None]


class Payrolls(BaseEvidenceConnector):
    id, label, kind = "jin10", "Jin10", MACRO
    def fetch(self, subject, start, end, deadline):
        # One dated page of the same public calendar used by AkShare. Do not pull its entire history.
        attr, unit, slug = {"NFP":("33","\u4e07\u4eba","dc_nonfarm_payrolls"),
                            "UNRATE":("47","%","dc_usa_unemployment_rate")}[subject]
        data = json.loads(get("https://datacenter-api.jin10.com/reports/list_v2",
                              params={"category":"ec","attr_id":attr,"max_date":end},
                              headers={"x-app-id":"rU6QIu7JHe2gOUeR","x-version":"1.0.0"},deadline=deadline))["data"]
        if data["keys"][1].get("unit")!=unit:
            raise ValueError("Unexpected employment unit")
        return [{"date":day(r[0]),"value":round(float(r[1])*10,2) if subject=="NFP" else float(r[1]),
                 "url":"https://datacenter.jin10.com/reportType/"+slug} for r in data["values"]
                if number(r[1]) is not None and start<=day(r[0])<=end]


class BlsUnemployment(BaseEvidenceConnector):
    id, label, kind = "bls", "BLS · U-3", MACRO
    def fetch(self,subject,start,end,deadline):
        # A current version does not establish what was known at a historical cutoff.
        if subject!="UNRATE" or end!=date.today().isoformat():
            return []
        url="https://api.bls.gov/publicAPI/v2/timeseries/data/LNS14000000"
        data=json.loads(get(url,params={"startyear":int(end[:4])-1,"endyear":end[:4]},deadline=deadline))
        rows=data["Results"]["series"][0]["data"]
        return [{"date":end,"value":number(r["value"]),"period":r["year"]+"-"+r["period"][1:],
                 "vintage":end,"url":"https://data.bls.gov/timeseries/LNS14000000"}
                for r in rows if r.get("latest")=="true" and r["period"]!="M13" and number(r["value"]) is not None]


def payroll_rows(items):
    return [{"date":day(i["\u65e5\u671f"]), "value":round(float(i["\u4eca\u503c"])*10, 2),
             "url":"https://datacenter.jin10.com/reportType/dc_nonfarm_payrolls"}
            for i in items if number(i.get("\u4eca\u503c")) is not None]


class MacroUS(BaseEvidenceConnector):
    id, label, kind = "us_macro", "Eastmoney US", MACRO
    def fetch(self, subject, start, end, deadline):
        code = {"CPI":"EMG00000733","NFP":"EMG00152118","NFP_PERIOD":"EMG00152118"}[subject]
        params = dict(reportName="RPT_ECONOMICVALUE_USA",columns="ALL",filter=f'(INDICATOR_ID="{code}")',
                      sortColumns="REPORT_DATE",sortTypes="-1",source="WEB",client="WEB")
        if subject=="NFP_PERIOD":
            params["pageSize"]="80"
        rows = em_rows(get("https://datacenter-web.eastmoney.com/api/data/v1/get",params=params,deadline=deadline))
        if subject=="NFP_PERIOD":
            # Metadata only. Revised values in this table differ from the initial announcement.
            return [{"date":r["date"],"period":r["period"]} for r in rows if start<=r["date"]<=end]
        # Payroll history is revised: never backdate a revision to the initial announcement.
        if subject == "NFP":
            if end != date.today().isoformat():
                return []
            rows = [dict(i,release_date=i["date"],date=end) for i in sorted(rows,key=lambda i:i["date"]) if i["date"]<=end][-1:]
        return rows


def adp_period(row):
    """ADP includes the reference month in its public release title/slug."""
    if row.get("period"):
        return row
    match=re.search(r"-Jobs-in-([A-Za-z]+)(?:-|$)",row.get("url",""),re.I)
    if match and match[1].title() in calendar.month_name:
        m=list(calendar.month_name).index(match[1].title())
        stamp=date.fromisoformat(row["date"])
        y=stamp.year-int(m>stamp.month)
        if (stamp.year-y)*12+stamp.month-m<=2:
            return dict(row,period=f"{y}-{m:02d}")
    return row


def adp_rows(data):
    rows = []
    for a in BeautifulSoup(data,"html.parser").select('a[href*="Employment-Report"]'):
        url = a["href"]
        stamp = re.match(r"https://mediacenter\.adp\.com/(\d{4}-\d\d-\d\d)",url)
        found = re.search(r"Private.Sector Employment (Increased by|Decreased by|Shed|Added|Fell by|Declined by) ([\d,]+) Jobs", " ".join(a.stripped_strings), re.I)
        if stamp and found:
            sign = 1 if found[1].lower() in ("increased by","added") else -1
            rows.append(adp_period({"date":day(stamp[1]),"value":int(found[2].replace(",",""))*sign/1000,"url":url}))
    return rows


class ADP(BaseEvidenceConnector):
    id, label, kind = "adp", "ADP", MACRO
    def fetch(self, subject, start, end, deadline):
        return adp_rows(get(ADP_BASE,params={"year":end[:4],"l":45},deadline=deadline))


def fed_rows(data, stamp):
    text = " ".join(BeautifulSoup(data,"html.parser").stripped_strings).replace("‑","-").replace("–","-")
    match = re.search(r"target range for the federal funds rate .{0,65}?(?:at|to) ([\d/-]+) to ([\d/-]+) percent",text,re.I)
    if not match:
        return []
    bounds = [sum(float(Fraction(s)) for s in bound.split("-")) for bound in match.groups()]
    return [{"date":day(stamp),"value":bounds[1],"lower":bounds[0],"url":FED_BASE+stamp+"a.htm"}]


class Fomc(BaseEvidenceConnector):
    id, label, kind = "fomc", "Federal Reserve", MACRO
    def fetch(self, subject, start, end, deadline):
        rss = get("https://www.federalreserve.gov/feeds/press_monetary.xml",deadline=deadline)
        stamps = re.findall(rb"/monetary(\d{8})a.htm",rss)
        for stamp in sorted(set(stamps),reverse=True):
            if start <= day(stamp.decode()) <= end:
                rows = fed_rows(get(FED_BASE+stamp.decode()+"a.htm",deadline=deadline),stamp.decode())
                if rows:
                    return rows
        return []


def news_rows(data):
    rows = []
    for item in ET.fromstring(data).findall(".//item"):
        try:
            stamp = parsedate_to_datetime(item.findtext("pubDate")).astimezone(timezone.utc)
            url = item.findtext("link") or ""
            title = " ".join((item.findtext("title") or "").split())
            if https(url) and title:
                rows.append({"date":stamp.date().isoformat(),"published":stamp.isoformat(),"title":title,
                             "publisher":item.findtext("source") or "Google News", "url":url})
        except (ValueError, TypeError, OverflowError):
            continue
    return rows


class RssSearch(BaseEvidenceConnector):
    id, label, kind = "news", "Google News RSS", NEWS
    def fetch(self, subject, start, end, deadline):
        # Only send identified public keywords, never the user's full prompt.
        query = f"{subject} after:{shift(start,-1)} before:{shift(end,1)}"
        return news_rows(get("https://news.google.com/rss/search",params={
            "q":query,"hl":"en-US","gl":"US","ceid":"US:en"},deadline=deadline))


class Tavily(BaseEvidenceConnector):
    id, label, kind, key = "tavily", "Tavily News", NEWS, "TAVILY_API_KEY"
    def fetch(self, subject, start, end, deadline):
        body = {"query":subject,"api_key":os.environ[self.key],"topic":"news","max_results":15,
                "start_date":start,"end_date":end,"include_raw_content":False}
        rows = []
        for item in json.loads(get("https://api.tavily.com/search",body=body,deadline=deadline))["results"]:
            try:
                stamp = item.get("published_date") or ""
                if not stamp or not https(item["url"]):
                    continue
                try:
                    d = parsedate_to_datetime(stamp).astimezone(timezone.utc).date().isoformat()
                except (TypeError,ValueError):
                    d = day(stamp)
                rows.append({"date":d, "title":str(item["title"]),
                             "publisher":urlsplit(item["url"]).hostname, "url":item["url"],
                             "snippet":str(item.get("content") or "")})
            except (ValueError,KeyError):
                continue
        return rows


class ConnectorRegistry:
    def __init__(self):
        self.items = {}
        for cls in (YahooChart, AKQuote, SinaQuote, SpotGold, SHFEInventory, Wasde, Holdings, Treasury, Fred, MacroUS, Payrolls, BlsUnemployment, ADP, Fomc, SecFilings, RssSearch, Tavily):
            self.register(cls())

    def register(self, adapter: BaseEvidenceConnector):
        self.items[adapter.id] = adapter

    def enabled(self, name):
        disabled = os.getenv("SUBDFA_DISABLED_CONNECTORS","").lower().replace(" ","").split(",")
        return name not in disabled and self.items[name].available()

    def describe(self):
        return [{"connector_id":a.id,"display_name":a.label,"evidence_types":[a.kind],"domains":a.domains,
                 "enabled":self.enabled(a.id),"configured":a.available(),"requires_api_key":bool(a.key),
                 "priority":a.priority} for a in self.items.values()]


registry = ConnectorRegistry()
