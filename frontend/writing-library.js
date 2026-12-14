function createWritingLibrary() {
  const dialog = document.getElementById("writingLibrary");
  const choice = document.getElementById("writingChoice");
  const launch = document.getElementById("openWritingLibrary");
  const browse = document.getElementById("browseWritingLibrary");
  const e = escapeHtml;
  const t = ui;
  const buildSystem = () => Object.entries(DFA_DOMAIN_LABELS).filter(([k])=>!["general","medical","legal","weather"].includes(k)).map(([domain, name])=>({
    id:"system:"+domain, name, domain, category:t("原有领域","System"), origin:"system",
    description: domain==="macro" ? t("适合分析经济活动与价格水平。研究宏观变量对单一股票的影响，可试用「宏观因素与个股」。","A broad economic outline. For one stock, try the macro transmission template.")
      : t("使用系统原有的领域模板，根据问题选择章节。","Use the existing domain structure and match sections to your question.")
  }));
  const buildAuto = () => ({id:"system", name:t("自动识别","Automatic"), category:t("默认","Default"),
    description:t("根据问题自动选择原有领域。医疗、法律、天气与特定机构或作者结构需在这里手动选择。","Automatically choose an existing domain. Choose specialist, institutional and author templates explicitly.")});
  let system=buildSystem(), auto=buildAuto();
  const templates = new Map();
  let previews=[];
  let previewId="system", filter="", error="", loading=false, sampleIndex=0, view="path";
  function all() {
    const custom = t("我的 DFA","My DFA");
    const upload = t("上传归纳","Uploaded");
    return [auto, ...previews, ...system,
      ...state.myDfas.map(d=>({...d,name:myDfaText.name(d),category:custom})), ...state.uploadedDfas.map(d=>({...d,
        category:({author:t("作者","Author"),institution:t("机构","Institution"),domain:t("领域","Field")})[d.subjectKind]||upload,
        description:[d.subjectName,d.category,d.sourceFiles?.join(" · ")].filter(Boolean).join(" · ")}))];
  }
  const find = id=>all().find(d=>d.id===id);
  const systemDomain = ()=>system.find(d=>d.id===state.composerDfaId)?.domain || "";
  const name = d=>d?.subjectName && !d.name?.includes(d.subjectName)
    ? d.subjectName+" · "+d.name : d?.name || t("未命名结构","Untitled structure");
  function groups(items) {
    const data = new Map();
    for(const item of items) {
      if(!data.has(item.category)) data.set(item.category,[]);
      data.get(item.category).push(item);
    }
    return Array.from(data);
  }
  function sync(keepPreview=false) {
    let active=find(state.composerDfaId);
    if(!keepPreview && !active && state.uploadedDfasLoaded && !state.composerDfaId.startsWith("library:")){
      state.composerDfaId="system";
      active=auto;
    }
    const label=active?name(active):t("等待载入","Loading");
    const customName=active && active!==auto && !["system","library"].includes(active.origin);
    els.composerDfaSourceMeta.toggleAttribute("data-i18n-skip",Boolean(customName));
    const options = sidebar=>groups(all()).map(([group,items])=>`<optgroup label="${e(group)}">${items.map(item=>
      `<option data-i18n-skip value="${e(sidebar ? (item.id==="system"?"":item.domain && item.origin==="system"?item.domain:item.id) : item.id)}">${e(name(item))}</option>`
    ).join("")}</optgroup>`).join("");
    els.composerDfaSelect.innerHTML=options(false);
    els.composerDfaSelect.value=state.composerDfaId;
    els.domain.innerHTML=options(true);
    els.domain.value=active===auto?"":systemDomain()||state.composerDfaId;
    els.composerDfaSourceControl.classList.toggle("is-custom",active!==auto);
    els.composerDfaSourceLabel.textContent=t("切换 DFA","Switch DFA");
    els.composerDfaSourceMeta.textContent=label;
    browse.title=active?.description || label;
    choice.innerHTML=`<button type="button" data-library-open="" aria-haspopup="dialog">
      <span class="wl-sigil" aria-hidden="true">⇄</span><span><small>${t("当前写作 DFA","Writing DFA")}</small>
      <strong data-i18n-skip>${e(label)}</strong></span><b>${t("切换结构","Change")} ›</b></button>
      <div>${state.libraryDfas.length ? [["nvda","NVDA","NVDA"],["equity","个股","Equity"],["medical","医疗","Health"],["legal","法律","Law"],["weather","天气","Weather"]].map(([id,zh,en])=>`<button type="button" data-library-open="library:${id}">${t(zh,en)}</button>`).join(""):""}
      <button type="button" data-library-open="">${t("全部结构","Library")} ↗</button></div>`;
    if(dialog.open) render(keepPreview);
  }
  function ready() {
    if(find(state.composerDfaId)) return true;
    els.apiStatus.textContent=error || t("请等待结构加载完成，或重新选择写作 DFA。","Wait for the DFA to load or select another one.");
    return false;
  }
  function choose(id, example=false) {
    const item=find(id);
    if(!item || state.busy){sync();return;}
    const restart=canRefineCurrentReport() || Boolean(state.analysis && !els.query.value.trim());
    if(canRefineCurrentReport() && els.query.value.trim()){
      window.alert(t("输入框还有修订内容，请先处理后再切换。","Finish the pending revision before switching."));
      sync();return;
    }
    const original=state.activeQuery || state.analysis?.query || "";
    if(restart) {
      resetWorkspace();
      els.query.value=original;
    }
    if(example==="offline") {
      els.dataSource.value="demo";
      els.dataSource.dispatchEvent(new Event("change"));
    }
    if(example && item.example) {
      els.query.value=item.example;
      els.scope.value=els.timeRange.value=els.stateConstraints.value="";
    }
    state.composerDfaId=id;
    if(dialog.open) dialog.close();
    renderComposerDfaOptions();
    if(restart || example) autoResizeComposer();
    els.query.focus();
  }
  async function load() {
    if(loading || IS_GITHUB_PAGES) return;
    loading=true; error="";
    try {
      const data=await apiGet("/writing-library");
      if(!Array.isArray(data.graphs)) throw new Error("catalog");
      state.libraryDfas=data.graphs;
      refreshPreviews();
      if (els.myDfaModal.open && IS_ENGLISH) renderMyDfaStudio(true);
    } catch {
      error=t("未能加载扩展结构，请检查本地服务。","Cannot load the library. Check your local service.");
    } finally {
      loading=false;
      renderComposerDfaOptions();
    }
  }
  function refreshPreviews() {
    const graphs=state.libraryDfas;
    previews=IS_ENGLISH ? graphs.map(englishWritingPreview).map(d=>({...d,
      category:({"领域":"Field","作者":"Author","机构":"Institution"})[d.category]||d.category,
      name:d.nameEn||d.name,description:d.descriptionEn||d.description,method:d.methodEn||d.method})) : graphs;
  }
  function localize() {
    system=buildSystem();
    auto=buildAuto();
    refreshPreviews();
    sync(true);
    if(dialog.open) loadTemplate(previewId);
  }
  function inspect(id) {
    previewId=id; sampleIndex=0; view="path";
    render();
    loadTemplate(id);
  }
  const templateKey = id => state.language+":"+id;
  async function loadTemplate(id) {
    const row=find(id);
    const key=templateKey(id);
    if(row?.origin!=="system" || templates.has(key) && !templates.get(key)?.error) return;
    templates.set(key,null);
    try {
      const data=await apiGet("/writing-dfa?domain="+encodeURIComponent(row.domain)+"&language="+state.language);
      templates.set(key,data.template);
    } catch {
      templates.set(key,{error:true});
    }
    if(dialog.open && templateKey(previewId)===key) details();
  }
  function open(id) {
    filter="";
    dialog.querySelector("input").value="";
    els.composerDfaSelect.disabled=state.busy;
    if(!dialog.open) dialog.showModal();
    inspect(id || state.composerDfaId);
    dialog.querySelector('[aria-current="true"]')?.scrollIntoView({block:"nearest"});
    if(error) load();
  }
  function render(keepPreview=false) {
    const items=all().filter(d=>[name(d),d.category,d.description,d.example,...(d.samples||[]).map(s=>s.title)]
      .join(" ").toLowerCase().includes(filter));
    if(!keepPreview && filter && items.length && !items.some(d=>d.id===previewId)){
      previewId=items[0].id;
      sampleIndex=0; view="path";
      if(items[0].origin==="system") inspect(previewId);
    }
    const left=dialog.querySelector(".wl-rows");
    left.innerHTML=(error?`<button type="button" data-act="retry">${e(error)} ↻</button>`:"")+
      (groups(items).map(([group,ds])=>`<h4>${e(group)} <small>${ds.length}</small></h4>${ds.map(d=>
        `<button type="button" data-i18n-skip aria-current="${previewId===d.id}" data-preview="${e(d.id)}">${e(name(d))}${d.id===state.composerDfaId?"<b>✓</b>":""}</button>`).join("")}`).join("")||`<p>${t("没有匹配的结构","No matches")}</p>`);
    details();
  }
  function details() {
    const row=find(previewId);
    const main=dialog.querySelector(".wl-main");
    const foot=dialog.querySelector(".wl-actions");
    if(!row) {
      main.textContent=error||t("正在载入…","Loading…"); foot.innerHTML="";return;
    }
    const graph=row.origin==="system"?templates.get(templateKey(row.id)):row;
    const nodes=graph?.nodes || [], edges=graph?.edges || [];
    const samples=row.origin==="library" ? row.samples || [] : row.origin==="uploaded-template" ? row.documentPaths || [] : [], sample=samples[sampleIndex];
    const path=sample?.path || nodes.filter(n=>n.type!=="root").map(n=>n.label);
    const labels=new Map(nodes.map(n=>[n.id,n.label]));
    const count=nodes.filter(n=>n.type!=="root").length;
    const hasSamples=samples.length>0;
    const source=sample ? `<div class="wl-docs">${samples.map((s,i)=>`<button type="button" data-doc="${i}" aria-pressed="${i===sampleIndex}" title="${e(s.title)}">${t("样本","Doc")} ${i+1}</button>`).join("")}</div>
      ${row.origin==="library"?`<a class="wl-url" href="${e(sample.url)}" target="_blank" rel="noopener noreferrer">${e(sample.title)} ↗</a>`:`<p class="wl-method">${e(sample.title)}</p>`}`:"";
    const sequence=path.map((label,i)=>{
      const n=nodes.find(n=>n.label===label);
      return `<li><span>${String(i+1).padStart(2,"0")}</span><div><strong>${e(label)}</strong>
        ${sample?`<small>${e(sample.anchors?.[i] || "")}</small>`:""}<p>${e(n?.guideline || n?.materials?.join(" · ") || "")}</p></div></li>`;
    }).join("");
    const transitions=edges.map(edge=>`<div class="wl-transition"><span>${e(labels.get(edge.source)||edge.source)}</span><b>→</b>
      <span>${e(labels.get(edge.target)||edge.target)}</span><small>${hasSamples?Number(edge.support_documents||0)+" / "+samples.length:e(edge.condition_label||edge.label||"")}</small></div>`).join("");
    main.innerHTML=`<div class="wl-type">${e(row.category)} · ${hasSamples?samples.length+t(" 份原文"," documents"):row.origin==="library"?t("人工设计","Editorial"):t("写作结构","Writing structure")}</div>
      <h2 data-i18n-skip>${e(name(row))}</h2><p class="wl-description">${e(row.description||"")}</p>
      ${row===auto?`<div class="wl-guide">${t("选择研究角度","Select a research lens")}</div>
        ${previews.slice(0,2).map(d=>`<button class="wl-lens" type="button" data-preview="${e(d.id)}"><b>${e(d.name)} →</b>${e(d.description)}</button>`).join("")}`:""}
      ${row.example?`<div class="wl-example"><b>${t("示例问题","Example")}</b> ${e(row.example)}</div>`:""}
      ${nodes.length?`<nav class="wl-tabs"><button type="button" data-view="path" aria-pressed="${view==="path"}">${hasSamples?t("原文结构","Sources"):t("写作章节","Sections")}</button>
      <button type="button" data-view="edges" aria-pressed="${view==="edges"}">${t("全部转移","Transitions")}</button>
      <small>${count} ${t("章","sections")} · ${edges.length} ${t("条转移","edges")}</small></nav>
      ${row.method?`<p class="wl-method">${e(row.method)}</p>`:""}
      ${view==="path"?source+`<ol>${sequence}</ol>`:(hasSamples?`<p class="wl-method">${t("右侧为出现该相邻转移的文档数 / 样本总数。","Supporting documents / total samples.")}</p>`:"")+transitions}`
        :row.origin==="system"?`<p>${graph?.error?t("此模板暂无缓存预览。","No cached preview."):t("读取原有结构…","Loading…")}</p>`:""}`;
    main.scrollTop=0;
    foot.innerHTML=`${row.origin==="library"||row.origin==="uploaded-template"?`<button type="button" data-act="copy">${t("复制到我的 DFA","Copy to My DFA")}</button>`:""}
        <span></span>${row.id==="library:nvda"?`<button type="button" data-act="offline" title="${t("只使用本地快照，跳过外部补充接口和远程模型","Use only the local snapshot. Skip supplemental APIs and remote models.")}">${t("填入示例并切换离线","Use offline example")}</button>`:""}${row.example?`<button type="button" data-act="example">${t("使用并填入示例","Use with example")}</button>`:""}
        <button type="button" data-act="apply" class="wl-apply">${canRefineCurrentReport()?t("用原问题新建任务","Reuse question"):t("使用此结构","Use structure")} →</button>`;
    foot.querySelectorAll("button").forEach(btn=>btn.disabled=state.busy);
  }
  function bind() {
    launch.innerHTML=`<span aria-hidden="true">⇄</span> ${t("切换写作 DFA","Switch writing DFA")}`;
    const shortcuts=document.getElementById("writingShortcuts");
    shortcuts.querySelector("span").textContent=t("快速切换","Quick switch");
    dialog.innerHTML=`<header><div><strong id="wlTitle">${t("选择写作 DFA","Choose a writing DFA")}</strong>
      <small>${t("选择章节组织方式，事实由证据接口提供。","Structure guides the report. Evidence supplies its facts.")}</small></div>
      <button type="button" class="lang-compact" data-language-toggle></button>
      <button type="button" data-act="close" aria-label="${t("关闭","Close")}">×</button></header>
      <div class="wl-body"><aside><input type="search" aria-label="${t("搜索结构","Search")}" placeholder="${t("搜索领域、机构或作者","Search templates")}" />
      <div class="wl-rows"></div></aside><section class="wl-main" tabindex="0"></section></div>
      <footer class="wl-actions"></footer>`;
    dialog.querySelector(".wl-body > aside").append(shortcuts);
    launch.title=t("切换写作 DFA","Switch writing DFA");
    const revision=document.getElementById("revisionDfaSwitch");
    revision.textContent=t("⇄ 换结构再试","⇄ Reuse question");
    revision.onclick=launch.onclick=browse.onclick=()=>open();
    choice.onclick=event=>{
      const btn=event.target.closest("[data-library-open]");
      if(btn) open(btn.dataset.libraryOpen);
    };
    dialog.querySelector("input").oninput=event=>{filter=event.target.value.trim().toLowerCase();render();};
    dialog.addEventListener("click",event=>{
      const btn=event.target.closest("button");
      if(!btn) return;
      const {act,preview,doc,view:next}=btn.dataset;
      if(preview) inspect(preview);
      if(doc!==undefined){sampleIndex=Number(doc);details();}
      if(next){view=next;details();}
      if(act==="close") dialog.close();
      if(act==="retry") load();
      if(act==="offline") choose(previewId,"offline");
      if(act==="copy"){dialog.close();copyUploadedDfaToEditor(previewId);}
      if(act==="apply"||act==="example") choose(previewId,act==="example");
    });
    load();
  }
  return {sync,choose,bind,open,systemDomain,ready,localize};
}

