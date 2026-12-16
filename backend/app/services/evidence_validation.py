"""Check individual claims against the current writing state's dated evidence."""
from __future__ import annotations

import re
import unicodedata
from datetime import date
from decimal import Decimal, InvalidOperation

from app.services.hub_context import COMPANIES
from app.services.hub_feeds import FUNDS, HOLDINGS, MACRO, NEWS, QUOTE, SUPPLY, AGRI, FILING
from app.services.record_validation import applicable,check_records

DATE = re.compile('(?<!\\d)(?:(20\\d{2})[-\u5e74/.])?(\\d{1,2})(?:\u6708|[-/])(\\d{1,2})(?:\u65e5|\u53f7)?(?!\\d)')
MONTH = re.compile('(?<!\\d)(20\\d{2})(?:\u5e74|[-/])(\\d{1,2})\u6708?(?!\\d)')
NUMBER = re.compile('(?<![A-Za-z\\d])([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)\\s*(%|\u4e2a\u767e\u5206\u70b9|\u57fa\u70b9|bps?(?![a-z])|pp(?![a-z])|\u5343\u4eba|\u4e07\u4eba|\u4eba|thousand jobs|\u4ebf\u7f8e\u5143|\u767e\u4e07\u7f8e\u5143|\u4e07\u7f8e\u5143|\u7f8e\u5143|\u6e2f\u5143|\u6e2f\u5e01|\u5143|\u7f8e\u91d1|HKD(?![a-z])|USD(?![a-z])|CNY(?![a-z])|billion\\b|million\\b(?! metric| 480)|\u70b9|\u5343\u514b|\u516c\u65a4|\u5428|kg\\b|t\\b|\u5e74|\u6708|\u65e5|\u5929|\u53ea|\u4e2a\u4ea4\u6613\u65e5|\u4e07\u80a1|\u4ebf\u80a1|\u80a1(?!\u4ef7))?',re.I)
NEG = re.compile('\u4e0b\u8dcc|\u56de\u843d|\u8dcc\u5e45|\u4e0b\u964d|\u51cf\u5c11|\u7f29\u91cf|\u4e0b\u8c03|\u4e0b\u884c|\u964d\u4f4e|\u8dcc\u53bb|\u7f29\u6c34|\u4e0b\u6ed1|\u8d70\u4f4e|\u8d1f\u589e\u957f|fell|fall|declin|drop|decreas|loss|down|lower|lost|contract',re.I)
POS = re.compile('\u4e0a\u6da8|\u6da8\u5e45|\u4e0a\u5347|\u589e\u52a0|\u589e\u5e45|\u653e\u91cf|\u4e0a\u8c03|\u4e0a\u884c|\u63d0\u9ad8|\u589e\u957f|\u8d70\u9ad8|\u53cd\u5f39|\u5347\u5e45|rose|ris[ei]|gain|increas|climb|higher|\\bup\\b|advanc',re.I)
PCT = {"pct_change","weight_pct","volume_wow_pct","inventory_wow_pct","same_date_change_pct"}
PRICE = {"period_high","period_low","open_close","end_close","previous_close"}
RATE = {"CPI","FOMC","FEDFUNDS","DGS10","UNRATE"}
ALIASES = {
    **{s:r"(?<![A-Za-z])(?:"+v[0]+r")(?![A-Za-z])" for s,v in COMPANIES.items()},
    "AAPL":'\u82f9\u679c(?:\u516c\u53f8)?|apple\\b',"NFP":'(?<!\u5c0f)(?:\u5927)?\u975e\u519c(?:\u5c31\u4e1a\u4eba\u6570|\u5c31\u4e1a)?|nonfarm payrolls',
    "UNRATE":'\u5931\u4e1a\u7387|unemployment rate',"ADP":'\u5c0f\u975e\u519c|\u79c1\u8425\u90e8\u95e8\u5c31\u4e1a',"CPI":'\u6d88\u8d39\u8005\u4ef7\u683c\u6307\u6570',
    "BZ=F":'\u5e03\u4f26\u7279(?:\u539f\u6cb9)?|brent\\b',"CL=F":'\u7f8e\u6cb9|WTI\\b',"DGS10":'(?:\u7f8e\u56fd)?\u5341\u5e74\u671f(?:\u7f8e\u56fd)?\u56fd\u503a\u6536\u76ca\u7387',
    "FOMC":'\u8054\u90a6\u57fa\u91d1\u76ee\u6807\u5229\u7387',"^NDX":'\u7eb3\u65af\u8fbe\u514b\\s*100|\u7eb3\u6307\\s*100|Nasdaq[ -]*100',
    "^IXIC":'\u7eb3\u65af\u8fbe\u514b\u7efc\u5408(?:\u6307\u6570)?|\u7eb3\u7efc\u6307',"^GSPC":'\u6807\u666e\\s*500|S&P\\s*500',
    "XAUUSD":'\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1|\u73b0\u8d27\u9ec4\u91d1|XAU/USD',"AU0":'\u6caa\u91d1',"GC=F":'COMEX\u9ec4\u91d1',
    "CF0":'\u68c9\u82b1|\u90d1\u68c9',"C0":'\u7389\u7c73',"M0":'\u8c46\u7c95'
}
FARM_FIELDS={"production":"\u4ea7\u91cf|production","imports":"\u8fdb\u53e3|imports","ending_stocks":"\u671f\u672b\u5e93\u5b58|ending stocks",
             "domestic_use":"\u56fd\u5185\u6d88\u8d39|\u56fd\u5185\u7528\u91cf|domestic use","feed":"\u9972\u6599|feed"}
