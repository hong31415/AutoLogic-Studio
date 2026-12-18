"""Rank a shared financial evidence catalog for writing, without changing the DFA or its guards."""
from collections import Counter, defaultdict
from datetime import date
from math import log, sqrt
import re
import unicodedata

from app.services.evidence_input import binding_rows
from app.services.hub_feeds import NEWS, QUOTE, MACRO, FILING, HOLDINGS, AGRI, SUPPLY


# Bilingual concepts use actual source text. Query terms and RSS search topics are not evidence.
TERMS = {
    "production": '\u5de5\u4e1a|\u5236\u9020|\u4ea7\u80fd|\u5236\u9020\u4e1a|\u4f9b\u5e94\u94fe|\u4ea7\u91cf|\u4ee3\u5de5|\u6676\u5706|manufactur|production|factory|factories|capacity|supply.chain|foundr[yie]|wafer|fabrication',
    "chips": '\u82af\u7247|\u534a\u5bfc\u4f53|\u7b97\u529b|\u52a0\u901f\u5668|\u663e\u5361|\u82af\u7247\u7ec4|\\bgpus?\\b|semiconduct|\\bchips?\\b|accelerators?|blackwell|rubin',
    "infrastructure": '\u6570\u636e\u4e2d\u5fc3|\u673a\u623f|\u56ed\u533a|\u57fa\u5efa|\u57fa\u7840\u8bbe\u65bd|data[ -]?cent(?:er|re)s?|infrastructure|computing facilities',
    "property": '\u5730\u4ea7|\u4f4f\u623f|\u697c\u5e02|\u623f\u8d37|\u5efa\u8bbe|\u623f\u4ea7|\u5efa\u7b51|real estate|housing|mortgage|construction|property|land lease|rents?\\b',
    "demand": '\u5185\u9700|\u6d88\u8d39|\u9700\u6c42|\u91c7\u8d2d|\u6295\u8d44\u652f\u51fa|\u8d44\u672c\u5f00\u652f|\u8d44\u672c\u652f\u51fa|\u8ba2\u5355|demand|consumption|orders?|purchases?|capex|capital (?:expenditures?|spending)|procurement|spending|retail sales',
    "cloud": '\u4e91\u8ba1\u7b97|\u4e91\u5382\u5546|\u4e91\u670d\u52a1|cloud|hyperscaler|amazon|microsoft|meta\\b|alphabet|google|openai',
    "trade": '\u5916\u9700|\u8fdb\u51fa\u53e3|\u51fa\u53e3|\u8fdb\u53e3|\u5916\u8d38|\u5173\u7a0e|\u5236\u88c1|\u7981\u8fd0|\u8f6c\u8fd0|\u8d70\u79c1|\u5bf9\u534e|\u6d77\u5916\u9500\u552e|export|import(?:s|ed|ing)?\\b|trade (?:deal|war|talks|policy|restrictions)|tariff|sanction|embargo|smuggl|diversion|transship|overseas sales',
    "policy": '\u653f\u7b56|\u76d1\u7ba1|\u542c\u8bc1|\u4e24\u515a|\u5171\u548c\u515a|\u6c11\u4e3b\u515a|\u56fd\u4f1a|\u6cd5\u6848|\u6cd5\u89c4|\u767d\u5bab|congress|lawmakers?|hearing|regulat|legislat|bipartisan|republican|democrat|white house|senators?|government|policy|policies|restrictions?',
    "leadership": '\u9ad8\u7ba1|\u4eba\u4e8b|\u7ba1\u7406\u5c42|\u8463\u4e8b\u4f1a|\u7f62\u514d|\u590d\u804c|\u8f9e\u804c|\u514d\u804c|\u64a4\u804c|\u505c\u804c|executive|ceo|board of directors|reinstat|oust|resign|suspension|suspend|leadership|governance|step(?:s|ped)? down|fired|firing',
    "stress": '\u98ce\u9669|\u5f02\u5e38|\u52a8\u8361|\u8fdd\u89c4|\u8c03\u67e5|\u8bc9\u8bbc|\u5ef6\u8fdf|\u5371\u673a|\u51b2\u51fb|\u6ce2\u52a8|risk|volatilit|warning|threat|probe|investigat|crisis|lawsuit|shock|delay|fraud|violation|disrupt|compliance|uncertain|scandal|accus',
    "rates": '\u5229\u7387|\u8bae\u606f|\u6536\u76ca\u7387|\u52a0\u606f|\u964d\u606f|\u56fd\u503a|\u7f8e\u503a|\u8d27\u5e01\u653f\u7b56|\u7f8e\u8054\u50a8|treasury (?:yield|bond|note|rate)|treasuries|yield|interest rates?|rate cuts?|rate hikes?|central bank|\\bfed\\b|monetary|\\bfomc\\b|dgs10',
    "economy": '\u5b8f\u89c2|\u901a\u80c0|\u7ecf\u6d4e\u6570\u636e|\u5c31\u4e1a|\u5931\u4e1a|\u975e\u519c|\u751f\u4ea7\u8005\u4ef7\u683c|\u7269\u4ef7|\u7ecf\u6d4e\u589e\u957f|macro|inflation|payroll|employment|jobless|\\bcpi\\b|\\bppi\\b|\\bpmi\\b|\\bgdp\\b|economic growth',
    "oil": '\u6cb9\u4ef7|\u539f\u6cb9|\u77f3\u6cb9|\u5e03\u4f26\u7279|\u6b27\u4f69\u514b|\\bwti\\b|\\boil\\b|crude|brent|opec',
    "geopolitics": '\u5730\u7f18|\u6218\u4e89|\u51b2\u7a81|\u6d77\u5ce1|\u5c01\u9501|\u6218\u4e8b|geopolit|conflict|strait|hormuz|blockade|\\bwar\\b|ceasefire',
    "market": '\u80a1\u4ef7|\u884c\u60c5|\u6210\u4ea4\u91cf|\u6da8\u8dcc|\u5e02\u503c|\u4e0b\u8dcc|\u4e0a\u6da8|\u66b4\u8dcc|\u5927\u8dcc|\u53cd\u5f39|\u91cf\u4ef7|\u8d70\u52bf|\u80a1\u6307|shares?|stocks?|stock market|sell.off|trading volume|price action|plung|surge|rall(?:y|ies)|benchmark|total returns?|stock returns?',
    "earnings": '\u4e1a\u7ee9|\u8d22\u62a5|\u76c8\u5229|\u5229\u6da6|\u8425\u6536|\u6536\u5165|\u9500\u552e\u989d|\u62ab\u9732|\u5b63\u62a5|\u5e74\u62a5|earnings|financial results|revenues?|profit|margins?|guidance|filings?|quarterly results',
    "valuation": '\u4f30\u503c|\u5e02\u76c8\u7387|\u6298\u73b0|valuation|multiple|discount rate|price target',
    "agriculture": '\u519c\u4ea7\u54c1|\u79cd\u690d|\u519c\u4f5c\u7269|\u7389\u7c73|\u5927\u8c46|\u68c9\u82b1|\u6536\u6210|\u519c\u4e1a|corn|soybean|cotton|usda|wasde|harvest|acreage',
    "metals": '\u6709\u8272|\u94dc|\u94dd|\u9ec4\u91d1|\u8d35\u91d1\u5c5e|\u91d1\u4ef7|metal|alumini?um|gold|copper|silver',
    "fund": '\u57fa\u91d1|\u6210\u5206\u80a1|\u6301\u4ed3|etfs?\\b|funds?\\b|holdings?',
}
PATTERNS = {key: re.compile(r"(?<![a-z])(?:"+pattern+r")", re.I) for key, pattern in TERMS.items()}
ROLE_RULES = [
    ("industry",'^\u5de5\u4e1a|\u5de5\u4e1a\u751f\u4ea7|\u5236\u9020\u4e1a|^industry|^industrial|manufacturing'),
    ("property",'\u5730\u4ea7|\u623f\u4ea7|\u623f\u5e02|\u697c\u5e02|real estate|^property|housing'),
    ("external",'\u5916\u9700|\u8fdb\u51fa\u53e3|\u51fa\u53e3\u9650\u5236|\u5916\u8d38|external demand|foreign demand|international trade'),
    ("domestic",'\u5185\u9700|\u56fd\u5185\u9700\u6c42|\u56fd\u5185\u6d88\u8d39|domestic demand|domestic consumption'),
    ("oil",'oil prices?|\u539f\u6cb9\u4ef7\u683c|\u6cb9\u4ef7'),
    ("rates",'^treasury yields?|^\u56fd\u503a\u6536\u76ca\u7387|^\u5341\u5e74\u671f\u7f8e\u503a'),
    ("valuation",'\u4f30\u503c|valuation'),
    ("earnings",'\u8d22\u62a5|\u76c8\u5229\u8d28\u91cf|\u5b63\u5ea6\u4e1a\u7ee9|earnings|financial results'),
    ("business",'\u4e1a\u52a1\u9a71\u52a8|\u7ecf\u8425\u4e0e\u4e1a\u52a1|\u7ecf\u8425\u8868\u73b0|business drivers|business performance'),
    ("policy",'\u653f\u7b56\u4e8b\u4ef6|\u76d1\u7ba1\u52a8\u6001|policy events'),
    ("events",'\u50ac\u5316|\u91cd\u5927\u4e8b\u4ef6|\u91cd\u5927\u65b0\u95fb|catalysts?|major events'),
    ("filings",'company disclosures|\u516c\u53f8\u62ab\u9732|\u76d1\u7ba1\u7533\u62a5'),
    ("benchmark",'benchmark|\u5bf9\u7167|downside review|upside review'),
]
# First set: direct subjects. Second: context that can explain the transmission channel.
SCOPE = {
    "industry": ("production chips","infrastructure demand agriculture metals"),
    "property": ("property infrastructure","rates"),
    "domestic": ("demand cloud","infrastructure economy"),
    "external": ("trade","policy geopolitics"),
    "business": ("production chips cloud demand infrastructure","trade earnings"),
    "oil": ("oil","geopolitics"),
    "rates": ("rates","economy"),
    "earnings": ("earnings","valuation"),
    "valuation": ("valuation rates","earnings economy"),
    "events": ("policy leadership trade stress earnings","geopolitics chips"),
    "policy": ("policy trade","leadership geopolitics"),
    "filings": ("earnings leadership","policy stress"),
    "benchmark": ("market","earnings"),
    "price": ("market oil","rates earnings"),
    "review": ("market","earnings oil"),
    "macro": ("rates economy","oil policy"),
    "background": ("economy rates","market oil"),
    "facts": ("earnings leadership production chips","policy trade infrastructure cloud demand"),
    "risk": ("stress leadership geopolitics trade","policy rates oil"),
    "conclusion": ("market earnings rates economy","stress trade oil leadership"),
    "news": ("policy earnings leadership trade agriculture metals","stress geopolitics market"),
    "fund": ("fund","market"), "supply": ("metals production","trade"),
    "farm_supply": ("agriculture production","trade"), "farm_demand": ("agriculture demand","trade"),
}
FOCUS = {
    "industry":"Use manufacturing output or supply-chain evidence. Sector news cannot measure total industrial output.",
    "property":"Look for property, construction or physical data-center investment. Interest rates alone do not establish construction or property demand.",
    "domestic":"Look for domestic orders, consumption, or customer capital spending. Distinguish plans and foreign demand from realized domestic spending.",
    "external":"Check export controls, international orders, tariffs and overseas sales. A proposed restriction is not a realized revenue loss.",
    "earnings":"Use financial filings for results, distinguishing dates from fiscal periods.",
    "valuation":"Separate discount-rate movements from changes in company earnings or valuation multiples.",
    "business":"Prioritize product lines, customers and operations. Separate projected demand from reported sales.",
    "events":"Identify dated company events and catalysts. Separate allegations from disclosures.",
    "policy":"Compare dated policy statements with enacted rules and identify the speaker.",
}
STOP = set("a an the is in by for and on to from as after before it of at its with how what can are could why has into amid this will that than says said was be new".split())


