/* A retrieved item can be a priority for multiple states, or remain in the shared archive. */
const evidenceRanking=(()=>{
  const t=(a,b)=>ui(a,b), esc=value=>escapeHtml(value);
  const tiers={core:["核心","Core"],support:["辅助","Support"],background:["背景","Context"]};
  const names={
    series:["区间行情","Price series"],macro:["宏观指标","Macro indicator"],filing:["公司申报","Filing"],
    source:["指定资料","Requested source"],guard:["转移条件使用的观测值","Transition input"],
    terms:["段落关键词","Section terms"],production:["产能与供应链","Production and supply chains"],
    chips:["芯片与算力","Chips and computing"],infrastructure:["数据中心与基建","Data centers and infrastructure"],
    property:["地产与建设","Real estate and construction"],demand:["需求与订单","Demand and orders"],
    cloud:["云服务与采购方","Cloud providers and customers"],trade:["外贸与出口政策","Trade and exports"],
    policy:["监管与政策","Policy and regulation"],leadership:["管理层与公司治理","Governance"],
    stress:["风险与异常事件","Risk events"],rates:["利率与债券","Interest rates"],economy:["经济与物价","Economic releases"],
    oil:["原油市场","Crude oil"],geopolitics:["地缘冲突","Geopolitical risk"],market:["市场波动","Market movement"],
    earnings:["经营业绩","Earnings"],valuation:["估值","Valuation"],agriculture:["农业","Agriculture"],
    metals:["金属","Metals"],fund:["基金","Funds"]
  };
  const gaps={
    property:["缺少地产直接数据。数据中心和利率仅供参考。","No direct property data. Data centers and rates offer context only."],
    domestic:["缺少国内消费或采购的直接数据。","Domestic consumption or purchase data are missing."],
    industry:["缺少生产或产能方面的直接材料。","No direct production or capacity evidence."],
    external:["缺少进出口或海外订单的直接材料。","No direct trade or overseas order evidence."],
    earnings:["缺少财报数据。","Financial statements are missing."]
  };
  const meaning={
    core:["优先核对本段事实，新闻报道仍需查证。","Priority for this section. Verify reported claims."],
    support:["可辅助分析，不能单独证明本段结论。","Indirect support. Check against primary data."],
    background:["用于交代背景，不作本段结论的直接依据。","Context only. Do not use as direct proof."]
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
    if(m.analysis.retrieving) return `<div class="er-receipt">${t("以下为检索中的候选资料，报告生成后将按引用排序。","Candidate materials are being retrieved. Citations will be listed first after drafting.")}</div>`;
    const tracked=trace.hasCitations;
    const matches=tracked&&trace.matched.length?t(` · 文本匹配 ${trace.matched.length}`,` · Text matches ${trace.matched.length}`):"";
    const note=tracked?t("正文引用优先","Citations first"):trace.hasMatches?t("文本匹配 · 无原始引用记录","Text matches · No citation log"):
      trace.published?t("本版未记录逐句引用","No citation log for this version"):t("段落候选材料","Candidates by section");
    const details=t("每段先列出正文引用，再列其余候选材料。顺序取决于首次引用的位置。跨段使用同一证据编号，全篇只计一份。行情按序列计一份，交易日按记录计数。核心、辅助和背景说明匹配程度，不能代替正文引用。",
      "Cited items come first in order of first mention, followed by other candidates. An ID counts once across sections. One series contains multiple daily records. Relevance tiers are separate from citations.");
    const fallback=trace.hasMatches?t("未保存引用的段落只比对原文片段或同一指标的两项数值。文本匹配仅供查找，不能确认原始引用。","For sections without a citation log, literal text or two values for the same indicator can suggest a match. This does not establish a citation."):"";
    return `<div class="er-receipt"><b>${note}</b>${m.historical?`<span>${t("历史重算 · 原报告未改动","Re-ranked history · Original unchanged")}</span>`:""}
      <span>${t(`全篇去重 ${m.cards.length} 份`,`${m.cards.length} unique items`)}</span>
      ${tracked||trace.hasMatches?`<span>${evidenceTrace.counts(trace)}${matches} · ${evidenceTrace.restLabel(trace)} ${trace.rest.length}</span>`:""}
      ${m.news?`<span>${t(`${m.news} 条新闻 · ${m.groups.size} 组 · ${m.duplicates} 条重复`,`${m.news} headlines · ${m.groups.size} groups · ${m.duplicates} duplicates`)}</span>`:""}
      <details><summary>${t("计数说明","How this works")}</summary><p>${details} ${fallback} ${t(`共 ${m.records} 条区间记录。相近标题归组后仍保留原始条目。`,`${m.records} period records. Grouped headlines remain in the archive.`)}</p></details></div>`;
  }
  function breakdown(row,sources) {
    if(!row.plan) return {};
    return Object.fromEntries(Object.keys(tiers).map(k=>[k,sources.filter(c=>row.ranks.get(c.catalogId)?.tier===k)]));
  }
  function filters(trace,row,group) {
    if(row?.plan) return Object.entries(tiers).map(([key,title])=>[key,t(...title),group[key].length]);
    if(!row && trace.m.news) return [["related",t("相近报道","Similar"),trace.related.length],["duplicates",t("重复","Duplicates"),trace.duplicates.length]];
    return [];
  }
  function label(card,row) {
    const tier=row?.ranks.get(card.catalogId)?.tier;
    if(tier && Object.hasOwn(tiers,tier)) return `<span class="er-tier er-${tier}">${t(...tiers[tier])}</span>`;
    if(card.duplicateOf) return `<span class="er-tier er-background">${t("重复","Duplicate")}</span>`;
    if(card.peers?.length>1) return `<span class="er-tier er-support">${t(`同组 ${card.peers.length}`,`Group of ${card.peers.length}`)}</span>`;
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
    return gap?`<p class="er-gap">${t(...gap)} ${IS_GITHUB_PAGES?"":`<button type="button" data-bv-supply>${t("补充来源","Add source")} ↗</button>`}</p>`:"";
  }
  function detail(card,row) {
    const match=row?.ranks.get(card.catalogId);
    const reason=match && names[match.reason];
    const description=match?.tier==="core" && match.reason!=="guard" && card.type!=="POLICY_RISK_NEWS"?
      ["该资料与本段主题直接相关。可在下方核对原始记录。","This source is directly relevant to the section. Check its records below."]:
      match?.reason==="guard"?["该观测值参与了分支判定。点击下方转移条件可核对实际路径。","This observation was tested in a branch decision. Select the condition below to inspect the path."]:match && meaning[match.tier];
    const why=reason && description?`<div class="er-why">${label(card,row)} <b>${t(...reason)}</b><span>${t(...description)}</span></div>`:"";
    const related=card.peers?.filter(c=>c!==card)||[];
    if(!related.length) return why;
    return why+`<details class="er-related"><summary>${t("相近报道","Related headlines")} · ${related.length}
      ${card.duplicateOf?t("　当前为重复记录","　Duplicate entry"):""}</summary>
      ${related.map(c=>`<button type="button" data-er-card="${c.i}"><b>${c.ref} · ${esc(c.queryDate)} · ${esc(c.instrument)} ↗</b><span data-i18n-skip>${esc(c.title)}</span></button>`).join("")}</details>`;
  }
  return {connect,metrics,breakdown,filters,label,context,detail,missing};
})();