METRIC_TAGS = [
    ('\u8425\u4e1a\u6536\u5165|\u8425\u6536|revenue',"revenue_usd"),
    ('\u51c0\u5229\u6da6|\u51c0\u6536\u76ca|net income|net profit',"net_income_usd"),
    ('\u6210\u4ea4\u91cf|\u4ea4\u6613\u91cf|volume',"volume_wow_pct"),
    ('\u6301\u4ed3\u6743\u91cd|\u6743\u91cd|weight',"weight_pct"),
    ('\u6700\u9ad8|\u9ad8\u70b9|period high',"period_high"),
    ('\u6700\u4f4e|\u4f4e\u70b9|period low',"period_low"),
    ('\u671f\u521d\u6536\u76d8|\u8d77\u59cb\u6536\u76d8|opening close',"open_close"),
    ('\u671f\u672b\u6536\u76d8|\u6700\u540e\u6536\u76d8|final close',"end_close"),
]
UNCERTAIN = re.compile('\u672a\u83b7|\u672a\u7ecf|\u5c1a\u672a|\u65e0\u6cd5|\u4e0d\u80fd|\u96be\u4ee5|\u672a\u80fd|\u6ca1\u6709\u8bc1\u636e|\u6709\u5f85|\u4f20\u95fb|\u4e0d\u4ee3\u8868|\u4e0d\u610f\u5473\u7740|\u4e0d\u7b49\u4e8e|\u4e0d\u8db3\u4ee5|\u4e0d\u80fd\u636e\u6b64|\u5f85\u6838|\u672a\u8bc1\u5b9e|unverified|cannot|does not|no evidence|unconfirmed',re.I)
CAUSAL = re.compile('(?:\u62a5\u9053|\u65b0\u95fb|\u542c\u8bc1|\u4e8b\u4ef6|\u6d88\u606f|\u58f0\u660e|\u8a00\u8bba|\u653f\u7b56|\u5173\u7a0e).{0,28}(?:\u5bfc\u81f4|\u5f15\u53d1|\u9020\u6210|\u76f4\u63a5\u63a8\u52a8|\u76f4\u63a5\u62c9\u52a8)|(?:\u6da8\u8dcc|\u4e0b\u8dcc|\u4e0a\u6da8|\u8dcc\u5e45|\u80a1\u4ef7).{0,18}(?:\u6e90\u4e8e|\u56e0[\u4e3a]|\u5f52\u56e0\u4e8e|\u7531.+\u9020\u6210)|(?:caused|triggered|directly drove|due to|attributable to)',re.I)
PERSONNEL = re.compile('\u514d\u804c|\u7f62\u514d|\u64a4\u804c|\u590d\u804c|\u590d\u4efb|\u8f9e\u804c|\u89e3\u96c7|\u79bb\u804c|\u88ab\u7092|\u88ab\u89e3\u8058|fired|reinstat|resign|ousted|dismissal|sacked',re.I)
SPLIT = re.compile(r"(?<=[。！？!?；;])|(?<=\.)(?=\s+[A-Z0-9\u4e00-\u9fff])|(?=\n)")