def concepts(text):
    return {key for key,p in PATTERNS.items() if p.search(text)}


def words(text):
    terms=set(re.findall(r"[a-z][a-z0-9]{1,}|\d+(?:\.\d+)?",text.lower()))-STOP
    for fragment in re.findall(r"[\u3400-\u9fff]+", text):
        terms.update(fragment[i:i+2] for i in range(len(fragment)-1))
    return terms


def source_text(card):
    rows=card.get("records") or []
    if card.get("evidence_kind")==NEWS:
        r=rows[-1] if rows else {}
        title=str(r.get("title") or "").removesuffix(" - "+str(r.get("publisher") or ""))
        return title, title+" "+str(r.get("snippet") or r.get("description") or "")[:500]
    return "", " ".join(str(card.get(k) or "") for k in ("instrument","endpoint","canonical_fact_text"))[:1000]


def features(card):
    title,text=source_text(card)
    tags=concepts(text)
    kind=card.get("evidence_kind")
    if kind==QUOTE:
        tags.add("oil" if card.get("endpoint") in ("CL=F","BZ=F") else "market")
    if kind==MACRO:
        tags.add("rates" if card.get("endpoint") in ("DGS10","FOMC") else "economy")
    if kind==FILING:
        metrics=card.get("key_metrics") or {}
        if metrics.get("form") in ("10-K","10-Q"): tags.add("earnings")
        if "5.02" in str(metrics.get("items")): tags.add("leadership")
    return title,tags,words(text)


