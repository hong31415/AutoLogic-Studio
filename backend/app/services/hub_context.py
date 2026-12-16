"""Translate only public instruments and topics to outgoing search terms."""
import calendar
import re
from datetime import date

from app.services.hub_feeds import FUNDS, TOPICS, shift
from app.services.sec_filings import CIK

COMPANIES = {
    "NVDA": ("\u82f1\u4f1f\u8fbe|\u82f1\u5049\u9054|\u8f1d\u9054|\u9ec4\u4ec1\u52cb|\u9ec3\u4ec1\u52f3|nvidia|jensen huang","NVIDIA Jensen Huang"),
    "AAPL": ("\u82f9\u679c\u516c\u53f8|\u82f9\u679c\u80a1\u7968|\u82f9\u679c(?=\u548c\u5fae\u8f6f|\u4e0e\u5fae\u8f6f|\u80a1\u4ef7|[ （(]*AAPL)|\u5e93\u514b|apple|tim cook","Apple Tim Cook"),
    "MSFT": ("\u5fae\u8f6f|microsoft|\u7eb3\u5fb7\u62c9","Microsoft Satya Nadella"),
    "TSLA": ("\u7279\u65af\u62c9|\u9a6c\u65af\u514b|tesla|elon musk","Tesla Elon Musk"),
    "META": ("\u8138\u4e66|\u624e\u514b\u4f2f\u683c|zuckerberg|facebook","Meta Zuckerberg"),
    "GOOGL": ("\u8c37\u6b4c|google|alphabet","Alphabet Google"),
    "AMZN": ("\u4e9a\u9a6c\u900a|\u8d1d\u7d22\u65af|amazon|bezos","Amazon Bezos"),
    "AMD": ("\u8d85\u5a01\u534a\u5bfc\u4f53|\u82cf\u59ff\u4e30|lisa su","AMD Lisa Su"), "PLTR": ("palantir","Palantir stock"),
    "AVGO": ("\u535a\u901a|broadcom","Broadcom stock"), "TSM": ("\u53f0\u79ef\u7535|tsmc","Taiwan Semiconductor TSMC"),
    "BRK-B": ("\u5df4\u83f2\u7279|\u4f2f\u514b\u5e0c\u5c14|buffett|berkshire","Warren Buffett Berkshire"),
    "JPM": ("\u6469\u6839\u5927\u901a|jamie dimon|jpmorgan","JPMorgan Jamie Dimon"),
    "ORCL": ("\u7532\u9aa8\u6587|oracle","Oracle Corporation"),
    "NFLX": ("\u5948\u98de|\u7f51\u98de|netflix","Netflix earnings"),
    "INTC": ("\u82f1\u7279\u5c14|intel\\b","Intel Corporation"),
    "MU": ("\u7f8e\u5149\u79d1\u6280|micron","Micron Technology"),
    "BABA": ("\u963f\u91cc\u5df4\u5df4|alibaba","Alibaba Group"),
    "COIN": ("coinbase","Coinbase Global"),
    "DIS": ("\u8fea\u58eb\u5c3c|walt disney","Walt Disney"),
    "0700.HK": ("\u817e\u8baf\u63a7\u80a1|\u817e\u8baf\u6e2f\u80a1|\u6e2f\u80a1\u817e\u8baf|tencent","Tencent Holdings"),
    "3690.HK": ("\u7f8e\u56e2|meituan","Meituan"),
    "1810.HK": ("\u5c0f\u7c73\u96c6\u56e2|\u5c0f\u7c73\u6e2f\u80a1|xiaomi","Xiaomi Corporation"),
}
FARM = {"CF0":"cotton","C0":"corn","M0":"soymeal"}
SPOT = '\u4f26\u6566[\u91d1\u73b0]|\u9ec4\u91d1\u73b0\u8d27|\u73b0\u8d27\u9ec4\u91d1|xau\\s*/?\\s*usd|spot gold|gold spot'
NON_CODES = set("US USA HK AI CEO CFO IPO EPS USD CNY GDP PPI PMI ETF ETFS FOMC ADP NFP CPI WTI COMEX DXY XAU NYSE ETF ESG API RSI MACD PE USD HKD QTD YTD DJIA SPX IXIC NDX AI PC GPU UNRATE FRED FED".split())
NON_CODES.update("SEC EDGAR GAAP FCF ROE ROA ROIC DPS CAGR EBIT YOY QOQ YTD TTM DCF PEG PCE ISM CBOT".split())


