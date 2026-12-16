"""Bounded I/O, point-in-time filtering, ranking and source attribution."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date
import os
import re
import sqlite3
import time
from urllib.parse import quote

from app.services import hub_store as store
from app.services.hub_feeds import (
    QUOTE, MACRO, NEWS, HOLDINGS, SUPPLY, AGRI, FILING, CONTRACTS, METALS, SSGA, TOPICS, CPI_URL, NFP_URL,
    day, shift, number, https, registry, adp_period,
)
from app.services.hub_metrics import calculate

POOL = ThreadPoolExecutor(max_workers=20, thread_name_prefix="feed")
TIMEOUT = 2.75


def window(rows, kind, start, end):
    result = {}
    for row in rows:
        try:
            stamp = day(row["date"])
            if not start <= stamp <= end or any(day(row[k])>end for k in ("published","release_date") if row.get(k)):
                continue
            if kind==NEWS and (not row.get("title") or not https(row["url"])):
                continue
            field = {QUOTE:"close", MACRO:"value", SUPPLY:"inventory", HOLDINGS:"weight_pct"}.get(kind)
            if field and number(row.get(field)) is None:
                continue
            # Keep separate publishers, timestamps and source links even for identical headlines.
            key = (stamp, row.get("ticker") or row.get("product") or "", row.get("accession") or "")
            if kind == NEWS:
                key = (stamp, store.encode(row))
            result[key] = dict(row,date=stamp)
        except (KeyError,TypeError,ValueError,OverflowError):
            continue
    return sorted(result.values(),key=lambda r:r["date"])


def web_link(provider,sym):
    if provider in ("ak_quote","sina"):
        if sym=="801050":
            return "https://www.swsresearch.com/"
        if sym in CONTRACTS:
            return "https://finance.sina.com.cn/futures/quotes/"+sym+".shtml"
        return "https://fund.eastmoney.com/"+sym+".html"
    if provider=="us_macro":
        return CPI_URL if sym=="CPI" else NFP_URL
    return "https://finance.yahoo.com/quote/"+quote(sym,safe="")+"/history/"


def rank_news(subject, rows, releases=()):
    terms = set(re.findall(r"[a-z]{2,}",subject.lower()))-{"the","and","stock","stocks","prices","corporation","group","holdings","us","of","global"}
    def relevance(row):
        headline=row["title"]
        if row.get("publisher"):
            headline=headline.removesuffix(" - "+row["publisher"])
        tokens = set(re.findall(r"[a-z]{2,}",headline.lower()))
        if subject.endswith(" earnings"):
            ticker=subject.split()[0].lower()
            name={"aapl":"apple","nvda":"nvidia","msft":"microsoft","googl":"alphabet","tsla":"tesla",
                  "orcl":"oracle","intc":"intel","amzn":"amazon","nflx":"netflix","avgo":"broadcom"}.get(ticker,ticker)
            if not tokens & {ticker,name} or not tokens & {"earnings","revenue","quarterly","profit","results","guidance","sales","eps"}:
                return 0
            return 2+len(tokens & {"revenue","results","profit","sales","guidance","eps","quarterly"})
        if subject in (TOPICS["nfp"],TOPICS["adp"],TOPICS["cpi"]):
            if tokens & {"canadian","canada","germany","chinese","australian","eurozone","japan","india"}:
                return 0
            if subject==TOPICS["adp"] and ("adp" not in tokens or not tokens & {"hiring","jobs","payroll","payrolls","employment","workers","labor"}):
                return 0
            if subject==TOPICS["cpi"] and "cpi" not in tokens and (not tokens & {"inflation","consumer"} or tokens & {"ppi","wholesale","producer"}):
                return 0
            if subject==TOPICS["nfp"] and not tokens & {"jobs","payrolls","nonfarm","employment"}:
                return 0
            if releases and not any(shift(d,-2)<=row["date"]<=shift(d,3) for d in releases):
                return 0
        if subject==TOPICS["metals"] and not tokens & {"metals","aluminium","aluminum","copper","gold","silver","zinc"}:
            return 0
        matches=len(tokens & terms)
        if not matches:
            return 0
        return matches+int(bool(tokens & {"earnings","revenue","profit","results","guidance","sales","shares","quarterly","tariffs","sanctions"}))
    return sorted((r for r in rows if relevance(r)>0),key=lambda r:(relevance(r),r["date"]),reverse=True)


class Retrieval:
    def __init__(self,ctx,db,seed,sql,disabled=()):
        self.ctx, self.db, self.seed, self.sql = ctx, db, seed, sql
        self.disabled = set(disabled)
        self.memory = {}
        self.log = defaultdict(lambda:{"calls":0,"found":0,"errors":[]})
        self.offline = ctx["offline"] or os.getenv("SUBDFA_EVIDENCE_OFFLINE","").lower() in ("1","true","yes")
        self.start, self.end = ctx["start"],ctx["end"]

    def requests(self, kind):
        c = self.ctx
        if kind==QUOTE:
            for ticker in c["quotes"]:
                if ticker=="XAUUSD":
                    yield "sina_spot",ticker
                elif ticker in CONTRACTS:
                    yield "ak_quote",ticker
                    yield "sina",ticker
                elif ticker.isdigit():
                    yield "ak_quote",ticker
                    if ticker!="801050":
                        yield "yahoo",ticker+(".SZ" if ticker.startswith("1") else ".SS")
                else:
                    yield "yahoo",ticker
        if kind==HOLDINGS:
            for ticker in c["holdings"]:
                yield "holdings",ticker
        if kind==AGRI and c.get("agriculture"):
            yield "usda","CN"
        if kind==FILING:
            for ticker in c["filings"]:
                yield "sec",ticker
        if kind==SUPPLY:
            for ticker in c["quotes"]:
                if ticker in METALS:
                    yield "shfe",ticker
        if kind==MACRO:
            for ticker in c["macros"]:
                providers = {"DGS10":["treasury","fred"],"CPI":["us_macro"],"ADP":["adp"],"FOMC":["fomc"],
                             "FEDFUNDS":["fred"],"NFP":["jin10","us_macro"],"UNRATE":["jin10","bls","fred"]}
                for provider in providers[ticker]:
                    yield provider,ticker
        if kind==NEWS:
            for topic in c["topics"]:
                yield "news",topic
                if not topic.endswith(" Congress hearing"):
                    yield "tavily",topic

    def prior_headlines(self, subject, deadline):
        """Query a separate window so the RSS result limit cannot displace current news."""
        lower, upper = shift(self.start,-7), shift(self.start,-1)
        adapter = registry.items["news"]
        log = self.log[adapter.label]
        log["calls"] += 1
        for conn, seed in ((self.db, False), (self.seed, True)):
            if not conn or (not seed and self.ctx["offline"]):
                continue
            try:
                rows = window(store.get(conn,"news",subject,lower,upper,seed), NEWS,lower,upper)
            except (ValueError,sqlite3.Error):
                continue
            if rows and (not seed or self.offline):
                return rows
        if self.offline or time.monotonic() >= deadline:
            return []
        try:
            rows = window(adapter.fetch(subject,lower,upper,deadline), NEWS,lower,upper)
        except Exception as exc:
            log["errors"].append(subject+" · prior · "+type(exc).__name__)
            return []
        if rows and self.db:
            try:
                store.put(self.db,"news",subject,lower,upper,rows)
                self.db.commit()
            except sqlite3.Error:
                self.db.rollback()
        return rows

    def pull(self,kind):
        if self.start>self.end:
            return []
        lower = self.start if kind in (NEWS,HOLDINGS,AGRI,FILING) else shift(self.start,-100 if kind==MACRO else -30)
        jobs = {}
        ready = {}
        budget = TIMEOUT
        if kind==AGRI:
            budget = 22  # Matching the two dated WASDE files requires two downloads.
        elif kind==FILING:
            budget = 14
        elif kind==SUPPLY:
            budget = 6
        elif kind==QUOTE:
            if "XAUUSD" in self.ctx["quotes"]:
                budget = 12
            elif any(t in CONTRACTS for t in self.ctx["quotes"]):
                budget = 9  # Domestic continuous contracts are supplied as full-history files.
        deadline = time.monotonic()+budget
        historical = self.end < date.today().isoformat()
        calendar_job=None
        if (kind==MACRO and "NFP" in self.ctx["macros"] and self.ctx["wants_period"]
                and not self.offline and "us_macro" not in self.disabled and registry.enabled("us_macro")):
            calendar_job=POOL.submit(registry.items["us_macro"].fetch,"NFP_PERIOD",lower,self.end,deadline)
        for provider, subject in self.requests(kind):
            if provider in self.disabled or not registry.enabled(provider):
                continue
            adapter = registry.items[provider]
            key = provider,subject
            stats = self.log[adapter.label]
            stats["calls"] += 1
            def read(conn,seed=False):
                try:
                    values = store.get(conn,provider,subject,lower,self.end,seed) if conn else []
                except (sqlite3.Error,ValueError):
                    values = []
                return window(values,kind,lower,self.end)
            cached = read(self.db)
            seed = read(self.seed,True)
            if kind==SUPPLY and self.ctx["wants_warehouse_change"] and not self.offline:
                # A holiday may leave a hole exactly one week earlier. Fetch the prior
                # session separately and label it by date, never as a seven-day change.
                ref = cached or seed
                if ref and ref[-1]["date"]>=self.start:
                    base=shift(ref[-1]["date"],-7)
                    if not any(shift(base,-2)<=r["date"]<=base for r in ref):
                        for stamp in (base,shift(base,-1),shift(base,-2)):
                            jobs[POOL.submit(adapter.fetch,subject,lower,stamp,deadline)] = key
                        ready[key]=ref,"cache" if cached else "seed"
                        continue
            if cached and not self.ctx["offline"]:
                ready[key] = cached,"cache"
                continue
            ready[key] = seed,"seed"
            usable = seed and seed[-1]["date"]>=self.start
            complete = kind!=QUOTE or (seed and seed[0]["date"]<=shift(self.start,5) and seed[-1]["date"]>=shift(self.end,-5))
            if kind in (NEWS,FILING) and provider!="tavily":
                # A handful of sample headlines or filings cannot establish full coverage.
                complete=False
            if self.offline or (historical and usable and complete):
                continue
            if historical and provider=="holdings" and self.end<shift(date.today().isoformat(),-10):
                continue  # these pages only publish current holdings
            if (provider=="us_macro" and subject=="NFP" or provider=="bls") and historical:
                continue
            if provider=="sina" and ready.get(("ak_quote",subject),([],))[0] and historical:
                continue
            dates = [self.end]
            if provider=="usda":
                # Obtain the latest available release, falling back to earlier in-window bulletins.
                prior = shift(self.end[:7]+"-01",-1)
                if prior>=self.start:
                    dates.append(prior)
            elif provider=="shfe":
                weekday = date.fromisoformat(self.end).weekday()
                business = shift(self.end,-max(0,weekday-4))
                dates = [shift(business,-7*i) for i in range(4)]
                if self.ctx["wants_warehouse_change"]:
                    dates += [shift(business,-i) for i in (1,2,8,9)]
            elif provider in ("treasury","adp"):
                dates += [str(y)+"-12-31" for y in range(int(self.end[:4])-1,max(int(lower[:4])-1,int(self.end[:4])-5),-1)]
            for until in dates:
                jobs[POOL.submit(adapter.fetch,subject,lower,until,deadline)] = key
        if jobs:
            _,pending = wait(jobs,timeout=max(0,deadline-time.monotonic()))
            live = defaultdict(list)
            for job,key in jobs.items():
                log = self.log[registry.items[key[0]].label]
                if job in pending:
                    job.cancel()
                    log["errors"].append(key[1]+" · timeout")
                    continue
                try:
                    live[key].extend(window(job.result(),kind,lower,self.end))
                except Exception as exc:
                    log["errors"].append(key[1]+" · "+type(exc).__name__)
            for key,rows in live.items():
                rows=window(rows,kind,lower,self.end)
                if not rows or rows[-1]["date"]<lower:
                    continue
                seed = ready[key][0]
                # Complete the dated FOMC archive when the live RSS only contains the most recent meeting.
                if key[0]=="fomc" and seed:
                    rows = window(seed+rows,kind,lower,self.end)
                if key[0]=="shfe" and seed:
                    rows = window(seed+rows,kind,lower,self.end)
                if max(r["date"] for r in rows)<self.start:
                    continue
                ready[key] = rows,"mixed" if seed and key[0] in ("shfe","fomc") else "live"
                if self.db:
                    try:
                        store.put(self.db,*key,lower,self.end,rows)
                        self.db.commit()
                    except sqlite3.Error:
                        self.db.rollback()
        releases = {}
        if calendar_job is not None:
            audit = self.log["Eastmoney US · calendar"]
            audit["calls"]+=1
            try:
                for r in calendar_job.result(timeout=max(0,deadline-time.monotonic())):
                    releases.setdefault(r["date"],set()).add(r["period"])
            except Exception as exc:
                audit["errors"].append(type(exc).__name__)
        cards = []
        primary = {}
        alternatives = []
        prior_deadline = time.monotonic()+TIMEOUT
        for (provider,subject),(rows,origin) in ready.items():
            if provider=="adp":
                rows=[adp_period(r) for r in rows]
            if provider=="jin10" and subject=="NFP" and releases:
                for row in rows:
                    periods=releases.get(row["date"],set())
                    if len(periods)==1 and not row.get("period"):
                        row.update(period=next(iter(periods)),period_source_url=NFP_URL)
                        audit["found"]+=1
                        if origin!="live":
                            origin="mixed"
            focus = [r for r in rows if r["date"]>=self.start]
            if not focus:
                continue
            baseline = [dict(r,weight=.25) for r in rows if r["date"]<self.start]
            if kind==FILING:
                financials = [r for r in focus if r.get("form") in ("10-Q","10-K")]
                events = [r for r in focus if r.get("form")=="8-K"]
                for row in reversed(sorted(financials+events,key=lambda r:r["date"])):
                    cards.append(self.card(kind,provider,subject,[row],[],origin))
            elif kind==AGRI:
                for product in self.ctx["agriculture"]:
                    product_rows = [row for row in sorted(focus,key=lambda r:r["date"]) if row.get("product")==product]
                    if product_rows:
                        cards.append(self.card(kind,provider,product,product_rows,[],origin))
            elif kind==NEWS:
                # Every dated source returned by the topic search goes to the writer.
                # Keyword scores used to exclude earlier events and synonyms completely.
                prior = []
                if provider=="news" and subject in self.ctx.get("company_topics",{}):
                    prior = [dict(r,weight=.25) for r in self.prior_headlines(subject,prior_deadline)]
                for i,row in enumerate(focus):
                    # The context belongs to the search topic, not to each headline.
                    cards.append(self.card(kind,provider,subject,[row],prior if i==0 else [],origin))
            elif kind==HOLDINGS:
                targets = self.ctx["stocks"]
                hits = [r for r in focus if r["weight_pct"]>0 and
                        (r.get("ticker") in targets if targets else re.fullmatch("[A-Z]{1,5}",str(r.get("ticker") or "")))]
                for row in sorted(hits,key=lambda r:r["weight_pct"],reverse=True):
                    cards.append(self.card(kind,provider,subject,[row],[],origin))
            else:
                symbol = subject.split(".")[0] if re.match(r"^\d{6}\.",subject) else subject
                card = self.card(kind,provider,subject,focus,baseline,origin)
                # Preserve independent observations for cross-checking, but keep one
                # preferred series per instrument for the DFA and paired returns.
                if symbol not in primary:
                    primary[symbol] = card
                elif (primary[symbol]["connector_id"]=="jin10" and
                      primary[symbol]["end_date"] < card["end_date"]):
                    alternatives.append(primary[symbol])
                    primary[symbol] = card
                else:
                    alternatives.append(card)
        cards.extend(primary.values())
        cards.extend(dict(c,secondary_source=True) for c in alternatives)
        if kind==HOLDINGS:
            cards.sort(key=lambda x:x["key_metrics"]["weight_pct"],reverse=True)
        return cards

    def card(self,kind,provider,subject,rows,baseline,origin):
        last = rows[-1]
        metrics,text = calculate(self.sql,kind,subject,rows,baseline,self.ctx["en"])
        link = last.get("url") or web_link(provider,subject)
        label = registry.items[provider].label
        self.log[label]["found"] += 1
        instrument = subject
        if kind==HOLDINGS:
            label = "State Street" if subject in SSGA else "Stock Analysis"
            instrument += " · "+str(last["ticker"])
        if kind==NEWS:
            instrument = last["publisher"]
        if kind==MACRO and subject=="DGS10":
            prior = [r for r in baseline if r["date"]>=shift(self.start,-5)]
            first = prior[-1] if prior else rows[0]
            if first["date"] < last["date"]:
                metrics["period_delta_bps"] = self.sql.execute("SELECT round((?::DOUBLE-?::DOUBLE)*100,2)",
                                                              [last["value"],first["value"]]).fetchone()[0]
                metrics["comparison_date"] = first["date"]
        return {"provider":label,"connector_id":provider,"endpoint":subject,"instrument":instrument,
                "evidence_kind":kind,"evidence_type":kind,"status":"found","origin":origin,
                "quality_status":"Evidence Bound" if origin in ("live","mixed") else "Cached Snapshot",
                "source_url":link,"date":last["date"],"published_at":last.get("published") or last.get("release_date") or last["date"],
                "start_date":rows[0]["date"],"end_date":last["date"],"key_metrics":metrics,
                "records":rows,"context_records":baseline,"record_count":len(rows),
                "canonical_fact_text":text,"raw_text":text}

    def align_news(self,news):
        # Same-date close-to-close change, not a return attributed to a headline.
        quotes = self.memory.get(QUOTE,[])
        if not quotes or not news:
            return
        for card in news:
            subject = card["endpoint"]
            target = self.ctx.get("company_topics",{}).get(subject)
            if not target and "NVIDIA" in subject:
                target="NVDA"
            title = card["records"][-1].get("title","")
            if not target and re.search(r"\b(?:WTI|Brent)\b",title,re.I):
                target = "BZ=F" if re.search(r"\bBrent\b",title,re.I) else "CL=F"
            if not target and len(quotes)==1:
                target=quotes[0]["endpoint"]
            prices = next((p for p in quotes if p["endpoint"]==target),None)
            if not prices:
                continue
            prior = [r for r in prices["context_records"]+prices["records"] if r["date"]<=card["date"]]
            if len(prior)<2 or prior[-1]["date"]!=card["date"] or prior[-2]["date"]<shift(card["date"],-5):
                continue
            delta = self.sql.execute("SELECT round((?::DOUBLE/nullif(?::DOUBLE,0)-1)*100,2)",
                                     [prior[-1]["close"],prior[-2]["close"]]).fetchone()[0]
            if delta is None:
                continue
            sym = prices["instrument"]
            card["key_metrics"].update(same_date_change_pct=delta,comparison_symbol=sym,previous_close_date=prior[-2]["date"])
            card["price_source_url"] = prices["source_url"]
            note = "same-date close vs prior session" if self.ctx["en"] else "\u540c\u65e5\u6536\u76d8\u8f83\u4e0a\u4e00\u4ea4\u6613\u65e5"
            card["raw_text"] = card["canonical_fact_text"] = card["canonical_fact_text"]+f" · {sym} {note} {delta:+.2f}%"

    def get(self,kind):
        if kind not in self.memory:
            if kind==NEWS and self.ctx["quotes"] and QUOTE not in self.memory:
                self.get(QUOTE)
            self.memory[kind] = self.pull(kind)
            if kind==QUOTE and self.ctx.get("comparison"):
                self.compare_prices([c for c in self.memory[kind] if not c.get("secondary_source")])
            if kind==NEWS:
                self.align_news(self.memory[kind])
        return self.memory[kind]

    def compare_prices(self,prices):
        """Compare percentage changes only over shared endpoints; never compare price levels."""
        if len(prices)!=2:
            return
        first,second=prices
        a,b=first["key_metrics"],second["key_metrics"]
        if (a["first_date"],a["last_date"])!=(b["first_date"],b["last_date"]):
            return
        if a.get("pct_change") is None or b.get("pct_change") is None:
            return
        spread=round(a["pct_change"]-b["pct_change"],2)
        a.update(relative_return_pp=spread,comparison_symbol=second["endpoint"])
        caption = "return less" if self.ctx["en"] else "\u533a\u95f4\u6da8\u8dcc\u5e45\u51cf\u53bb"
        unit = "pp" if self.ctx["en"] else "\u4e2a\u767e\u5206\u70b9"
        first["raw_text"]=first["canonical_fact_text"]=(
            first["canonical_fact_text"]+f' · {first["endpoint"]} {caption} {second["endpoint"]} = {spread:+.2f} {unit}')
