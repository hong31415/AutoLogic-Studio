"""Check individual claims against the current writing state's dated evidence."""
from __future__ import annotations

import re
import unicodedata
from datetime import date
from decimal import Decimal, InvalidOperation

from app.services.hub_context import COMPANIES
from app.services.hub_feeds import FUNDS, HOLDINGS, MACRO, NEWS, QUOTE, SUPPLY, AGRI, FILING
from app.services.record_validation import applicable,check_records

DATE = re.compile(r"(?<!\d)(?:(20\d{2})[-年/.])?(\d{1,2})(?:月|[-/])(\d{1,2})(?:日|号)?(?!\d)")
MONTH = re.compile(r"(?<!\d)(20\d{2})(?:年|[-/])(\d{1,2})月?(?!\d)")
NUMBER = re.compile(r"(?<![A-Za-z\d])([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|个百分点|基点|bps?(?![a-z])|pp(?![a-z])|千人|万人|人|thousand jobs|亿美元|百万美元|万美元|美元|港元|港币|元|美金|HKD(?![a-z])|USD(?![a-z])|CNY(?![a-z])|billion\b|million\b(?! metric| 480)|点|千克|公斤|吨|kg\b|t\b|年|月|日|天|只|个交易日|万股|亿股|股(?!价))?",re.I)
NEG = re.compile(r"下跌|回落|跌幅|下降|减少|缩量|下调|下行|降低|跌去|缩水|下滑|走低|负增长|fell|fall|declin|drop|decreas|loss|down|lower|lost|contract",re.I)
POS = re.compile(r"上涨|涨幅|上升|增加|增幅|放量|上调|上行|提高|增长|走高|反弹|升幅|rose|ris[ei]|gain|increas|climb|higher|\bup\b|advanc",re.I)
PCT = {"pct_change","weight_pct","volume_wow_pct","inventory_wow_pct","same_date_change_pct"}
PRICE = {"period_high","period_low","open_close","end_close","previous_close"}
RATE = {"CPI","FOMC","FEDFUNDS","DGS10","UNRATE"}
ALIASES = {
    **{s:r"(?<![A-Za-z])(?:"+v[0]+r")(?![A-Za-z])" for s,v in COMPANIES.items()},
    "AAPL":r"苹果(?:公司)?|apple\b","NFP":r"(?<!小)(?:大)?非农(?:就业人数|就业)?|nonfarm payrolls",
    "UNRATE":r"失业率|unemployment rate","ADP":r"小非农|私营部门就业","CPI":r"消费者价格指数",
    "BZ=F":r"布伦特(?:原油)?|brent\b","CL=F":r"美油|WTI\b","DGS10":r"(?:美国)?十年期(?:美国)?国债收益率",
    "FOMC":r"联邦基金目标利率","^NDX":r"纳斯达克\s*100|纳指\s*100|Nasdaq[ -]*100",
    "^IXIC":r"纳斯达克综合(?:指数)?|纳综指","^GSPC":r"标普\s*500|S&P\s*500",
    "XAUUSD":r"伦敦现货黄金|现货黄金|XAU/USD","AU0":r"沪金","GC=F":r"COMEX黄金",
    "CF0":r"棉花|郑棉","C0":r"玉米","M0":r"豆粕"
}
FARM_FIELDS={"production":"产量|production","imports":"进口|imports","ending_stocks":"期末库存|ending stocks",
             "domestic_use":"国内消费|国内用量|domestic use","feed":"饲料|feed"}
