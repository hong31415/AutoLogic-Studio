"""Translate only public instruments and topics to outgoing search terms."""
import calendar
import re
from datetime import date

from app.services.hub_feeds import FUNDS, TOPICS, shift
from app.services.sec_filings import CIK

COMPANIES = {
    "NVDA": ("英伟达|英偉達|輝達|黄仁勋|黃仁勳|nvidia|jensen huang","NVIDIA Jensen Huang"),
    "AAPL": ("苹果公司|苹果股票|苹果(?=和微软|与微软|股价|[ （(]*AAPL)|库克|apple|tim cook","Apple Tim Cook"),
    "MSFT": ("微软|microsoft|纳德拉","Microsoft Satya Nadella"),
    "TSLA": ("特斯拉|马斯克|tesla|elon musk","Tesla Elon Musk"),
    "META": ("脸书|扎克伯格|zuckerberg|facebook","Meta Zuckerberg"),
    "GOOGL": ("谷歌|google|alphabet","Alphabet Google"),
    "AMZN": ("亚马逊|贝索斯|amazon|bezos","Amazon Bezos"),
    "AMD": ("超威半导体|苏姿丰|lisa su","AMD Lisa Su"), "PLTR": ("palantir","Palantir stock"),
    "AVGO": ("博通|broadcom","Broadcom stock"), "TSM": ("台积电|tsmc","Taiwan Semiconductor TSMC"),
    "BRK-B": ("巴菲特|伯克希尔|buffett|berkshire","Warren Buffett Berkshire"),
    "JPM": ("摩根大通|jamie dimon|jpmorgan","JPMorgan Jamie Dimon"),
    "ORCL": ("甲骨文|oracle","Oracle Corporation"),
    "NFLX": ("奈飞|网飞|netflix","Netflix earnings"),
    "INTC": ("英特尔|intel\\b","Intel Corporation"),
    "MU": ("美光科技|micron","Micron Technology"),
    "BABA": ("阿里巴巴|alibaba","Alibaba Group"),
    "COIN": ("coinbase","Coinbase Global"),
    "DIS": ("迪士尼|walt disney","Walt Disney"),
    "0700.HK": ("腾讯控股|腾讯港股|港股腾讯|tencent","Tencent Holdings"),
    "3690.HK": ("美团|meituan","Meituan"),
    "1810.HK": ("小米集团|小米港股|xiaomi","Xiaomi Corporation"),
}
FARM = {"CF0":"cotton","C0":"corn","M0":"soymeal"}
SPOT = r"伦敦[金现]|黄金现货|现货黄金|xau\s*/?\s*usd|spot gold|gold spot"
NON_CODES = set("US USA HK AI CEO CFO IPO EPS USD CNY GDP PPI PMI ETF ETFS FOMC ADP NFP CPI WTI COMEX DXY XAU NYSE ETF ESG API RSI MACD PE USD HKD QTD YTD DJIA SPX IXIC NDX AI PC GPU UNRATE FRED FED".split())
NON_CODES.update("SEC EDGAR GAAP FCF ROE ROA ROIC DPS CAGR EBIT YOY QOQ YTD TTM DCF PEG PCE ISM CBOT".split())


def explicit_symbols(query):
    """Only accept exchange codes or short, uppercase tickers in stock contexts."""
    symbols = []
    for code in re.findall(r"(?<![A-Za-z0-9])(\d{4,5})\.HK(?![a-zA-Z0-9])",query,re.I):
        symbols.append(code.lstrip("0").zfill(4)+".HK")
    for code,market in re.findall(r"(?<!\d)(\d{6})\.(SH|SS|SZ)(?![a-zA-Z0-9])",query,re.I):
        symbols.append(code+(".SZ" if market.upper()=="SZ" else ".SS"))
    if re.search(r"A\s*股|沪市|深市|上证|深证",query,re.I):
        for code in re.findall(r"(?<!\d)(6\d{5}|[03]\d{5})(?!\d)",query):
            symbols.append(code+(".SS" if code.startswith("6") else ".SZ"))
    if re.search(r"美股|个股|股价|股票|财报|净利润|营收|SEC|[Ss]tocks?\b|[Ee]quit(?:y|ies)|[Tt]icker|NASDAQ:|NYSE:|\$[A-Z]",query):
        for code in re.findall(r"(?<![A-Za-z0-9_.])([A-Z]{2,5})(?![A-Za-z0-9_.])",query):
            if code not in NON_CODES and code not in FUNDS and code not in COMPANIES:
                symbols.append(code)
    return list(dict.fromkeys(symbols))[:8]
