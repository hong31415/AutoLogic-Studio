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
        raise ValueError("\u5199\u4f5c\u7ed3\u6784\u4e0d\u5b58\u5728，\u8bf7\u5237\u65b0\u540e\u91cd\u65b0\u9009\u62e9。")
    return graph


SPECIALTIES = {"medical", "legal", "weather"}
SCOPE = {
    "medical": "\u8bf7\u6307\u5b9a\u9ad8\u8840\u538b、\u54ee\u5598、\u7cd6\u5c3f\u75c5\u6216\u6162\u963b\u80ba\u4e2d\u7684\u4e00\u79cd。\u5176\u4ed6\u4e3b\u9898\u8bf7\u8865\u5145\u76f8\u5e94\u7684\u533b\u5b66\u8d44\u6599\u63a5\u53e3。",
    "legal": "\u8bf7\u6307\u5b9a\u7f8e\u56fd\u7248\u6743\u5224\u4f8b Google v. Oracle、Warhol v. Goldsmith、Fourth Estate \u6216 Public.Resource.Org。\u5176\u4ed6\u6848\u4ef6\u6216\u6cd5\u57df\u9700\u53e6\u63a5\u6cd5\u5f8b\u8d44\u6599。",
}


def find_reference(graph, query, end):
    kind = graph["id"].split(":")[-1]
    if kind not in SCOPE:
        return None, ""
    if kind == "legal" and re.search("\u4e2d\u56fd\u6cd5|\u4e2d\u56fd\u8457\u4f5c\u6743|\u4e2d\u56fd\u7248\u6743\u6cd5|\u6c11\u6cd5\u5178|\u4e2d\u534e\u4eba\u6c11\u5171\u548c\u56fd",query):
        return None, SCOPE[kind]
    refs = library()["references"]
    hits = [s for s in graph["samples"] if re.search(refs[s["key"]]["pattern"],query,re.I)]
    if len(hits) != 1:
        return None, SCOPE[kind]
    doc = hits[0]
    data = refs[doc["key"]]
    if data["date"] > end:
        return None, f"\u6240\u9009\u8d44\u6599\u53d1\u8868\u4e8e {data['date']}，\u665a\u4e8e\u672c\u6b21\u622a\u6b62\u65e5。\u8bf7\u8865\u5145\u5f53\u65f6\u53ef\u7528\u7684\u8d44\u6599。"
    return {**doc, **data}, ""


def match_plan(graph, template, query, ref, archive):
    """Preserve the full graph in the UI. For a known document, match its actual ordered branch."""
    kind = graph["id"].split(":")[-1]
    path = ref["path"] if ref else None
    if archive:
        path = ["\u533a\u57df\u4e0e\u65f6\u6bb5\u6982\u89c8","\u6c14\u6e29\u53d8\u5316","\u964d\u6c34\u4e0e\u964d\u96ea","\u663e\u8457\u5929\u6c14\u8fc7\u7a0b"]
    if kind == "powell":
        # Do not combine mutually reversed subsequences into an invented speech.
        def relevance(s):
            explicit = int(s["key"][-4:] in query)
            terms = sum(any(word in query for word in re.split("\u4e0e|\u53ca",label)) for label in s["path"])
            jobs = bool(re.search('\u5c31\u4e1a|\u975e\u519c|\u5931\u4e1a|\u52b3\u52a8\u529b|payroll|employment',query,re.I))
            return explicit, ("\u52b3\u52a8\u529b\u5e02\u573a" in s["path"]) == jobs, terms, len(s["path"])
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
    constrained = re.search('(?:\u53ef\u9009\u5199\u4f5c\u72b6\u6001\u7ea6\u675f|Optional writing-state constraints)[：:]\\s*\\S',query)
    scores = {} if constrained else {n["label"]: round(.44+.20*n["frequency"],4)
                                     for n in graph["nodes"] if n["type"]!="root" and (not path or n["label"] in path)}
    return template,scores