def explicit_symbols(query):
    """Only accept exchange codes or short, uppercase tickers in stock contexts."""
    symbols = []
    for code in re.findall(r"(?<![A-Za-z0-9])(\d{4,5})\.HK(?![a-zA-Z0-9])",query,re.I):
        symbols.append(code.lstrip("0").zfill(4)+".HK")
    for code,market in re.findall(r"(?<!\d)(\d{6})\.(SH|SS|SZ)(?![a-zA-Z0-9])",query,re.I):
        symbols.append(code+(".SZ" if market.upper()=="SZ" else ".SS"))
    if re.search('A\\s*\u80a1|\u6caa\u5e02|\u6df1\u5e02|\u4e0a\u8bc1|\u6df1\u8bc1',query,re.I):
        for code in re.findall(r"(?<!\d)(6\d{5}|[03]\d{5})(?!\d)",query):
            symbols.append(code+(".SS" if code.startswith("6") else ".SZ"))
    if re.search('\u7f8e\u80a1|\u4e2a\u80a1|\u80a1\u4ef7|\u80a1\u7968|\u8d22\u62a5|\u51c0\u5229\u6da6|\u8425\u6536|SEC|[Ss]tocks?\\b|[Ee]quit(?:y|ies)|[Tt]icker|NASDAQ:|NYSE:|\\$[A-Z]',query):
        for code in re.findall(r"(?<![A-Za-z0-9_.])([A-Z]{2,5})(?![A-Za-z0-9_.])",query):
            if code not in NON_CODES and code not in FUNDS and code not in COMPANIES:
                symbols.append(code)
    return list(dict.fromkeys(symbols))[:8]
MACROS = {
    "CPI":'cpi|\u6d88\u8d39\u8005\u4ef7\u683c|\u6d88\u8d39[\u8005\u7269]*\u4ef7\u6307\u6570|\u901a\u80c0|inflation',
    "NFP":'(?<!\u5c0f)\u975e\u519c|\u5927\u519c|nfp|non[- ]?farm|(?<!private )payrolls|\u5c31\u4e1a\u4eba\u6570|\u5c31\u4e1a\u6570\u636e|\u5c31\u4e1a\u62a5\u544a|\u52b3\u52a8\u529b\u5e02\u573a|jobs report',
    "UNRATE":'\u5931\u4e1a\u7387|unemployment rate|unrate',
    "ADP":'\u5c0f\u975e\u519c|\u5c0f\u519c|adp|private payroll',
    "FOMC":'\u52a0\u606f|\u964d\u606f|\u8bae\u606f|\u7f8e\u8054\u50a8|\u8054\u90a6\u57fa\u91d1|\u8054\u50a8|fomc|federal reserve|rate (?:hike|cut)|\\bfed\\b',
    "DGS10":'\u5229\u7387|\u7f8e\u503a|\u6536\u76ca\u7387\u66f2\u7ebf|\u56fd\u503a\u6536\u76ca\u7387|treasury|dgs10|10y yield|interest rate',
    "FEDFUNDS":'fedfunds|\u6709\u6548\u8054\u90a6\u57fa\u91d1\u5229\u7387',
}
TOPIC_RULES = [
    ("politics",'\u653f\u515a|\u653f\u5ba2|\u5171\u548c\u515a|\u6c11\u4e3b\u515a|\u7f8e\u56fd\u653f\u6cbb|\u7f8e\u56fd\u56fd\u4f1a|republican|democrats|congress'),
    ("trump",'\u7279\u6717\u666e|\u5ddd\u666e|trump'), ("biden",'\u62dc\u767b|biden'), ("tariffs",'\u5173\u7a0e|tariff'),
    ("powell",'\u9c8d\u5a01\u5c14|powell'), ("fed",MACROS["FOMC"]), ("cpi",MACROS["CPI"]),
    ("nfp",MACROS["NFP"]), ("adp",MACROS["ADP"]), ("taiwan",'\u53f0\u6d77|\u53f0\u6e7e\u6d77\u5ce1|taiwan strait'),
    ("oil",'\u970d\u5c14\u6728\u5179|hormuz|(?<!\u53f0\u6e7e)\u6d77\u5ce1|\u539f\u6cb9|\u77f3\u6cb9|\u6cb9\u4ef7|crude oil|brent|wti|opec'),
    ("iran",'\u4f0a\u6717|\u4ee5\u8272\u5217|iran|israel'), ("ukraine",'\u4fc4\u4e4c|\u4e4c\u514b\u5170|ukraine|russia'),
    ("war",'\u6218\u4e89|\u51b2\u7a81|\u6218\u4e8b|\\bwar\\b|conflict'), ("energy",'\u80fd\u6e90|opec|\u5e03\u4f26\u7279|wti|brent'),
]
CANDIDATES = ["SPY","XLK","QQQ","SMH","SOXX","VOO","IVV","SPYG","VTI","VGT","SCHG","DIA","XLC","XLV","XLE","SPYM"]
EVENT = re.compile('\u514d\u804c|\u590d\u804c|\u590d\u4efb|\u7f62\u514d|\u64a4\u804c|\u8f9e\u804c|\u89e3\u96c7|\u79bb\u804c|\u88ab\u7092|\u53bb\u4e16|\u9047\u523a|fired|reinstat|resign|ousted|dismissal|sacked',re.I)


