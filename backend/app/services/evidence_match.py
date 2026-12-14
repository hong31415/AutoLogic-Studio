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
    "production": r"工业|制造|产能|制造业|供应链|产量|代工|晶圆|manufactur|production|factory|factories|capacity|supply.chain|foundr[yie]|wafer|fabrication",
    "chips": r"芯片|半导体|算力|加速器|显卡|芯片组|\bgpus?\b|semiconduct|\bchips?\b|accelerators?|blackwell|rubin",
    "infrastructure": r"数据中心|机房|园区|基建|基础设施|data[ -]?cent(?:er|re)s?|infrastructure|computing facilities",
    "property": r"地产|住房|楼市|房贷|建设|房产|建筑|real estate|housing|mortgage|construction|property|land lease|rents?\b",
    "demand": r"内需|消费|需求|采购|投资支出|资本开支|资本支出|订单|demand|consumption|orders?|purchases?|capex|capital (?:expenditures?|spending)|procurement|spending|retail sales",
    "cloud": r"云计算|云厂商|云服务|cloud|hyperscaler|amazon|microsoft|meta\b|alphabet|google|openai",
    "trade": r"外需|进出口|出口|进口|外贸|关税|制裁|禁运|转运|走私|对华|海外销售|export|import(?:s|ed|ing)?\b|trade (?:deal|war|talks|policy|restrictions)|tariff|sanction|embargo|smuggl|diversion|transship|overseas sales",
    "policy": r"政策|监管|听证|两党|共和党|民主党|国会|法案|法规|白宫|congress|lawmakers?|hearing|regulat|legislat|bipartisan|republican|democrat|white house|senators?|government|policy|policies|restrictions?",
    "leadership": r"高管|人事|管理层|董事会|罢免|复职|辞职|免职|撤职|停职|executive|ceo|board of directors|reinstat|oust|resign|suspension|suspend|leadership|governance|step(?:s|ped)? down|fired|firing",
    "stress": r"风险|异常|动荡|违规|调查|诉讼|延迟|危机|冲击|波动|risk|volatilit|warning|threat|probe|investigat|crisis|lawsuit|shock|delay|fraud|violation|disrupt|compliance|uncertain|scandal|accus",
    "rates": r"利率|议息|收益率|加息|降息|国债|美债|货币政策|美联储|treasury (?:yield|bond|note|rate)|treasuries|yield|interest rates?|rate cuts?|rate hikes?|central bank|\bfed\b|monetary|\bfomc\b|dgs10",
    "economy": r"宏观|通胀|经济数据|就业|失业|非农|生产者价格|物价|经济增长|macro|inflation|payroll|employment|jobless|\bcpi\b|\bppi\b|\bpmi\b|\bgdp\b|economic growth",
    "oil": r"油价|原油|石油|布伦特|欧佩克|\bwti\b|\boil\b|crude|brent|opec",
    "geopolitics": r"地缘|战争|冲突|海峡|封锁|战事|geopolit|conflict|strait|hormuz|blockade|\bwar\b|ceasefire",
    "market": r"股价|行情|成交量|涨跌|市值|下跌|上涨|暴跌|大跌|反弹|量价|走势|股指|shares?|stocks?|stock market|sell.off|trading volume|price action|plung|surge|rall(?:y|ies)|benchmark|total returns?|stock returns?",
    "earnings": r"业绩|财报|盈利|利润|营收|收入|销售额|披露|季报|年报|earnings|financial results|revenues?|profit|margins?|guidance|filings?|quarterly results",
    "valuation": r"估值|市盈率|折现|valuation|multiple|discount rate|price target",
    "agriculture": r"农产品|种植|农作物|玉米|大豆|棉花|收成|农业|corn|soybean|cotton|usda|wasde|harvest|acreage",
    "metals": r"有色|铜|铝|黄金|贵金属|金价|metal|alumini?um|gold|copper|silver",
    "fund": r"基金|成分股|持仓|etfs?\b|funds?\b|holdings?",
}
PATTERNS = {key: re.compile(r"(?<![a-z])(?:"+pattern+r")", re.I) for key, pattern in TERMS.items()}
ROLE_RULES = [
    ("industry",r"^工业|工业生产|制造业|^industry|^industrial|manufacturing"),
    ("property",r"地产|房产|房市|楼市|real estate|^property|housing"),
    ("external",r"外需|进出口|出口限制|外贸|external demand|foreign demand|international trade"),
    ("domestic",r"内需|国内需求|国内消费|domestic demand|domestic consumption"),
    ("oil",r"oil prices?|原油价格|油价"),
    ("rates",r"^treasury yields?|^国债收益率|^十年期美债"),
    ("valuation",r"估值|valuation"),
    ("earnings",r"财报|盈利质量|季度业绩|earnings|financial results"),
    ("business",r"业务驱动|经营与业务|经营表现|business drivers|business performance"),
    ("policy",r"政策事件|监管动态|policy events"),
    ("events",r"催化|重大事件|重大新闻|catalysts?|major events"),
    ("filings",r"company disclosures|公司披露|监管申报"),
    ("benchmark",r"benchmark|对照|downside review|upside review"),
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
        polarity=tuple(re.findall(r"\d+(?:\.\d+)?|\b(?:no|not|denies|denied|false|never|reinstated|removed|fired|resigned|returns|up|down|rises|falls)\b|否认|辟谣|复职|免职|辞职|上涨|下跌",norms))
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
        extra=(concepts(description)-main-second) if role not in SCOPE or (node.get("guideline") and "历史样例" not in description and "Historical" not in description) else set()
        key_terms=words(node.get("label","")+" "+str(node.get("guideline") or "").split("历史样例")[0])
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
                if role=="property" and not ("property" in hits or re.search(r"数据中心|data[ -]?cent(?:er|re)|physical infrastructure",title,re.I)): continue
                if hits:
                    tier="core" if role not in ("filings","benchmark","earnings","rates","price","macro","oil","review","conclusion") else "support"
                    if role=="property" and "property" not in hits: tier="support"
                    if role=="domestic" and ("demand" not in hits or not re.search(r"domestic|内需|国内|美国(?:消费|需求|订单|零售)|(?:U\.S\.|US|American) (?:consumer|demand|orders|spending|retail)|retail sales",title,re.I)): tier="support"
                    if role=="industry" and ("production" not in hits or not re.search(r"manufactur|foundr|factory|production|产能|制造|代工|晶圆|产量",title,re.I)): tier="support"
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
