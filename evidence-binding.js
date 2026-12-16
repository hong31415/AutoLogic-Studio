/* Evidence is attached to a writing state. A link is not a sentence-level citation. */
const bindingView = (() => {
  const t = (zh,en) => ui(zh,en);
  const esc = value => escapeHtml(value);
  const pad = n => String(n).padStart(2,"0");
  const unique = xs => [...new Set(xs)];
  const types = {
    MARKET_QUOTE:["\u884c\u60c5","Prices","teal"], SEC_FILING:["\u516c\u53f8\u7533\u62a5","Filings","blue"],
    MACRO_SIGNAL:["\u5b8f\u89c2\u6307\u6807","Macro","indigo"], ETF_HOLDINGS:["\u57fa\u91d1\u6301\u4ed3","Holdings","blue"],
    POLICY_RISK_NEWS:["\u65b0\u95fb","News","amber"], SUPPLY_DEMAND:["\u4ed3\u5355","Warrants","teal"],
    FARM_BALANCE:["\u519c\u4e1a\u4f9b\u9700","Crops","green"], weather:["\u5386\u53f2\u6c14\u8c61","Weather","blue"],
    gold_price:["\u9ec4\u91d1\u4ef7\u683c","Gold","teal"], observed:["\u5386\u53f2\u89c2\u6d4b","Observations","teal"],
    forecast:["\u9884\u6d4b","Forecast","indigo"], reference:["\u53c2\u8003\u8d44\u6599","Reference","slate"],
    other:["\u5176\u4ed6\u8d44\u6599","Other","slate"]
  };
  const label = key => t(...(types[key]||types.other));
  const color = key => (types[key]||types.other)[2];
  const icon = (key) => {
    const paths = {
      link:'M10 13a4 4 0 0 0 6 0l4-4a4.3 4.3 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-4 4a4.3 4.3 0 0 0 6 6l2-2',
      arrow:'M5 12h14m-6-6 6 6-6 6', back:'M19 12H5m6 6-6-6 6-6',
      search:'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0m-2 5 6 6',
      external:'M14 4h6v6M20 4l-10 10M10 5H4v15h15v-6',
      list:'M4 5h16M4 12h16M4 19h16',close:'M6 6l12 12M6 18 18 6',
      docs:'M6 3h9l4 4v14H6z M14 3v6h5M9 13h7M9 17h5',
      info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.6'
    };
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  };
  function category(c) {
    if (Object.hasOwn(types,c.kind)) return c.kind;
    if (/open-meteo/i.test(c.provider)) return "weather";
    if (/macro|^cn_|cpi|ppi|pmi|gdp/i.test(c.endpoint)) return "MACRO_SIGNAL";
    if (c.records.some(r=>r.close!=null || r.\u6536\u76d8!=null)) return "MARKET_QUOTE";
    return "other";
  }
  function origin(c) {
    if (c.origin==="live") return t("\u5728\u7ebf\u68c0\u7d22","Online");
    if (c.origin==="cache") return t("\u672c\u5730\u7f13\u5b58","Cache");
    if (c.origin==="seed") return t("\u6f14\u793a\u5feb\u7167","Snapshot");
    if (c.origin==="mixed") return t("\u5728\u7ebf\u4e0e\u672c\u5730","Online & local");
    if (c.simulated) return t("\u6a21\u62df\u6570\u636e","Simulated");
    if (c.provider==="\u81ea\u5b9a\u4e49\u63a5\u53e3") return t("\u8865\u5145\u63a5\u53e3","Supplement");
    return t("\u63a5\u53e3\u8bb0\u5f55","Provider data");
  }
  function cardTitle(c) {
    if (c.type==="POLICY_RISK_NEWS") {
      const title = c.records.at(-1)?.title || c.fact;
      const suffix = " - "+c.instrument;
      return title.endsWith(suffix) ? title.slice(0,-suffix.length) : title;
    }
    if (c.type==="SEC_FILING") return c.instrument+"  "+c.metrics.form+"  "+(c.fact.split(" · ").at(3)||"");
    const names = {
      NFP:["\u7f8e\u56fd\u975e\u519c\u5c31\u4e1a\u589e\u91cf","US nonfarm payrolls"], CPI:["\u7f8e\u56fd CPI \u540c\u6bd4","US CPI YoY"],
      UNRATE:["\u7f8e\u56fd\u5931\u4e1a\u7387","US unemployment rate"],ADP:["\u7f8e\u56fd\u79c1\u8425\u90e8\u95e8\u5c31\u4e1a\u589e\u91cf","US private payrolls"],
      FOMC:["\u8054\u90a6\u57fa\u91d1\u76ee\u6807\u533a\u95f4","Fed funds target"],DGS10:["\u7f8e\u56fd\u5341\u5e74\u671f\u56fd\u503a\u6536\u76ca\u7387","US 10Y Treasury yield"],
      CF0:["\u68c9\u82b1","Cotton"],C0:["\u7389\u7c73","Corn"],M0:["\u8c46\u7c95","Soymeal"],CU0:["\u6caa\u94dc","SHFE copper"],AL0:["\u6caa\u94dd","SHFE aluminium"],
      "CL=F":["WTI \u539f\u6cb9\u671f\u8d27","WTI crude futures"],"^IXIC":["\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570","Nasdaq Composite"],"^NDX":["\u7eb3\u65af\u8fbe\u514b 100","Nasdaq 100"],
      "^GSPC":["\u6807\u666e 500","S&P 500"],"0700.HK":["\u817e\u8baf\u63a7\u80a1","Tencent"],XAUUSD:["\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1","Spot gold"]
    };
    return Object.hasOwn(names,c.endpoint) ? t(...names[c.endpoint])+"  "+c.instrument : c.instrument;
  }
  function describeGap(gap) {
    if(gap.code!=="news_topics" || !gap.detail?.endsWith(" \u7f3a\u5c11\u72ec\u7acb\u7684\u540c\u671f\u62a5\u9053。")) return gap;
    const topics=gap.detail.replace(/ \u7f3a\u5c11\u72ec\u7acb\u7684\u540c\u671f\u62a5\u9053。$/,"").split(" / ");
    const names=new Map([
      ["AI chips semiconductor data center demand",t("AI \u82af\u7247\u4e0e\u6570\u636e\u4e2d\u5fc3\u9700\u6c42","AI chips and data center demand")],
      ["NVIDIA Congress hearing",t("\u82f1\u4f1f\u8fbe\u76f8\u5173\u7684\u7f8e\u56fd\u56fd\u4f1a\u542c\u8bc1\u4f1a","US congressional hearings on NVIDIA")]
    ]);
    const list=topics.map(topic=>names.get(topic)||topic).join(" / ");
    return {...gap,label:t("\u65b0\u95fb\u8986\u76d6\u4e0d\u5168","News coverage"),
      detail:t(`\u672c\u6b21\u68c0\u7d22\u672a\u5355\u72ec\u5339\u914d\u5230\u5173\u4e8e${list}\u7684\u540c\u671f\u62a5\u9053。`,`No separate articles were found for ${list} during this period.`)};
  }
  function model(analysis,visibleIds) {
    const nodes = analysis.template?.nodes||[];
    const sections = analysis.report_sections||[];
    const order = visibleIds ?? (analysis.execution_order?.length ? analysis.execution_order : sections.map(s=>s.node_id));
    const rows = unique(order.map(String)).filter(id=>!nodes.some(n=>String(n.id)===id && n.type==="root")).map((id,i)=>{
      const node = nodes.find(n=>String(n.id)===id);
      const section = sections.find(s=>String(s.node_id)===id);
      const step = analysis.evidence_steps?.find(s=>String(s.state_id)===id);
      return {id,i,name:section?.label || analysis.materials?.[id]?.label || node?.label || id,role:node?.evidence_role,
        section,step,feeds:step?.feeds || node?.feeds || []};
    });
    const cards = evidenceInventory(analysis).map(item=>{
      const c={...item,type:category(item),metrics:item.metrics||{}};
      c.title=cardTitle(c);
      return c;
    });
    cards.forEach((c,i)=>{c.i=i;c.ref="E"+pad(c.catalogId?.slice(1) || i+1);});
    const ranking=evidenceRanking.connect(analysis,rows,cards);
    const gaps=(analysis.evidence_summary?.gaps||[]).filter(g=>
      !["no_match","unreachable","empty_route"].includes(g.code)
      && (g.code!=="unsupported_transition" || analysis.routing?.stop?.action==="evidence")).map(describeGap);
    gaps.push(...evidenceRanking.missing(rows));
    return {rows,cards,gaps,analysis,...ranking,
      bound:rows.filter(r=>r.cards.length).length,
      kinds:unique(cards.map(c=>c.type)),providers:unique(cards.map(c=>c.provider))};
  }
  function tag(key) {
    return `<span class="bv-tag bv-${color(key)}">${label(key)}</span>`;
  }
  function renderNavigation(modal,trace) {
    const {m,rows,hasCitations,hasMatches}=trace;
    const known=hasCitations || hasMatches;
    const title=hasCitations?t("\u5404\u6bb5\u6b63\u6587\u5f15\u7528","Cited by section"):hasMatches?t("\u5404\u6bb5\u6587\u672c\u5339\u914d","Text matches"):t("\u6bb5\u843d\u5019\u9009\u6750\u6599","Section candidates");
    const covered=known?rows.filter(item=>hasCitations?item.cited.length:item.matched.length).length:m.bound;
    const heading=modal.querySelector(".bv-nav h2");
    heading.textContent=m.analysis.retrieving?t("\u5019\u9009\u6750\u6599","Candidates"):title;
    const nav=modal.querySelector(".bv-scopes");
    nav.innerHTML=`<button type="button" data-bv-row="all">${icon("docs")} <strong>${t("\u5168\u90e8\u8bc1\u636e","All evidence")}</strong><b>${m.cards.length}</b></button>
      ${rows.map(item=>{
        const r=item.row;
        const count=!known?r.cards.length:item.tracked?item.cited.length:item.matched.length||"—";
        const tip=known?evidenceTrace.counts(trace,item):t("\u5019\u9009\u6750\u6599","Candidates");
        return `<button type="button" data-bv-row="${r.i}" title="${esc(tip)}"><span>${esc(r.id)}</span><strong>${esc(r.name)}</strong>${r.plan?.needs_direct?`<em class="er-missing">${t("\u7f3a\u76f4\u63a5\u8bc1\u636e","No direct data")}</em>`:""}<b>${count}</b></button>`;
      }).join("")}
      ${known?`<button type="button" data-bv-row="rest" ${trace.rest.length?"":"disabled"}><strong>${evidenceTrace.restLabel(trace)}</strong><b>${trace.rest.length}</b></button>`:""}`;
    const coverage=hasCitations?t("\u542b\u5f15\u7528\u7684\u6bb5\u843d","Sections citing sources"):hasMatches?t("\u5339\u914d\u5230\u539f\u6587\u7684\u6bb5\u843d","With text matches"):t("\u6709\u6750\u6599\u7684\u6bb5\u843d","Sections with data");
    modal.querySelector(".bv-nav footer").innerHTML=`<p>${coverage} <b>${covered} / ${rows.length}</b></p>
      <div><i style="width:${rows.length?100*covered/rows.length:0}%"></i></div>
      <p>${known?evidenceTrace.counts(trace)+" · ":""}${t(`\u53bb\u91cd\u603b\u6570 ${m.cards.length}`,`${m.cards.length} unique items`)}</p>
      <small>${t("\u8de8\u6bb5\u5f15\u7528\u540c\u4e00\u4efd\u6750\u6599，\u5168\u7bc7\u53ea\u8ba1\u4e00\u6b21。","Repeated citations count once across sections.")}</small>`;
    modal.querySelector("[data-er-summary]").innerHTML=evidenceRanking.metrics(m,trace);
  }
  function sectionButton(m,id,item,version=1) {
    const row=m.rows.find(r=>r.id===String(id));
    if(!row) return "";
    const sources=item?.sources||row.cards;
    const kinds=unique(sources.map(c=>c.type));
    const label=item?.tracked?t(`\u6b63\u6587\u5f15\u7528 ${item.cited.length} \u4efd`,`${item.cited.length} cited`):
      item?.matched.length?t(`\u6587\u672c\u5339\u914d ${item.matched.length} \u4efd`,`${item.matched.length} text matches`):t("\u67e5\u770b\u5019\u9009\u6750\u6599","View candidates");
    return `<button type="button" class="bv-section-link" data-bind-open="${row.i}" data-version="${version}">
      ${icon("link")}<b>${label}</b>
      <span class="et-text-count">${t(`\u672c\u6bb5\u6750\u6599 ${sources.length} \u4efd`,`${sources.length} section items`)}</span>
      ${kinds.slice(0,3).map(tag).join("")}${kinds.length>3?`<small>+${kinds.length-3}</small>`:""}${icon("arrow")}</button>`;
  }
  function matrix(m,id,trace) {
    if (!m.rows.length) return "";
    return `<div class="bv-map"><strong>${t("\u6bb5\u843d\u4e0e\u8bc1\u636e\u7c7b\u578b","Section coverage")}</strong>
      <div class="bv-map-scroll"><table><thead><tr><th>${t("\u62a5\u544a\u6bb5\u843d","Section")}</th>${m.kinds.map(k=>`<th>${label(k)}</th>`).join("")}</tr></thead>
      <tbody>${m.rows.map(r=>`<tr class="${r.id===id?"bv-now":""}"><th><button type="button" data-bind-open="${r.i}">${esc(r.id)}　${esc(r.name)}</button></th>${m.kinds.map(k=>{
        const n=trace.rows[r.i].sources.filter(c=>c.type===k).length;
        return `<td>${n?`<button type="button" class="bv-${color(k)}" data-bind-open="${r.i}" data-bind-type="${k}" aria-label="${esc(r.name)} ${label(k)} ${n}">${n}</button>`:"–"}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  }
  function publicUrl(raw) {
    if (!raw) return "";
    try {
      const url=new URL(raw);
      if(url.protocol!=="https:"||url.username||url.password||[...url.searchParams.keys()].some(k=>/key|token|secret|pass|credential|sign/i.test(k))) return "";
      return url.href;
    } catch { return ""; }
  }
  function safeLink(raw,text) {
    const href=publicUrl(raw);
    return href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${icon("external")}</a>`:"";
  }
  function usage(c,row) {
    if (c.simulated) return t("\u6559\u5b66\u6f14\u793a\u4f7f\u7528\u6a21\u62df\u8bb0\u5f55，\u4ec5\u7528\u4e8e\u5c55\u793a\u6bb5\u843d\u4e0e\u8d44\u6599\u7684\u5173\u7cfb。","Simulated training data illustrates the binding process only.");
    if (c.provider==="\u81ea\u5b9a\u4e49\u63a5\u53e3") return t("\u8865\u5145\u63a5\u53e3\u7684\u8bb0\u5f55\u4f1a\u9644\u5230\u5404\u6267\u884c\u6bb5\u843d，\u8bf7\u9010\u6bb5\u6838\u5b9e\u76f8\u5173\u6027。","Supplemental records are shared across executed sections. Check relevance for each.");
    switch(c.type) {
      case "MARKET_QUOTE":
        if (row?.role==="conclusion") return t("\u672c\u6bb5\u7528\u9996\u5c3e\u6536\u76d8\u4ef7\u5224\u65ad\u65b9\u5411。\u4ec5\u51ed\u6536\u76d8\u53d8\u5316\u65e0\u6cd5\u786e\u8ba4\u6da8\u8dcc\u539f\u56e0。","This section compares closing prices. A change alone cannot identify its cause.");
        return t("\u7528\u4e8e\u6838\u5bf9\u4ef7\u683c、\u6ce2\u52a8\u533a\u95f4\u548c\u53ef\u7528\u7684\u6210\u4ea4\u91cf。\u5355\u65e5\u53d8\u5316\u9700\u4e0e\u524d\u4e00\u4ea4\u6613\u65e5\u6536\u76d8\u6bd4\u8f83。","Checks prices, the trading range and available volume. A daily change requires the prior close.");
      case "MACRO_SIGNAL":return t("\u63d0\u4f9b\u7ecf\u6d4e\u80cc\u666f。\u6838\u5bf9\u7edf\u8ba1\u671f\u548c\u516c\u5e03\u65e5，\u907f\u514d\u628a\u540e\u6765\u4fee\u8ba2\u7684\u6570\u636e\u5f53\u4f5c\u5f53\u65f6\u7684\u5df2\u77e5\u503c。","Provides economic context. Check reference periods, publication dates and revisions.");
      case "SEC_FILING":return t("\u6838\u5bf9\u516c\u53f8\u62ab\u9732\u7684\u4e8b\u9879\u548c\u8d22\u52a1\u671f\u95f4。\u4e34\u65f6\u516c\u544a\u7684\u9879\u76ee\u4ee3\u7801\u4e0d\u8db3\u4ee5\u786e\u8ba4\u5177\u4f53\u4eba\u5458\u7684\u4efb\u514d。","Check the disclosed event and fiscal period. An item code alone does not establish a personnel change.");
      case "POLICY_RISK_NEWS":return t("\u63d0\u4f9b\u540c\u671f\u4e8b\u4ef6\u7ebf\u7d22。\u6807\u9898\u6309 UTC \u65e5\u671f\u5bf9\u7167\u884c\u60c5，\u4e0d\u80fd\u5355\u72ec\u8bc1\u660e\u6d88\u606f\u5148\u540e\u6216\u4ef7\u683c\u53d8\u52a8\u539f\u56e0。","Headlines provide context. UTC-date alignment alone does not establish event order or causation.");
      case "ETF_HOLDINGS":return t("\u4ec5\u53cd\u6620\u62ab\u9732\u65f6\u70b9\u7684\u6301\u4ed3\u6743\u91cd。\u524d\u5217\u6301\u4ed3\u4e2d\u672a\u5217\u51fa\u7684\u80a1\u7968\u4ecd\u53ef\u80fd\u88ab\u6301\u6709。","Weight as disclosed. Absence from a partial holdings list does not imply zero exposure.");
      case "FARM_BALANCE":return t("\u53cd\u6620\u4e2d\u56fd\u5e02\u573a\u5e74\u5ea6\u4f9b\u9700\u9884\u6d4b。\u4f9b\u7ed9\u770b\u4ea7\u91cf、\u8fdb\u53e3\u548c\u5e93\u5b58，\u9700\u6c42\u770b\u6d88\u8d39，\u4e0d\u80fd\u63a8\u65ad\u5f53\u6708\u5b9e\u6d4b\u503c。","China marketing-year projections distinguish supply from use. They do not measure monthly actuals.");
      case "SUPPLY_DEMAND":return t("\u7528\u4e8e\u6bd4\u8f83\u4e0a\u671f\u6240\u6ce8\u518c\u4ed3\u5355。\u53ea\u6709\u57fa\u51c6\u65e5\u76f8\u9694\u6574\u4e03\u5929\u624d\u8ba1\u7b97\u5468\u73af\u6bd4。","Compares SHFE warrants. Weekly changes require an exact seven-day baseline.");
      case "weather":return t("ERA5 \u7f51\u683c\u518d\u5206\u6790\u7528\u4e8e\u590d\u76d8\u5386\u53f2\u5929\u6c14，\u4e0e\u5355\u4e2a\u6c14\u8c61\u7ad9\u7684\u89c2\u6d4b\u53ef\u80fd\u4e0d\u540c。","ERA5 is gridded historical reanalysis and may differ from station observations.");
      default:return t("\u6838\u5bf9\u8bb0\u5f55\u7684\u65e5\u671f、\u5bf9\u8c61\u548c\u5355\u4f4d，\u518d\u5224\u65ad\u662f\u5426\u9002\u7528\u4e8e\u672c\u6bb5。","Check the date, subject and units before interpreting this item.");
    }
  }
  function scopeNote(row) {
    const notes={
      price:["\u5bf9\u7167\u533a\u95f4\u9ad8\u4f4e\u70b9、\u6536\u76d8\u53d8\u5316\u548c\u6210\u4ea4\u91cf。","Check extrema, closing prices and volume."],
      review:["\u6bd4\u8f83\u540c\u4e00\u5e02\u573a\u53e3\u5f84\u4e0b\u7684\u9996\u5c3e\u6536\u76d8\u4ef7。","Compare closing prices over the same window."],
      facts:["\u6838\u5bf9\u62ab\u9732\u65e5\u671f\u548c\u62a5\u9053\u65f6\u95f4，\u533a\u5206\u516c\u544a\u4e0e\u65b0\u95fb。","Check dates and distinguish filings from headlines."],
      risk:["\u7528\u5df2\u77e5\u4e8b\u4ef6\u8bf4\u660e\u98ce\u9669，\u4fdd\u7559\u4e0d\u786e\u5b9a\u6027。","Identify risks while preserving uncertainty."],
      conclusion:["\u7efc\u5408\u5df2\u6709\u8d44\u6599，\u68c0\u67e5\u5224\u65ad\u7684\u4f9d\u636e。","Review the combined evidence for this conclusion."],
      background:["\u4ea4\u4ee3\u89c2\u5bdf\u8303\u56f4\u548c\u540c\u671f\u5e02\u573a\u80cc\u666f。","Establish the time window and market context."],
      farm_supply:["\u6838\u5bf9\u5e02\u573a\u5e74\u5ea6\u4ea7\u91cf、\u8fdb\u53e3\u548c\u671f\u672b\u5e93\u5b58。","Review production, imports and ending stocks."],
      farm_demand:["\u6838\u5bf9\u56fd\u5185\u6d88\u8d39\u548c\u5df2\u62ab\u9732\u7684\u7528\u9014\u5206\u9879。","Check domestic use and available breakdowns."],
      fund:["\u6838\u5b9e\u57fa\u91d1\u6301\u6709\u7684\u6807\u7684、\u6743\u91cd\u548c\u62ab\u9732\u65f6\u95f4。","Verify holdings, weights and disclosure dates."],
      macro:["\u533a\u5206\u7edf\u8ba1\u6708\u4efd\u4e0e\u5bf9\u5916\u516c\u5e03\u65e5\u671f。","Distinguish reference months from release dates."],
      supply:["\u6838\u5bf9\u4ed3\u5355\u6570\u91cf\u548c\u53ef\u6bd4\u7684\u57fa\u51c6\u65e5\u671f。","Check warrants and comparable baseline dates."]
    };
    if(!row || !Object.hasOwn(notes,row.role)) return "";
    return `<p class="bv-purpose">${t(...notes[row.role])}</p>`;
  }
  function chart(c) {
    if(c.type!=="MARKET_QUOTE") return "";
    const points=c.records.map(r=>({d:recordPeriod(r),v:r.close??r.\u6536\u76d8}))
       .filter(r=>r.d && r.v!=null && r.v!=="" && Number.isFinite(Number(r.v))).sort((a,b)=>periodSortKey(a.d).localeCompare(periodSortKey(b.d)));
    if(points.length<2) return "";
    const vals=points.map(r=>Number(r.v)),min=Math.min(...vals),max=Math.max(...vals);
    const y=v=>max===min?49:89-80*(v-min)/(max-min);
    const path=vals.map((v,i)=>`${i?"L":"M"}${5+i*390/(vals.length-1)},${y(v)}`).join(" ");
    const text=t("\u6536\u76d8\u4ef7","Close")+"  "+(c.metrics.unit||"")+"    "+points.length+t(" \u4e2a\u4ea4\u6613\u65e5"," sessions");
    return `<div class="bv-chart"><div><strong>${esc(text)}</strong><span>${t("\u4ec5\u6309\u7559\u5b58\u8bb0\u5f55\u7ed8\u5236","Retained records only")}</span></div>
      <svg viewBox="0 0 400 98" role="img" aria-label="${esc(text)}" preserveAspectRatio="none">
      <defs><linearGradient id="bvFill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#16a394" stop-opacity=".22"/><stop offset="1" stop-color="#16a394" stop-opacity=".02"/></linearGradient></defs>
      <path stroke="#d6e5e2" d="M5 9H395 M5 49H395 M5 89H395" stroke-dasharray="3 4"/>
      <path d="${path} V96 H5 Z" fill="url(#bvFill)"/>
      <path d="${path}" stroke="#00796d" stroke-width="2.3" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      <circle cx="5" cy="${y(vals[0])}" r="3.5" fill="#00796d"/><circle cx="395" cy="${y(vals.at(-1))}" r="3.5" fill="#00796d"/></svg>
      <div><span>${esc(points[0].d)}</span><span>${esc(points.at(-1).d)}</span></div></div>`;
  }
  function yieldWindow(c) {
    if(c.type!=="MACRO_SIGNAL" || c.endpoint!=="DGS10" || c.records.length<2) return {};
    const first=c.records[0],last=c.records.at(-1),base=c.metrics.comparison_date;
    if(!first.date || !last.date || first.date>=last.date || !Number.isFinite(first.value) || !Number.isFinite(last.value)) return {};
    const prior=c.contextRecords.find(r=>r.date===base && Number.isFinite(r.value));
    const bp=n=>(n>0?"+":"")+Number(n.toFixed(2))+" bp";
    const line=(label,start,delta)=>`<div><b>${label}</b><strong>${bp(delta)}</strong>
      <span>${esc(start.date)} · ${start.value.toFixed(2)}%　→　${esc(last.date)} · ${last.value.toFixed(2)}%</span></div>`;
    const compared=!!prior && base<first.date && c.metrics.published===last.date && Number.isFinite(c.metrics.period_delta_bps);
    const html=`<div class="et-window">${line(t("\u533a\u95f4\u9996\u65e5\u5230\u672b\u65e5","First to last observation"),first,(last.value-first.value)*100)}
      ${compared?line(t("\u671f\u524d\u57fa\u7ebf\u5230\u672b\u65e5","Prior baseline to last observation"),prior,c.metrics.period_delta_bps):""}</div>`;
    return {html,compared};
  }
  function metrics(c,windowShown) {
    const v=c.metrics,fields=[];
    const add=(zh,en,value,unit="")=>{if(value!=null && value!=="")fields.push([t(zh,en),String(value)+(unit?" "+unit:"")]);};
    const pct=n=>n==null?null:`${Number(n)>0?"+":""}${Number(n).toFixed(2)}%`;
    if(c.type==="MARKET_QUOTE") {
      add("\u671f\u521d\u6536\u76d8","First close",v.open_close,v.unit);
      add("\u671f\u672b\u6536\u76d8","Last close",v.end_close,v.unit);
      add("\u533a\u95f4\u6da8\u8dcc\u5e45","Return",pct(v.pct_change));
      add("\u8fd1\u4e03\u65e5\u6210\u4ea4\u91cf\u73af\u6bd4","7-day volume change",pct(v.volume_wow_pct));
      add("\u533a\u95f4\u6700\u9ad8","Period high",v.period_high,v.high_date);
      add("\u533a\u95f4\u6700\u4f4e","Period low",v.period_low,v.low_date);
      add("\u524d\u6536\u76d8\u65e5","Prior session",v.previous_close_date);
      add("\u5f53\u65e5\u6da8\u8dcc","Daily change",pct(v.same_date_change_pct));
      add("\u76f8\u5bf9 "+v.comparison_symbol,"Relative to "+v.comparison_symbol,v.relative_return_pp,t("\u4e2a\u767e\u5206\u70b9","pp"));
    } else if(c.type==="SEC_FILING"){
      add("\u7533\u62a5\u65e5","Filing date",c.queryDate);add("\u6587\u4ef6\u7c7b\u578b","Form",v.form);
      if (v.period_start) add("\u8d22\u52a1\u671f\u95f4","Fiscal period",v.period_start+" — "+v.period_end);
      add("\u516c\u544a\u9879\u76ee","Items",v.items);
      for (const [zh,en,val] of [["\u8425\u6536","Revenue",v.revenue_usd],["\u51c0\u5229\u6da6","Net income",v.net_income_usd]]) {
        if(val!=null)add(zh,en,Number(val).toLocaleString("en-US"),"USD");
      }
    } else if(c.type==="POLICY_RISK_NEWS") {
      add("\u53d1\u5e03\u65b9","Publisher",c.instrument);
      add("\u4e0a\u6b21\u6536\u76d8\u65e5","Prior session",v.previous_close_date);
      add("\u5bf9\u7167\u6807\u7684","Compared with",v.comparison_symbol);
      add("\u540c\u65e5\u6da8\u8dcc","Same-day change",pct(v.same_date_change_pct));
    } else if(c.type==="ETF_HOLDINGS") {
      add("\u57fa\u91d1","Fund",c.endpoint);add("\u6301\u4ed3\u6807\u7684","Holding",v.ticker);
      add("\u62ab\u9732\u6743\u91cd","Weight",v.weight_pct==null?null:Number(v.weight_pct).toFixed(4)+"%");
      add("\u6301\u4ed3\u65e5\u671f","As of",c.queryDate);
    } else if(c.type==="MACRO_SIGNAL") {
      const jobs=t("\u5343\u4eba","thousand jobs");
      const unit=v.delta_unit==="k"?jobs:"%";
      const movement=v.delta_unit==="pp"?t("\u4e2a\u767e\u5206\u70b9","pp"):v.delta_unit==="k"?jobs:v.delta_unit;
      add("\u7edf\u8ba1\u671f","Period",v.period);add("\u516c\u5e03\u65e5","Published",v.published);
      add("\u6240\u89c1\u7248\u672c","Vintage",v.vintage);
      add("\u672c\u671f\u6570\u503c","Latest",v.lower==null?v.latest_value:v.lower+"% – "+v.latest_value,unit);
      add(v.lower==null?"\u4e0a\u4e00\u671f":"\u4e0a\u671f\u4e0a\u9650",v.lower==null?"Previous":"Previous upper bound",v.prev_value,unit);
      add(v.lower==null?"\u8f83\u4e0a\u671f\u53d8\u5316":"\u4e0a\u9650\u53d8\u5316",v.lower==null?"Change vs previous":"Upper bound change",v.delta_bps_or_pct,movement);
      if(!windowShown) {
        add("\u6bd4\u8f83\u57fa\u51c6\u65e5","Comparison date",v.comparison_date);
        add("\u76f8\u5bf9\u57fa\u51c6\u65e5\u53d8\u5316","Change vs baseline",v.period_delta_bps,"bp");
      }
    } else if(c.type==="FARM_BALANCE") {
      add("\u5e02\u573a\u5e74\u5ea6\u9884\u6d4b","Marketing year forecast",v.season);
      add("\u4ea7\u91cf","Production",v.production,v.unit);
      add("\u8fdb\u53e3","Imports",v.imports,v.unit);
      add("\u671f\u672b\u5e93\u5b58","Ending stocks",v.ending_stocks,v.unit);
      add("\u56fd\u5185\u6d88\u8d39","Domestic use",v.domestic_use,v.unit);
      add("\u5176\u4e2d\u9972\u6599\u7528\u91cf","Of which feed",v.feed,v.unit);
    } else if(c.type==="SUPPLY_DEMAND") {
      const unit=["AU0","AG0"].includes(c.endpoint)?"kg":"t";
      add("\u6ce8\u518c\u4ed3\u5355","Warrants",v.latest_inventory,unit);
      add("\u8f83\u4e0a\u5468\u589e\u51cf","Weekly change",v.inventory_change,unit);
      add("\u5468\u73af\u6bd4","Week on week",pct(v.inventory_wow_pct));
      add("\u5176\u4ed6\u6bd4\u8f83\u65e5\u671f","Alternative date",v.alternate_base_date);
      add("\u8be5\u65e5\u4ed3\u5355","Warrants on that date",v.alternate_base_inventory,unit);
      add("\u4e0e\u8be5\u65e5\u5dee\u503c","Difference vs that date",v.alternate_change,unit);
    }
    return fields.length?`<dl class="bv-numbers">${fields.map(([k,val])=>`<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join("")}</dl>`:"";
  }
  function recordTable(c,baseline) {
    const entries=baseline?c.contextRecords:c.records;
    if(!entries.length)return `<p class="bv-muted">${t("\u5f53\u524d\u4efb\u52a1\u672a\u4fdd\u7559\u8fd9\u7c7b\u660e\u7ec6。","No details retained for this view.")}</p>`;
    const rows=entries.map(r=>r.record && typeof r.record==="object"?{...r.record,weight:r.weight}:r);
    const columns=unique(rows.flatMap(r=>Object.keys(r))).filter(k=> !/secret|token|passw|authorization|api.?key|^(url|link|source_url)$/i.test(k));
    const priority=["date","trade_date","month","weight","close","high","low","volume","value","ticker","weight_pct","period"];
    const keys=[...priority.filter(k=>columns.includes(k)),...columns.filter(k=>!priority.includes(k))];
    const localized={date:t("\u65e5\u671f","Date"),weight:t("\u6743\u91cd","Weight"),currency:t("\u5e01\u79cd","Currency"),value:t("\u6570\u503c","Value"),
      period:t("\u7edf\u8ba1\u671f","Period"),ticker:t("\u6807\u7684","Ticker"),weight_pct:t("\u6301\u4ed3\u6743\u91cd (%)","Weight (%)"),title:t("\u6807\u9898","Title"),publisher:t("\u53d1\u5e03\u65b9","Publisher"),
      season:t("\u5e02\u573a\u5e74\u5ea6","Marketing year"),unit:t("\u5355\u4f4d","Unit"),product:t("\u4ea7\u54c1","Product"),production:t("\u4ea7\u91cf","Production"),
      imports:t("\u8fdb\u53e3","Imports"),ending_stocks:t("\u671f\u672b\u5e93\u5b58","Ending stocks"),domestic_use:t("\u56fd\u5185\u6d88\u8d39","Domestic use"),feed:t("\u9972\u6599\u7528\u91cf","Feed"),
      revenue_usd:t("\u8425\u6536（\u7f8e\u5143）","Revenue (USD)"),net_income_usd:t("\u51c0\u5229\u6da6（\u7f8e\u5143）","Net income (USD)"),
      form:t("\u7533\u62a5\u7c7b\u578b","Form"),release_date:t("\u516c\u5e03\u65e5","Released"),period_end:t("\u671f\u672b","Period end"),period_start:t("\u671f\u521d","Period start")};
    const txt=k=>Object.hasOwn(localized,k)?localized[k]:signalLabel(k);
    const render=r=>keys.map(k=>{
      const v=r[k];
      const text=typeof v==="number" && Number.isFinite(v)
        ? v.toLocaleString("en-US",{maximumFractionDigits:Math.abs(v)<0.001?9:4})
        : v==null?"—":typeof v==="object"?JSON.stringify(v):v;
      return `<td${typeof v==="number"?` title="${esc(v)}"`:""}>${esc(text)}</td>`;
    }).join("");
    const note=baseline?t("\u57fa\u7ebf\u4ec5\u7528\u4e8e\u6bd4\u8f83。\u6743\u91cd\u6309\u5f53\u524d\u63a5\u53e3\u8fd4\u56de\u503c\u5c55\u793a。","For comparison only. Weights are supplied by this retrieval path."):
      t(`\u7559\u5b58 ${rows.length} \u6761\u8bb0\u5f55`,`${rows.length} retained record${rows.length===1?"":"s"}`)+(c.count>rows.length?t(`，\u539f\u59cb\u7edf\u8ba1\u5171 ${c.count} \u6761`,` out of ${c.count}`):"");
    if(rows.length===1) return `<p class="bv-muted">${note}</p><dl class="bv-fields">${keys.map(k=>`<div><dt>${esc(txt(k))}</dt><dd>${esc(rows[0][k]??"—")}</dd></div>`).join("")}</dl>`;
    return `<p class="bv-muted">${note}${c.metrics.unit?`　${esc(c.metrics.unit)}`:""}</p><div class="bv-scroll" tabindex="0"><table><thead><tr>${keys.map(k=>`<th>${esc(txt(k))}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r=>`<tr>${render(r)}</tr>`).join("")}</tbody></table></div>`;
  }
  function relatedSections(trace,card,row) {
    const cited=trace.citedBy.get(card)||[], matched=trace.matchedBy.get(card)||[];
    const others=card.usedBy.filter(r=>!cited.includes(r)&&!matched.includes(r));
    const links=(title,items)=>!items.length?"":`<div class="bv-related"><strong>${title}</strong>
      <div>${items.map(r=>`<button type="button" data-bv-related="${r.i}" aria-pressed="${r===row}">${esc(r.id)}　${esc(r.name)}</button>`).join("")}</div></div>`;
    return links(t("\u5f15\u7528\u6bb5\u843d","Cited in"),cited)+links(t("\u6587\u672c\u5339\u914d","Text matches"),matched)+
      links(t("\u5019\u9009\u6bb5\u843d","Candidates for"),others);
  }
  function usageCount(trace,c,row) {
    const count=trace.citedBy.get(c)?.length || 0;
    if(count) {
      if(row && !trace.citedBy.get(c).includes(row)) return t(`\u5176\u4ed6 ${count} \u6bb5\u5f15\u7528`,`Cited in ${count} other sections`);
      return t(`\u5168\u7bc7 ${count} \u6bb5\u5f15\u7528`,`Cited in ${count} sections`);
    }
    const matches=trace.matchedBy.get(c)?.length || 0;
    if(matches) return t(`\u5168\u7bc7 ${matches} \u6bb5\u5339\u914d`,`Matched in ${matches} sections`);
    if(trace.hasCitations) return t("\u65e0\u5f15\u7528\u6807\u6ce8","No citation");
    return t("\u5019\u9009\u6750\u6599","Candidate");
  }
  function renderList(results,row,trace,scope) {
    const group=trace.rows[row?.i] || trace;
    const split=results.findIndex(c=>!group.mentioned.has(c));
    const remaining=row && group.tracked?t("\u672c\u6bb5\u672a\u5f15\u7528","Not cited here"):evidenceTrace.restLabel(trace,group);
    return results.map((c,i)=>{
      const divider=scope==="all" && i===split && split>0?
        `<div class="et-separator">${remaining}${results.length===group.sources.length?" · "+(results.length-split):""}</div>`:"";
      return divider+`<button type="button" data-bv-card="${c.i}">
        <span class="bv-line">${tag(c.type)}<span class="bv-id">${c.ref}</span>${evidenceTrace.badge(trace,row,c)}${evidenceRanking.label(c,row)}<time>${esc(c.queryDate)}</time></span>
        <strong>${esc(c.title)}</strong>
        <span class="bv-line"><span>${esc(c.type==="POLICY_RISK_NEWS"?c.instrument:c.provider)}</span><small>${usageCount(trace,c,row)}</small></span>
        </button>`;
    }).join("");
  }
  function detail(c,row,tab,trace,quoteIndex) {
    if(!c)return `<div class="bv-empty">${icon("docs")}${t("\u9009\u62e9\u4e00\u6761\u8bc1\u636e\u67e5\u770b\u8be6\u60c5","Select an item to inspect")}</div>`;
    const tabs=[t("\u6458\u8981","Summary"),t(`\u8bb0\u5f55 ${c.records.length}`,`Records ${c.records.length}`),t(`\u57fa\u7ebf ${c.contextRecords.length}`,`Baseline ${c.contextRecords.length}`)];
    const text=c.fact || bindingSignals(c);
    const rates=yieldWindow(c);
    const urls=[safeLink(c.sourceUrl,t("\u67e5\u770b\u539f\u6587","Source")),safeLink(c.metrics.alternate_source_url,t("\u6bd4\u8f83\u65e5\u6765\u6e90","Baseline source")),
        safeLink(c.metrics.period_source_url,t("\u53d1\u5e03\u65e5\u5386","Calendar")),safeLink(c.priceSource,t("\u884c\u60c5\u6765\u6e90","Price source"))].join("");
    const current=row||trace.citedBy.get(c)?.[0]||trace.matchedBy.get(c)?.[0]||c.usedBy[0];
    return `<div class="bv-detail-top"><span class="bv-id">${c.ref}</span>${tag(c.type)}<span>${origin(c)}</span></div>
      <h2>${esc(c.title)}</h2>
      <div class="bv-provenance"><span>${esc(c.provider)}　${esc(c.queryDate)}</span>${urls}</div>
      ${evidenceRanking.detail(c,row)}
      ${relatedSections(trace,c,row)}
      ${evidenceTrace.excerpts(trace,row,c,quoteIndex)}
      <div class="bv-tabs">${tabs.map((name,i)=>`<button type="button" data-bv-tab="${i}" aria-pressed="${tab===i}" ${i===1&&!c.records.length||i===2&&!c.contextRecords.length?"disabled":""}>${name}</button>`).join("")}</div>
      ${tab===0?`${rates.html || ""}<p class="bv-fact">${esc(text)}</p>${metrics(c,rates.compared)}${chart(c)}
        <div class="bv-why"><b>${icon("info")}${t("\u8fd9\u6761\u8bc1\u636e\u80fd\u8bf4\u660e\u4ec0\u4e48","How to interpret this evidence")}</b><p>${esc(usage(c,current))}</p></div>`:recordTable(c,tab===2)}
      <p class="bv-muted">${t("\u7ed1\u5b9a\u8868\u793a\u8be5\u6bb5\u53ef\u4f7f\u7528\u8fd9\u6761\u8d44\u6599，\u4e0d\u80fd\u636e\u6b64\u8ba4\u5b9a\u6bcf\u53e5\u8bdd\u5747\u6709\u6765\u6e90\u652f\u6301。","Linked items were available to this section. Individual sentences may require further verification.")}</p>`;
  }

  function audit(m,trace) {
    const runtime=m.analysis.runtime?.evidence || m.analysis.runtime?.ifind || {};
    const providers=runtime.providers||{};
    // Holding requests share one connector log. The cards retain the individual publisher.
    const shared="State Street / Stock Analysis";
    const loggedAs=c=>c.type==="ETF_HOLDINGS" && providers[shared] &&
      ["State Street","Stock Analysis"].includes(c.provider) ? shared : c.provider;
    const names=unique([...m.cards.map(loggedAs),...Object.keys(providers)]);
    return `<section class="bv-audit">
      <h2>${t("\u8bc1\u636e\u7f3a\u53e3","Evidence gaps")}　${m.gaps.length}</h2>
      ${m.gaps.map(g=>`<div class="bv-warning">${g.sectionIndex!=null?`<button type="button" data-bind-open="${g.sectionIndex}">${esc(g.label)} ↗</button>`:`<b>${esc(g.label)}</b>`}<p>${esc(g.detail)}</p></div>`).join("")||`<p>${t("\u672c\u6b21\u68c0\u7d22\u6ca1\u6709\u8fd4\u56de\u7f3a\u53e3\u63d0\u793a。\u4ecd\u9700\u6309\u539f\u59cb\u8d44\u6599\u6838\u5bf9\u91cd\u8981\u7ed3\u8bba。","No gaps reported. Check important conclusions against the originals.")}</p>`}
      ${!IS_GITHUB_PAGES && m.gaps.length?`<button type="button" data-bv-supply>${t("\u9009\u62e9\u6216\u8865\u5145\u8bc1\u636e\u6e90","Configure sources")} ${icon("arrow")}</button>`:""}
      ${evidenceTrace.journal(trace)}
      <h2>${t("\u6765\u6e90\u4e0e\u53d6\u6570\u8bb0\u5f55","Sources & retrieval log")}</h2>
      <div class="bv-scroll"><table><thead><tr><th>${t("\u6765\u6e90","Source")}</th><th>${t("\u6750\u6599\u4efd\u6570","Items")}</th><th>${t("\u8bf7\u6c42\u6570","Requests")}</th><th>${t("\u5f02\u5e38\u6570","Errors")}</th></tr></thead>
      <tbody>${names.map(name=>{
        const p=providers[name]||{};
          return `<tr><td>${esc(name)}</td><td>${m.cards.filter(c=>loggedAs(c)===name).length}</td><td>${esc(p.calls??"—")}</td><td>${esc(p.errors?.length??"—")}</td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="bv-muted">${t("\u8bf7\u6c42\u6570\u6309\u63a5\u53e3\u65e5\u5fd7\u7edf\u8ba1，\u53ef\u80fd\u547d\u4e2d\u7f13\u5b58。\u672a\u8fd4\u56de\u65e5\u5fd7\u65f6\u663e\u793a\u6a2a\u7ebf。","Request counts may include cache hits. A dash means no log was returned.")}</p>
      ${matrix(m,null,trace)}
    </section>`;
  }
  // Render in the Evidence tab. Keep the current filter and selection when a
  // streaming snapshot is replaced by the completed analysis.
  function mount(host,m,previous={}) {
    let trace=evidenceTrace.build(m,previous.version);
    let scope=previous.scope || "all", quoteIndex=previous.quoteIndex ?? -1;
    let row=m.rows.find(r=>r.id===previous.row) || null;
    // If a user was looking at the preview, show the first citation once the report arrives.
    const justPublished=trace.published && previous.published===false;
    let chosen=justPublished?null:(m.cards.find(c=>previous.chosenId && c.catalogId===previous.chosenId) || m.cards.find(c=>c.key===previous.chosen) || null);
    let tab=previous.tab||0,showAudit=previous.audit??!m.cards.length,results=[];
    const modal=document.createElement("div");
    modal.className="bv-dialog embedded-browser";
    host.replaceChildren(modal);
    const range=m.analysis.constraints?.time_range?.replace(" to "," — ")||m.analysis.date||"";
    const receipt=modelEvidenceLabel(m.analysis.generation_summary?.model_input);
    if(m.ranked) modal.classList.add("er-ranked");
    modal.innerHTML=`<header class="bv-header">
      <h3 id="bvTitle">${m.analysis.retrieving?t("\u68c0\u7d22\u4e2d\u7684\u5019\u9009\u8d44\u6599","Retrieval in progress"):t("\u8bc1\u636e\u7ed1\u5b9a","Evidence links")}</h3>
      ${trace.versions.length>1?`<select class="et-version" aria-label="${t("\u62a5\u544a\u7248\u672c","Report version")}">${trace.versions.map(v=>`<option value="${Number(v.version)}">V${Number(v.version)}</option>`).join("")}</select>`:""}<span class="bv-range">${esc(range)}　·　${t(`${m.providers.length} \u4e2a\u6765\u6e90`,`${m.providers.length} sources`)}</span>
      <button type="button" data-bv-audit class="${m.gaps.length?"bv-has-gaps":""}">${icon("list")} <span data-audit-label>${t("\u68c0\u7d22\u8bb0\u5f55","Retrieval log")}</span>${m.gaps.length?`<b>${m.gaps.length} ${t("\u9879\u7f3a\u53e3","gaps")}</b>`:""}</button>
      <button type="button" data-er-lang data-language-toggle>${t("English","\u4e2d\u6587")}</button>
      <button type="button" data-er-wide aria-pressed="${els.currentTurn.classList.contains("er-expanded")}"><span>${t("\u5c55\u5f00","Expand")} ⛶</span><span>${t("\u6536\u8d77","Close")} ×</span></button>
    </header>
      <div data-er-summary></div>
      ${receipt?'<div class="bv-receipt">'+esc(receipt)+'</div>':""}
      <div class="et-flow"></div>
      <div class="bv-body">
        <nav class="bv-nav" aria-label="${t("\u62a5\u544a\u6bb5\u843d","Report sections")}">
          <h2></h2><div class="bv-scopes"></div><footer></footer>
        </nav>
        <section class="bv-master">
          <header><div class="bv-context"></div><div class="et-filters"></div>
            <label>${icon("search")}<input type="search" placeholder="${t("\u641c\u7d22\u6807\u7684、\u6807\u9898\u6216\u6765\u6e90","Search symbol, title or source")}" aria-label="${t("\u641c\u7d22\u8bc1\u636e","Search evidence")}"></label>
            <div class="bv-filters"><select aria-label="${t("\u8bc1\u636e\u7c7b\u578b","Evidence type")}"></select><select aria-label="${t("\u8d44\u6599\u6765\u6e90","Provider")}"></select></div>
          </header>
          <div class="bv-list"></div><details class="bv-snippet" hidden></details>
        </section>
        <section class="bv-reader"><button type="button" data-bv-list>${icon("back")} ${t("\u8fd4\u56de\u5217\u8868","Back to list")}</button><div class="bv-content"></div></section>
        <section class="bv-log" hidden></section>
      </div>`;
    renderNavigation(modal,trace);
    const $=s=>modal.querySelector(s);
    const search=$("input"),[kind,provider]=modal.querySelectorAll(".bv-filters select");
    const list=$(".bv-list"),reader=$(".bv-reader"),log=$(".bv-log");
    const group=()=>trace.rows[row?.i] || trace;
    function populate(type="") {
      const scoped=group().sources;
      const fill=(el,title,values,caption)=>{ el.replaceChildren(new Option(title,""), ...values.map(v=>new Option(caption(v),v))); };
      fill(kind,t("\u5168\u90e8\u7c7b\u578b","All types"),unique(scoped.map(c=>c.type)),label);
      fill(provider,t("\u5168\u90e8\u6765\u6e90","All sources"),unique(scoped.map(c=>c.provider)),s=>s);
      if(type && [...kind.options].some(o=>o.value===type)) kind.value=type;
      search.value="";
    }
    function paintDetail() {
      list.querySelectorAll("[data-bv-card]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.bvCard)===chosen?.i)));
      $(".bv-content").innerHTML=detail(chosen,row,tab,trace,quoteIndex);
      reader.scrollTop=0;
    }
    function paint() {
      modal.classList.toggle("bv-auditing",showAudit);
      log.hidden=!showAudit;
      $("[data-bv-audit]").setAttribute("aria-pressed",String(showAudit));
      if(scope!=="all" && !group()[scope]) scope="all";
      const navKey=row?String(row.i):scope==="rest"?"rest":"all";
      modal.querySelectorAll("[data-bv-row]").forEach(b=>b.setAttribute("aria-pressed",String(!showAudit&&b.dataset.bvRow===navKey)));
      $("[data-audit-label]").textContent=showAudit?t("\u8fd4\u56de\u8bc1\u636e","Back to evidence"):t("\u68c0\u7d22\u8bb0\u5f55","Retrieval log");
      $(".et-flow").hidden=showAudit;
      $(".et-flow").innerHTML=evidenceTrace.flow(trace,row,scope);
      if(showAudit) {log.innerHTML=audit(m,trace);log.scrollTop=0;return;}
      const query=search.value.trim().toLowerCase();
      const scoped=scope==="all"?group().sources:group()[scope];
      $(".et-filters").innerHTML=evidenceTrace.filters(trace,row,scope);
      results=scoped.filter(c=>(!kind.value||kind.value===c.type)&&(!provider.value||provider.value===c.provider)
        && (!query||[c.ref,c.title,c.endpoint,c.fact,c.provider,c.queryDate,label(c.type)].join(" ").toLowerCase().includes(query)));
      if(!results.includes(chosen)) chosen=results[0]||null;
      const missing=(row?.plan?[]:(row?.feeds||[])).filter(k=>types[k]&&!group().sources.some(c=>c.type===k));
      const route=row?.step?.reason;
      $(".bv-context").innerHTML=`<h2>${esc(row?.name||(scope==="rest"?evidenceTrace.restLabel(trace):t("\u5168\u90e8\u8bc1\u636e","All evidence")))}<span aria-live="polite">${results.length} / ${scoped.length}</span></h2>
        ${row?.plan?evidenceRanking.context(row):scopeNote(row)}
        ${missing.length?`<button type="button" data-bv-audit>${t("\u672a\u7ed1\u5b9a ","Missing ")}${esc(missing.map(label).join(" / "))}</button>`:""}
        ${route?`<small>${t("\u8f6c\u79fb\u4f9d\u636e","Transition")}　${esc(route)}</small>`:""}`;
      const snippet=$(".bv-snippet");
      const reportText=trace.rows[row?.i]?.section?.content;
      snippet.hidden=!reportText||m.analysis.report_status==="blocked";
      snippet.innerHTML=snippet.hidden?"":`<summary>${t("\u6bb5\u843d\u539f\u6587","Section text")}</summary><p>${esc(reportText)}</p>`;
      list.innerHTML=renderList(results,row,trace,scope) || `<div class="bv-empty">${icon("search")}${scoped.length?t("\u6ca1\u6709\u7b26\u5408\u6761\u4ef6\u7684\u8bc1\u636e","No matches"):t("\u672c\u6bb5\u6682\u672a\u7ed1\u5b9a\u8bc1\u636e","No evidence linked")}
          <button type="button" ${scoped.length?"data-bv-reset":"data-bv-audit"}>${scoped.length?t("\u6e05\u9664\u7b5b\u9009","Clear filters"):t("\u67e5\u770b\u68c0\u7d22\u8bb0\u5f55","View retrieval log")}</button></div>`;
      list.scrollTop=0;
      paintDetail();
      const active=list.querySelector('[aria-pressed="true"]');
      if(active) {
        const delta=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(delta+active.offsetHeight>list.clientHeight) list.scrollTop=Math.max(0,delta-12);
      }
    }
    function filter() {quoteIndex=-1;tab=0;modal.classList.remove("bv-reading");paint();}
    search.addEventListener("input",filter);
    kind.addEventListener("change",filter);
    provider.addEventListener("change",filter);
    const chooseVersion=value=>{
      if(trace.version===Number(value)) return;
      trace=evidenceTrace.build(m,value);
      renderNavigation(modal,trace);
      if($(".et-version")) $(".et-version").value=String(trace.version);
    };
    if($(".et-version")) {
      $(".et-version").value=String(trace.version);
      $(".et-version").addEventListener("change",e=>{
        chooseVersion(e.target.value);
        switchRow(row);
      });
    }
    const switchRow=(r,c=null,k="",quote=-1,filterKey="all")=>{
      scope=filterKey;quoteIndex=quote;
      showAudit=false;row=r;chosen=c;tab=0;
      modal.classList.toggle("bv-reading",!!c);
      populate(k);paint();
      const current=$(".bv-scopes [aria-pressed=true]");
      if (current) {
        const menu=current.parentNode, box=menu.getBoundingClientRect(), item=current.getBoundingClientRect();
        if(item.left<box.left || item.right>box.right) menu.scrollLeft+=item.left-box.left;
        if(item.top<box.top || item.bottom>box.bottom) menu.scrollTop+=item.top-box.top;
      }

    };
    modal.addEventListener("click",e=>{
      const btn=e.target.closest("button");
      if(!btn)return;
      const d=btn.dataset;
      if("etFilter" in d) {
        scope=d.etFilter;
        populate();chosen=null;filter();
      }
      else if("erCard" in d) switchRow(null,m.cards[Number(d.erCard)]);
      else if("etPeer" in d) {
        const card=m.cards.find(c=>c.ref===d.etPeer);
        if(!card) return;
        if(!row) {switchRow(m.rows[Number(d.row)],card,"",Number(d.quote));return;}
        if(!results.includes(card)) {
          scope="cited";populate();
        }
        chosen=card;quoteIndex=Number(d.quote);tab=0;
        modal.classList.add("bv-reading");paint();
      }
      else if("bvSupply" in d){resultViews.collapse();servicePages.navigate("evidence");}
      else if("bvAudit" in d){showAudit=!showAudit;modal.classList.remove("bv-reading");paint();}
      else if(d.bvRow==="rest")switchRow(null,null,"",-1,"rest");
      else if("bvRow" in d)switchRow(m.rows[Number(d.bvRow)]||null);
      else if("bvRelated" in d)switchRow(m.rows[Number(d.bvRelated)],chosen);
      else if("bindOpen" in d)switchRow(m.rows[Number(d.bindOpen)],null,d.bindType);
      else if("bvReset" in d)switchRow(row);
      else if("bvCard" in d){
        quoteIndex=-1;chosen=m.cards[Number(d.bvCard)];tab=0;modal.classList.add("bv-reading");paintDetail();
        if($("[data-bv-list]").offsetWidth)$("[data-bv-list]").focus();
      }
      else if("bvList" in d){modal.classList.remove("bv-reading");list.querySelector("[aria-pressed=true]")?.focus();}
      else if("bvTab" in d){tab=Number(d.bvTab);paintDetail();$(`[data-bv-tab="${tab}"]`)?.focus({preventScroll:true});}
    });
    populate(previous.kind);
    search.value=previous.search||"";
    if(previous.provider && [...provider.options].some(o=>o.value===previous.provider)) provider.value=previous.provider;
    modal.classList.toggle("bv-reading",!!previous.reading && !!chosen && !showAudit);
    paint();
    if(!justPublished) {
      list.scrollTop=previous.listTop||0;
      reader.scrollTop=previous.readerTop||0;
    }
    $(".bv-scopes").scrollLeft=previous.scopesLeft||0;
    $(".bv-scopes").scrollTop=previous.scopesTop||0;
    $(".bv-snippet").open=!!previous.snippetOpen;
    log.scrollTop=previous.logTop||0;
    if(previous.focus) {
      const control={search,kind,provider}[previous.focus];
      control?.focus({preventScroll:true});
      if(control===search) search.setSelectionRange(previous.cursor,previous.cursor);
    }
    return {
      scope(trigger) {
        chooseVersion(trigger.dataset.version || trace.version);
        const section=m.rows[Number(trigger.dataset.bindOpen)]||null;
        const card=trigger.dataset.bindRef && trace.rows[section?.i]?.sources.find(c=>c.ref===trigger.dataset.bindRef);
        switchRow(section,card||null,trigger.dataset.bindType,Number(trigger.dataset.quote??-1));
      },
      snapshot() {
        const focus=Object.keys({search,kind,provider}).find(key=>({search,kind,provider})[key]===document.activeElement);
        return {published:trace.published,row:row?.id,chosen:chosen?.key,chosenId:chosen?.catalogId,tab,audit:m.cards.length ? showAudit : undefined,version:trace.version,scope,quoteIndex,focus,cursor:search.selectionStart,
          kind:kind.value,provider:provider.value,search:search.value,reading:modal.classList.contains("bv-reading"),
          listTop:list.scrollTop,readerTop:reader.scrollTop,logTop:log.scrollTop,snippetOpen:$(".bv-snippet").open,
          scopesLeft:$(".bv-scopes").scrollLeft,scopesTop:$(".bv-scopes").scrollTop};
      }
    };
  }

  function earlier(m) {
    const rows=m.cards.filter(c=>c.type==="POLICY_RISK_NEWS").flatMap(c=>c.contextRecords);
    if(!rows.length) return "";
    return `<details class="earlier-news"><summary>${t("\u671f\u524d\u65b0\u95fb","Earlier news")} · ${rows.length}</summary>
      ${rows.map(r=>`<article><time>${esc(r.date)}</time><div>${esc(r.title)}　${safeLink(r.url,r.publisher)}</div></article>`).join("")}</details>`;
  }
  return {model,sectionButton,mount,earlier,typeLabel:label,publicUrl};
})();