def public_materials(ref, order, nodes, graph, start, selected):
    provider = {"library:medical":"WHO", "library:nvidia":"NVIDIA Newsroom"}.get(graph["id"], "Cornell LII · U.S. Supreme Court")
    # Look up by the original label even when the UI localizes the heading.
    labels = {n["id"]:n["label"] for n in selected["nodes"]}
    aliases = {
        "\u6982\u8ff0":"\u75be\u75c5\u6982\u8ff0","\u91cd\u8981\u4e8b\u5b9e":"\u75be\u75c5\u8d1f\u62c5","\u75c7\u72b6":"\u5e38\u89c1\u8868\u73b0","\u75c5\u56e0":"\u98ce\u9669\u56e0\u7d20",
        "\u6cbb\u7597":"\u8bca\u7597\u539f\u5219","\u8bca\u65ad\u548c\u6cbb\u7597":"\u8bca\u7597\u539f\u5219","\u9884\u9632":"\u9884\u9632\u4e0e\u81ea\u6211\u7ba1\u7406","\u81ea\u6211\u4fdd\u5065":"\u9884\u9632\u4e0e\u81ea\u6211\u7ba1\u7406",
        "\u6848\u60c5":"\u6848\u60c5\u4e0e\u7a0b\u5e8f","\u6848\u4ef6\u80cc\u666f":"\u6848\u60c5\u4e0e\u7a0b\u5e8f","\u88c1\u5224\u7ed3\u679c":"\u88c1\u5224\u8981\u65e8","\u6cd5\u5f8b\u4f9d\u636e":"\u9002\u7528\u89c4\u5219",
        "\u6cd5\u9662\u8bf4\u7406":"\u4e89\u70b9\u4e0e\u8bba\u8bc1","\u5224\u51b3\u7406\u7531":"\u4e89\u70b9\u4e0e\u8bba\u8bc1","\u4e0d\u540c\u610f\u89c1":"\u53cd\u5bf9\u610f\u89c1"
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
                    f"\u82f1\u4f1f\u8fbe\u4ece {nv[0]['close']:.2f} \u7f8e\u5143\u6536\u81f3 {nv[-1]['close']:.2f} \u7f8e\u5143，\u533a\u95f4\u6da8\u8dcc\u5e45 {change(nv):+.2f}%。\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570\u540c\u671f\u4e3a {change(idx):+.2f}%，\u4e24\u8005\u76f8\u5dee {diff:+.2f} \u4e2a\u767e\u5206\u70b9。")
        if state in ("S2","S3") and valid(nv):
            moves=[(100*(b["close"]/a["close"]-1),a,b) for a,b in zip(nv,nv[1:]) if a["close"]]
            if moves:
                extreme = min if state=="S2" else max
                move,a,b=extreme(moves,key=lambda pair:pair[0])
                term = ("lowest" if state=="S2" else "highest") if en else ("\u6700\u4f4e" if state=="S2" else "\u6700\u9ad8")
                text = (f"The {term} close-to-close return was {move:+.2f}% on {b['date']}. NVDA closed at USD {a['close']:.2f} on {a['date']} and USD {b['close']:.2f} the next session." if en else
                        f"\u533a\u95f4\u5185\u76f8\u90bb\u4ea4\u6613\u65e5\u6536\u76ca\u7387{term}\u7684\u4e00\u6b21\u4e3a {move:+.2f}%，\u6536\u76d8\u4ef7\u4ece {a['date']} \u7684 {a['close']:.2f} \u7f8e\u5143\u53d8\u4e3a {b['date']} \u7684 {b['close']:.2f} \u7f8e\u5143。")
        if state=="S4" and valid(yields,"value"):
            first,last=yields[0],yields[-1]
            delta=(last["value"]-first["value"])*100
            text = (f"The US 10-year yield moved from {first['value']:.2f}% on {first['date']} to {last['value']:.2f}% on {last['date']} ({delta:+.0f} basis points)." if en else
                    f"\u7f8e\u56fd\u5341\u5e74\u671f\u56fd\u503a\u6536\u76ca\u7387\u4ece {first['date']} \u7684 {first['value']:.2f}% \u53d8\u4e3a {last['date']} \u7684 {last['value']:.2f}%，\u76f8\u5dee {delta:+.0f} \u4e2a\u57fa\u70b9。")
        if state=="S5" and valid(oil) and oil[0]["close"]:
            text = (f"WTI crude futures moved from USD {oil[0]['close']:.2f} to {oil[-1]['close']:.2f} per barrel ({change(oil):+.2f}%)." if en else
                    f"WTI \u539f\u6cb9\u671f\u8d27\u4ece\u6bcf\u6876 {oil[0]['close']:.2f} \u7f8e\u5143\u53d8\u4e3a {oil[-1]['close']:.2f} \u7f8e\u5143，\u6da8\u8dcc\u5e45 {change(oil):+.2f}%。")
        if state=="S6":
            filings=[b for b in cards if b.get("evidence_kind")=="SEC_FILING" and b.get("endpoint")=="NVDA"]
            if filings:
                newest=max(filings,key=lambda b:b.get("date",""))
                form=newest.get("key_metrics",{}).get("form","")
                text = (f"NVDA filed Form {form} on {newest['date']}. Check the filing text and release time before linking a headline to a trading session." if en else
                        f"\u82f1\u4f1f\u8fbe\u5728 {newest['date']} \u63d0\u4ea4\u4e86 {form} \u6587\u4ef6。\u8981\u5224\u65ad\u62a5\u9053\u4e0e\u80a1\u4ef7\u53d8\u5316\u7684\u5148\u540e，\u8fd8\u9700\u67e5\u9605\u6587\u4ef6\u539f\u6587\u548c\u53d1\u5e03\u65f6\u95f4。")
        if state=="S7" and valid(yields,"value") and valid(oil) and valid(nv) and dates(nv)==dates(oil)==dates(yields):
            rises = int(yields[-1]["value"]>yields[0]["value"])+int(oil[-1]["close"]>oil[0]["close"])
            text = (["Neither yields nor oil rose","Only one of the two indicators rose","Both yields and oil rose"][rises]+
                    " between the two closes. Intraperiod shocks and company-specific events require a separate timing check." if en else
                    ["\u5bf9\u6bd4\u9996\u5c3e\u4e24\u4e2a\u4ea4\u6613\u65e5，\u6536\u76ca\u7387\u548c\u6cb9\u4ef7\u5747\u672a\u4e0a\u5347。","\u4e24\u4e2a\u6307\u6807\u4e2d\u53ea\u6709\u4e00\u4e2a\u5728\u9996\u5c3e\u4ea4\u6613\u65e5\u4e4b\u95f4\u4e0a\u5347。","\u6536\u76ca\u7387\u548c\u6cb9\u4ef7\u5728\u9996\u5c3e\u4ea4\u6613\u65e5\u4e4b\u95f4\u5747\u4e0a\u5347。"][rises]+
                    "\u8981\u5224\u65ad\u671f\u95f4\u51b2\u51fb\u548c\u516c\u53f8\u4e8b\u4ef6\u7684\u5f71\u54cd，\u8fd8\u9700\u9010\u65e5\u6838\u5bf9\u6d88\u606f\u53d1\u5e03\u4e0e\u4ea4\u6613\u65f6\u95f4。")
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