def token(query, symbol):
    return re.search(r"(?<![A-Za-z0-9])"+re.escape(symbol)+r"(?![A-Za-z0-9])",query,re.I)


def resolve(query, source, domain, start, end, language):
    if source not in ("auto","global","demo"):
        return None
    def has(pattern):
        return bool(re.search(pattern,query,re.I))
    english = not has(r"[\u4e00-\u9fff]")
    explicit = explicit_symbols(query)
    stocks = [k for k,(pattern,_) in COMPANIES.items() if token(query,k) or has(pattern)]
    if "BABA" in stocks and (has("\u6e2f\u80a1") or "9988.HK" in explicit):
        stocks[stocks.index("BABA")] = "9988.HK"
    stocks = list(dict.fromkeys(stocks+explicit))
    funds = sorted((k for k in FUNDS if token(query,k)),key=lambda k:query.upper().find(k))
    us = has('\u7f8e\u80a1|\u7f8e\u56fd|\u7f8e\u65b9|\u7f8e\u56fd\u80a1\u5e02|\u7eb3\u65af\u8fbe\u514b|\u7eb3\u6307|\u9053\u743c\u65af|\u6807\u666e|US stock|U\\.S\\.|s&p|nasdaq|equities|wall street|\u534e\u5c14\u8857')
    is_fund = bool(funds) or has('etfs?|\u57fa\u91d1\u6301\u4ed3|\u4ea4\u6613\u6240\u4ea4\u6613\u57fa\u91d1')
    if has('\u6807\u666e\\s*500\\s*ETF|s&p\\s*500 ETF') and not funds:
        funds = ["SPY"]
    if has('\u7eb3\u6307\\s*(?:100)?\\s*ETF|\u7eb3\u65af\u8fbe\u514b\\s*(?:100)?\\s*ETF') and not funds:
        funds = ["QQQ"]
    domestic = has('\u6211\u56fd|\u4e2d\u56fd|\u56fd\u5185|\u6caa\u6df1|\u592e\u884c|A\u80a1|\u4e0a\u8bc1|\u6df1\u8bc1') and not (us or stocks or funds)
    macros = [k for k,v in MACROS.items() if has(v)] if not domestic else []
    if not macros and (us or stocks or funds) and has('\u5b8f\u89c2(?:\u7ecf\u6d4e|\u73af\u5883|\u80cc\u666f)|macroeconomic|macro environment'):
        macros = ["CPI","NFP","ADP","FOMC","DGS10"]
    topics = [k for k,v in TOPIC_RULES if has(v) and not (domestic and k in ("cpi","fed"))]
    if has('\u7f8e\u56fd\u653f\u7b56|\u7f8e\u56fd\u653f\u5e9c|us policy|u\\.s\\. policy') and "politics" not in topics:
        topics.append("politics")
    if has('\u4eba\u5de5\u667a\u80fd\u4ea7\u4e1a|AI\u4ea7\u4e1a|AI\u82af\u7247|AI chip|AI industry'):
        topics.append("AI chips semiconductor data center demand")
    metals = has('\u6709\u8272|non[- ]?ferrous|base metals')
    commodities = english and has(r"\bgold\b|\bcopper\b|\bsilver\b|cotton|corn|soybean")
    general = metals and has('\u5468\u62a5|weekly|week ending|\u884c\u60c5|\u62a5\u544a|\u5e93\u5b58|\u677f\u5757|\u4f9b\u9700')
    farm = has('\u68c9\u82b1|\u90d1\u68c9|\u8c46\u7c95|\u7389\u7c73|cotton|corn|soybean meal')
    spot = has(SPOT)
    if not (source=="global" or stocks or funds or us or topics or macros or general or commodities or farm or spot or has("\u6e2f\u80a1|\u7f8e\u5143\u5151\u4eba\u6c11\u5e01|usd/cny") or
            has('\u56fd\u9645\u6cb9\u4ef7|\u7f8e\u91d1\u6307\u6570|\u7f8e\u5143\u6307\u6570|\u8d35\u5dde\u8305\u53f0|DXY|\u7f8e\u8054\u50a8') or (english and is_fund)):
        return None
    if domestic and not (general or topics or farm or spot or source=="global" or has("\u8d35\u5dde\u8305\u53f0")):
        return None
    if not start:
        month = re.search('(20\\d{2})[-\u5e74/.](\\d{1,2})(?:\u6708)?(?!\\d|[-./]\\d|\u6708\\d)',query)
        if month and not has('20\\d{2}[-\u5e74/.]\\d{1,2}[-\u6708/.]\\d{1,2}') and 1<=int(month[2])<=12:
            prefix = f"{month[1]}-{int(month[2]):02d}"
            start = prefix+"-01"
            end = f"{prefix}-{calendar.monthrange(int(month[1]),int(month[2]))[1]}"
        else:
            days = 0 if has('\u5f53\u65e5|\u5f53\u5929|single day') else 14 if has('\u4e24\u5468|\u4e8c\u5468|2\\s*\u5468|two weeks') else 7 if has('\u5468\u62a5|\u4e00\u5468|\u672c\u5468|\u4e0a\u5468|week|7\\s*\u5929') else 30
            count = re.search('(?:\u6700\u8fd1|\u8fc7\u53bb|\u8fd1|last|past)\\s*(\\d{1,3})\\s*(\u5929|\u65e5|days?|\u5468|weeks?)',query,re.I)
            if count:
                days = int(count[1]) * (7 if count[2].lower().startswith(("\u5468","week")) else 1)
            start = shift(end,-days)
    quotes = stocks + funds
    holdings = bool(is_fund and (stocks or has('\u6301\u4ed3|\u6301\u6709|\u6210\u5206|\u6743\u91cd|\u542b\u6709|\u5305\u542b|\u914d\u7f6e\u4e86|\u91cd\u4ed3|hold|exposure|weight|\u7f8e\u80a1|\u7f8e\u56fd\u80a1\u7968|us stocks?')))
    if not funds and is_fund and us and not holdings:
        funds = ["SPY","QQQ"]
        quotes.extend(funds)
    if holdings and not funds:
        funds = CANDIDATES[:]
    # Keep explicit benchmarks even when a company or fund is already selected.
    ndx = has('(?:\u7eb3\u65af\u8fbe\u514b|\u7eb3\u6307|nasdaq)[\\s-]*100|\\bNDX\\b')
    if ndx and not has(r"100\s*ETF"):
        quotes.append("^NDX")
    if has('\u7eb3\u65af\u8fbe\u514b\u7efc\u5408|\u7eb3\u7efc|nasdaq composite|IXIC') or (not ndx and has('\u7eb3\u65af\u8fbe\u514b|\u7eb3\u6307|nasdaq') and not has('\u7eb3\u6307\\s*ETF|\u7eb3\u65af\u8fbe\u514b\\s*ETF|nasdaq:')):
        quotes.append("^IXIC")
    for pattern, ticker in [('\u6807\u666e(?!\\s*500\\s*ETF)|s&p(?!\\s*500\\s*ETF)|\\bSPX\\b',"^GSPC"),
                            ('\u9053\u743c\u65af|dow jones',"^DJI"),('\u7f8e\u5143\u6307\u6570|dxy',"DX-Y.NYB"),('\u7f8e\u5143\u5151\u4eba\u6c11\u5e01|usd/cny',"CNY=X"),
                            ('\u6052\u751f\u6307\u6570|\u6052\u6307|hang seng',"^HSI"),('\u8305\u53f0|600519',"600519.SS"),
                            ('\u6caa\u6df1300(?!\\s*ETF)',"000300.SS"),('\u6caa\u6df1300\\s*ETF|510300',"510300"),('518880|\u9ec4\u91d1ETF',"518880")]:
        if has(pattern):
            quotes.append(ticker)
    if spot:
        quotes.append("XAUUSD")
    if "oil" in topics or "energy" in topics:
        wti,brent=has("WTI|\u7f8e\u6cb9|\u897f\u5fb7\u514b\u8428\u65af"),has("brent|\u5e03\u4f26\u7279")
        if wti or not brent:
            quotes.append("CL=F")
        if brent or not wti:
            quotes.append("BZ=F")
    unknown = not stocks and not funds and has("\u4e2a\u80a1|\u67d0\u516c\u53f8|\u516c\u53f8\u80a1\u4ef7|\u80a1\u7968\u4ee3\u7801|\u6e2f\u80a1") and not quotes
    if not quotes and not holdings and not unknown and (has("\u7f8e\u80a1|\u7f8e\u56fd\u80a1\u5e02|US stocks?|wall street|\u534e\u5c14\u8857") or set(topics)&{"politics","trump","tariffs","biden","powell"}):
        if not macros or has("\u7f8e\u80a1|\u80a1\u5e02|\u80a1\u4ef7|stock|equities"):
            quotes.append("^GSPC")
    for pattern, cn, intl in [('\u94dc|copper',"CU0","HG=F"),('\u767d\u94f6|\u6caa\u94f6|silver',"AG0","SI=F"),('\u9ec4\u91d1|\u6caa\u91d1|\\bgold\\b',"AU0","GC=F"),
                              ('\u94dd|alumini?um',"AL0","AL0"),('\u68c9\u82b1|cotton',"CF0","CT=F"),('\u7389\u7c73|corn',"C0","ZC=F"),('\u8c46\u7c95|soybean',"M0","ZS=F")]:
        if has(pattern) and not (cn=="AU0" and (is_fund or spot)):
            if cn=="M0" and has("soybean meal|\u8c46\u7c95"):
                intl="ZM=F"
            quotes.append(intl if (english and not has(r"china|chinese|dalian|zhengzhou")) or has('\u56fd\u9645|comex|cbot') else cn)
    if spot and has("\u6caa\u91d1|\u4e0a\u6d77\u9ec4\u91d1\u671f\u8d27"):
        quotes.append("AU0")
    if spot and has("COMEX|\u7ebd\u7ea6\u9ec4\u91d1\u671f\u8d27"):
        quotes.append("GC=F")
    if has("\u90d1\u68c9") and "CF0" not in quotes:
        quotes.append("CF0")
    if general and not any(q in quotes for q in ["CU0","AL0","AU0","AG0","HG=F","GC=F","SI=F"]):
        quotes += ["801050","CU0","AL0","AU0","AG0"]
        if english:
            quotes += ["HG=F","GC=F","SI=F"]
    if not quotes and not macros and not topics and not holdings and not unknown:
        quotes = {"cotton":["CF0","CY0"],"agriculture":["M0","C0","Y0","LH0"],
                  "macro":["DGS10","DX-Y.NYB","CNY=X"],"etf":["SPY","QQQ"]}.get(domain,[])
    if general and "DGS10" not in macros:
        macros.append("DGS10")
    financials = has('\u8d22\u62a5|\u8425\u6536|\u8425\u4e1a\u6536\u5165|\u51c0\u5229\u6da6|\u5e74\u62a5|\u5b63\u62a5|\u8d22\u52a1\u62a5\u8868|revenue|net income|financial statements|10-[qk]')
    company_topics = {COMPANIES[k][1] if k in COMPANIES else k+" stock":k for k in stocks}
    if financials:
        earnings = {k+" earnings":k for k in stocks}
        company_topics = {**earnings, **company_topics} if has("\u65b0\u95fb|\u62a5\u9053|\u6d88\u606f|\u4e8b\u4ef6|news|events") else earnings
    if stocks:
        topics = list(company_topics) + topics
        if {"politics","party"} & set(topics):
            for symbol in stocks:
                if symbol in COMPANIES:
                    name = COMPANIES[symbol][1].split()[0]
                    topics.append(name+" Congress hearing")

    if general or commodities or farm or (source=="global" and domain in ("agriculture","cotton")):
        if domain in ("agriculture","cotton") and not commodities:
            topics.append(domain)
        else:
            topics.append("metals" if not has("cotton|corn|soybean") else "cotton" if has("cotton") else "agriculture")
    if not topics and (funds or (us and any(t.startswith("^") for t in quotes))) and not unknown:
        topics = ["etf" if funds else "stocks"]
    if not topics and "DGS10" in macros:
        topics = ["fed"]
    if has("\u514d\u804c|\u590d\u804c|reinstat|fired") and "NVDA" in stocks:
        topics.insert(0,"Jensen Huang NVIDIA CEO return reinstatement")
    farm_items = [k for k in FARM if k in quotes] if has('\u4f9b\u7ed9|\u4f9b\u9700|\u5e93\u5b58|\u4ed3\u5355|\u9972\u6599|\u9700\u6c42|\u4ea7\u91cf|\u6d88\u8d39|\u8fdb\u53e3|\u51fa\u53e3|wasde|supply|demand|stocks|inventory') else []
    disclosures = financials or has('\u516c\u544a|\u62ab\u9732\u6587\u4ef6|\u76d1\u7ba1\u7533\u62a5|\\bsec\\b|edgar|8-k|filings?')
    filings = [s for s in stocks if s in CIK] if (disclosures or EVENT.search(query) or
               (not holdings and has('\u91cd\u5927\u65b0\u95fb|\u4e2a\u80a1\u7814\u7a76|\u80a1\u7968\u5206\u6790|\u516c\u53f8\u65b0\u95fb|\u57fa\u672c\u9762|company news|fundamentals'))) else []
    return dict(stocks=stocks,holdings=funds if holdings else [], quotes=list(dict.fromkeys(quotes))[:16],
                filings=filings,filing_explicit=disclosures,wants_financials=financials,
                wants_period=has('\u7edf\u8ba1\u671f|\u7edf\u8ba1\u6708|reference month|observation period'),
                wants_warehouse_change=has("\u4ed3\u5355\u53d8\u5316|\u5e93\u5b58\u5468\u53d8\u5316|\u4ed3\u5355\u73af\u6bd4|\u5468\u589e\u51cf"),
                company_topics=company_topics,unresolved=unknown,agriculture=farm_items,
                wants_feed=has("\u9972\u6599|feed demand"),wants_monthly=has("\u6708\u5ea6\u5b9e\u6d4b|\u5f53\u6708\u5b9e\u6d4b|\u5b9e\u9645\u8fdb\u53e3|\u5b9e\u9645\u5e93\u5b58|\u6d77\u5173|\u5f00\u5de5\u7387|\u8ba2\u5355"),
                comparison=has('\u6bd4\u8f83|\u76f8\u6bd4|\u76f8\u5bf9|\u5bf9\u6bd4|\u8dd1\u8d62|\u8dd1\u8f93|\u8d85\u989d|vs\\.?|compar|benchmark'),
                topics=list(dict.fromkeys(TOPICS.get(k,k) for k in topics))[:12],macros=macros,metals=general,
                en=language=="en" or english, start=start,end=min(end,date.today().isoformat()), requested_end=end,
                lookback=shift(start,-30), event=bool(EVENT.search(query)), offline=source=="demo",
                macro_explicit=has(MACROS["DGS10"]+"|\u5b8f\u89c2|macro"), news_explicit=has("\u65b0\u95fb|\u62a5\u9053|\u6d88\u606f|\u4e8b\u4ef6|news|\u653f\u7b56|\u653f\u6cbb|\u6218\u4e89|\u6d77\u5ce1"))