def story_groups(cards, data):
    """Exact same-day duplicates and conservative near-headline groups. Keep every source ID."""
    seen,anchors,index={}, {},defaultdict(list)
    groups,duplicates={},{}
    for cid,c in cards.items():
        if c.get("evidence_kind")!=NEWS: continue
        title=data[cid][0]
        stamp=c.get("date","")
        norms=unicodedata.normalize("NFKC",title).casefold()
        normalized=" ".join(re.findall(r"\w+",norms))
        pub=str((c.get("records") or [{}])[-1].get("publisher") or c.get("instrument") or "").casefold()
        row_url=c.get("source_url")
        keys=[]
        if normalized and pub: keys.append((stamp,pub,normalized))
        if row_url and normalized: keys.append((stamp,row_url,normalized))
        prev=next((seen[k] for k in keys if k in seen),None)
        if prev:
            duplicates[cid]=prev
            groups[cid]=groups[prev]
            continue
        for key in keys: seen[key]=cid
        tokens=words(title)
        # Different directions and conflicting numeric details stay separate.
        polarity=tuple(re.findall('\\d+(?:\\.\\d+)?|\\b(?:no|not|denies|denied|false|never|reinstated|removed|fired|resigned|returns|up|down|rises|falls)\\b|\u5426\u8ba4|\u8f9f\u8c23|\u590d\u804c|\u514d\u804c|\u8f9e\u804c|\u4e0a\u6da8|\u4e0b\u8dcc',norms))
        try: day=date.fromisoformat(stamp).toordinal()
        except (TypeError,ValueError): day=None
        best,match=0,None
        if day is not None and len(tokens)>=4:
            common=Counter(a for term in sorted(tokens) for when in (day-1,day,day+1) for a in index[when,term])
            for anchor,count in common.items():
                other,direction=anchors[anchor]
                score=count/len(tokens | other)
                if count>=4 and score>=.56 and polarity==direction and score>best:
                    best,match=score,anchor
        groups[cid]=match or cid
        if not match and day is not None:
            anchors[cid]=(tokens,polarity)
            for token in tokens: index[day,token].append(cid)
    return groups,duplicates