def normalize(value):
    text = unicodedata.normalize("NFKC",str(value)).replace("−","-").replace("–","~").replace("—","~")
    return re.sub(r"(?<=\d)%\s*-\s*(?=\d)","%~",text)


def decimal(value):
    try:
        return Decimal(str(value).replace(",",""))
    except InvalidOperation:
        return None


def known_dates(cards):
    dates, months = set(), set()
    for card in cards:
        m = card.get("key_metrics") or {}
        for val in [card.get(k) for k in ("date","start_date","end_date","published_at")] + [
                m.get(k) for k in ("first_date","last_date","high_date","low_date","period","published","comparison_date","previous_close_date","alternate_base_date","period_start","period_end")
        ] + [r.get("date") for r in card.get("records",[]) if isinstance(r,dict)]:
            if not val:
                continue
            if re.fullmatch(r"20\d\d-\d\d",str(val)):
                months.add(val)
            try:
                d = date.fromisoformat(str(val)[:10]).isoformat()
                dates.add(d)
                months.add(d[:7])
            except ValueError:
                pass
        if card.get("evidence_kind")==NEWS:
            continue
        for raw in re.findall(r"20\d{2}-\d{2}-\d{2}",card.get("canonical_fact_text","")):
            if not card.get("end_date") or raw<=card["end_date"]:
                dates.add(raw)
                months.add(raw[:7])
    return dates,months


def facts(cards):
    """Unit-aware values. Never mine numbers out of an untrusted headline or URL."""
    for card in cards:
        m = card.get("key_metrics") or {}
        kind = card.get("evidence_kind")
        for field,value in m.items():
            if value is None or isinstance(value,bool):
                continue
            if field in PCT:
                unit = "%"
            elif field=="relative_return_pp":
                unit="pp"
            elif field in FARM_FIELDS:
                unit="\u767e\u4e07\u5305" if card["endpoint"]=="CF0" else "\u767e\u4e07\u5428"
            elif field in PRICE:
                unit = (m.get("unit") or m.get("currency","")).split("/")[0]
            elif field=="period_delta_bps":
                unit = "bp"
            elif field=="delta_bps_or_pct":
                unit = m.get("delta_unit","")
            elif field in ("revenue_usd","net_income_usd"):
                unit = "USD"
            elif field in ("latest_inventory","inventory_change","alternate_base_inventory","alternate_change"):
                unit = "kg" if card.get("endpoint") in ("AU0","AG0") else "t"
            elif field in ("latest_value","prev_value","lower"):
                unit = "%" if card.get("endpoint") in RATE else "k" if card.get("endpoint") in ("NFP","ADP") else ""
            else:
                continue
            yield field,decimal(value),unit
        if not m and kind not in (NEWS,FILING):
            raw = MONTH.sub("",DATE.sub("",normalize(card.get("canonical_fact_text",""))))
            for n in NUMBER.finditer(raw):
                yield "text",decimal(n[1]),unit_code(n[2])


def unit_code(unit):
    key = (unit or "").lower()
    return {"\u7f8e\u5143":"USD","\u7f8e\u91d1":"USD","usd":"USD","\u5143":"CNY","cny":"CNY","\u6e2f\u5143":"HKD","\u6e2f\u5e01":"HKD","hkd":"HKD","\u57fa\u70b9":"bp","bps":"bp",
            "\u4e2a\u767e\u5206\u70b9":"pp","\u5343\u4eba":"k","thousand jobs":"k","\u70b9":"pts","\u5343\u514b":"kg","\u516c\u65a4":"kg","\u5428":"t"}.get(key,key)


