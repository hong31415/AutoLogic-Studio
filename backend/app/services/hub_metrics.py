"""Calculate figures before writing. Only validated, date-bounded rows enter DuckDB."""
from app.services.hub_feeds import QUOTE, SUPPLY, HOLDINGS, MACRO, NEWS, AGRI, FILING, shift

LABELS = {
    "UNRATE":("美国失业率","US unemployment rate"),
    "^NDX":("纳斯达克100指数","Nasdaq 100"),"^IXIC":("纳斯达克综合指数","Nasdaq Composite"),
    "^GSPC":("标普500指数","S&P 500"),"^DJI":("道琼斯工业指数","Dow Jones Industrial Average"),
    "XAUUSD":("伦敦现货黄金","Spot gold"),"0700.HK":("腾讯控股","Tencent"),
    "CF0":("郑棉主力","ZCE cotton"),"C0":("玉米主力","DCE corn"),"M0":("豆粕主力","DCE soybean meal"),
    "CPI": ("美国 CPI 同比", "US CPI YoY"), "ADP": ("ADP 私营部门就业增量", "ADP private payroll change"),
    "NFP": ("美国非农就业增量", "US nonfarm payroll change"), "FOMC": ("联邦基金目标区间", "Fed funds target range"),
    "DGS10": ("美国十年期国债收益率", "US 10Y Treasury yield"), "FEDFUNDS": ("有效联邦基金利率月均值","Effective Federal Funds Rate"),
    "CU0": ("沪铜主力","SHFE copper"), "AL0": ("沪铝主力","SHFE aluminium"), "AG0": ("沪银主力","SHFE silver"),
    "AU0": ("沪金主力","SHFE gold"), "CL=F": ("WTI 原油期货","WTI crude futures"),
    "BZ=F": ("布伦特原油期货","Brent futures"), "GC=F": ("黄金期货","Gold futures"),
    "HG=F": ("铜期货","Copper futures"), "SI=F": ("白银期货","Silver futures"), "801050":("申万有色指数","SW nonferrous index"),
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
        commodity = {"CF0":("棉花","cotton"),"C0":("玉米","corn"),"M0":("豆粕","soybean meal")}[sym][int(en)]
        unit = last["unit"] if en else "百万包（每包480磅）" if sym=="CF0" else "百万吨"
        fields = {"production":("产量","production"),"imports":("进口","imports"),"ending_stocks":("期末库存","ending stocks"),
                  "domestic_use":("国内消费","domestic use"),"feed":("其中饲料用量","of which feed")}
        metrics = {k:last[k] for k in fields if k in last}
        detail = ", ".join(f"{fields[k][int(en)]} {v:g}" for k,v in metrics.items())
        intro = f"China {commodity} marketing year forecast" if en else f"中国{commodity}市场年度预测，非当月实测"
        return dict(metrics,unit=unit,season=last["season"],forecast=True,table=last["table"]), (
            f'{d} · USDA WASDE {last["issue"]} · {last["season"]} {intro} · {unit} · {detail}')
    if kind == HOLDINGS:
        value = db.execute("SELECT round(?::DOUBLE, 4)",[last["weight_pct"]]).fetchone()[0]
        return {"weight_pct":value,"ticker":last["ticker"]}, (
            f'{d} · {sym} held {last["ticker"]} at {value:.4f}%.' if en else
            f'{d} 的持仓快照显示，{sym} 持有 {last["ticker"]}，权重为 {value:.4f}%。')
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
                return m,f'{name} · {d} '+("close" if en else "收盘")+f' {m["end_close"]} {unit} '+(
                    "vs previous close" if en else "较前一交易日收盘")+f' ({prev["date"]}) {daily:+.2f}%'
            return m, f'{name} · {d} ' + ("close" if en else "收盘") + f' {m["end_close"]} {unit}'
        move = f'{m["pct_change"]:+.2f}%'
        return m, (f'{name} · {rows[0]["date"]} → {d} ' + ("closing prices" if en else "收盘价") +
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
        text = f"{d} · {name} " + ("SHFE warrants" if en else "上期所仓单") + f" {val:.0f} {unit}"
        if diff is not None:
            text += (" · WoW " if en else "，较上周 ") + f"{diff:+g} {unit}" + (f" ({pct:+.2f}%)" if pct is not None else "")
        else:
            prior=next((r for r in reversed(all_rows) if shift(d,-9)<=r["date"]<shift(d,-7)),None)
            if prior:
                delta=val-prior[key]
                m.update(alternate_base_date=prior["date"],alternate_base_inventory=prior[key],
                         alternate_change=delta,alternate_source_url=prior.get("url"))
                text+=f" · {prior['date']} → {d} {delta:+g} {unit}"+(" (not a seven-day change)" if en else "（非标准周环比）")
        return m,text
    prev = all_rows[-2] if len(all_rows)>1 else None
    is_rate = sym in ("FOMC","DGS10","FEDFUNDS")
    val, delta = db.execute("SELECT a,round((a-b)*?,4) FROM (SELECT ?::DOUBLE a,?::DOUBLE b)",
                            [100 if is_rate else 1,last[key],prev[key] if prev else None]).fetchone()
    unit = (" thousand jobs" if en else " 千人") if sym in ("NFP","ADP") else "%"
    text = f'{last.get("release_date",d)} · {name} '
    if last.get("period"):
        text += f'({last["period"]}) '
    if "lower" in last:
        text += f'{last["lower"]:g}%–'
    text += f"{val:g}{unit}"
    if last.get("release_date"):
        text += (f" (vintage {d}, may include revisions)" if en else f"（{d} 所见版本，可能含修订）")
    m = dict(latest_value=val,prev_value=prev[key] if prev else None,delta_bps_or_pct=delta,
             delta_unit="bp" if is_rate else "pp" if sym in ("CPI","UNRATE") else "k",period=last.get("period"),published=last.get("release_date",d))
    if last.get("period_source_url"):
        m["period_source_url"]=last["period_source_url"]
        text+= " (calendar used for month only)" if en else "（发布日历仅核对统计月份）"
    if last.get("vintage"):
        m.update(vintage=last["vintage"],published=None)
        text+= " (latest available vintage, not a release date)" if en else "（查询日可见版本，非发布日期）"
    elif sym in ("ADP","NFP","UNRATE") and not last.get("period"):
        text+= " (reference month not supplied)" if en else "（所列为公布日，来源未注明统计月份）"
    if prev:
        text += f' · {prev["date"]} → {d} {delta:+g} {m["delta_unit"]}'
    if "lower" in last:
        m["lower"] = last["lower"]
    return m,text