MACROS = {
    "CPI":r"cpi|消费者价格|消费[者物]*价指数|通胀|inflation",
    "NFP":r"(?<!小)非农|大农|nfp|non[- ]?farm|(?<!private )payrolls|就业人数|就业数据|就业报告|劳动力市场|jobs report",
    "UNRATE":r"失业率|unemployment rate|unrate",
    "ADP":r"小非农|小农|adp|private payroll",
    "FOMC":r"加息|降息|议息|美联储|联邦基金|联储|fomc|federal reserve|rate (?:hike|cut)|\bfed\b",
    "DGS10":r"利率|美债|收益率曲线|国债收益率|treasury|dgs10|10y yield|interest rate",
    "FEDFUNDS":r"fedfunds|有效联邦基金利率",
}
TOPIC_RULES = [
    ("politics",r"政党|政客|共和党|民主党|美国政治|美国国会|republican|democrats|congress"),
    ("trump",r"特朗普|川普|trump"), ("biden",r"拜登|biden"), ("tariffs",r"关税|tariff"),
    ("powell",r"鲍威尔|powell"), ("fed",MACROS["FOMC"]), ("cpi",MACROS["CPI"]),
    ("nfp",MACROS["NFP"]), ("adp",MACROS["ADP"]), ("taiwan",r"台海|台湾海峡|taiwan strait"),
    ("oil",r"霍尔木兹|hormuz|(?<!台湾)海峡|原油|石油|油价|crude oil|brent|wti|opec"),
    ("iran",r"伊朗|以色列|iran|israel"), ("ukraine",r"俄乌|乌克兰|ukraine|russia"),
    ("war",r"战争|冲突|战事|\bwar\b|conflict"), ("energy",r"能源|opec|布伦特|wti|brent"),
]
CANDIDATES = ["SPY","XLK","QQQ","SMH","SOXX","VOO","IVV","SPYG","VTI","VGT","SCHG","DIA","XLC","XLV","XLE","SPYM"]
EVENT = re.compile(r"免职|复职|复任|罢免|撤职|辞职|解雇|离职|被炒|去世|遇刺|fired|reinstat|resign|ousted|dismissal|sacked",re.I)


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
    if "BABA" in stocks and (has("港股") or "9988.HK" in explicit):
        stocks[stocks.index("BABA")] = "9988.HK"
    stocks = list(dict.fromkeys(stocks+explicit))
    funds = sorted((k for k in FUNDS if token(query,k)),key=lambda k:query.upper().find(k))
    us = has(r"美股|美国|美方|美国股市|纳斯达克|纳指|道琼斯|标普|US stock|U\.S\.|s&p|nasdaq|equities|wall street|华尔街")
    is_fund = bool(funds) or has(r"etfs?|基金持仓|交易所交易基金")
    if has(r"标普\s*500\s*ETF|s&p\s*500 ETF") and not funds:
        funds = ["SPY"]
    if has(r"纳指\s*(?:100)?\s*ETF|纳斯达克\s*(?:100)?\s*ETF") and not funds:
        funds = ["QQQ"]
    domestic = has(r"我国|中国|国内|沪深|央行|A股|上证|深证") and not (us or stocks or funds)
    macros = [k for k,v in MACROS.items() if has(v)] if not domestic else []
    if not macros and (us or stocks or funds) and has(r"宏观(?:经济|环境|背景)|macroeconomic|macro environment"):
        macros = ["CPI","NFP","ADP","FOMC","DGS10"]
    topics = [k for k,v in TOPIC_RULES if has(v) and not (domestic and k in ("cpi","fed"))]
    if has(r"美国政策|美国政府|us policy|u\.s\. policy") and "politics" not in topics:
        topics.append("politics")
    if has(r"人工智能产业|AI产业|AI芯片|AI chip|AI industry"):
        topics.append("AI chips semiconductor data center demand")
    metals = has(r"有色|non[- ]?ferrous|base metals")
    commodities = english and has(r"\bgold\b|\bcopper\b|\bsilver\b|cotton|corn|soybean")
    general = metals and has(r"周报|weekly|week ending|行情|报告|库存|板块|供需")
    farm = has(r"棉花|郑棉|豆粕|玉米|cotton|corn|soybean meal")
    spot = has(SPOT)
    if not (source=="global" or stocks or funds or us or topics or macros or general or commodities or farm or spot or has("港股|美元兑人民币|usd/cny") or
            has(r"国际油价|美金指数|美元指数|贵州茅台|DXY|美联储") or (english and is_fund)):
        return None
    if domestic and not (general or topics or farm or spot or source=="global" or has("贵州茅台")):
        return None
    if not start:
        month = re.search(r"(20\d{2})[-年/.](\d{1,2})(?:月)?(?!\d|[-./]\d|月\d)",query)
        if month and not has(r"20\d{2}[-年/.]\d{1,2}[-月/.]\d{1,2}") and 1<=int(month[2])<=12:
            prefix = f"{month[1]}-{int(month[2]):02d}"
            start = prefix+"-01"
            end = f"{prefix}-{calendar.monthrange(int(month[1]),int(month[2]))[1]}"
        else:
            days = 0 if has(r"当日|当天|single day") else 14 if has(r"两周|二周|2\s*周|two weeks") else 7 if has(r"周报|一周|本周|上周|week|7\s*天") else 30
            count = re.search(r"(?:最近|过去|近|last|past)\s*(\d{1,3})\s*(天|日|days?|周|weeks?)",query,re.I)
            if count:
                days = int(count[1]) * (7 if count[2].lower().startswith(("周","week")) else 1)
            start = shift(end,-days)
    quotes = stocks + funds
    holdings = bool(is_fund and (stocks or has(r"持仓|持有|成分|权重|含有|包含|配置了|重仓|hold|exposure|weight|美股|美国股票|us stocks?")))
    if not funds and is_fund and us and not holdings:
        funds = ["SPY","QQQ"]
        quotes.extend(funds)
    if holdings and not funds:
        funds = CANDIDATES[:]
    # Keep explicit benchmarks even when a company or fund is already selected.
    ndx = has(r"(?:纳斯达克|纳指|nasdaq)[\s-]*100|\bNDX\b")
    if ndx and not has(r"100\s*ETF"):
        quotes.append("^NDX")
    if has(r"纳斯达克综合|纳综|nasdaq composite|IXIC") or (not ndx and has(r"纳斯达克|纳指|nasdaq") and not has(r"纳指\s*ETF|纳斯达克\s*ETF|nasdaq:")):
        quotes.append("^IXIC")
    for pattern, ticker in [(r"标普(?!\s*500\s*ETF)|s&p(?!\s*500\s*ETF)|\bSPX\b","^GSPC"),
                            (r"道琼斯|dow jones","^DJI"),(r"美元指数|dxy","DX-Y.NYB"),(r"美元兑人民币|usd/cny","CNY=X"),
                            (r"恒生指数|恒指|hang seng","^HSI"),(r"茅台|600519","600519.SS"),
                            (r"沪深300(?!\s*ETF)","000300.SS"),(r"沪深300\s*ETF|510300","510300"),(r"518880|黄金ETF","518880")]:
        if has(pattern):
            quotes.append(ticker)
    if spot:
        quotes.append("XAUUSD")
    if "oil" in topics or "energy" in topics:
        wti,brent=has("WTI|美油|西德克萨斯"),has("brent|布伦特")
        if wti or not brent:
            quotes.append("CL=F")
        if brent or not wti:
            quotes.append("BZ=F")
    unknown = not stocks and not funds and has("个股|某公司|公司股价|股票代码|港股") and not quotes
    if not quotes and not holdings and not unknown and (has("美股|美国股市|US stocks?|wall street|华尔街") or set(topics)&{"politics","trump","tariffs","biden","powell"}):
        if not macros or has("美股|股市|股价|stock|equities"):
            quotes.append("^GSPC")
    for pattern, cn, intl in [(r"铜|copper","CU0","HG=F"),(r"白银|沪银|silver","AG0","SI=F"),(r"黄金|沪金|\bgold\b","AU0","GC=F"),
                              (r"铝|alumini?um","AL0","AL0"),(r"棉花|cotton","CF0","CT=F"),(r"玉米|corn","C0","ZC=F"),(r"豆粕|soybean","M0","ZS=F")]:
        if has(pattern) and not (cn=="AU0" and (is_fund or spot)):
            if cn=="M0" and has("soybean meal|豆粕"):
                intl="ZM=F"
            quotes.append(intl if (english and not has(r"china|chinese|dalian|zhengzhou")) or has(r"国际|comex|cbot") else cn)
    if spot and has("沪金|上海黄金期货"):
        quotes.append("AU0")
    if spot and has("COMEX|纽约黄金期货"):
        quotes.append("GC=F")
    if has("郑棉") and "CF0" not in quotes:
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
    financials = has(r"财报|营收|营业收入|净利润|年报|季报|财务报表|revenue|net income|financial statements|10-[qk]")
    company_topics = {COMPANIES[k][1] if k in COMPANIES else k+" stock":k for k in stocks}
    if financials:
        earnings = {k+" earnings":k for k in stocks}
        company_topics = {**earnings, **company_topics} if has("新闻|报道|消息|事件|news|events") else earnings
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
    if has("免职|复职|reinstat|fired") and "NVDA" in stocks:
        topics.insert(0,"Jensen Huang NVIDIA CEO return reinstatement")
    farm_items = [k for k in FARM if k in quotes] if has(r"供给|供需|库存|仓单|饲料|需求|产量|消费|进口|出口|wasde|supply|demand|stocks|inventory") else []
    disclosures = financials or has(r"公告|披露文件|监管申报|\bsec\b|edgar|8-k|filings?")
    filings = [s for s in stocks if s in CIK] if (disclosures or EVENT.search(query) or
               (not holdings and has(r"重大新闻|个股研究|股票分析|公司新闻|基本面|company news|fundamentals"))) else []
    return dict(stocks=stocks,holdings=funds if holdings else [], quotes=list(dict.fromkeys(quotes))[:16],
                filings=filings,filing_explicit=disclosures,wants_financials=financials,
                wants_period=has(r"统计期|统计月|reference month|observation period"),
                wants_warehouse_change=has("仓单变化|库存周变化|仓单环比|周增减"),
                company_topics=company_topics,unresolved=unknown,agriculture=farm_items,
                wants_feed=has("饲料|feed demand"),wants_monthly=has("月度实测|当月实测|实际进口|实际库存|海关|开工率|订单"),
                comparison=has(r"比较|相比|相对|对比|跑赢|跑输|超额|vs\.?|compar|benchmark"),
                topics=list(dict.fromkeys(TOPICS.get(k,k) for k in topics))[:12],macros=macros,metals=general,
                en=language=="en" or english, start=start,end=min(end,date.today().isoformat()), requested_end=end,
                lookback=shift(start,-30), event=bool(EVENT.search(query)), offline=source=="demo",
                macro_explicit=has(MACROS["DGS10"]+"|宏观|macro"), news_explicit=has("新闻|报道|消息|事件|news|政策|政治|战争|海峡"))
