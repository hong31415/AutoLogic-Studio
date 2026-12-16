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
    const names={retrieving:ui("\u68c0\u7d22\u4e2d","Retrieving"),bound:ui("\u53d6\u5f97\u5019\u9009\u8d44\u6599","Candidates retrieved"),
      transition:ui("\u8f6c\u79fb\u5224\u5b9a","Transition"),writing:ui("\u7ec4\u7ec7\u6b63\u6587","Drafting")};
    const branch=data.to_state ? `${data.from_state} → ${data.to_state}` : data.from_state;
    const info=phase==="transition"?[branch,data.reason].filter(Boolean).join(" · "):
      phase==="writing"?ui(`${catalog?.bound || 0} \u4e2a\u6bb5\u843d\u5df2\u7ed1\u5b9a`,`${catalog?.bound || 0} sections linked`):
      [data.state_id,data.state_label].filter(Boolean).join(" · ");
    el.innerHTML=`<b>${names[phase]}</b><span data-i18n-skip>${escapeHtml(info)}</span>
      <button type="button" data-et-live>${ui(`\u5df2\u68c0\u7d22 ${count} \u6761`,`${count} retrieved`)} ↗</button>`;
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
    placeholder(byId("evidenceBrowser"), ui("\u7b49\u5f85\u68c0\u7d22\u8bc1\u636e","Waiting for evidence"),
      ui("\u68c0\u7d22\u5b8c\u6210\u7684\u8d44\u6599\u4f1a\u6309\u6bb5\u843d\u51fa\u73b0\u5728\u8fd9\u91cc。","Retrieved sources will appear here, grouped by section."));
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
    tabs[0].title=catalog.gaps.length ? ui("\u6709\u5f85\u8865\u5145\u7684\u8bc1\u636e","Some evidence is missing") : "";
    els.evidenceGapNotice.hidden=!gaps.length;
    els.evidenceGapNotice.innerHTML=gaps.length?`
      <strong>${ui("\u5f85\u8865\u5145\u8bc1\u636e","Evidence gaps")} · ${gaps.length}</strong>
      <ul>${gaps.map(g=>`<li><b>${escapeHtml(g.label)}</b> ${escapeHtml(g.detail)}</li>`).join("")}</ul>
      ${IS_GITHUB_PAGES?"":`<button type="button" class="trace-chip" data-open-evidence>${ui("\u9009\u62e9\u6216\u8865\u5145\u8bc1\u636e\u63a5\u53e3","Select or add sources")}</button>`}`:"";
    if (active==="evidence") renderLibrary();
  }

  function waiting() {
    els.primaryKicker.textContent=ui("\u64b0\u5199\u4e2d","In progress");
    els.primaryTitle.textContent=ui("\u62a5\u544a\u6b63\u6587","Report");
    els.copyReport.hidden=els.downloadReport.hidden=true;
    els.reportProgress.textContent=ui("\u7b49\u5f85\u751f\u6210","Waiting");
    els.reportMeta.replaceChildren();
    els.reportPreview.className="report-preview";
    placeholder(els.reportPreview,ui("\u6b63\u6587\u751f\u6210\u540e\u5c06\u5728\u8fd9\u91cc\u663e\u793a","Your report will appear here"),
      ui("\u53ef\u4ee5\u5148\u67e5\u770b\u8bc1\u636e\u6216\u5b50 DFA，\u5207\u6362\u9875\u9762\u4e0d\u4f1a\u4e2d\u65ad\u4efb\u52a1。","You can inspect the evidence or the Sub-DFA while you wait."));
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
    notice.textContent=(route?.stop?ui("\u67e5\u770b\u5904\u7406\u5efa\u8bae","Review guidance"):
      issue?.code==="uncovered"?ui("\u67e5\u770b\u672a\u9009\u5206\u652f","Review alternative branches"):
      ui(issue?.label || "\u5339\u914d\u8bf4\u660e","Matching details"))+" ↗";
    if (final && state.reportReady && !pinned) show(help?"path":state.analysis.report_status==="blocked"?"evidence":"body");
  }

  function labels() {
    byId("reportOutline").setAttribute("aria-label",ui("\u7ae0\u8282\u76ee\u5f55","Report sections"));
    const names=[ui("\u8bc1\u636e\u7ed1\u5b9a","Evidence links"),ui("\u5b50 DFA","Sub-DFA"),ui("\u62a5\u544a\u6b63\u6587","Report")];
    const units=[ui("\u6761\u8bc1\u636e","items"),ui("\u4e2a\u72b6\u6001","states"),ui("\u4e2a\u7ae0\u8282","sections")];
    els.stageRail.setAttribute("aria-label",ui("\u62a5\u544a\u5de5\u4f5c\u533a","Report workspace"));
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
    if(!catalog) placeholder(byId("evidenceBrowser"),ui("\u672a\u80fd\u53d6\u5f97\u8bc1\u636e","Retrieval failed"),message);
    if(!pinned) show("body");
    label("primaryKicker",ui("\u4efb\u52a1\u5931\u8d25","Failed"));
    label("reportProgress",ui("\u672a\u751f\u6210","Unavailable"));
  }

  return {bind,reset,waiting,live,sync,show,previewGraph,failed,localize,progress,collapse};
})();