METRIC_TAGS = [
    (r"营业收入|营收|revenue","revenue_usd"),
    (r"净利润|净收益|net income|net profit","net_income_usd"),
    (r"成交量|交易量|volume","volume_wow_pct"),
    (r"持仓权重|权重|weight","weight_pct"),
    (r"最高|高点|period high","period_high"),
    (r"最低|低点|period low","period_low"),
    (r"期初收盘|起始收盘|opening close","open_close"),
    (r"期末收盘|最后收盘|final close","end_close"),
]
UNCERTAIN = re.compile(r"未获|未经|尚未|无法|不能|难以|未能|没有证据|有待|传闻|不代表|不意味着|不等于|不足以|不能据此|待核|未证实|unverified|cannot|does not|no evidence|unconfirmed",re.I)
CAUSAL = re.compile(r"(?:报道|新闻|听证|事件|消息|声明|言论|政策|关税).{0,28}(?:导致|引发|造成|直接推动|直接拉动)|(?:涨跌|下跌|上涨|跌幅|股价).{0,18}(?:源于|因[为]|归因于|由.+造成)|(?:caused|triggered|directly drove|due to|attributable to)",re.I)
PERSONNEL = re.compile(r"免职|罢免|撤职|复职|复任|辞职|解雇|离职|被炒|被解聘|fired|reinstat|resign|ousted|dismissal|sacked",re.I)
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
                unit="百万包" if card["endpoint"]=="CF0" else "百万吨"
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
    return {"美元":"USD","美金":"USD","usd":"USD","元":"CNY","cny":"CNY","港元":"HKD","港币":"HKD","hkd":"HKD","基点":"bp","bps":"bp",
            "个百分点":"pp","千人":"k","thousand jobs":"k","点":"pts","千克":"kg","公斤":"kg","吨":"t"}.get(key,key)