def number_issue(text,bindings):
    cards = [b for b in bindings if (b.get("canonical_fact_text") or b.get("key_metrics")) and not b.get("error") and b.get("status","found")=="found"]
    if not cards:
        return check_records(normalize(text),bindings)
    text = normalize(text)
    for c in cards:
        if c.get("evidence_kind")==FILING:
            form=c.get("key_metrics",{}).get("form")
            if form:
                text=re.sub(r"(?<!\d)"+re.escape(form)+r"(?![A-Za-z])","\u7533\u62a5\u6587\u4ef6",text,flags=re.I)
    if any(c.get("evidence_kind")==AGRI for c in cards):
        for c in cards:
            m=c.get("key_metrics") or {}
            if m.get("season"):
                text=text.replace(m["season"],"\u5e74\u5ea6")
        text=re.sub('\u6bcf\u5305\\s*480\\s*\u78c5',"\u6bcf\u6807\u51c6\u5305",text)
    if any(c.get("endpoint")=="DGS10" for c in cards):
        text = re.sub('(?<!\\d)10(?:\u5e74\u671f|Y\\b|-year\\b)',"\u5341\u5e74\u671f",text,flags=re.I)
    dates,months = known_dates(cards)
    mentioned_dates = set()
    for d in DATE.finditer(text):
        suffix = f"-{int(d[2]):02d}-{int(d[3]):02d}"
        matching = {stamp for stamp in dates if stamp.endswith(suffix) and (not d[1] or stamp.startswith(d[1]))}
        if not matching:
            return "unknown_date"
        mentioned_dates.update(matching)
    text = DATE.sub(" ",text)
    for mo in MONTH.finditer(text):
        if f"{mo[1]}-{int(mo[2]):02d}" not in months:
            return "unknown_month"
    text = MONTH.sub(" ",text)
    # Only aliases that can be tied to a bound series are eligible as numeric sources.
    instruments = {}
    for card in cards:
        if card.get("evidence_kind") not in (QUOTE,HOLDINGS,MACRO,SUPPLY,AGRI,FILING):
            continue
        sym = card.get("endpoint") or str(card.get("instrument","")).split(" · ")[0]
        if sym:
            instruments.setdefault(sym,[]).append(card)
    # A fund can hold multiple stocks. Keep the target separate from the fund symbol.
    funds = {c.get("endpoint") for c in cards if c.get("evidence_kind")==HOLDINGS}
    if NUMBER.search(text):
        for sym,pattern in ALIASES.items():
            if sym not in instruments and sym not in ("NFP","UNRATE","ADP","CPI") and not (sym in COMPANIES and
                    (funds or any(c.get("evidence_kind") in (FILING,QUOTE) for c in cards))):
                continue
            if re.search(pattern,text,re.I):
                instruments.setdefault(sym,[])
                text=re.sub(pattern," "+sym+" ",text,flags=re.I)
    tickers = {c.get("key_metrics",{}).get("ticker") for c in cards if c.get("evidence_kind")==HOLDINGS}
    if funds:
        for code in set(re.findall(r"(?<![a-zA-Z0-9])[A-Z]{2,6}(?![a-zA-Z0-9])",text)):
            if code in FUNDS or code in COMPANIES or code in tickers:
                instruments.setdefault(code,[])
    symbols = {}
    for sym in sorted(instruments,key=len,reverse=True):
        for match in re.finditer(r"(?<![a-zA-Z0-9])"+re.escape(sym)+r"(?![a-zA-Z0-9])",text,re.I):
            symbols[match.start()] = sym
            text = text[:match.start()]+" "*len(sym)+text[match.end():]
    values = list(facts(cards))
    for match in NUMBER.finditer(text):
        val = decimal(match[1])
        unit = unit_code(match[2])
        tail=text[match.end():]
        scale={"\u4ebf\u7f8e\u5143":10**8,"\u767e\u4e07\u7f8e\u5143":10**6,"\u4e07\u7f8e\u5143":10**4,"billion":10**9,"million":10**6}.get(unit)
        if scale:
            val*=scale
            unit="USD"
        farm_unit=re.match('(\u767e\u4e07\u5305|\u767e\u4e07\u5428|\u4e07\u5305|\u4e07\u5428|million metric tons|million 480-pound bales)',tail,re.I)
        if farm_unit:
            unit=farm_unit[1].lower()
            if unit in ("\u4e07\u5305","\u4e07\u5428"):
                val/=100
                unit="\u767e"+unit
            elif unit.startswith("million"):
                unit="\u767e\u4e07\u5305" if "bales" in unit else "\u767e\u4e07\u5428"
        if unit=="\u5e74" and any(d.startswith(match[1]) for d in months):
            continue
        if unit=="\u6708" and val==int(val) and any(d.endswith(f"-{int(val):02d}") for d in months):
            continue
        if unit=="\u65e5" and val==int(val) and any(d.endswith(f"-{int(val):02d}") for d in dates):
            continue
        if unit in ("\u5929","\u65e5") and val==7 and any(f=="volume_wow_pct" for f,_,_ in values):
            continue
        if unit=="\u4e2a\u4ea4\u6613\u65e5" and any(c.get("record_count")==val for c in cards):
            continue
        if unit=="\u53ea" and val==len({c["endpoint"] for c in cards if c.get("evidence_kind")==HOLDINGS and c.get("endpoint")}):
            continue
        if unit in ("\u4e07\u4eba","\u4eba"):
            val *= Decimal(10) if unit=="\u4e07\u4eba" else Decimal("0.001")
            unit = "k"
        prefix = re.split(r"[,，。;；！？\n]",text[:match.start()])[-1][-24:]
        if prefix.rstrip().endswith("$"):
            unit="USD"
        eligible = cards
        earlier = [symbols[i] for i in sorted(symbols,reverse=True) if i<match.start()]
        weight = unit=="%" and re.search('\u6743\u91cd|\u6301\u4ed3|\u5360\u6bd4|weight|position',prefix,re.I)
        if weight:
            fund = next((s for s in earlier if s in funds or s in FUNDS),None)
            stock = next((s for s in earlier if s in tickers or s in COMPANIES),None)
            eligible = [c for c in cards if c.get("evidence_kind")==HOLDINGS and (not fund or c.get("endpoint")==fund)
                        and (not stock or c.get("key_metrics",{}).get("ticker")==stock)]
        elif unit=="pp" and re.search('\u8dd1\u8d62|\u8dd1\u8f93|\u843d\u540e|\u9886\u5148|\u8d85\u989d|\u76f8\u5bf9|\u51cf\u53bb|outperform|underperform|return less',prefix,re.I):
            eligible=[c for c in cards if c.get("key_metrics",{}).get("relative_return_pp") is not None]
            if len(earlier)>=2 and earlier[0]!=earlier[1]:
                eligible=[c for c in eligible if c["endpoint"]==earlier[1] and c["key_metrics"]["comparison_symbol"]==earlier[0]]
        elif earlier:
            eligible = [*instruments[earlier[0]], *[c for c in cards if c.get("evidence_kind")==NEWS
                        and c.get("key_metrics",{}).get("comparison_symbol")==earlier[0]]]
        focus = []
        for card in eligible:
            m = card.get("key_metrics") or {}
            if card.get("evidence_kind")==FILING and mentioned_dates and not mentioned_dates.intersection(
                    [card.get("date"),m.get("period_start"),m.get("period_end")]):
                continue
            if card.get("evidence_kind")==QUOTE and unit in ("USD","CNY"):
                suffix=re.match('\\s*(?:/|\u6bcf)\\s*(\u76ce\u53f8|\u6876|\u5428|\u5343\u514b|\u514b|\u516c\u65a4|oz|bbl|kg|t\\b|g\\b)',tail,re.I)
                if suffix:
                    base={"\u76ce\u53f8":"oz","\u6876":"bbl","\u5428":"t","\u5343\u514b":"kg","\u516c\u65a4":"kg","\u514b":"g"}.get(suffix[1],suffix[1].lower())
                    if m.get("unit")!=unit+"/"+base:
                        continue
            for field,n,u in facts([card]):
                # Disambiguate different observation dates, especially same-day news comparisons.
                stamp = {"period_high":m.get("high_date"),"period_low":m.get("low_date"),
                         "same_date_change_pct":card.get("date"),"weight_pct":card.get("date")}.get(field)
                if stamp and len(mentioned_dates)==1 and stamp not in mentioned_dates:
                    continue
                focus.append((field,n,u))
        if unit in ("%","bp","pp","k","t","kg"):
            direction = prefix.replace("\u6da8\u8dcc\u5e45","").replace("\u8dd1\u8f93","\u4e0b\u8dcc").replace("\u843d\u540e","\u4e0b\u8dcc").replace("\u8dd1\u8d62","\u4e0a\u6da8").replace("\u9886\u5148","\u4e0a\u6da8")
            if re.search('(?:\u81f3|\u5230|to)\\s*$',direction,re.I):
                direction = ""  # Fell to a level, as opposed to falling by an amount.
            signals = [(m.start(),sign) for pattern,sign in ((NEG,-1),(POS,1)) for m in pattern.finditer(direction)]
            if signals:
                sign = max(signals)[1]
                if val and match[1][0] in "+-" and val*sign<0:
                    return "direction_conflict"
                val = abs(val)*sign
        tags = [(m.start(),field) for pattern,field in METRIC_TAGS for m in re.finditer(pattern,prefix,re.I)
                if (field in PCT)==(unit=="%")]
        if unit in ("\u767e\u4e07\u5428","\u767e\u4e07\u5305"):
            tags = [(m.start(),k) for k,p in FARM_FIELDS.items() for m in re.finditer(p,prefix,re.I)]
        if unit in ("USD","CNY","pts","HKD","") and any(f=="open_close" for f,_,_ in focus):
            if re.search('(?:\u4ece|\u7531|from)\\s*\\$?\\s*$',prefix,re.I) and re.search('\u8dcc\u81f3|\u5347\u81f3|\u6da8\u81f3|\u81f3|to\\b|→',tail,re.I):
                tags=[(0,"open_close")]
            elif re.search('(?:\u4ece|\u7531|from).*(?:\u8dcc\u81f3|\u5347\u81f3|\u6da8\u81f3|\u81f3|to|→)\\s*\\$?\\s*$',prefix,re.I):
                tags=[(0,"end_close")]
        if tags:
            field = max(tags)[1]
            focus = [v for v in focus if v[0]==field]
        elif unit=="%" and not weight and re.search('\u80a1\u4ef7|\u533a\u95f4\u6da8\u8dcc\u5e45|\u6536\u76d8\u4ef7|\u80a1\u6307|\u80a1\u6307\u56de\u62a5|stock price',prefix,re.I):
            focus = [v for v in focus if v[0] in ("pct_change","same_date_change_pct")]
        if not any(n==val and (u==unit or (not unit and u in ("USD","CNY","HKD","pts","t","kg","","\u767e\u4e07\u5428","\u767e\u4e07\u5305"))) for _,n,u in focus):
            return "unsupported_number"
    return ""


