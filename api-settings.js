// The selected editor and the default used for new tasks are independent.
// Keep draft credentials in their input elements only. They are never cached in storage.
function createApiEditor() {
  const byId = id => document.getElementById(id);
  const form = els.apiSettingsForm;
  const workspace = byId("apiWorkspace");
  const nav = byId("apiCategories");
  const list = byId("apiProviderList");
  const picker = byId("apiProviderPicker");
  const use = byId("apiMakeDefault");
  const market = byId("marketSettings");
  const policy = document.querySelector("#apiSettingsPage .ac-policy");
  const groups = {
    generation: { get title() { return ui("\u6b63\u6587\u751f\u6210","Report generation"); }, path:"api", container:els.generationProviderProfiles, presets:GENERATION_PROVIDER_PRESETS,
      icon:"M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8 M17 3a2.8 2.8 0 0 1 4 4L12 16l-5 1 1-5z" },
    embedding: { get title() { return ui("\u8bed\u4e49\u5339\u914d","Embeddings"); }, path:"api/embedding",container:els.embeddingProviderProfiles,presets:EMBEDDING_PROVIDER_PRESETS,
      icon:"M3 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0M8.6 10.5l6.8-4M8.6 13.5l6.8 4M18 8v8" },
    evidence: {get title() { return ui("\u8bc1\u636e\u63a5\u53e3","Evidence sources"); }, path:"api/evidence",container:market,
      icon:"M4 6a8 3.5 0 1 0 16 0A8 3.5 0 1 0 4 6M4 6v12a8 3.5 0 0 0 16 0V6M4 12a8 3.5 0 0 0 16 0" }
  };
  const hints = {
    get generation() { return ui("\u7528\u4e8e\u64b0\u5199\u548c\u4fee\u8ba2\u62a5\u544a\u6b63\u6587。","Writes and revises report sections."); },
    get gateway() { return ui("\u751f\u6210\u6216\u4fee\u8ba2\u62a5\u544a\u65f6，\u7cfb\u7edf\u4f1a\u5c06\u5199\u4f5c\u8981\u6c42\u548c\u76f8\u5173\u8bc1\u636e\u53d1\u9001\u81f3\u7b2c\u4e09\u65b9 API。","Drafting or revising a report sends writing instructions and relevant evidence to a third-party API."); },
    get embedding() { return ui("\u5f00\u542f\u5de5\u4f5c\u53f0\u7684\u8bed\u4e49 Embedding \u540e，\u7528\u6b64\u6a21\u578b\u5339\u914d\u67e5\u8be2\u4e0e\u5199\u4f5c\u72b6\u6001。","Matches queries to writing states when remote embeddings are enabled in the studio."); },
    get custom() { return ui("\u8bf7\u586b\u5199\u517c\u5bb9 OpenAI \u534f\u8bae\u7684\u670d\u52a1\u5730\u5740\u548c\u6a21\u578b\u540d\u79f0。","Use an OpenAI-compatible base URL and model name."); },
    get akshare() { return ui("\u63d0\u4f9b\u56fd\u5185\u5e02\u573a\u884c\u60c5\u548c\u90e8\u5206\u5b8f\u89c2\u6570\u636e。","Provides Chinese market prices and selected macroeconomic indicators."); },
    get tushare() { return ui("\u7528\u4e2a\u4eba Token \u67e5\u8be2\u91d1\u878d\u6570\u636e，\u53ef\u7528\u8303\u56f4\u7531\u8d26\u6237\u6743\u9650\u51b3\u5b9a。","Access financial data with your own token. Coverage depends on your account."); },
    get ifind() { return ui("\u4f7f\u7528\u5df2\u6388\u6743\u7684\u91d1\u878d\u7ec8\u7aef\u8d26\u53f7\u767b\u5f55。\u66f4\u6362\u8d26\u53f7\u65f6\u8bf7\u540c\u65f6\u586b\u5199\u65b0\u5bc6\u7801。","Use a licensed terminal account. Enter a new password when changing accounts."); },
    get openmeteo() { return ui("\u514d\u5bc6\u94a5。\u67e5\u8be2\u7696\u5317\u4e94\u5e02\u7684\u5386\u53f2\u6c14\u6e29、\u964d\u6c34\u548c\u964d\u96ea。","No key required. Historical temperature, rainfall and snowfall in northern Anhui."); },
    get fred() { return ui("\u53ef\u9009。\u4e3a\u7f8e\u56fd\u5229\u7387\u5206\u6790\u8865\u5145\u5386\u53f2\u53d1\u5e03\u7248\u672c。","Optional. Provides historical vintages for US interest rates."); },
    get tavily() { return ui("\u53ef\u9009。\u6269\u5c55\u65b0\u95fb\u68c0\u7d22\u4f1a\u6d88\u8017\u8d26\u6237\u989d\u5ea6，\u53ef\u5728\u8bc1\u636e\u63a5\u53e3\u9875\u505c\u7528。","Optional. Expanded news searches use account credits. Disable in Evidence sources."); }
  };
  const logos = {
    deepseek:"deepseek.ico",gateway_claude:"claude.png",gateway_gpt:"openai.svg",openai:"openai.svg",
    kimi:"kimi.png",doubao:"doubao.png",dashscope:"dashscope.png",zhipu:"zhipu.png"
  };
  const marks = {akshare:"AK",tushare:"Tu",ifind:"iF",openmeteo:"OM",fred:"F",tavily:"T"};
  const shortSources = {get global() { return ui("\u5168\u7403\u5e02\u573a","Global"); },get none() { return ui("\u4e0d\u8c03\u7528","Off"); },get demo() { return ui("\u79bb\u7ebf\u6f14\u793a","Offline"); },openmeteo:"ERA5"};
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const check = icon("M5 12l4 4 10-10");
  const providerIcon = id => logos[id]
    ? `<img src="./assets/providers/${logos[id]}" width="32" height="32" alt="" />`
    : id==="custom" ? icon("M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16") : escapeHtml(marks[id]);
  const pending = () => ui("\u5f85\u4fdd\u5b58","Unsaved");
  const availability = ready => ready ? ui("\u5df2\u914d\u7f6e","Configured") : ui("\u672a\u914d\u7f6e","Not set");
  const saved = {};
  const selected = {};
  const defaults = {};
  let kind = "generation";
  let serial = 0;
  let loaded = false;
  nav.innerHTML = Object.entries(groups).map(([key,g]) => `
    <a href="#/${g.path}" data-category="${key}">
      <span class="ac-icon">${icon(g.icon)}</span>
      <span class="ac-overview"><span>${g.title}</span><strong>—</strong><b></b></span>
      <span class="ac-badge"></span>
    </a>`).join("");

  function modelId(panel) {
    const field=panel.querySelector('[data-provider-field="model"]');
    return (field?.value || panel.querySelector("[data-manual-model]")?.value || "").trim();
  }
  function modelOption(model,current) {
    return `<option value="${escapeHtml(model)}" ${model===current?"selected":""}>${escapeHtml(modelDisplayName(model))}</option>`;
  }
  function directModel(id,preset,profile) {
    const current=profile.model || preset.model;
    const models=id==="deepseek"?["deepseek-flash","deepseek-v4-pro"]:[preset.model];
    if(id==="custom") {
      return `<label><span>${ui("\u6a21\u578b ID","Model ID")}</span><input data-provider-field="model" type="text" spellcheck="false" maxlength="160" value="${escapeHtml(current)}" /></label>`;
    }
    const manual=!models.includes(current);
    return `<label><span>${ui("\u6a21\u578b\u540d\u79f0","Model name")}</span>
      <select data-provider-field="model">
        ${models.map(model=>modelOption(model,current)).join("")}
        <option value="" ${manual?"selected":""}>${ui("\u624b\u52a8\u586b\u5199\u6a21\u578b ID","Enter a model ID")}</option>
      </select></label>
      <label ${manual?"":"hidden"}><span>${ui("\u6a21\u578b ID","Model ID")}</span>
        <input type="text" data-manual-model ${manual?"":"disabled"} spellcheck="false" maxlength="160" value="${manual?escapeHtml(current):""}" />
      </label>`;
  }
  function gatewayFields(profile) {
    const labels={"messages":"Claude Messages","responses":"OpenAI Responses","chat/completions":"Chat Completions"};
    const options=Object.entries(profile.model_groups).map(([path,models])=>
      `<optgroup label="${escapeHtml(labels[path] || path)}">${models.map(model=>modelOption(model,profile.model)).join("")}</optgroup>`).join("");
    return `<label><span>${ui("\u6a21\u578b\u540d\u79f0","Model name")}</span><select data-provider-field="model">${options}</select></label>
      <div class="ac-route" aria-live="polite"><strong></strong></div>
      ${profile.gateway_ready ? "" : `<p role="status">${ui("\u8bf7\u5148\u5728\u540e\u7aef\u914d\u7f6e REPORT_GATEWAY_BASE_URL \u5e76\u91cd\u542f\u670d\u52a1。","Set REPORT_GATEWAY_BASE_URL on the server and restart it before using this profile.")}</p>`}`;
  }

  function modelFields(key,id,preset,profile) {
    const hasKey = Boolean(profile.configured || profile.masked);
    const mask = profile.masked || "••••";
    const hint = hasKey ? ui(`\u5df2\u4fdd\u5b58 ${mask}，\u7559\u7a7a\u4fdd\u7559\u539f\u5bc6\u94a5`,`Saved ${mask} · leave blank to keep`) : ui("\u8f93\u5165 API Key","Enter API key");
    return `<section data-provider-kind="${key}" data-provider-id="${id}" hidden>
      <label><span>API Key</span><input data-provider-field="api_key" type="password" autocomplete="new-password" placeholder="${escapeHtml(hint)}" /></label>
      ${profile.model_groups ? gatewayFields(profile) : `
      ${directModel(id,preset,profile)}
      <label><span>${ui("\u63a5\u53e3\u5730\u5740","Base URL")}${IS_ENGLISH?"":" <small>Base URL</small>"}</span><input data-provider-field="base_url" type="url" spellcheck="false" maxlength="500" value="${escapeHtml(profile.base_url||preset.baseUrl)}" /></label>
      `}
      <label class="ac-clear" ${hasKey?"":"hidden"}><input data-provider-field="clear_api_key" type="checkbox" /><span>${ui("\u6e05\u9664\u5df2\u4fdd\u5b58\u7684 API Key","Clear saved API key")}</span></label>
    </section>`;
  }

  function populate(generation,embedding,data) {
    for (const [key,settings] of Object.entries({generation,embedding})) {
      const group=groups[key];
      const defs=Object.entries(group.presets).filter(([id])=>!id.startsWith("gateway_") || settings.providers?.[id]?.model_groups);
      const active=Object.hasOwn(group.presets,settings.active_provider)?settings.active_provider:defs[0][0];
      saved[key]=defaults[key]=active;
      group.container.innerHTML=defs.map(([id,preset])=>modelFields(key,id,preset,
        settings.providers?.[id] || (active===id ? settings : {}))).join("");
      group.items=defs.map(([id,preset],i)=>({
        id, get name() { return preset.label; }, panel:group.container.children[i],
        ready:Boolean(settings.providers?.[id]?.configured ?? (active===id && settings.configured))
      }));
    }
    saved.evidence=els.evidenceActiveSource.value;
    const sourceRows=evidenceSources.describe(data);
    groups.evidence.items=[...sourceRows,
      ...[["fred","FRED / ALFRED"],["tavily","Tavily News"]].map(([id,name])=>({
        id,name,ready:Boolean(data[id]?.configured),detail:ui("\u53ef\u9009\u6269\u5c55","Optional extension")
      }))
    ].map(item=>{
      const panel=market.querySelector(`[data-source-id="${item.id}"]`);
      const clear=panel.querySelector(".ac-clear");
      const info=data[item.id] || {};
      if (clear) clear.hidden=!(info.configured || info.username_masked || info.password_masked);
      return {...item,panel};
    });
    for (const el of market.querySelectorAll("input")) {
      el.disabled=false;
      if(el.type==="checkbox") el.defaultChecked=el.checked;
    }
    for (const [key,g] of Object.entries(groups)) {
      if (!g.items.some(i=>i.id===selected[key])) {
        selected[key]=g.items.find(i=>i.id===saved[key])?.id || g.items[0].id;
      }
    }
    loaded=true;
    workspace.hidden=false;
    buildList();
  }

  function active(key) {
    return key==="evidence" ? els.evidenceActiveSource.value : defaults[key];
  }
  function changed(item) {
    const model=item.panel.querySelector('select[data-provider-field="model"]');
    if (model && !model.selectedOptions[0].defaultSelected) return true;
    return [...item.panel.querySelectorAll("input")].some(el=>el.type==="checkbox"
      ? el.checked!==el.defaultChecked : !el.disabled && el.value!==el.defaultValue);
  }
  function stateOf(item) {
    if (item.panel.querySelector(".ac-clear input:checked")) return ui("\u5f85\u6e05\u9664","Will clear");
    if (changed(item)) return pending();
    return item.status || availability(item.ready);
  }
  function dirty(key) {
    return active(key)!==saved[key] || groups[key].items.some(changed);
  }
  function badge(el,text,ready,edited) {
    el.textContent=text;
    el.dataset.state=edited?"pending":ready?"ready":"idle";
  }
  function buildList() {
    const {items}=groups[kind];
    const marketMode=kind==="evidence";
    byId("apiListTitle").textContent=marketMode?ui("\u6570\u636e\u670d\u52a1","Data services"):ui("\u6a21\u578b\u670d\u52a1\u5546","Model providers");
    const count=items.filter(i=>i.ready).length;
    byId("apiListCount").textContent=ui(`\u5df2\u914d\u7f6e ${count} / ${items.length}`,`${count} / ${items.length} configured`);
    list.innerHTML=items.map(({id,name})=>`
      <button type="button" data-edit="${id}">
        <span class="ac-mark" aria-hidden="true">${providerIcon(id)}</span>
        <span class="ac-info"><b>${escapeHtml(name)}</b><small></small></span>
        <span class="ac-row-state"></span>
      </button>`).join("");
    picker.replaceChildren(...items.map(i=>new Option(i.name,i.id)));
    pick(selected[kind]);
  }
  function pick(id) {
    const item=groups[kind].items.find(i=>i.id===id);
    if(!item) return;
    selected[kind]=id;
    picker.value=id;
    for(const [key,g] of Object.entries(groups)) {
      g.container.hidden=key!==kind;
      g.items.forEach(i=>{i.panel.hidden=i!==item;});
    }
    byId("apiDefaultSource").hidden=kind!=="evidence";
    byId("apiProviderName").textContent=item.name;
    const logo=byId("apiProviderLogo");
    logo.hidden=!logos[id];
    logo.innerHTML=logos[id]?providerIcon(id):"";
    byId("apiProviderHint").textContent=item.panel.querySelector(".ac-route") ? hints.gateway : hints[id]||hints[kind];
    const guide=byId("apiSourceGuide");
    guide.hidden=kind!=="evidence" || !item.guide;
    if(!guide.hidden) {
      guide.querySelector("a").href="#/evidence/"+id;
      guide.querySelector("span").textContent=item.guide.ranges.map(([name])=>name).join("  ·  ");
    }
    use.hidden=kind==="evidence";
    update();
  }
  function show(section,id) {
    kind=section;
    if (id) {
      if(!loaded || groups[kind].items.some(i=>i.id===id)) selected[kind]=id;
    }
    policy.open=false;
    for(const link of nav.children) {
      if(link.dataset.category===kind) link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    }
    if(loaded) buildList();
  }
  function update() {
    for (const link of nav.children) {
      const key=link.dataset.category, group=groups[key];
      const main=group.items.find(i=>i.id===active(key));
      const label=link.querySelector("strong");
      const model=main && key!=="evidence" ? modelId(main.panel) : "";
      label.textContent=key==="evidence"?evidenceSources.sourceName(active(key)):modelDisplayName(model)||main?.name||"—";
      label.title=label.textContent;
      link.querySelector(".ac-overview b").textContent=(key==="evidence"&&shortSources[active(key)])||label.textContent;
      const n=group.items.filter(i=>i.ready).length;
      const text=key==="evidence"?ui(`\u5df2\u914d\u7f6e ${n} \u9879`,`${n} set up`):availability(main?.ready);
      const edited=dirty(key);
      badge(link.querySelector(".ac-badge"),edited?pending():text,main?.ready??n>0,edited);
    }
    groups[kind].items.forEach((item,index)=>{
      const row=list.children[index], current=item.id===selected[kind], isDefault=item.id===active(kind);
      const modified=changed(item);
      const state=stateOf(item);
      const model=kind==="evidence"?"":modelId(item.panel);
      const info=item.detail || modelDisplayName(model) || "—";
      const flag=row.querySelector(".ac-row-state");
      const text=isDefault && !modified?ui("\u9ed8\u8ba4","Default"):state;
      badge(flag,text,item.ready,modified);
      flag.classList.toggle("ac-default",isDefault&&!modified);
      row.setAttribute("aria-pressed",String(current));
      row.querySelector("small").textContent=info;
      row.title=[item.name,info,model && model!==info?model:"",state].filter(Boolean).join(" · ");
      picker.options[index].textContent=item.name+" · "+text;
      if(current){
        const choice=item.panel.querySelector('select[data-provider-field="model"]');
        if(choice) choice.title=choice.value;
        const route=item.panel.querySelector(".ac-route");
        if(route) route.querySelector("strong").textContent=choice.selectedOptions[0].parentElement.label;
        badge(byId("apiProviderState"),state,item.ready,modified);
        use.disabled=isDefault;
        use.innerHTML=isDefault ? check+(saved[kind]===item.id?ui("\u9ed8\u8ba4\u6a21\u578b","Default model"):ui("\u4fdd\u5b58\u540e\u9ed8\u8ba4","Default after save"))
          : ui("\u8bbe\u4e3a\u9ed8\u8ba4","Set as default");
      }
    });
  }

  function status() {
    const msg=els.apiSettingsMessage;
    const edits=Object.keys(groups).filter(dirty);
    const remove=form.querySelectorAll(".ac-clear input:checked").length;
    const missing=edits.filter(k=>k!=="evidence" && saved[k]!==active(k)).map(k=>groups[k].items.find(i=>i.id===active(k)))
      .find(item=>!item.ready && !item.panel.querySelector('[data-provider-field="api_key"]').value.trim());
    msg.className="api-settings-message"+(edits.length?" changed":"");
    msg.textContent=remove ? ui(`\u4fdd\u5b58\u540e\u5c06\u6e05\u9664 ${remove} \u7ec4\u51ed\u636e，\u8bf7\u786e\u8ba4。`,`Saving will remove credentials for ${remove} service(s).`)
      : missing ? ui(`${missing.name} \u5c1a\u672a\u586b\u5199\u5bc6\u94a5，\u4fdd\u5b58\u540e\u65e0\u6cd5\u8c03\u7528\u8be5\u6a21\u578b。`,`${missing.name} needs a key before it can be used.`)
      : edits.length ? ui(`\u6709 ${edits.length} \u7c7b\u914d\u7f6e\u5f85\u4fdd\u5b58，\u4fdd\u5b58\u540e\u4e00\u8d77\u751f\u6548。`,`Unsaved categories: ${edits.length}. Save to apply all changes.`)
      : els.apiAdminSection.hidden?ui("\u5bc6\u94a5\u7559\u7a7a\u65f6\u4fdd\u7559\u539f\u503c。","Leave secret fields blank to keep saved values.")
      : ui("\u4fdd\u5b58\u65f6\u9700\u8981\u7ba1\u7406\u4ee4\u724c。","Enter an admin token to save.");
  }
  function validate() {
    for(const input of form.querySelectorAll("[data-manual-model]:enabled")){
      if(input.value.trim()) continue;
      const {providerKind,providerId}=input.closest("[data-provider-id]").dataset;
      if(providerKind!==kind) servicePages.navigate(groups[providerKind].path);
      pick(providerId);
      input.setCustomValidity(ui("\u8bf7\u586b\u5199\u6a21\u578b ID \u6216\u9009\u62e9\u5df2\u6709\u578b\u53f7。","Enter a model ID or choose an existing model."));
      input.focus();
      input.reportValidity();
      return false;
    }
    for(const input of form.querySelectorAll('input[type="url"]')) {
      const value=input.value.trim();
      const valid=!value || (input.validity.valid && /^https?:\/\//i.test(value));
      if(valid) continue;
      const {providerKind,providerId}=input.closest("[data-provider-id]").dataset;
      if(providerKind!==kind) servicePages.navigate(groups[providerKind].path);
      pick(providerId);
      input.setCustomValidity(ui("\u8bf7\u586b\u5199\u4ee5 https:// \u6216 http:// \u5f00\u5934\u7684\u5b8c\u6574\u63a5\u53e3\u5730\u5740。","Use a full URL starting with https:// or http://."));
      input.focus();
      input.reportValidity();
      return false;
    }
    if(!els.apiAdminSection.hidden && !els.apiAdminToken.value.trim()) {
      els.apiAdminToken.setCustomValidity(ui("\u8bf7\u8f93\u5165\u7ba1\u7406\u4ee4\u724c。","Enter the admin token."));
      els.apiAdminToken.reportValidity();
      return false;
    }
    return true;
  }
  function lock(value) {
    workspace.inert=value;
    els.apiAdminSection.inert=value;
    els.cancelApiSettings.disabled=value;
    els.saveApiSettings.disabled=value;
  }
  function discard() {
    serial++;
    loaded=false;
    workspace.hidden=true;
    els.apiAdminSection.hidden=true;
    lock(false);
    policy.open=false;
    for(const [key,g] of Object.entries(groups)) {
      delete selected[key];
      g.items=[];
      if(g.presets)g.container.replaceChildren();
    }
    nav.querySelectorAll("strong,.ac-badge").forEach(el=>{el.textContent="";el.removeAttribute("title");});
    els.apiAdminToken.setCustomValidity("");
  }
  list.addEventListener("click",e=>{
    const row=e.target.closest("button[data-edit]");
    if(row) pick(row.dataset.edit);
  });
  picker.addEventListener("change",()=>pick(picker.value));
  use.addEventListener("click",()=>{
    defaults[kind]=selected[kind];
    update();status();
  });
  form.addEventListener("input",event=>{
    if(!loaded)return;
    const field=event.target;
    field.setCustomValidity("");
    if(field===els.apiAdminToken)return;
    if(field.matches('select[data-provider-field="model"]')){
      const manual=field.closest("section").querySelector("[data-manual-model]");
      if(manual){
        manual.disabled=manual.parentElement.hidden=Boolean(field.value);
        manual.setCustomValidity("");
      }
    }
    if(field===els.evidenceActiveSource && groups.evidence.items.some(i=>i.id===field.value)) pick(field.value);
    if(field.closest(".ac-clear")) {
      const section=field.closest("section");
      for(const el of section.querySelectorAll('input[type=password],#ifindUsernameInput')) el.disabled=field.checked;
    }
    update();status();
  });
  function localize() {
    if (!loaded) return;
    for (const item of groups.evidence.items) {
      if (item.guide) evidenceSources.localizeProvider(item);
      else item.detail=ui("\u53ef\u9009\u6269\u5c55","Optional extension");
    }
    // Rebuild the provider picker only. Credential fields remain mounted.
    buildList();
    if (els.apiSettingsMessage.classList.contains("changed")) status();
  }
  document.addEventListener("click",event=>{if(policy.open&&!policy.contains(event.target)&&!event.target.closest("[data-language-toggle]"))policy.open=false;});
  policy.addEventListener("keydown",event=>{if(event.key==="Escape") policy.open=false;});
  return {show,populate,active,modelId,validate,status,discard,localize,current:id=>id===serial,
    startLoad:()=>++serial,startSave:()=>{lock(true);return ++serial;},finishSave:()=>lock(false)};
}