def number_issue(text,bindings):
    cards = [b for b in bindings if (b.get("canonical_fact_text") or b.get("key_metrics")) and not b.get("error") and b.get("status","found")=="found"]
    if not cards:
        return check_records(normalize(text),bindings)
    text = normalize(text)
    for c in cards:
        if c.get("evidence_kind")==FILING:
            form=c.get("key_metrics",{}).get("form")
            if form:
                text=re.sub(r"(?<!\d)"+re.escape(form)+r"(?![A-Za-z])","申报文件",text,flags=re.I)
    if any(c.get("evidence_kind")==AGRI for c in cards):
        for c in cards:
            m=c.get("key_metrics") or {}
            if m.get("season"):
                text=text.replace(m["season"],"年度")
        text=re.sub(r"每包\s*480\s*磅","每标准包",text)
    if any(c.get("endpoint")=="DGS10" for c in cards):
        text = re.sub(r"(?<!\d)10(?:年期|Y\b|-year\b)","十年期",text,flags=re.I)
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
        scale={"亿美元":10**8,"百万美元":10**6,"万美元":10**4,"billion":10**9,"million":10**6}.get(unit)
        if scale:
            val*=scale
            unit="USD"
        farm_unit=re.match(r"(百万包|百万吨|万包|万吨|million metric tons|million 480-pound bales)",tail,re.I)
        if farm_unit:
            unit=farm_unit[1].lower()
            if unit in ("万包","万吨"):
                val/=100
                unit="百"+unit
            elif unit.startswith("million"):
                unit="百万包" if "bales" in unit else "百万吨"
        if unit=="年" and any(d.startswith(match[1]) for d in months):
            continue
        if unit=="月" and val==int(val) and any(d.endswith(f"-{int(val):02d}") for d in months):
            continue
        if unit=="日" and val==int(val) and any(d.endswith(f"-{int(val):02d}") for d in dates):
            continue
        if unit in ("天","日") and val==7 and any(f=="volume_wow_pct" for f,_,_ in values):
            continue
        if unit=="个交易日" and any(c.get("record_count")==val for c in cards):
            continue
        if unit=="只" and val==len({c["endpoint"] for c in cards if c.get("evidence_kind")==HOLDINGS and c.get("endpoint")}):
            continue
        if unit in ("万人","人"):
            val *= Decimal(10) if unit=="万人" else Decimal("0.001")
            unit = "k"
        prefix = re.split(r"[,，。;；！？\n]",text[:match.start()])[-1][-24:]
        if prefix.rstrip().endswith("$"):
            unit="USD"
        eligible = cards
        earlier = [symbols[i] for i in sorted(symbols,reverse=True) if i<match.start()]
        weight = unit=="%" and re.search(r"权重|持仓|占比|weight|position",prefix,re.I)
        if weight:
            fund = next((s for s in earlier if s in funds or s in FUNDS),None)
            stock = next((s for s in earlier if s in tickers or s in COMPANIES),None)
            eligible = [c for c in cards if c.get("evidence_kind")==HOLDINGS and (not fund or c.get("endpoint")==fund)
                        and (not stock or c.get("key_metrics",{}).get("ticker")==stock)]
        elif unit=="pp" and re.search(r"跑赢|跑输|落后|领先|超额|相对|减去|outperform|underperform|return less",prefix,re.I):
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
                suffix=re.match(r"\s*(?:/|每)\s*(盎司|桶|吨|千克|克|公斤|oz|bbl|kg|t\b|g\b)",tail,re.I)
                if suffix:
                    base={"盎司":"oz","桶":"bbl","吨":"t","千克":"kg","公斤":"kg","克":"g"}.get(suffix[1],suffix[1].lower())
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
            direction = prefix.replace("涨跌幅","").replace("跑输","下跌").replace("落后","下跌").replace("跑赢","上涨").replace("领先","上涨")
            if re.search(r"(?:至|到|to)\s*$",direction,re.I):
                direction = ""  # Fell to a level, as opposed to falling by an amount.
            signals = [(m.start(),sign) for pattern,sign in ((NEG,-1),(POS,1)) for m in pattern.finditer(direction)]
            if signals:
                sign = max(signals)[1]
                if val and match[1][0] in "+-" and val*sign<0:
                    return "direction_conflict"
                val = abs(val)*sign
        tags = [(m.start(),field) for pattern,field in METRIC_TAGS for m in re.finditer(pattern,prefix,re.I)
                if (field in PCT)==(unit=="%")]
        if unit in ("百万吨","百万包"):
            tags = [(m.start(),k) for k,p in FARM_FIELDS.items() for m in re.finditer(p,prefix,re.I)]
        if unit in ("USD","CNY","pts","HKD","") and any(f=="open_close" for f,_,_ in focus):
            if re.search(r"(?:从|由|from)\s*\$?\s*$",prefix,re.I) and re.search(r"跌至|升至|涨至|至|to\b|→",tail,re.I):
                tags=[(0,"open_close")]
            elif re.search(r"(?:从|由|from).*(?:跌至|升至|涨至|至|to|→)\s*\$?\s*$",prefix,re.I):
                tags=[(0,"end_close")]
        if tags:
            field = max(tags)[1]
            focus = [v for v in focus if v[0]==field]
        elif unit=="%" and not weight and re.search(r"股价|区间涨跌幅|收盘价|股指|股指回报|stock price",prefix,re.I):
            focus = [v for v in focus if v[0] in ("pct_change","same_date_change_pct")]
        if not any(n==val and (u==unit or (not unit and u in ("USD","CNY","HKD","pts","t","kg","","百万吨","百万包"))) for _,n,u in focus):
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
            elif HOLDINGS in kinds and re.search(r"没有持有|未持有|不持有|零持仓|持仓为零|holds no shares|does not hold",clause,re.I):
                issue = "unverified_absence"
            elif re.search(r"(?:库存|进口量|产量|开工率|订单量|饲料用量).{0,10}(?:增长|减少|回升|下跌|增加|下降|上升|上涨)",clause):
                if SUPPLY not in kinds and not any(b.get("evidence_kind")==AGRI and len(b.get("records",[]))>1 for b in bindings):
                    issue="unsupported_supply_trend"
        if issue:
            removed.append({"sentence":index,"reason":issue})
        else:
            kept.append(("\n\n" if separator.count("\n")>=2 else "\n" if "\n" in separator else " " if separator else "") + part)
            separator = ""
    return "".join(kept).strip(),removed
