"""Public writing structures. Samples support transitions, not assertions about a new query."""
from functools import lru_cache
import json
from pathlib import Path
import re


@lru_cache(maxsize=1)
def library():
    return json.loads(Path(__file__).with_name("writing_library.json").read_text(encoding="utf8"))


def lookup(key):
    graph = next((g for g in library()["graphs"] if g["id"] == key), None)
    if graph is None:
        raise ValueError("写作结构不存在，请刷新后重新选择。")
    return graph


SPECIALTIES = {"medical", "legal", "weather"}
SCOPE = {
    "medical": "请指定高血压、哮喘、糖尿病或慢阻肺中的一种。其他主题请补充相应的医学资料接口。",
    "legal": "请指定美国版权判例 Google v. Oracle、Warhol v. Goldsmith、Fourth Estate 或 Public.Resource.Org。其他案件或法域需另接法律资料。",
}


def find_reference(graph, query, end):
    kind = graph["id"].split(":")[-1]
    if kind not in SCOPE:
        return None, ""
    if kind == "legal" and re.search("中国法|中国著作权|中国版权法|民法典|中华人民共和国",query):
        return None, SCOPE[kind]
    refs = library()["references"]
    hits = [s for s in graph["samples"] if re.search(refs[s["key"]]["pattern"],query,re.I)]
    if len(hits) != 1:
        return None, SCOPE[kind]
    doc = hits[0]
    data = refs[doc["key"]]
    if data["date"] > end:
        return None, f"所选资料发表于 {data['date']}，晚于本次截止日。请补充当时可用的资料。"
    return {**doc, **data}, ""


def match_plan(graph, template, query, ref, archive):
    """Preserve the full graph in the UI. For a known document, match its actual ordered branch."""
    kind = graph["id"].split(":")[-1]
    path = ref["path"] if ref else None
    if archive:
        path = ["区域与时段概览","气温变化","降水与降雪","显著天气过程"]
    if kind == "powell":
        # Do not combine mutually reversed subsequences into an invented speech.
        def relevance(s):
            explicit = int(s["key"][-4:] in query)
            terms = sum(any(word in query for word in re.split("与|及",label)) for label in s["path"])
            jobs = bool(re.search(r"就业|非农|失业|劳动力|payroll|employment",query,re.I))
            return explicit, ("劳动力市场" in s["path"]) == jobs, terms, len(s["path"])
        path = max(graph["samples"],key=relevance)["path"]
    if path:
        nodes = template["node_template"]["nodes"]
        ids = {n["template_description"]: n["node_id"] for n in nodes}
        route = [template["dfa"]["initial_state"], *(ids[label] for label in path)]
        pairs = set(zip(route,route[1:]))
        structure = template["structure_pattern"]
        template = {**template,
                    "node_template": {"nodes":[n for n in nodes if n["node_id"] in route]},
                    "structure_pattern": {**structure,"transitions":[e for e in structure["transitions"]
                                         if (e["source"],e["target"]) in pairs]}}
    # Deliberate selection supplies a structural prior, not a fabricated semantic similarity.
    constrained = re.search(r"(?:可选写作状态约束|Optional writing-state constraints)[：:]\s*\S",query)
    scores = {} if constrained else {n["label"]: round(.44+.20*n["frequency"],4)
                                     for n in graph["nodes"] if n["type"]!="root" and (not path or n["label"] in path)}
    return template,scores


