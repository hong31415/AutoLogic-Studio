/* A retrieved item can be a priority for multiple states, or remain in the shared archive. */
const evidenceRanking=(()=>{
  const t=(a,b)=>ui(a,b), esc=value=>escapeHtml(value);
  const tiers={core:["\u6838\u5fc3","Core"],support:["\u8f85\u52a9","Support"],background:["\u80cc\u666f","Context"]};
  const names={
    series:["\u533a\u95f4\u884c\u60c5","Price series"],macro:["\u5b8f\u89c2\u6307\u6807","Macro indicator"],filing:["\u516c\u53f8\u7533\u62a5","Filing"],
    source:["\u6307\u5b9a\u8d44\u6599","Requested source"],guard:["\u8f6c\u79fb\u6761\u4ef6\u4f7f\u7528\u7684\u89c2\u6d4b\u503c","Transition input"],
    terms:["\u6bb5\u843d\u5173\u952e\u8bcd","Section terms"],production:["\u4ea7\u80fd\u4e0e\u4f9b\u5e94\u94fe","Production and supply chains"],
    chips:["\u82af\u7247\u4e0e\u7b97\u529b","Chips and computing"],infrastructure:["\u6570\u636e\u4e2d\u5fc3\u4e0e\u57fa\u5efa","Data centers and infrastructure"],
    property:["\u5730\u4ea7\u4e0e\u5efa\u8bbe","Real estate and construction"],demand:["\u9700\u6c42\u4e0e\u8ba2\u5355","Demand and orders"],
    cloud:["\u4e91\u670d\u52a1\u4e0e\u91c7\u8d2d\u65b9","Cloud providers and customers"],trade:["\u5916\u8d38\u4e0e\u51fa\u53e3\u653f\u7b56","Trade and exports"],
    policy:["\u76d1\u7ba1\u4e0e\u653f\u7b56","Policy and regulation"],leadership:["\u7ba1\u7406\u5c42\u4e0e\u516c\u53f8\u6cbb\u7406","Governance"],
    stress:["\u98ce\u9669\u4e0e\u5f02\u5e38\u4e8b\u4ef6","Risk events"],rates:["\u5229\u7387\u4e0e\u503a\u5238","Interest rates"],economy:["\u7ecf\u6d4e\u4e0e\u7269\u4ef7","Economic releases"],
    oil:["\u539f\u6cb9\u5e02\u573a","Crude oil"],geopolitics:["\u5730\u7f18\u51b2\u7a81","Geopolitical risk"],market:["\u5e02\u573a\u6ce2\u52a8","Market movement"],
    earnings:["\u7ecf\u8425\u4e1a\u7ee9","Earnings"],valuation:["\u4f30\u503c","Valuation"],agriculture:["\u519c\u4e1a","Agriculture"],
    metals:["\u91d1\u5c5e","Metals"],fund:["\u57fa\u91d1","Funds"]
  };
  const gaps={
    property:["\u7f3a\u5c11\u5730\u4ea7\u76f4\u63a5\u6570\u636e。\u6570\u636e\u4e2d\u5fc3\u548c\u5229\u7387\u4ec5\u4f9b\u53c2\u8003。","No direct property data. Data centers and rates offer context only."],
    domestic:["\u7f3a\u5c11\u56fd\u5185\u6d88\u8d39\u6216\u91c7\u8d2d\u7684\u76f4\u63a5\u6570\u636e。","Domestic consumption or purchase data are missing."],
    industry:["\u7f3a\u5c11\u751f\u4ea7\u6216\u4ea7\u80fd\u65b9\u9762\u7684\u76f4\u63a5\u6750\u6599。","No direct production or capacity evidence."],
    external:["\u7f3a\u5c11\u8fdb\u51fa\u53e3\u6216\u6d77\u5916\u8ba2\u5355\u7684\u76f4\u63a5\u6750\u6599。","No direct trade or overseas order evidence."],
    earnings:["\u7f3a\u5c11\u8d22\u62a5\u6570\u636e。","Financial statements are missing."]
  };
  const meaning={
    core:["\u4f18\u5148\u6838\u5bf9\u672c\u6bb5\u4e8b\u5b9e，\u65b0\u95fb\u62a5\u9053\u4ecd\u9700\u67e5\u8bc1。","Priority for this section. Verify reported claims."],
    support:["\u53ef\u8f85\u52a9\u5206\u6790，\u4e0d\u80fd\u5355\u72ec\u8bc1\u660e\u672c\u6bb5\u7ed3\u8bba。","Indirect support. Check against primary data."],
    background:["\u7528\u4e8e\u4ea4\u4ee3\u80cc\u666f，\u4e0d\u4f5c\u672c\u6bb5\u7ed3\u8bba\u7684\u76f4\u63a5\u4f9d\u636e。","Context only. Do not use as direct proof."]
  };
  function connect(analysis,rows,cards) {
    const ranked=rows.some(r=>analysis.materials?.[r.id]?.evidence_plan);
    const archive=new Map(cards.map(c=>[c.catalogId,c]));
    const groups=new Map();
    for(const c of cards) {
      c.usedBy=[];
      if(!c.storyGroup) continue;
      if(!groups.has(c.storyGroup)) groups.set(c.storyGroup,[]);
      c.peers=groups.get(c.storyGroup);
      c.peers.push(c);
    }
    for(const r of rows) {
      r.plan=analysis.materials?.[r.id]?.evidence_plan;
      r.ranks=new Map((r.plan?.links||[]).map(link=>[link.id,link]));
      r.cards=r.plan?Array.from(r.ranks.keys(),id=>archive.get(id)).filter(Boolean):cards.filter(c=>c.nodeIds.includes(r.id));
      r.cards.forEach(c=>c.usedBy.push(r));
    }
    return {ranked,groups,historical:rows.some(r=>r.plan?.historical),news:cards.filter(c=>c.storyGroup).length,
      records:cards.reduce((n,c)=>n+c.records.length,0),duplicates:cards.filter(c=>c.duplicateOf).length};
  }
  function metrics(m,trace) {
    if(m.analysis.retrieving) return `<div class="er-receipt">${t("\u4ee5\u4e0b\u4e3a\u68c0\u7d22\u4e2d\u7684\u5019\u9009\u8d44\u6599，\u62a5\u544a\u751f\u6210\u540e\u5c06\u6309\u5f15\u7528\u6392\u5e8f。","Candidate materials are being retrieved. Citations will be listed first after drafting.")}</div>`;
    const tracked=trace.hasCitations;
    const matches=tracked&&trace.matched.length?t(` · \u6587\u672c\u5339\u914d ${trace.matched.length}`,` · Text matches ${trace.matched.length}`):"";
    const note=tracked?t("\u6b63\u6587\u5f15\u7528\u4f18\u5148","Citations first"):trace.hasMatches?t("\u6587\u672c\u5339\u914d · \u65e0\u539f\u59cb\u5f15\u7528\u8bb0\u5f55","Text matches · No citation log"):
      trace.published?t("\u672c\u7248\u672a\u8bb0\u5f55\u9010\u53e5\u5f15\u7528","No citation log for this version"):t("\u6bb5\u843d\u5019\u9009\u6750\u6599","Candidates by section");
    const details=t("\u6bcf\u6bb5\u5148\u5217\u51fa\u6b63\u6587\u5f15\u7528，\u518d\u5217\u5176\u4f59\u5019\u9009\u6750\u6599。\u987a\u5e8f\u53d6\u51b3\u4e8e\u9996\u6b21\u5f15\u7528\u7684\u4f4d\u7f6e。\u8de8\u6bb5\u4f7f\u7528\u540c\u4e00\u8bc1\u636e\u7f16\u53f7，\u5168\u7bc7\u53ea\u8ba1\u4e00\u4efd。\u884c\u60c5\u6309\u5e8f\u5217\u8ba1\u4e00\u4efd，\u4ea4\u6613\u65e5\u6309\u8bb0\u5f55\u8ba1\u6570。\u6838\u5fc3、\u8f85\u52a9\u548c\u80cc\u666f\u8bf4\u660e\u5339\u914d\u7a0b\u5ea6，\u4e0d\u80fd\u4ee3\u66ff\u6b63\u6587\u5f15\u7528。",
      "Cited items come first in order of first mention, followed by other candidates. An ID counts once across sections. One series contains multiple daily records. Relevance tiers are separate from citations.");
    const fallback=trace.hasMatches?t("\u672a\u4fdd\u5b58\u5f15\u7528\u7684\u6bb5\u843d\u53ea\u6bd4\u5bf9\u539f\u6587\u7247\u6bb5\u6216\u540c\u4e00\u6307\u6807\u7684\u4e24\u9879\u6570\u503c。\u6587\u672c\u5339\u914d\u4ec5\u4f9b\u67e5\u627e，\u4e0d\u80fd\u786e\u8ba4\u539f\u59cb\u5f15\u7528。","For sections without a citation log, literal text or two values for the same indicator can suggest a match. This does not establish a citation."):"";
    return `<div class="er-receipt"><b>${note}</b>${m.historical?`<span>${t("\u5386\u53f2\u91cd\u7b97 · \u539f\u62a5\u544a\u672a\u6539\u52a8","Re-ranked history · Original unchanged")}</span>`:""}
      <span>${t(`\u5168\u7bc7\u53bb\u91cd ${m.cards.length} \u4efd`,`${m.cards.length} unique items`)}</span>
      ${tracked||trace.hasMatches?`<span>${evidenceTrace.counts(trace)}${matches} · ${evidenceTrace.restLabel(trace)} ${trace.rest.length}</span>`:""}
      ${m.news?`<span>${t(`${m.news} \u6761\u65b0\u95fb · ${m.groups.size} \u7ec4 · ${m.duplicates} \u6761\u91cd\u590d`,`${m.news} headlines · ${m.groups.size} groups · ${m.duplicates} duplicates`)}</span>`:""}
      <details><summary>${t("\u8ba1\u6570\u8bf4\u660e","How this works")}</summary><p>${details} ${fallback} ${t(`\u5171 ${m.records} \u6761\u533a\u95f4\u8bb0\u5f55。\u76f8\u8fd1\u6807\u9898\u5f52\u7ec4\u540e\u4ecd\u4fdd\u7559\u539f\u59cb\u6761\u76ee。`,`${m.records} period records. Grouped headlines remain in the archive.`)}</p></details></div>`;
  }
  function breakdown(row,sources) {
    if(!row.plan) return {};
    return Object.fromEntries(Object.keys(tiers).map(k=>[k,sources.filter(c=>row.ranks.get(c.catalogId)?.tier===k)]));
  }
  function filters(trace,row,group) {
    if(row?.plan) return Object.entries(tiers).map(([key,title])=>[key,t(...title),group[key].length]);
    if(!row && trace.m.news) return [["related",t("\u76f8\u8fd1\u62a5\u9053","Similar"),trace.related.length],["duplicates",t("\u91cd\u590d","Duplicates"),trace.duplicates.length]];
    return [];
  }
  function label(card,row) {
    const tier=row?.ranks.get(card.catalogId)?.tier;
    if(tier && Object.hasOwn(tiers,tier)) return `<span class="er-tier er-${tier}">${t(...tiers[tier])}</span>`;
    if(card.duplicateOf) return `<span class="er-tier er-background">${t("\u91cd\u590d","Duplicate")}</span>`;
    if(card.peers?.length>1) return `<span class="er-tier er-support">${t(`\u540c\u7ec4 ${card.peers.length}`,`Group of ${card.peers.length}`)}</span>`;
    return "";
  }
  function missing(rows) {
    return rows.filter(r=>r.plan?.needs_direct && gaps[r.plan.profile]).map(r=>({
      sectionIndex:r.i, label:r.id+" · "+r.name, detail:t(...gaps[r.plan.profile])
    }));
  }
  function context(row) {
    if(!row?.plan) return "";
    const gap=row.plan.needs_direct && gaps[row.plan.profile];
    return gap?`<p class="er-gap">${t(...gap)} ${IS_GITHUB_PAGES?"":`<button type="button" data-bv-supply>${t("\u8865\u5145\u6765\u6e90","Add source")} ↗</button>`}</p>`:"";
  }
  function detail(card,row) {
    const match=row?.ranks.get(card.catalogId);
    const reason=match && names[match.reason];
    const description=match?.tier==="core" && match.reason!=="guard" && card.type!=="POLICY_RISK_NEWS"?
      ["\u8be5\u8d44\u6599\u4e0e\u672c\u6bb5\u4e3b\u9898\u76f4\u63a5\u76f8\u5173。\u53ef\u5728\u4e0b\u65b9\u6838\u5bf9\u539f\u59cb\u8bb0\u5f55。","This source is directly relevant to the section. Check its records below."]:
      match?.reason==="guard"?["\u8be5\u89c2\u6d4b\u503c\u53c2\u4e0e\u4e86\u5206\u652f\u5224\u5b9a。\u70b9\u51fb\u4e0b\u65b9\u8f6c\u79fb\u6761\u4ef6\u53ef\u6838\u5bf9\u5b9e\u9645\u8def\u5f84。","This observation was tested in a branch decision. Select the condition below to inspect the path."]:match && meaning[match.tier];
    const why=reason && description?`<div class="er-why">${label(card,row)} <b>${t(...reason)}</b><span>${t(...description)}</span></div>`:"";
    const related=card.peers?.filter(c=>c!==card)||[];
    if(!related.length) return why;
    return why+`<details class="er-related"><summary>${t("\u76f8\u8fd1\u62a5\u9053","Related headlines")} · ${related.length}
      ${card.duplicateOf?t("　\u5f53\u524d\u4e3a\u91cd\u590d\u8bb0\u5f55","　Duplicate entry"):""}</summary>
      ${related.map(c=>`<button type="button" data-er-card="${c.i}"><b>${c.ref} · ${esc(c.queryDate)} · ${esc(c.instrument)} ↗</b><span data-i18n-skip>${esc(c.title)}</span></button>`).join("")}</details>`;
  }
  return {connect,metrics,breakdown,filters,label,context,detail,missing};
})();