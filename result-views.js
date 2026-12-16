/* Output tabs own presentation only. Changing views never advances or cancels a run. */
const resultViews = (() => {
  const byId = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll("[data-result-tab]")];
  const keys = tabs.map(b=>b.dataset.resultTab);
  const positions = new Map();
  let active, pinned, catalog, browser, mounted, lastBody;
  const label = (id, text) => { byId(id).textContent = text; };

  function placeholder(host, title, text) {
    host.innerHTML = `<div class="view-wait"><i></i><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p></div>`;
  }

  let liveStage=null;
  function progress(phase,data={}) {
    const el=byId("bindingProgress");
    liveStage=phase?{phase,data}:null;
    el.hidden=!phase;
    if (!phase) {el.replaceChildren();return;}
    const count=catalog?.cards.length || 0;
    const names={retrieving:ui("检索中","Retrieving"),bound:ui("取得候选资料","Candidates retrieved"),
      transition:ui("转移判定","Transition"),writing:ui("组织正文","Drafting")};
    const branch=data.to_state ? `${data.from_state} → ${data.to_state}` : data.from_state;
    const info=phase==="transition"?[branch,data.reason].filter(Boolean).join(" · "):
      phase==="writing"?ui(`${catalog?.bound || 0} 个段落已绑定`,`${catalog?.bound || 0} sections linked`):
      [data.state_id,data.state_label].filter(Boolean).join(" · ");
    el.innerHTML=`<b>${names[phase]}</b><span data-i18n-skip>${escapeHtml(info)}</span>
      <button type="button" data-et-live>${ui(`已检索 ${count} 条`,`${count} retrieved`)} ↗</button>`;
  }

  function expand(on) {
    els.currentTurn.classList.toggle("er-expanded",on);
    const btn=byId("evidenceBrowser").querySelector("[data-er-wide]");
    btn?.setAttribute("aria-pressed",String(on));
    if(on) byId("evidencePanel").parentElement.scrollTop=0;
    const current=byId("evidenceBrowser").querySelector(".bv-scopes [aria-pressed=true]");
    if (current) {
      const menu=current.parentElement;
      const box=menu.getBoundingClientRect(), item=current.getBoundingClientRect();
      if (item.left<box.left || item.right>box.right) menu.scrollLeft+=item.left-box.left;
      if (item.top<box.top || item.bottom>box.bottom) menu.scrollTop+=item.top-box.top;
    }
  }

  function collapse() {
    if (els.currentTurn.classList.contains("er-expanded")) expand(false);
  }

  function reset(initial="path") {
    collapse();
    progress(null);
    positions.clear();
    active = null;
    pinned = false;
    catalog = browser = mounted = lastBody = null;
    subDfaView.reset();
    byId("routeNotice").hidden=true;
    byId("reportOutline").replaceChildren();
    els.evidenceGapNotice.hidden = true;
    els.evidenceGapNotice.replaceChildren();
    byId("priorSources").replaceChildren();
    placeholder(byId("evidenceBrowser"), ui("等待检索证据","Waiting for evidence"),
      ui("检索完成的资料会按段落出现在这里。","Retrieved sources will appear here, grouped by section."));
    tabs.forEach(button=>button.querySelector("small").textContent="");
    tabs[0].classList.remove("has-gaps");
    tabs[0].title="";
    show(initial);
  }

  function renderLibrary() {
    if (!catalog || mounted === catalog) return;
    const previous = browser?.snapshot();
    browser = bindingView.mount(byId("evidenceBrowser"),catalog,previous);
    const prior=byId("priorSources");
    const open=prior.querySelector("details")?.open;
    prior.innerHTML = bindingView.earlier(catalog);
    if (open) prior.querySelector("details")?.setAttribute("open","");
    mounted = catalog;
  }

  function show(key, manual=false, start=false) {
    if (!keys.includes(key)) return;
    if (key!=="evidence") collapse();
    if (manual) pinned=true;
    if (key===active && !start) return;
    const scroll=els.conversation;
    const top=scroll.getBoundingClientRect().top;
    const rail=els.stageRail;
    const before=byId("evidencePanel").parentElement.getBoundingClientRect().top;
    if(active) positions.set(active,Math.max(0,top+rail.offsetHeight-before));
    if (key!=="path") subDfaView.close();
    active=key;
    tabs.forEach(button=>{
      const on=button.dataset.resultTab===key;
      button.setAttribute("aria-selected",String(on));
      button.tabIndex=on?0:-1;
      byId(button.getAttribute("aria-controls")).hidden=!on;
    });
    els.revisionThread.hidden=key!=="body";
    if (key==="evidence") renderLibrary();
    if (key==="path") subDfaView.show();
    if (manual) {
      const paneTop=byId("evidencePanel").parentElement.getBoundingClientRect().top;
      const offset=start?0:(positions.get(key)||0);
      scroll.scrollTop+=paneTop-top-rail.offsetHeight+offset;
    }
  }

  function updateCatalog(force=false) {
    const a=state.analysis;
    if (!a || (!force && catalog?.analysis===a)) return;
    catalog=bindingView.model(a);
    const gaps=catalog.gaps.filter(g=>g.sectionIndex==null);
    tabs[0].querySelector("small").textContent=String(catalog.cards.length);
    tabs[0].classList.toggle("has-gaps", catalog.gaps.length>0);
    tabs[0].title=catalog.gaps.length ? ui("有待补充的证据","Some evidence is missing") : "";
    els.evidenceGapNotice.hidden=!gaps.length;
    els.evidenceGapNotice.innerHTML=gaps.length?`
      <strong>${ui("待补充证据","Evidence gaps")} · ${gaps.length}</strong>
      <ul>${gaps.map(g=>`<li><b>${escapeHtml(g.label)}</b> ${escapeHtml(g.detail)}</li>`).join("")}</ul>
      ${IS_GITHUB_PAGES?"":`<button type="button" class="trace-chip" data-open-evidence>${ui("选择或补充证据接口","Select or add sources")}</button>`}`:"";
    if (active==="evidence") renderLibrary();
  }

  function waiting() {
    els.primaryKicker.textContent=ui("撰写中","In progress");
    els.primaryTitle.textContent=ui("报告正文","Report");
    els.copyReport.hidden=els.downloadReport.hidden=true;
    els.reportProgress.textContent=ui("等待生成","Waiting");
    els.reportMeta.replaceChildren();
    els.reportPreview.className="report-preview";
    placeholder(els.reportPreview,ui("正文生成后将在这里显示","Your report will appear here"),
      ui("可以先查看证据或子 DFA，切换页面不会中断任务。","You can inspect the evidence or the Sub-DFA while you wait."));
  }

  function previewGraph(template) {
    subDfaView.update({template},null,true);
  }

  function live() {
    updateCatalog(true);
  }

  function sync(final) {
    updateCatalog();
    progress(!final && state.busy && state.analysis.report_status!=="blocked"?"writing":null);
    const sections=state.analysis.report_sections||[];
    const count=subDfaView.update(state.analysis,catalog);
    tabs[1].querySelector("small").textContent=String(count);
    tabs[2].querySelector("small").textContent=state.reportReady ? String(state.analysis.report_status==="blocked"?0:sections.length) : "…";
    if (state.reportReady && lastBody!==state.analysis) {
      renderReport();
      lastBody=state.analysis;
    }
    const route=state.analysis.routing;
    const notice=byId("routeNotice");
    const help=route?.stop && ["no_match","unreachable","empty_route","unsupported_transition","out_of_scope","weather_scope"].includes(route.stop.code);
    notice.hidden=!final || !(route?.stop || route?.issues?.length);
    const issue=route?.issues?.[0];
    notice.textContent=(route?.stop?ui("查看处理建议","Review guidance"):
      issue?.code==="uncovered"?ui("查看未选分支","Review alternative branches"):
      ui(issue?.label || "匹配说明","Matching details"))+" ↗";
    if (final && state.reportReady && !pinned) show(help?"path":state.analysis.report_status==="blocked"?"evidence":"body");
  }

  function labels() {
    byId("reportOutline").setAttribute("aria-label",ui("章节目录","Report sections"));
    const names=[ui("证据绑定","Evidence links"),ui("子 DFA","Sub-DFA"),ui("报告正文","Report")];
    const units=[ui("条证据","items"),ui("个状态","states"),ui("个章节","sections")];
    els.stageRail.setAttribute("aria-label",ui("报告工作区","Report workspace"));
    tabs.forEach((button,i)=>{
      button.querySelector("span").textContent=names[i];
      button.querySelector("small").title=units[i];
    });
  }

  function localize() {
    labels();
    if (catalog && state.analysis) updateCatalog(true);
    if(liveStage) progress(liveStage.phase,liveStage.data);
    subDfaView.localize(catalog);
    if (state.reportReady) {
      const body=byId("bodyPanel");
      const expanded=Array.from(body.querySelectorAll("details"), d=>d.open);
      renderReport();
      renderRevisionThread();
      body.querySelectorAll("details").forEach((d,i)=>{d.open=!!expanded[i];});
    }
  }

  function bind() {
    subDfaView.bind();
    document.addEventListener("keydown",event=>{
      if (event.key==="Escape" && els.currentTurn.classList.contains("er-expanded")) {
        collapse();
        byId("evidenceBrowser").querySelector("[data-er-wide]")?.focus({preventScroll:true});
      }
    });
    byId("bodyPanel").addEventListener("focusin",event=>evidenceTrace.mark(event.target.closest(".et-ref")));
    byId("bodyPanel").addEventListener("focusout",event=>{
      if(event.target.closest(".et-ref")) evidenceTrace.mark(null);
    });
    byId("routeNotice").addEventListener("click",()=>{
      show("path",true,true);
      subDfaView.explain();
    });
    labels();
    tabs.forEach((button,i)=>{
      button.addEventListener("click",()=>show(keys[i],true));
      button.addEventListener("keydown",e=>{
        const next={ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2}[e.key];
        if (next===undefined) return;
        e.preventDefault();
        tabs[next].focus({preventScroll:true});
        show(keys[next],true);
      });
    });
    els.currentTurn.addEventListener("click",event=>{
      if(event.target.closest("[data-er-wide]")) {
        expand(!els.currentTurn.classList.contains("er-expanded"));
        return;
      }
      if(event.target.closest("[data-open-evidence]")) collapse();
      if(event.target.closest("[data-et-live]")) { show("evidence",true,true); return; }
      const branch=event.target.closest("[data-et-node]");
      if(branch) {
        show("path",true,true);
        subDfaView.revealState(branch.dataset.etNode);
        return;
      }
      const link=event.target.closest("[data-et-text]");
      if(link) {
        const {version,etText,quote,etRef}=link.dataset;
        show("body",true);
        const section=Array.from(byId("bodyPanel").querySelectorAll("[data-trace-row]")).find(el=>
          el.dataset.version===version && el.dataset.traceRow===etText);
        const ref=quote==null?null: Array.from(section?.querySelectorAll(".et-ref")||[]).find(el=>el.dataset.quote===quote && (!etRef || el.dataset.bindRef===etRef));
        const target=ref || section;
        target?.scrollIntoView({block:"center",behavior:"instant"});
        if(ref) ref.focus({preventScroll:true});
        else tabs[2].focus({preventScroll:true});
        return;
      }
      const jump=event.target.closest("[data-paragraph]");
      const binding=event.target.closest("[data-bind-open]");
      if(jump) {
        show("body",true);
        const paragraph=els.reportPreview.querySelectorAll(".report-section")[Number(jump.dataset.paragraph)];
        paragraph?.scrollIntoView({block:"start",behavior:"instant"});
      } else if(binding && !binding.closest(".bv-dialog")) {
        show("evidence",true,true);
        browser?.scope(binding);
        tabs[0].focus({preventScroll:true});
      }
    });
  }

  function failed(message) {
    progress(null);
    subDfaView.failed();
    if(!catalog) placeholder(byId("evidenceBrowser"),ui("未能取得证据","Retrieval failed"),message);
    if(!pinned) show("body");
    label("primaryKicker",ui("任务失败","Failed"));
    label("reportProgress",ui("未生成","Unavailable"));
  }

  return {bind,reset,waiting,live,sync,show,previewGraph,failed,localize,progress,collapse};
})();
