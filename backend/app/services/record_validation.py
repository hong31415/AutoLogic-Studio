"""Numeric checks for record-only weather, domestic macro and trading feeds."""
import re
from decimal import Decimal, InvalidOperation


def value(x):
    try:
        n=Decimal(str(x).replace(",",""))
        return n if n.is_finite() else None
    except InvalidOperation:
        return None


def applicable(binding):
    return bool(binding.get("records") and binding.get("provider") in
                ("Open-Meteo ERA5","AkShare","Tushare") and not binding.get("canonical_fact_text"))


def check_records(text,bindings):
    cards = [b for b in bindings if applicable(b) and b.get("status","found")=="found" and not b.get("error")]
    if not cards:
        return ""
    names=[b["instrument"] for b in cards if b.get("instrument") and b["instrument"] in text]
    if names:
        cards = [b for b in cards if b.get("instrument") in names]
    rows = [r for b in cards for r in b["records"] if isinstance(r,dict)]
    if not rows:
        return "missing_records"
    period = re.search(r"(20\d\d)[年/-](\d{1,2})(?:月|[-/])",text)
    if period and any("month" in r for r in rows):
        rows = [r for r in rows if r.get("month")==f"{period[1]}-{int(period[2]):02d}"]
        if not rows:
            return "unknown_month"
    for name in names:
        text=text.replace(name," ")
    text = re.sub(r"20\d\d[-年/]\d{1,2}(?:[-月/]\d{1,2}[日号]?|月)?|20\d\d年|\d{1,2}月(?:\d{1,2}日)?"," ",text)
    values = {value(v) for row in rows for v in row.values() if not isinstance(v,bool)}-{None}
    closes=[value(r.get("close",r.get("收盘"))) for r in rows]
    if closes and closes[-1] is not None:
        anchors=closes[:1]+closes[-2:-1]
        for card in cards:
            for base in card.get("context_records",[])[-1:]:
                record=base.get("record",base)
                anchors.append(value(record.get("close",record.get("收盘"))))
        for n in anchors:
            if n:
                values.add(round((closes[-1]/n-1)*100,2))
    for m in re.finditer(r"(?<![A-Za-z0-9])([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|°C|°c|摄氏度|毫米|厘米|天|日|月|个交易日|个月)?",text):
        n=value(m[1])
        if m[2] in ("天","日","月","个交易日","个月"):
            continue
        prefix=re.split("[,，。]",text[:m.start()])[-1]
        allowed=values
        if m[2] in ("°C","°c","摄氏度","毫米","厘米"):
            suffix="temperature_c" if m[2] in ("°C","°c","摄氏度") else "_mm" if m[2]=="毫米" else "_cm"
            allowed={value(v) for row in rows for k,v in row.items() if k.endswith(suffix)}
            if "平均" in prefix:
                allowed={value(r.get("mean_temperature_c")) for r in rows}
        elif m[2]=="%":
            if n>=0 and re.search("下跌|跌幅|下降|回落|减少",prefix):
                n=-n
        elif re.search("期末收盘|最后收盘",prefix) and closes:
            allowed={closes[-1]}
        if n not in allowed:
            return "unsupported_number"
    return ""