// Preview text only. Keep the stored state names and source excerpts intact.
function englishWritingPreview(row) {
  const headings = "We grouped source headings by the purpose each section serves.";
  const profiles = {
    equity: ["Equity research","Review one company's stock performance, business, earnings and risks.",
      "Review NVDA from 2026-11-13 to 2026-12-11. Compare price action with earnings, business changes and major news. Discuss valuation risks.",
      "Analyst-designed structure. No sample counts."],
    transmission: ["Macro drivers of a stock","Trace how changes in inflation, yields and policy may affect a single stock.",
      "Compare US CPI, 10-year Treasury yields and NVDA prices from 2026-11-13 to 2026-12-11. How might rates affect valuation?",
      "Analyst-designed structure for a single stock. The original macroeconomic DFA remains available."],
    medical: ["Health · Disease review","Four WHO fact sheets in Chinese cover hypertension, diabetes, asthma and COPD. For general education only.",
      "Use WHO sources to review the burden, risk factors, symptoms and management of hypertension.", headings],
    legal: ["Law · Copyright decisions","Review four US Supreme Court cases by party or docket number. Separate the ruling from individual opinions.",
      "Compare the majority and dissent on fair use of Java API code in Google v. Oracle, US Supreme Court case 18-956.",
      "We checked how the syllabus, holding and separate opinions contribute to each case summary."],
    weather: ["Weather · Climate review","Use a monthly climate report structure to organize historical ERA5 data for five cities in northern Anhui. Historical data cannot predict future weather.",
      "Review temperature, precipitation and snowfall in northern Anhui from 2023-11-01 to 2024-03-31.", headings],
    ecb: ["ECB · Economic Bulletin","Four 2025 bulletin overviews connect economic activity and prices to risks, financial conditions and monetary policy.",
      "Review US employment, CPI, interest rates and monetary policy risks from 2026-11-13 to 2026-12-11.", headings],
    nvidia: ["NVIDIA · Quarterly earnings","Four earnings releases from Q4 FY2025 to Q3 FY2026 cover results, guidance, business updates and accounting measures.",
      "Review NVIDIA earnings and business updates released from 2025-11-01 to 2025-11-30. Distinguish actual results from guidance.", headings],
    powell: ["Jerome Powell · Policy speeches","How does the speaker weigh employment against inflation? Compare the sequence of arguments across four Jackson Hole speeches from 2022 to 2025.",
      "Use US nonfarm payrolls, CPI and interest rates from 2026-11-13 to 2026-12-11 to assess how the Federal Reserve weighs employment and inflation risks.",
      "We marked the role of each passage by hand. The system counts adjacent sections across speeches. Paragraph numbers start at the first paragraph of the speech."]
  };
  const profile=profiles[row.id.split(":")[1]];
  if(!profile) return row;
  const [nameEn,descriptionEn,example,methodEn]=profile;
  const section={
    "政策目标与问题":["Policy objectives","Introduce the employment and price stability goals."],
    "经济现状":["Economic conditions","Describe activity using released data."],
    "劳动力市场":["Labor market","Compare payroll growth and unemployment."],
    "通胀机制":["Inflation drivers","Compare headline and core inflation to identify price pressures."],
    "风险权衡":["Balance of risks","Consider the risks of acting too soon or too late."],
    "政策取向":["Policy stance","Separate announced decisions from possible next steps."],
    "历史经验与框架":["Historical perspective","Check whether historical comparisons fit the current evidence."],
    "总结与观察重点":["Conclusions and indicators","Identify what to monitor and what might change the assessment."],
    "行情回顾":["Stock performance","Check dates, currency, volume and price changes."],
    "经营与业务驱动":["Business drivers","Review product demand and competitive conditions."],
    "财报与盈利质量":["Earnings quality","Check the fiscal period, release date, revenue and net income."],
    "事件与催化因素":["Events","Check the sequence of news and filings against the price series."],
    "估值与利率敏感性":["Valuation","Check rates and earnings inputs before computing multiples."],
    "风险与跟踪指标":["Risks and indicators","Identify developments that could change the assessment."],
    "宏观环境":["Economic backdrop","Distinguish the reference period from the release date."],
    "通胀与利率":["Inflation and rates","Compare CPI, employment and Treasury yields."],
    "政策事件":["Policy events","Check source dates and distinguish decisions from expectations."],
    "个股行情对照":["Stock comparison","Align observations by trading date."],
    "传导机制与风险":["Transmission and risks","Consider discount rates, demand and company news."],
    "结论与观察条件":["Assessment","State what the evidence supports and what to check next."],
    "疾病负担":["Disease burden","Specify year and population."],
    "疾病概述":["Overview","Explain the condition in general terms."],
    "人群影响":["Population impact","Describe effects on daily life and access to care."],
    "风险因素":["Risk factors","Distinguish associations from causes."],
    "常见表现":["Symptoms","Explain the limits of symptom-based assessment."],
    "疾病分型":["Types","Distinguish the main forms of the condition."],
    "诊疗原则":["Management principles","Summarize public health guidance without individual prescriptions."],
    "预防与自我管理":["Prevention and self-care","Describe modifiable factors and long-term management."],
    "并发症":["Complications","Identify organs that may be affected."],
    "公共卫生措施":["Public health measures","Identify agency actions and their intended population."],
    "案情与程序":["Facts and procedure","Identify jurisdiction, docket and procedural posture."],
    "裁判要旨":["Holding","Clarify the scope of the decision."],
    "适用规则":["Applicable law","Identify the copyright rules applied by the court."],
    "争点与论证":["Issues and reasoning","Connect material facts to the majority’s analysis."],
    "协同意见":["Concurrence","Identify any distinct reasoning in support of the outcome."],
    "反对意见":["Dissent","Explain why dissenting justices disagreed."],
    "区域与时段概览":["Area and period","Define geographic coverage, dates and data type."],
    "气温变化":["Temperature","Compare monthly mean temperatures by city in Celsius."],
    "降水与降雪":["Precipitation and snow","Report precipitation in mm and snowfall in cm."],
    "灾害损失":["Disaster impacts","Require independent loss data."],
    "显著天气过程":["Notable events","Compare peak daily precipitation and dates."],
    "干旱状况":["Drought","Use independent drought monitoring data."],
    "后期展望":["Outlook","Require a dated forecast and validity period."],
    "形势概览":["Overview","Set out the economic context and assessment date."],
    "经济活动":["Economic activity","Review growth, employment and demand."],
    "通胀走势":["Inflation","Compare headline and core indicators by month."],
    "风险评估":["Risk assessment","Assess risks to growth and inflation separately."],
    "金融与货币条件":["Financial conditions","Review credit and financing costs."],
    "货币政策决定":["Policy decisions","Separate announced policy from market expectations."],
    "综合结论":["Assessment","Summarize the data and risks independently."],
    "季度业绩摘要":["Quarterly results","Identify revenue and net income for the fiscal quarter."],
    "财务指标对照":["Financial measures","Separate GAAP and non-GAAP figures."],
    "业绩指引":["Guidance","Identify the period covered by management guidance."],
    "业务进展":["Business highlights","Review product and partnership announcements."],
    "数据中心业务":["Data center","Check segment results in the release."],
    "游戏与专业可视化":["Gaming and visualization","Report each business separately."],
    "汽车与机器人":["Automotive and robotics","Check company updates."],
    "财务口径说明":["Accounting notes","Explain adjustments and comparability."]
  };
  const label=s=>section[s]?.[0] || s;
  return {...row,nameEn,descriptionEn,methodEn,example,
    nodes:row.nodes.map((n,i)=>({...n,label:i?label(n.label):"Start",guideline:section[n.label]?.[1]||""})),
    edges:row.edges.map(edge=>({...edge,condition_label:edge.condition_label?.startsWith("转入")?"Next":edge.condition_label})),
    samples:row.samples.map(s=>({...s,path:s.path.map(label)}))};
}
