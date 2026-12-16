"""Calculate figures before writing. Only validated, date-bounded rows enter DuckDB."""
from app.services.hub_feeds import QUOTE, SUPPLY, HOLDINGS, MACRO, NEWS, AGRI, FILING, shift

LABELS = {
    "UNRATE":("\u7f8e\u56fd\u5931\u4e1a\u7387","US unemployment rate"),
    "^NDX":("\u7eb3\u65af\u8fbe\u514b100\u6307\u6570","Nasdaq 100"),"^IXIC":("\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570","Nasdaq Composite"),
    "^GSPC":("\u6807\u666e500\u6307\u6570","S&P 500"),"^DJI":("\u9053\u743c\u65af\u5de5\u4e1a\u6307\u6570","Dow Jones Industrial Average"),
    "XAUUSD":("\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1","Spot gold"),"0700.HK":("\u817e\u8baf\u63a7\u80a1","Tencent"),
    "CF0":("\u90d1\u68c9\u4e3b\u529b","ZCE cotton"),"C0":("\u7389\u7c73\u4e3b\u529b","DCE corn"),"M0":("\u8c46\u7c95\u4e3b\u529b","DCE soybean meal"),
    "CPI": ("\u7f8e\u56fd CPI \u540c\u6bd4", "US CPI YoY"), "ADP": ("ADP \u79c1\u8425\u90e8\u95e8\u5c31\u4e1a\u589e\u91cf", "ADP private payroll change"),
    "NFP": ("\u7f8e\u56fd\u975e\u519c\u5c31\u4e1a\u589e\u91cf", "US nonfarm payroll change"), "FOMC": ("\u8054\u90a6\u57fa\u91d1\u76ee\u6807\u533a\u95f4", "Fed funds target range"),
    "DGS10": ("\u7f8e\u56fd\u5341\u5e74\u671f\u56fd\u503a\u6536\u76ca\u7387", "US 10Y Treasury yield"), "FEDFUNDS": ("\u6709\u6548\u8054\u90a6\u57fa\u91d1\u5229\u7387\u6708\u5747\u503c","Effective Federal Funds Rate"),
    "CU0": ("\u6caa\u94dc\u4e3b\u529b","SHFE copper"), "AL0": ("\u6caa\u94dd\u4e3b\u529b","SHFE aluminium"), "AG0": ("\u6caa\u94f6\u4e3b\u529b","SHFE silver"),
    "AU0": ("\u6caa\u91d1\u4e3b\u529b","SHFE gold"), "CL=F": ("WTI \u539f\u6cb9\u671f\u8d27","WTI crude futures"),
    "BZ=F": ("\u5e03\u4f26\u7279\u539f\u6cb9\u671f\u8d27","Brent futures"), "GC=F": ("\u9ec4\u91d1\u671f\u8d27","Gold futures"),
    "HG=F": ("\u94dc\u671f\u8d27","Copper futures"), "SI=F": ("\u767d\u94f6\u671f\u8d27","Silver futures"), "801050":("\u7533\u4e07\u6709\u8272\u6307\u6570","SW nonferrous index"),
}


