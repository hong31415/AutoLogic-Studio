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
    period = re.search('(20\\d\\d)[\u5e74/-](\\d{1,2})(?:\u6708|[-/])',text)
    if period and any("month" in r for r in rows):
        rows = [r for r in rows if r.get("month")==f"{period[1]}-{int(period[2]):02d}"]
        if not rows:
            return "unknown_month"
    for name in names:
        text=text.replace(name," ")
    text = re.sub('20\\d\\d[-\u5e74/]\\d{1,2}(?:[-\u6708/]\\d{1,2}[\u65e5\u53f7]?|\u6708)?|20\\d\\d\u5e74|\\d{1,2}\u6708(?:\\d{1,2}\u65e5)?'," ",text)
    values = {value(v) for row in rows for v in row.values() if not isinstance(v,bool)}-{None}
    closes=[value(r.get("close",r.get("\u6536\u76d8"))) for r in rows]
    if closes and closes[-1] is not None:
        anchors=closes[:1]+closes[-2:-1]
        for card in cards:
            for base in card.get("context_records",[])[-1:]:
                record=base.get("record",base)
                anchors.append(value(record.get("close",record.get("\u6536\u76d8"))))
        for n in anchors:
            if n:
                values.add(round((closes[-1]/n-1)*100,2))
    for m in re.finditer('(?<![A-Za-z0-9])([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)\\s*(%|°C|°c|\u6444\u6c0f\u5ea6|\u6beb\u7c73|\u5398\u7c73|\u5929|\u65e5|\u6708|\u4e2a\u4ea4\u6613\u65e5|\u4e2a\u6708)?',text):
        n=value(m[1])
        if m[2] in ("\u5929","\u65e5","\u6708","\u4e2a\u4ea4\u6613\u65e5","\u4e2a\u6708"):
            continue
        prefix=re.split("[,，。]",text[:m.start()])[-1]
        allowed=values
        if m[2] in ("°C","°c","\u6444\u6c0f\u5ea6","\u6beb\u7c73","\u5398\u7c73"):
            suffix="temperature_c" if m[2] in ("°C","°c","\u6444\u6c0f\u5ea6") else "_mm" if m[2]=="\u6beb\u7c73" else "_cm"
            allowed={value(v) for row in rows for k,v in row.items() if k.endswith(suffix)}
            if "\u5e73\u5747" in prefix:
                allowed={value(r.get("mean_temperature_c")) for r in rows}
        elif m[2]=="%":
            if n>=0 and re.search("\u4e0b\u8dcc|\u8dcc\u5e45|\u4e0b\u964d|\u56de\u843d|\u51cf\u5c11",prefix):
                n=-n
        elif re.search("\u671f\u672b\u6536\u76d8|\u6700\u540e\u6536\u76d8",prefix) and closes:
            allowed={closes[-1]}
        if n not in allowed:
            return "unsupported_number"
    return ""