def public_materials(ref, order, nodes, graph, start, selected):
    provider = {"library:medical":"WHO", "library:nvidia":"NVIDIA Newsroom"}.get(graph["id"], "Cornell LII · U.S. Supreme Court")
    # Look up by the original label even when the UI localizes the heading.
    labels = {n["id"]:n["label"] for n in selected["nodes"]}
    aliases = {
        "概述":"疾病概述","重要事实":"疾病负担","症状":"常见表现","病因":"风险因素",
        "治疗":"诊疗原则","诊断和治疗":"诊疗原则","预防":"预防与自我管理","自我保健":"预防与自我管理",
        "案情":"案情与程序","案件背景":"案情与程序","裁判结果":"裁判要旨","法律依据":"适用规则",
        "法院说理":"争点与论证","判决理由":"争点与论证","不同意见":"反对意见"
    }
    by_node = {i:[] for i in order}
    for i in order:
        label = labels.get(i,"")
        if ref:
            anchors = dict(zip(ref["anchors"],ref["path"]))
            label = anchors.get(label,aliases.get(label,label))
        if not ref or label not in ref["notes"]:
            continue
        fact = ref["notes"][label]
        anchor = ref["anchors"][ref["path"].index(label)]
        by_node[i].append(dict(node_id=i, state_label=nodes[i]["label"], status="found", provider=provider,
                               date=ref["date"], published_at=ref["date"], instrument=ref["title"],
                               source_url=ref["url"], evidence_kind="reference", data_type="public_reference",
                               required_material=label, canonical_fact_text=fact, raw_text=fact,
                               weighting={"pre_period_role":"background"} if start and ref["date"]<start else {},
                               records=[dict(date=ref["date"],section=anchor,summary=fact)]))
    found = sum(map(len,by_node.values()))
    return dict(enabled=True, requested=True, mode="public-reference", source="reference",
                providers_used=[provider] if found else [],status="found" if found==len(order) and found else "partial" if found else "no_data",
                summary=dict(found=found,total=len(order)),bindings_by_node=by_node)


def report_profile(materials):
    key = next((m["writing_profile"] for m in materials.values() if isinstance(m,dict) and m.get("writing_profile")), "")
    return {
        "medical":("public health review","General education only. Distinguish risk and diagnosis. No individual diagnosis, personal treatment plan or dosing. Preserve population, source dates and limitations."),
        "legal":("legal case analysis","State jurisdiction and case. Separate facts, holding, reasoning and separate opinions. Do not transfer US rules to another jurisdiction or give personal legal advice."),
        "weather":("meteorological analysis","Separate historical grid reanalysis, observations and forecasts. Do not infer future conditions, drought or losses from historical series alone. Preserve units and dates."),
    }.get(key,("financial research","Use the organizational structure only. Do not impersonate an author or attribute new findings to the source institution." if key else ""))



