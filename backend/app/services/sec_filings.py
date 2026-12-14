"""Public SEC filing index. Match XBRL facts by accession, statement period and unit."""
from datetime import date, datetime
import json
import re
import threading
import time
from zoneinfo import ZoneInfo

# Keep the issuer list explicit and verify the ticker in every submissions response.
CIK = {
    "NVDA":1045810,"AAPL":320193,"MSFT":789019,"TSLA":1318605,"AMZN":1018724,
    "META":1326801,"GOOGL":1652044,"GOOG":1652044,"ORCL":1341439,"AMD":2488,
    "INTC":50863,"IBM":51143,"MU":723125,"PLTR":1321655,"NFLX":1065280,
    "AVGO":1730168,"COIN":1679788,"DIS":1744489,"JPM":19617,"BRK-B":1067983,
}
TAGS = {"revenue_usd":("RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"),
        "net_income_usd":("NetIncomeLoss",)}
_LOCK = threading.Lock()
_next = 0.


def _read(path, deadline, get):
    global _next
    with _LOCK:
        if _next>deadline:
            raise TimeoutError
        time.sleep(max(0,_next-time.monotonic()))
        _next=time.monotonic()+.25
    return json.loads(get("https://data.sec.gov/"+path,deadline=deadline,max_bytes=12_000_000,
                          headers={"User-Agent":"AutoLogic Studio/1.0 (local research report reader)"}))


def attach_financials(rows, data):
    facts=data.get("facts",{}).get("us-gaap",{})
    for row in rows:
        if row["form"] not in ("10-Q","10-K"):
            continue
        min_days,max_days=(75,105) if row["form"]=="10-Q" else (345,380)
        for field,tags in TAGS.items():
            for tag in tags:
                matches=set()
                for item in facts.get(tag,{}).get("units",{}).get("USD",[]):
                    if (item.get("accn")!=row["accession"] or item.get("filed")!=row["date"]
                        or item.get("end")!=row["period_end"] or item.get("form")!=row["form"]
                        or not item.get("start") or not isinstance(item.get("val"),(float,int))):
                        continue
                    length=(date.fromisoformat(item["end"])-date.fromisoformat(item["start"])).days+1
                    if min_days<=length<=max_days:
                        matches.add((item["start"],item["val"]))
                if len(matches)==1:
                    start,amount=matches.pop()
                    if start==row.setdefault("period_start",start):
                        row[field]=amount
                        row[field+"_tag"]=tag
                    break


def filings(symbol,start,end,deadline,get):
    cik=CIK[symbol]
    path=f"CIK{cik:010d}.json"
    sub=_read("submissions/"+path,deadline,get)
    if int(sub["cik"])!=cik or symbol not in sub["tickers"]:
        return []
    recent=sub["filings"]["recent"]
    rows=[]
    for i,form in enumerate(recent["form"]):
        stamp=recent["filingDate"][i]
        if form not in ("10-Q","10-K","8-K") or not start<=stamp<=end:
            continue
        acc=recent["accessionNumber"][i]
        doc=recent["primaryDocument"][i]
        if not re.fullmatch(r"\d{10}-\d{2}-\d{6}",acc) or not re.fullmatch(r"[\w.-]+\.html?",doc,re.I):
            continue
        accepted=datetime.fromisoformat(recent["acceptanceDateTime"][i].replace("Z","+00:00"))
        if accepted.astimezone(ZoneInfo("America/New_York")).date().isoformat()>end:
            continue
        rows.append(dict(date=stamp,form=form,period_end=recent["reportDate"][i],accession=acc,
                         items=recent["items"][i],accepted_utc=accepted.isoformat(),ticker=symbol,
                         url=f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-','')}/{doc}"))
    if any(r["form"] in ("10-Q","10-K") for r in rows):
        # A missing XBRL response still leaves a verifiable filing and its direct link.
        try:
            body=_read("api/xbrl/companyfacts/"+path,deadline-.35,get)
            if int(body["cik"])==cik:
                attach_financials(rows,body)
        except (OSError,ValueError,KeyError,TypeError):
            pass
    return rows


def describe(row,en):
    form=row["form"]
    metrics={k:row[k] for k in ("form","period_start","period_end","items","accession",*TAGS) if row.get(k) is not None}
    prefix=f'{row["date"]} · {row["ticker"]} · SEC {form}'
    if form=="8-K":
        if "5.02" in row["items"].split(","):
            return metrics,prefix+(" · Director/officer or compensation disclosure. Verify the persons and actions in the filing." if en
                                    else " · 涉及董事、高管或薪酬安排，具体人员和事项须核对原文。")
        if "2.02" in row["items"].split(","):
            return metrics,prefix+(" · Results of operations and financial condition" if en else " · 经营业绩与财务状况披露")
        return metrics,prefix+(" · Current report" if en else " · 临时公告")
    scope=("Fiscal quarter" if en else "单季") if form=="10-Q" else ("Fiscal year" if en else "财年")
    parts=[prefix,scope+" "+(row["period_start"]+" → " if row.get("period_start") else "")+row["period_end"]]
    for key,zh,english in [("revenue_usd","营收","Revenue"),("net_income_usd","净利润","Net income")]:
        if key in row:
            amount=row[key]/(1e9 if en else 1e8)
            val=f"{amount:.9f}".rstrip("0").rstrip(".")
            parts.append(f"{english} USD {val} billion" if en else f"{zh} {val} 亿美元")
    return metrics," · ".join(parts)