def calculate(db, kind, sym, rows, previous, en=False):
    last = rows[-1]
    d = last["date"]
    name = LABELS.get(sym,(sym,sym))[int(en)]
    if name != sym:
        name += f" ({sym})"
    if kind == NEWS:
        return {}, f'{d} · {last["publisher"]} | {last["title"]}'
    if kind == FILING:
        from app.services.sec_filings import describe
        return describe(last,en)
    if kind == AGRI:
        commodity = {"CF0":("\u68c9\u82b1","cotton"),"C0":("\u7389\u7c73","corn"),"M0":("\u8c46\u7c95","soybean meal")}[sym][int(en)]
        unit = last["unit"] if en else "\u767e\u4e07\u5305（\u6bcf\u5305480\u78c5）" if sym=="CF0" else "\u767e\u4e07\u5428"
        fields = {"production":("\u4ea7\u91cf","production"),"imports":("\u8fdb\u53e3","imports"),"ending_stocks":("\u671f\u672b\u5e93\u5b58","ending stocks"),
                  "domestic_use":("\u56fd\u5185\u6d88\u8d39","domestic use"),"feed":("\u5176\u4e2d\u9972\u6599\u7528\u91cf","of which feed")}
        metrics = {k:last[k] for k in fields if k in last}
        detail = ", ".join(f"{fields[k][int(en)]} {v:g}" for k,v in metrics.items())
        intro = f"China {commodity} marketing year forecast" if en else f"\u4e2d\u56fd{commodity}\u5e02\u573a\u5e74\u5ea6\u9884\u6d4b，\u975e\u5f53\u6708\u5b9e\u6d4b"
        return dict(metrics,unit=unit,season=last["season"],forecast=True,table=last["table"]), (
            f'{d} · USDA WASDE {last["issue"]} · {last["season"]} {intro} · {unit} · {detail}')
    if kind == HOLDINGS:
        value = db.execute("SELECT round(?::DOUBLE, 4)",[last["weight_pct"]]).fetchone()[0]
        return {"weight_pct":value,"ticker":last["ticker"]}, (
            f'{d} · {sym} held {last["ticker"]} at {value:.4f}%.' if en else
            f'{d} \u7684\u6301\u4ed3\u5feb\u7167\u663e\u793a，{sym} \u6301\u6709 {last["ticker"]}，\u6743\u91cd\u4e3a {value:.4f}%。')
    if kind == QUOTE:
        series = [dict(d=i["date"],c=i["close"],h=i.get("high"),l=i.get("low"),v=i.get("volume")) for i in previous+rows]
        sql = """
          WITH daily AS (SELECT unnest(?::STRUCT(d VARCHAR,c DOUBLE,h DOUBLE,l DOUBLE,v DOUBLE)[], recursive := true)),
          span AS (SELECT * FROM daily WHERE d>=?),
          vol AS (SELECT sum(v) FILTER (WHERE d>?) AS a, sum(v) FILTER (WHERE d<=? AND d>?) AS b FROM daily)
          SELECT round(first(c ORDER BY d),4) open_close, round(last(c ORDER BY d),4) end_close,
            CASE WHEN count(*)>1 THEN round((last(c ORDER BY d)/nullif(first(c ORDER BY d),0)-1)*100,2) END pct_change,
            round(max(h),4) period_high, arg_max(d,h) high_date, round(min(l),4) period_low, arg_min(d,l) low_date,
            (SELECT round((a/nullif(b,0)-1)*100,2) FROM vol) volume_wow_pct FROM span
        """
        cursor = db.execute(sql,[series,rows[0]["date"],shift(d,-7),shift(d,-7),shift(d,-14)])
        m = dict(zip([c[0] for c in cursor.description],cursor.fetchone()))
        m.update(currency=last.get("currency",""),first_date=rows[0]["date"],last_date=d)
        if sym.startswith("^") or sym in ("000300.SS","DX-Y.NYB","801050"):
            m["currency"] = "pts"
        unit = {"CU0":"CNY/t","AL0":"CNY/t","AG0":"CNY/kg","AU0":"CNY/g","CL=F":"USD/bbl","BZ=F":"USD/bbl",
                "HG=F":"USD/lb","SI=F":"USD/oz","GC=F":"USD/oz","XAUUSD":"USD/oz","801050":"pts","DX-Y.NYB":"pts",
                "ZM=F":"USD/short ton","ZC=F":"US cents/bu","ZS=F":"US cents/bu","CT=F":"US cents/lb",
                "CF0":"CNY/t","C0":"CNY/t","M0":"CNY/t","CY0":"CNY/t","Y0":"CNY/t","SR0":"CNY/t","LH0":"CNY/t"}.get(sym,m["currency"])
        m["unit"] = unit
        if m["pct_change"] is None:
            if previous and previous[-1]["date"]>=shift(d,-7) and previous[-1].get("close"):
                prev = previous[-1]
                daily = round((last["close"]/prev["close"]-1)*100,2)
                m.update(previous_close=prev["close"],previous_close_date=prev["date"],same_date_change_pct=daily)
                return m,f'{name} · {d} '+("close" if en else "\u6536\u76d8")+f' {m["end_close"]} {unit} '+(
                    "vs previous close" if en else "\u8f83\u524d\u4e00\u4ea4\u6613\u65e5\u6536\u76d8")+f' ({prev["date"]}) {daily:+.2f}%'
            return m, f'{name} · {d} ' + ("close" if en else "\u6536\u76d8") + f' {m["end_close"]} {unit}'
        move = f'{m["pct_change"]:+.2f}%'
        return m, (f'{name} · {rows[0]["date"]} → {d} ' + ("closing prices" if en else "\u6536\u76d8\u4ef7") +
                   f' {m["open_close"]} → {m["end_close"]} {unit} ({move})')
    key = "inventory" if kind==SUPPLY else "value"
    all_rows = previous+rows
    if kind==SUPPLY:
        past = {i["date"]:i[key] for i in all_rows}
        series = [past.get(shift(d,-7*n)) for n in range(3,-1,-1)]
        prev = series[-2]
        trend = "insufficient"
        if None not in series:
            trend = ("rising" if all(a<b for a,b in zip(series,series[1:])) else
                     "falling" if all(a>b for a,b in zip(series,series[1:])) else "mixed")
        val, diff, pct = db.execute("SELECT a,a-b,round((a/nullif(b,0)-1)*100,2) FROM (SELECT ?::DOUBLE a,?::DOUBLE b)",
                                    [last[key],prev]).fetchone()
        m = dict(latest_inventory=val,inventory_change=diff,inventory_wow_pct=pct,trend_4w=trend)
        unit = "kg" if sym in ("AU0","AG0") else "t"
        text = f"{d} · {name} " + ("SHFE warrants" if en else "\u4e0a\u671f\u6240\u4ed3\u5355") + f" {val:.0f} {unit}"
        if diff is not None:
            text += (" · WoW " if en else "，\u8f83\u4e0a\u5468 ") + f"{diff:+g} {unit}" + (f" ({pct:+.2f}%)" if pct is not None else "")
        else:
            prior=next((r for r in reversed(all_rows) if shift(d,-9)<=r["date"]<shift(d,-7)),None)
            if prior:
                delta=val-prior[key]
                m.update(alternate_base_date=prior["date"],alternate_base_inventory=prior[key],
                         alternate_change=delta,alternate_source_url=prior.get("url"))
                text+=f" · {prior['date']} → {d} {delta:+g} {unit}"+(" (not a seven-day change)" if en else "（\u975e\u6807\u51c6\u5468\u73af\u6bd4）")
        return m,text
    prev = all_rows[-2] if len(all_rows)>1 else None
    is_rate = sym in ("FOMC","DGS10","FEDFUNDS")
    val, delta = db.execute("SELECT a,round((a-b)*?,4) FROM (SELECT ?::DOUBLE a,?::DOUBLE b)",
                            [100 if is_rate else 1,last[key],prev[key] if prev else None]).fetchone()
    unit = (" thousand jobs" if en else " \u5343\u4eba") if sym in ("NFP","ADP") else "%"
    text = f'{last.get("release_date",d)} · {name} '
    if last.get("period"):
        text += f'({last["period"]}) '
    if "lower" in last:
        text += f'{last["lower"]:g}%–'
    text += f"{val:g}{unit}"
    if last.get("release_date"):
        text += (f" (vintage {d}, may include revisions)" if en else f"（{d} \u6240\u89c1\u7248\u672c，\u53ef\u80fd\u542b\u4fee\u8ba2）")
    m = dict(latest_value=val,prev_value=prev[key] if prev else None,delta_bps_or_pct=delta,
             delta_unit="bp" if is_rate else "pp" if sym in ("CPI","UNRATE") else "k",period=last.get("period"),published=last.get("release_date",d))
    if last.get("period_source_url"):
        m["period_source_url"]=last["period_source_url"]
        text+= " (calendar used for month only)" if en else "（\u53d1\u5e03\u65e5\u5386\u4ec5\u6838\u5bf9\u7edf\u8ba1\u6708\u4efd）"
    if last.get("vintage"):
        m.update(vintage=last["vintage"],published=None)
        text+= " (latest available vintage, not a release date)" if en else "（\u67e5\u8be2\u65e5\u53ef\u89c1\u7248\u672c，\u975e\u53d1\u5e03\u65e5\u671f）"
    elif sym in ("ADP","NFP","UNRATE") and not last.get("period"):
        text+= " (reference month not supplied)" if en else "（\u6240\u5217\u4e3a\u516c\u5e03\u65e5，\u6765\u6e90\u672a\u6ce8\u660e\u7edf\u8ba1\u6708\u4efd）"
    if prev:
        text += f' · {prev["date"]} → {d} {delta:+g} {m["delta_unit"]}'
    if "lower" in last:
        m["lower"] = last["lower"]
    return m,text
