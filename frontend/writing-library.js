function createWritingLibrary() {
  const dialog = document.getElementById("writingLibrary");
  const choice = document.getElementById("writingChoice");
  const launch = document.getElementById("openWritingLibrary");
  const browse = document.getElementById("browseWritingLibrary");
  const e = escapeHtml;
  const t = ui;
  const buildSystem = () => Object.entries(DFA_DOMAIN_LABELS).filter(([k])=>!["general","medical","legal","weather"].includes(k)).map(([domain, name])=>({
    id:"system:"+domain, name, domain, category:t("\u539f\u6709\u9886\u57df","System"), origin:"system",
    description: domain==="macro" ? t("\u9002\u5408\u5206\u6790\u7ecf\u6d4e\u6d3b\u52a8\u4e0e\u4ef7\u683c\u6c34\u5e73。\u7814\u7a76\u5b8f\u89c2\u53d8\u91cf\u5bf9\u5355\u4e00\u80a1\u7968\u7684\u5f71\u54cd，\u53ef\u8bd5\u7528「\u5b8f\u89c2\u56e0\u7d20\u4e0e\u4e2a\u80a1」。","A broad economic outline. For one stock, try the macro transmission template.")
      : t("\u4f7f\u7528\u7cfb\u7edf\u539f\u6709\u7684\u9886\u57df\u6a21\u677f，\u6839\u636e\u95ee\u9898\u9009\u62e9\u7ae0\u8282。","Use the existing domain structure and match sections to your question.")
  }));
  const buildAuto = () => ({id:"system", name:t("\u81ea\u52a8\u8bc6\u522b","Automatic"), category:t("\u9ed8\u8ba4","Default"),
    description:t("\u6839\u636e\u95ee\u9898\u81ea\u52a8\u9009\u62e9\u539f\u6709\u9886\u57df。\u533b\u7597、\u6cd5\u5f8b、\u5929\u6c14\u4e0e\u7279\u5b9a\u673a\u6784\u6216\u4f5c\u8005\u7ed3\u6784\u9700\u5728\u8fd9\u91cc\u624b\u52a8\u9009\u62e9。","Automatically choose an existing domain. Choose specialist, institutional and author templates explicitly.")});
  let system=buildSystem(), auto=buildAuto();
  const templates = new Map();
  let previews=[];
  let previewId="system", filter="", error="", loading=false, sampleIndex=0, view="path";
  function all() {
    const custom = t("\u6211\u7684 DFA","My DFA");
    const upload = t("\u4e0a\u4f20\u5f52\u7eb3","Uploaded");
    return [auto, ...previews, ...system,
      ...state.myDfas.map(d=>({...d,name:myDfaText.name(d),category:custom})), ...state.uploadedDfas.map(d=>({...d,
        category:({author:t("\u4f5c\u8005","Author"),institution:t("\u673a\u6784","Institution"),domain:t("\u9886\u57df","Field")})[d.subjectKind]||upload,
        description:[d.subjectName,d.category,d.sourceFiles?.join(" · ")].filter(Boolean).join(" · ")}))];
  }
  const find = id=>all().find(d=>d.id===id);
  const systemDomain = ()=>system.find(d=>d.id===state.composerDfaId)?.domain || "";
  const name = d=>d?.subjectName && !d.name?.includes(d.subjectName)
    ? d.subjectName+" · "+d.name : d?.name || t("\u672a\u547d\u540d\u7ed3\u6784","Untitled structure");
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
    const label=active?name(active):t("\u7b49\u5f85\u8f7d\u5165","Loading");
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
    els.composerDfaSourceLabel.textContent=t("\u5207\u6362 DFA","Switch DFA");
    els.composerDfaSourceMeta.textContent=label;
    browse.title=active?.description || label;
    choice.innerHTML=`<button type="button" data-library-open="" aria-haspopup="dialog">
      <span class="wl-sigil" aria-hidden="true">⇄</span><span><small>${t("\u5f53\u524d\u5199\u4f5c DFA","Writing DFA")}</small>
      <strong data-i18n-skip>${e(label)}</strong></span><b>${t("\u5207\u6362\u7ed3\u6784","Change")} ›</b></button>
      <div>${state.libraryDfas.length ? [["nvda","NVDA","NVDA"],["equity","\u4e2a\u80a1","Equity"],["medical","\u533b\u7597","Health"],["legal","\u6cd5\u5f8b","Law"],["weather","\u5929\u6c14","Weather"]].map(([id,zh,en])=>`<button type="button" data-library-open="library:${id}">${t(zh,en)}</button>`).join(""):""}
      <button type="button" data-library-open="">${t("\u5168\u90e8\u7ed3\u6784","Library")} ↗</button></div>`;
    if(dialog.open) render(keepPreview);
  }
  function ready() {
    if(find(state.composerDfaId)) return true;
    els.apiStatus.textContent=error || t("\u8bf7\u7b49\u5f85\u7ed3\u6784\u52a0\u8f7d\u5b8c\u6210，\u6216\u91cd\u65b0\u9009\u62e9\u5199\u4f5c DFA。","Wait for the DFA to load or select another one.");
    return false;
  }
  function choose(id, example=false) {
    const item=find(id);
    if(!item || state.busy){sync();return;}
    const restart=canRefineCurrentReport() || Boolean(state.analysis && !els.query.value.trim());
    if(canRefineCurrentReport() && els.query.value.trim()){
      window.alert(t("\u8f93\u5165\u6846\u8fd8\u6709\u4fee\u8ba2\u5185\u5bb9，\u8bf7\u5148\u5904\u7406\u540e\u518d\u5207\u6362。","Finish the pending revision before switching."));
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
      error=t("\u672a\u80fd\u52a0\u8f7d\u6269\u5c55\u7ed3\u6784，\u8bf7\u68c0\u67e5\u672c\u5730\u670d\u52a1。","Cannot load the library. Check your local service.");
    } finally {
      loading=false;
      renderComposerDfaOptions();
    }
  }
  function refreshPreviews() {
    const graphs=state.libraryDfas;
    previews=IS_ENGLISH ? graphs.map(englishWritingPreview).map(d=>({...d,
      category:({"\u9886\u57df":"Field","\u4f5c\u8005":"Author","\u673a\u6784":"Institution"})[d.category]||d.category,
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
        `<button type="button" data-i18n-skip aria-current="${previewId===d.id}" data-preview="${e(d.id)}">${e(name(d))}${d.id===state.composerDfaId?"<b>✓</b>":""}</button>`).join("")}`).join("")||`<p>${t("\u6ca1\u6709\u5339\u914d\u7684\u7ed3\u6784","No matches")}</p>`);
    details();
  }
  function details() {
    const row=find(previewId);
    const main=dialog.querySelector(".wl-main");
    const foot=dialog.querySelector(".wl-actions");
    if(!row) {
      main.textContent=error||t("\u6b63\u5728\u8f7d\u5165…","Loading…"); foot.innerHTML="";return;
    }
    const graph=row.origin==="system"?templates.get(templateKey(row.id)):row;
    const nodes=graph?.nodes || [], edges=graph?.edges || [];
    const samples=row.origin==="library" ? row.samples || [] : row.origin==="uploaded-template" ? row.documentPaths || [] : [], sample=samples[sampleIndex];
    const path=sample?.path || nodes.filter(n=>n.type!=="root").map(n=>n.label);
    const labels=new Map(nodes.map(n=>[n.id,n.label]));
    const count=nodes.filter(n=>n.type!=="root").length;
    const hasSamples=samples.length>0;
    const source=sample ? `<div class="wl-docs">${samples.map((s,i)=>`<button type="button" data-doc="${i}" aria-pressed="${i===sampleIndex}" title="${e(s.title)}">${t("\u6837\u672c","Doc")} ${i+1}</button>`).join("")}</div>
      ${row.origin==="library"?`<a class="wl-url" href="${e(sample.url)}" target="_blank" rel="noopener noreferrer">${e(sample.title)} ↗</a>`:`<p class="wl-method">${e(sample.title)}</p>`}`:"";
    const sequence=path.map((label,i)=>{
      const n=nodes.find(n=>n.label===label);
      return `<li><span>${String(i+1).padStart(2,"0")}</span><div><strong>${e(label)}</strong>
        ${sample?`<small>${e(sample.anchors?.[i] || "")}</small>`:""}<p>${e(n?.guideline || n?.materials?.join(" · ") || "")}</p></div></li>`;
    }).join("");
    const transitions=edges.map(edge=>`<div class="wl-transition"><span>${e(labels.get(edge.source)||edge.source)}</span><b>→</b>
      <span>${e(labels.get(edge.target)||edge.target)}</span><small>${hasSamples?Number(edge.support_documents||0)+" / "+samples.length:e(edge.condition_label||edge.label||"")}</small></div>`).join("");
    main.innerHTML=`<div class="wl-type">${e(row.category)} · ${hasSamples?samples.length+t(" \u4efd\u539f\u6587"," documents"):row.origin==="library"?t("\u4eba\u5de5\u8bbe\u8ba1","Editorial"):t("\u5199\u4f5c\u7ed3\u6784","Writing structure")}</div>
      <h2 data-i18n-skip>${e(name(row))}</h2><p class="wl-description">${e(row.description||"")}</p>
      ${row===auto?`<div class="wl-guide">${t("\u9009\u62e9\u7814\u7a76\u89d2\u5ea6","Select a research lens")}</div>
        ${previews.slice(0,2).map(d=>`<button class="wl-lens" type="button" data-preview="${e(d.id)}"><b>${e(d.name)} →</b>${e(d.description)}</button>`).join("")}`:""}
      ${row.example?`<div class="wl-example"><b>${t("\u793a\u4f8b\u95ee\u9898","Example")}</b> ${e(row.example)}</div>`:""}
      ${nodes.length?`<nav class="wl-tabs"><button type="button" data-view="path" aria-pressed="${view==="path"}">${hasSamples?t("\u539f\u6587\u7ed3\u6784","Sources"):t("\u5199\u4f5c\u7ae0\u8282","Sections")}</button>
      <button type="button" data-view="edges" aria-pressed="${view==="edges"}">${t("\u5168\u90e8\u8f6c\u79fb","Transitions")}</button>
      <small>${count} ${t("\u7ae0","sections")} · ${edges.length} ${t("\u6761\u8f6c\u79fb","edges")}</small></nav>
      ${row.method?`<p class="wl-method">${e(row.method)}</p>`:""}
      ${view==="path"?source+`<ol>${sequence}</ol>`:(hasSamples?`<p class="wl-method">${t("\u53f3\u4fa7\u4e3a\u51fa\u73b0\u8be5\u76f8\u90bb\u8f6c\u79fb\u7684\u6587\u6863\u6570 / \u6837\u672c\u603b\u6570。","Supporting documents / total samples.")}</p>`:"")+transitions}`
        :row.origin==="system"?`<p>${graph?.error?t("\u6b64\u6a21\u677f\u6682\u65e0\u7f13\u5b58\u9884\u89c8。","No cached preview."):t("\u8bfb\u53d6\u539f\u6709\u7ed3\u6784…","Loading…")}</p>`:""}`;
    main.scrollTop=0;
    foot.innerHTML=`${row.origin==="library"||row.origin==="uploaded-template"?`<button type="button" data-act="copy">${t("\u590d\u5236\u5230\u6211\u7684 DFA","Copy to My DFA")}</button>`:""}
        <span></span>${row.id==="library:nvda"?`<button type="button" data-act="offline" title="${t("\u53ea\u4f7f\u7528\u672c\u5730\u5feb\u7167，\u8df3\u8fc7\u5916\u90e8\u8865\u5145\u63a5\u53e3\u548c\u8fdc\u7a0b\u6a21\u578b","Use only the local snapshot. Skip supplemental APIs and remote models.")}">${t("\u586b\u5165\u793a\u4f8b\u5e76\u5207\u6362\u79bb\u7ebf","Use offline example")}</button>`:""}${row.example?`<button type="button" data-act="example">${t("\u4f7f\u7528\u5e76\u586b\u5165\u793a\u4f8b","Use with example")}</button>`:""}
        <button type="button" data-act="apply" class="wl-apply">${canRefineCurrentReport()?t("\u7528\u539f\u95ee\u9898\u65b0\u5efa\u4efb\u52a1","Reuse question"):t("\u4f7f\u7528\u6b64\u7ed3\u6784","Use structure")} →</button>`;
    foot.querySelectorAll("button").forEach(btn=>btn.disabled=state.busy);
  }
  function bind() {
    launch.innerHTML=`<span aria-hidden="true">⇄</span> ${t("\u5207\u6362\u5199\u4f5c DFA","Switch writing DFA")}`;
    const shortcuts=document.getElementById("writingShortcuts");
    shortcuts.querySelector("span").textContent=t("\u5feb\u901f\u5207\u6362","Quick switch");
    dialog.innerHTML=`<header><div><strong id="wlTitle">${t("\u9009\u62e9\u5199\u4f5c DFA","Choose a writing DFA")}</strong>
      <small>${t("\u9009\u62e9\u7ae0\u8282\u7ec4\u7ec7\u65b9\u5f0f，\u4e8b\u5b9e\u7531\u8bc1\u636e\u63a5\u53e3\u63d0\u4f9b。","Structure guides the report. Evidence supplies its facts.")}</small></div>
      <button type="button" class="lang-compact" data-language-toggle></button>
      <button type="button" data-act="close" aria-label="${t("\u5173\u95ed","Close")}">×</button></header>
      <div class="wl-body"><aside><input type="search" aria-label="${t("\u641c\u7d22\u7ed3\u6784","Search")}" placeholder="${t("\u641c\u7d22\u9886\u57df、\u673a\u6784\u6216\u4f5c\u8005","Search templates")}" />
      <div class="wl-rows"></div></aside><section class="wl-main" tabindex="0"></section></div>
      <footer class="wl-actions"></footer>`;
    dialog.querySelector(".wl-body > aside").append(shortcuts);
    launch.title=t("\u5207\u6362\u5199\u4f5c DFA","Switch writing DFA");
    const revision=document.getElementById("revisionDfaSwitch");
    revision.textContent=t("⇄ \u6362\u7ed3\u6784\u518d\u8bd5","⇄ Reuse question");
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
    "\u653f\u7b56\u76ee\u6807\u4e0e\u95ee\u9898":["Policy objectives","Introduce the employment and price stability goals."],
    "\u7ecf\u6d4e\u73b0\u72b6":["Economic conditions","Describe activity using released data."],
    "\u52b3\u52a8\u529b\u5e02\u573a":["Labor market","Compare payroll growth and unemployment."],
    "\u901a\u80c0\u673a\u5236":["Inflation drivers","Compare headline and core inflation to identify price pressures."],
    "\u98ce\u9669\u6743\u8861":["Balance of risks","Consider the risks of acting too soon or too late."],
    "\u653f\u7b56\u53d6\u5411":["Policy stance","Separate announced decisions from possible next steps."],
    "\u5386\u53f2\u7ecf\u9a8c\u4e0e\u6846\u67b6":["Historical perspective","Check whether historical comparisons fit the current evidence."],
    "\u603b\u7ed3\u4e0e\u89c2\u5bdf\u91cd\u70b9":["Conclusions and indicators","Identify what to monitor and what might change the assessment."],
    "\u884c\u60c5\u56de\u987e":["Stock performance","Check dates, currency, volume and price changes."],
    "\u7ecf\u8425\u4e0e\u4e1a\u52a1\u9a71\u52a8":["Business drivers","Review product demand and competitive conditions."],
    "\u8d22\u62a5\u4e0e\u76c8\u5229\u8d28\u91cf":["Earnings quality","Check the fiscal period, release date, revenue and net income."],
    "\u4e8b\u4ef6\u4e0e\u50ac\u5316\u56e0\u7d20":["Events","Check the sequence of news and filings against the price series."],
    "\u4f30\u503c\u4e0e\u5229\u7387\u654f\u611f\u6027":["Valuation","Check rates and earnings inputs before computing multiples."],
    "\u98ce\u9669\u4e0e\u8ddf\u8e2a\u6307\u6807":["Risks and indicators","Identify developments that could change the assessment."],
    "\u5b8f\u89c2\u73af\u5883":["Economic backdrop","Distinguish the reference period from the release date."],
    "\u901a\u80c0\u4e0e\u5229\u7387":["Inflation and rates","Compare CPI, employment and Treasury yields."],
    "\u653f\u7b56\u4e8b\u4ef6":["Policy events","Check source dates and distinguish decisions from expectations."],
    "\u4e2a\u80a1\u884c\u60c5\u5bf9\u7167":["Stock comparison","Align observations by trading date."],
    "\u4f20\u5bfc\u673a\u5236\u4e0e\u98ce\u9669":["Transmission and risks","Consider discount rates, demand and company news."],
    "\u7ed3\u8bba\u4e0e\u89c2\u5bdf\u6761\u4ef6":["Assessment","State what the evidence supports and what to check next."],
    "\u75be\u75c5\u8d1f\u62c5":["Disease burden","Specify year and population."],
    "\u75be\u75c5\u6982\u8ff0":["Overview","Explain the condition in general terms."],
    "\u4eba\u7fa4\u5f71\u54cd":["Population impact","Describe effects on daily life and access to care."],
    "\u98ce\u9669\u56e0\u7d20":["Risk factors","Distinguish associations from causes."],
    "\u5e38\u89c1\u8868\u73b0":["Symptoms","Explain the limits of symptom-based assessment."],
    "\u75be\u75c5\u5206\u578b":["Types","Distinguish the main forms of the condition."],
    "\u8bca\u7597\u539f\u5219":["Management principles","Summarize public health guidance without individual prescriptions."],
    "\u9884\u9632\u4e0e\u81ea\u6211\u7ba1\u7406":["Prevention and self-care","Describe modifiable factors and long-term management."],
    "\u5e76\u53d1\u75c7":["Complications","Identify organs that may be affected."],
    "\u516c\u5171\u536b\u751f\u63aa\u65bd":["Public health measures","Identify agency actions and their intended population."],
    "\u6848\u60c5\u4e0e\u7a0b\u5e8f":["Facts and procedure","Identify jurisdiction, docket and procedural posture."],
    "\u88c1\u5224\u8981\u65e8":["Holding","Clarify the scope of the decision."],
    "\u9002\u7528\u89c4\u5219":["Applicable law","Identify the copyright rules applied by the court."],
    "\u4e89\u70b9\u4e0e\u8bba\u8bc1":["Issues and reasoning","Connect material facts to the majority’s analysis."],
    "\u534f\u540c\u610f\u89c1":["Concurrence","Identify any distinct reasoning in support of the outcome."],
    "\u53cd\u5bf9\u610f\u89c1":["Dissent","Explain why dissenting justices disagreed."],
    "\u533a\u57df\u4e0e\u65f6\u6bb5\u6982\u89c8":["Area and period","Define geographic coverage, dates and data type."],
    "\u6c14\u6e29\u53d8\u5316":["Temperature","Compare monthly mean temperatures by city in Celsius."],
    "\u964d\u6c34\u4e0e\u964d\u96ea":["Precipitation and snow","Report precipitation in mm and snowfall in cm."],
    "\u707e\u5bb3\u635f\u5931":["Disaster impacts","Require independent loss data."],
    "\u663e\u8457\u5929\u6c14\u8fc7\u7a0b":["Notable events","Compare peak daily precipitation and dates."],
    "\u5e72\u65f1\u72b6\u51b5":["Drought","Use independent drought monitoring data."],
    "\u540e\u671f\u5c55\u671b":["Outlook","Require a dated forecast and validity period."],
    "\u5f62\u52bf\u6982\u89c8":["Overview","Set out the economic context and assessment date."],
    "\u7ecf\u6d4e\u6d3b\u52a8":["Economic activity","Review growth, employment and demand."],
    "\u901a\u80c0\u8d70\u52bf":["Inflation","Compare headline and core indicators by month."],
    "\u98ce\u9669\u8bc4\u4f30":["Risk assessment","Assess risks to growth and inflation separately."],
    "\u91d1\u878d\u4e0e\u8d27\u5e01\u6761\u4ef6":["Financial conditions","Review credit and financing costs."],
    "\u8d27\u5e01\u653f\u7b56\u51b3\u5b9a":["Policy decisions","Separate announced policy from market expectations."],
    "\u7efc\u5408\u7ed3\u8bba":["Assessment","Summarize the data and risks independently."],
    "\u5b63\u5ea6\u4e1a\u7ee9\u6458\u8981":["Quarterly results","Identify revenue and net income for the fiscal quarter."],
    "\u8d22\u52a1\u6307\u6807\u5bf9\u7167":["Financial measures","Separate GAAP and non-GAAP figures."],
    "\u4e1a\u7ee9\u6307\u5f15":["Guidance","Identify the period covered by management guidance."],
    "\u4e1a\u52a1\u8fdb\u5c55":["Business highlights","Review product and partnership announcements."],
    "\u6570\u636e\u4e2d\u5fc3\u4e1a\u52a1":["Data center","Check segment results in the release."],
    "\u6e38\u620f\u4e0e\u4e13\u4e1a\u53ef\u89c6\u5316":["Gaming and visualization","Report each business separately."],
    "\u6c7d\u8f66\u4e0e\u673a\u5668\u4eba":["Automotive and robotics","Check company updates."],
    "\u8d22\u52a1\u53e3\u5f84\u8bf4\u660e":["Accounting notes","Explain adjustments and comparability."]
  };
  const label=s=>section[s]?.[0] || s;
  return {...row,nameEn,descriptionEn,methodEn,example,
    nodes:row.nodes.map((n,i)=>({...n,label:i?label(n.label):"Start",guideline:section[n.label]?.[1]||""})),
    edges:row.edges.map(edge=>({...edge,condition_label:edge.condition_label?.startsWith("\u8f6c\u5165")?"Next":edge.condition_label})),
    samples:row.samples.map(s=>({...s,path:s.path.map(label)}))};
}