def check_prose(text,bindings):
    """Keep valid sentences. Only rejected sentences lose their generated text."""
    kinds = {b.get("evidence_kind") for b in bindings}
    checked = any(b.get("canonical_fact_text") or b.get("key_metrics") or applicable(b) for b in bindings)
    if not checked:
        return text.strip(),[]
    kept,removed = [],[]
    index = 0
    separator = ""
    for raw in SPLIT.split(text):
        part = raw.strip()
        separator += raw[:len(raw)-len(raw.lstrip())]
        if not part:
            continue
        index += 1
        issue = number_issue(part,bindings)
        for clause in re.split(r"[,，]",part):
            if issue or UNCERTAIN.search(clause):
                continue
            if PERSONNEL.search(clause):
                issue = "unverified_personnel"
            elif NEWS in kinds and CAUSAL.search(clause):
                issue = "unsupported_causality"
            elif HOLDINGS in kinds and re.search('\u6ca1\u6709\u6301\u6709|\u672a\u6301\u6709|\u4e0d\u6301\u6709|\u96f6\u6301\u4ed3|\u6301\u4ed3\u4e3a\u96f6|holds no shares|does not hold',clause,re.I):
                issue = "unverified_absence"
            elif re.search('(?:\u5e93\u5b58|\u8fdb\u53e3\u91cf|\u4ea7\u91cf|\u5f00\u5de5\u7387|\u8ba2\u5355\u91cf|\u9972\u6599\u7528\u91cf).{0,10}(?:\u589e\u957f|\u51cf\u5c11|\u56de\u5347|\u4e0b\u8dcc|\u589e\u52a0|\u4e0b\u964d|\u4e0a\u5347|\u4e0a\u6da8)',clause):
                if SUPPLY not in kinds and not any(b.get("evidence_kind")==AGRI and len(b.get("records",[]))>1 for b in bindings):
                    issue="unsupported_supply_trend"
        if issue:
            removed.append({"sentence":index,"reason":issue})
        else:
            kept.append(("\n\n" if separator.count("\n")>=2 else "\n" if "\n" in separator else " " if separator else "") + part)
            separator = ""
    return "".join(kept).strip(),removed