def market_summary(sections, materials, language):
    """Offline, deterministic reading of the NVDA example. Compute from this run's actual cards."""
    from app.services.evidence_trace import local_link

    en = language=="en"
    for section in sections:
        cards = materials[section["node_id"]]["evidence_bindings"]
        inputs = {b.get("endpoint"): b for b in cards
                  if b.get("evidence_kind") in ("MARKET_QUOTE", "MACRO_SIGNAL") and b.get("records")}
        series = {key: b["records"] for key, b in inputs.items()}
        nv,idx,yields,oil = (series.get(k,[]) for k in ("NVDA","^IXIC","DGS10","CL=F"))
        def valid(rows, key="close"):
            return len(rows)>1 and all(isinstance(r.get(key),(int,float)) and r.get("date") for r in rows)
        def dates(rows):
            return rows[0]["date"],rows[-1]["date"]
        def change(rows):
            return (rows[-1]["close"]/rows[0]["close"]-1)*100
        text = ""
        state = section["node_id"]
        if state=="S1" and valid(nv) and valid(idx) and dates(nv)==dates(idx) and nv[0]["close"] and idx[0]["close"]:
            diff = round(change(nv),2)-round(change(idx),2)
            text = (f"NVDA {change(nv):+.2f}% (USD {nv[0]['close']:.2f} to {nv[-1]['close']:.2f}). "
                    f"The Nasdaq Composite returned {change(idx):+.2f}%. The gap was {diff:+.2f} percentage points." if en else
                    f"英伟达从 {nv[0]['close']:.2f} 美元收至 {nv[-1]['close']:.2f} 美元，区间涨跌幅 {change(nv):+.2f}%。纳斯达克综合指数同期为 {change(idx):+.2f}%，两者相差 {diff:+.2f} 个百分点。")
        if state in ("S2","S3") and valid(nv):
            moves=[(100*(b["close"]/a["close"]-1),a,b) for a,b in zip(nv,nv[1:]) if a["close"]]
            if moves:
                extreme = min if state=="S2" else max
                move,a,b=extreme(moves,key=lambda pair:pair[0])
                term = ("lowest" if state=="S2" else "highest") if en else ("最低" if state=="S2" else "最高")
                text = (f"The {term} close-to-close return was {move:+.2f}% on {b['date']}. NVDA closed at USD {a['close']:.2f} on {a['date']} and USD {b['close']:.2f} the next session." if en else
                        f"区间内相邻交易日收益率{term}的一次为 {move:+.2f}%，收盘价从 {a['date']} 的 {a['close']:.2f} 美元变为 {b['date']} 的 {b['close']:.2f} 美元。")
        if state=="S4" and valid(yields,"value"):
            first,last=yields[0],yields[-1]
            delta=(last["value"]-first["value"])*100
            text = (f"The US 10-year yield moved from {first['value']:.2f}% on {first['date']} to {last['value']:.2f}% on {last['date']} ({delta:+.0f} basis points)." if en else
                    f"美国十年期国债收益率从 {first['date']} 的 {first['value']:.2f}% 变为 {last['date']} 的 {last['value']:.2f}%，相差 {delta:+.0f} 个基点。")
        if state=="S5" and valid(oil) and oil[0]["close"]:
            text = (f"WTI crude futures moved from USD {oil[0]['close']:.2f} to {oil[-1]['close']:.2f} per barrel ({change(oil):+.2f}%)." if en else
                    f"WTI 原油期货从每桶 {oil[0]['close']:.2f} 美元变为 {oil[-1]['close']:.2f} 美元，涨跌幅 {change(oil):+.2f}%。")
        if state=="S6":
            filings=[b for b in cards if b.get("evidence_kind")=="SEC_FILING" and b.get("endpoint")=="NVDA"]
            if filings:
                newest=max(filings,key=lambda b:b.get("date",""))
                form=newest.get("key_metrics",{}).get("form","")
                text = (f"NVDA filed Form {form} on {newest['date']}. Check the filing text and release time before linking a headline to a trading session." if en else
                        f"英伟达在 {newest['date']} 提交了 {form} 文件。要判断报道与股价变化的先后，还需查阅文件原文和发布时间。")
        if state=="S7" and valid(yields,"value") and valid(oil) and valid(nv) and dates(nv)==dates(oil)==dates(yields):
            rises = int(yields[-1]["value"]>yields[0]["value"])+int(oil[-1]["close"]>oil[0]["close"])
            text = (["Neither yields nor oil rose","Only one of the two indicators rose","Both yields and oil rose"][rises]+
                    " between the two closes. Intraperiod shocks and company-specific events require a separate timing check." if en else
                    ["对比首尾两个交易日，收益率和油价均未上升。","两个指标中只有一个在首尾交易日之间上升。","收益率和油价在首尾交易日之间均上升。"][rises]+
                    "要判断期间冲击和公司事件的影响，还需逐日核对消息发布与交易时间。")
        if text:
            section["content"] = text
            section["citations"] = []
            if state == "S1":
                # A comparison depends on both price series, the individual returns do not.
                parts = text.split(". " if en else "。")
                local_link(section, parts[0], [inputs["NVDA"]])
                if en:
                    local_link(section, parts[1], [inputs["^IXIC"]])
                    local_link(section, parts[2], [inputs["NVDA"], inputs["^IXIC"]])
                else:
                    index_return, comparison = parts[1].split("，", 1)
                    local_link(section, index_return, [inputs["^IXIC"]])
                    local_link(section, comparison, [inputs["NVDA"], inputs["^IXIC"]])
            elif state in ("S2", "S3"):
                for sentence in text.split(". " if en else "。"):
                    local_link(section, sentence, [inputs["NVDA"]])
            elif state in ("S4", "S5"):
                local_link(section, text, [inputs["DGS10" if state == "S4" else "CL=F"]])
            elif state == "S6":
                local_link(section, text.split(". " if en else "。")[0], [newest], "record")
            elif state == "S7":
                local_link(section, text.split(". " if en else "。")[0], [inputs["DGS10"], inputs["CL=F"]])