def profile(node):
    if node.get("equity_role"):
        return node["equity_role"]
    label=node.get("label","")
    return next((role for role,pattern in ROLE_RULES if re.search(pattern,label,re.I)),node.get("evidence_role") or "review")


def priority(role,kind,tags,local,card):
    """Structured indicators have known scope; news gets its scope from content only."""
    if kind==NEWS: return None
    if kind==QUOTE:
        if role in ("review","price","benchmark","conclusion"): return "core"
        if role=="oil" and "oil" in tags: return "core"
        if role in ("valuation","risk","background","events"): return "support"
        if role in ("macro","external") and "oil" in tags: return "background"
    elif kind==MACRO:
        if role in ("macro","background","conclusion"): return "core"
        if role in ("rates","valuation") and "rates" in tags: return "core"
        if role in ("domestic","risk","price","property","external","oil","policy"): return "background"
    elif kind==FILING:
        if role in ("filings","facts","earnings","events","business"):
            return "support" if role=="earnings" and "earnings" not in tags else "core"
        if role=="risk" and "leadership" in tags: return "support"
        if role in ("industry","domestic","external","valuation","conclusion") and "earnings" in tags: return "support"
    elif local:
        return "core" if kind in (AGRI,HOLDINGS,SUPPLY) else "support"
    return None


def plans(materials,template,steps,ctx,query,*,historical=False):
    """Build ordered, per-section ID lists on top of a single lossless source catalog."""
    nodes={n["id"]:n for n in template.get("nodes",[])}
    if not ctx or not materials: return {}
    cards={b["catalog_id"]:b for m in materials.values() for b in binding_rows(m) if b.get("catalog_id")}
    if not cards or not (ctx.get("stocks") or ctx.get("topics") or ctx.get("macros")): return {}
    data={cid:features(c) for cid,c in cards.items()}
    groups,dups=story_groups(cards,data)
    for material in materials.values():
        for b in binding_rows(material):
            key=b.get("catalog_id")
            if key in groups: b["story_group"]=groups[key]
            if key in dups: b["duplicate_of"]=dups[key]
    # TF-IDF cosine over sparse bilingual concept and lexical vectors. No external calls.
    df=Counter(term for _,tags,tokens in data.values() for term in tags|tokens)
    idf={term:1+log((1+len(cards))/(1+n)) for term,n in df.items()}
    query_tags=concepts(query)
    query_words=words(query)
    stock={str(t).lower() for t in ctx.get("stocks",[])}
    for term,symbol in (ctx.get("company_topics") or {}).items():
        if symbol in ctx.get("stocks",[]): stock.update(words(term)-{"ceo","earnings","stock","news"})
    priorities={}
    steps_by_id={s["state_id"]:s for s in steps}
    for mid,material in materials.items():
        node=nodes.get(mid,{})
        role=profile(node)
        if role=="none": continue
        main,second=SCOPE.get(role,("",""))
        main,second=set(main.split()),set(second.split())
        description=" ".join(str(x or "") for x in (node.get("label"), node.get("guideline"), *(node.get("materials") or [])))
        explicit=concepts(node.get("label",""))
        extra=(concepts(description)-main-second) if role not in SCOPE or (node.get("guideline") and "\u5386\u53f2\u6837\u4f8b" not in description and "Historical" not in description) else set()
        key_terms=words(node.get("label","")+" "+str(node.get("guideline") or "").split("\u5386\u53f2\u6837\u4f8b")[0])
        local={c["catalog_id"] for c in binding_rows(material) if c.get("catalog_id")}
        step=steps_by_id.get(mid,{})
        tested={cid for check in step.get("decision",{}).get("checks",[]) for cid in check.get("evidence_ids",[]) if cid in cards}
        strengths={k: (3 if k in main else 1.6 if k in explicit else 1) for k in main|second|extra|explicit}
        norm=sqrt(sum(v*v for v in strengths.values())) or 1
        candidates=[]
        for cid,card in cards.items():
            if cid in dups and cid not in tested: continue
            kind=card.get("evidence_kind")
            title,tags,tokens=data[cid]
            hits=tags & main
            related=tags & (second|extra|explicit)
            lexical=(key_terms & tokens) - STOP
            affinity=sum(strengths.get(k,0) for k in tags)/(norm*sqrt(max(1,len(tags))))
            lexical_score=sum(idf[k]**2 for k in lexical)/(sqrt(sum(idf.get(k,1)**2 for k in key_terms)*sum(idf[k]**2 for k in tokens)) or 1)
            score=affinity+.4*lexical_score+.12*bool(tokens & stock)+.06*len(tags & query_tags)+.02*len(tokens & query_words)
            tag=next(iter(sorted(hits or related, key=lambda x:(x not in {"production","demand","trade","stress","property"},x))),None)
            if cid in tested:
                tier,reason="core","guard"
            elif kind!=NEWS:
                tier=priority(role,kind,tags,cid in local,card)
                if not tier: continue
                reason="series" if kind==QUOTE else "macro" if kind==MACRO else "filing" if kind==FILING else "source"
                if card.get("secondary_source") and tier=="core": tier="support"
            else:
                # Search labels never qualify a story on their own. Prefer subject-specific events.
                if not title or role in ("farm_supply","farm_demand","fund","supply"): continue
                if role in ("industry","domestic") and "oil" in tags and stock and not (tokens & stock or "chips" in tags): continue
                if role=="industry" and "chips" in tags and not tags & {"production","demand","infrastructure"}: continue
                if role=="industry" and stock and not (tokens & stock or tags & {"chips","infrastructure"}): continue
                if role=="domestic" and not hits: continue
                if role=="macro" and not (hits or "oil" in tags): continue
                if role=="external" and not hits and "policy" not in tags: continue
                if role=="property" and not ("property" in hits or re.search('\u6570\u636e\u4e2d\u5fc3|data[ -]?cent(?:er|re)|physical infrastructure',title,re.I)): continue
                if hits:
                    tier="core" if role not in ("filings","benchmark","earnings","rates","price","macro","oil","review","conclusion") else "support"
                    if role=="property" and "property" not in hits: tier="support"
                    if role=="domestic" and ("demand" not in hits or not re.search('domestic|\u5185\u9700|\u56fd\u5185|\u7f8e\u56fd(?:\u6d88\u8d39|\u9700\u6c42|\u8ba2\u5355|\u96f6\u552e)|(?:U\\.S\\.|US|American) (?:consumer|demand|orders|spending|retail)|retail sales',title,re.I)): tier="support"
                    if role=="industry" and ("production" not in hits or not re.search('manufactur|foundr|factory|production|\u4ea7\u80fd|\u5236\u9020|\u4ee3\u5de5|\u6676\u5706|\u4ea7\u91cf',title,re.I)): tier="support"
                elif related and (tags & query_tags or tokens & stock or lexical):
                    tier="background"
                elif len(lexical)>=2 and lexical_score>=.12:
                    tier="support"
                else: continue
                if role in ("external","domestic","industry") and not hits and not tokens & stock: continue
                if role in ("risk","facts","business","events","filings") and stock and not tokens & stock and not hits & {"geopolitics","trade"}:
                    tier="background"
                reason=tag or "terms"
                if tokens & stock: score+=.30
                if hits & {"leadership","trade","stress"} and role in ("risk","events","policy"): score+=.16
            candidates.append((cid,tier,reason,score))
        # One representative per event per section. Diversify topics before taking more of the same.
        tiers={"core":0,"support":1,"background":2}
        by_topic=Counter()
        chosen=[]
        used=set()
        news=[]
        for cid,tier,reason,score in sorted(candidates,key=lambda x:(tiers[x[1]],-x[3],int(x[0][1:]))):
            if cards[cid].get("evidence_kind")==NEWS and cid not in tested:
                group=groups[cid]
                if group in used: continue
                used.add(group)
                news.append((cid,tier,reason,score/(1+.32*by_topic[tier,reason])))
                by_topic[tier,reason]+=1
            else:
                chosen.append((cid,tier,reason,score+2))
        # Bound the priority list, never the archive or the model's evidence catalog.
        count=Counter()
        for item in sorted(news,key=lambda x:-x[3]):
            tier=item[1]
            if count[tier] < {"core":8,"support":5,"background":3}[tier]:
                chosen.append(item)
                count[tier]+=1
        links=[dict(id=cid,tier=tier,reason=reason) for cid,tier,reason,_ in sorted(chosen,key=lambda x:(tiers[x[1]],-x[3]))]
        priorities[mid]=[cards[b["id"]] for b in links]
        plan={"links":links,"profile":role,"raw":len(local),"historical":historical,
              "needs_direct":role in {"property","industry","domestic","external","earnings"} and not any(b["tier"]=="core" for b in links)}
        material["evidence_plan"]=plan
        step["priority_ids"]=[b["id"] for b in links]
        if role in FOCUS and not historical: material["writing_focus"]=FOCUS[role]
    return priorities


def reanalyse(analysis):
    """Project older raw retrieval records into a new view; never invent historical citations."""
    if analysis.get("runtime", {}).get("execution_mode") == "online":
        return
    materials=analysis.get("materials") or {}
    if not analysis.get("query_context") or not materials or any(m.get("evidence_plan") for m in materials.values()):
        return
    from app.services.evidence_trace import index_sources
    steps=analysis.get("evidence_steps",[])
    assigned={bool(b.get("catalog_id")) for m in materials.values() for b in binding_rows(m)}
    if assigned=={True,False}: return
    if True not in assigned:
        index_sources(materials,steps)
    plans(materials,analysis.get("template",{}),steps,analysis["query_context"],analysis.get("query",""),historical=True)
