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
    generation: { get title() { return ui("正文生成","Report generation"); }, path:"api", container:els.generationProviderProfiles, presets:GENERATION_PROVIDER_PRESETS,
      icon:"M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8 M17 3a2.8 2.8 0 0 1 4 4L12 16l-5 1 1-5z" },
    embedding: { get title() { return ui("语义匹配","Embeddings"); }, path:"api/embedding",container:els.embeddingProviderProfiles,presets:EMBEDDING_PROVIDER_PRESETS,
      icon:"M3 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0M8.6 10.5l6.8-4M8.6 13.5l6.8 4M18 8v8" },
    evidence: {get title() { return ui("证据接口","Evidence sources"); }, path:"api/evidence",container:market,
      icon:"M4 6a8 3.5 0 1 0 16 0A8 3.5 0 1 0 4 6M4 6v12a8 3.5 0 0 0 16 0V6M4 12a8 3.5 0 0 0 16 0" }
  };
  const hints = {
    get generation() { return ui("用于撰写和修订报告正文。","Writes and revises report sections."); },
    get gateway() { return ui("生成或修订报告时，系统会将写作要求和相关证据发送至第三方 API。","Drafting or revising a report sends writing instructions and relevant evidence to a third-party API."); },
    get embedding() { return ui("开启工作台的语义 Embedding 后，用此模型匹配查询与写作状态。","Matches queries to writing states when remote embeddings are enabled in the studio."); },
    get custom() { return ui("请填写兼容 OpenAI 协议的服务地址和模型名称。","Use an OpenAI-compatible base URL and model name."); },
    get akshare() { return ui("提供国内市场行情和部分宏观数据。","Provides Chinese market prices and selected macroeconomic indicators."); },
    get tushare() { return ui("用个人 Token 查询金融数据，可用范围由账户权限决定。","Access financial data with your own token. Coverage depends on your account."); },
    get ifind() { return ui("使用已授权的金融终端账号登录。更换账号时请同时填写新密码。","Use a licensed terminal account. Enter a new password when changing accounts."); },
    get openmeteo() { return ui("免密钥。查询皖北五市的历史气温、降水和降雪。","No key required. Historical temperature, rainfall and snowfall in northern Anhui."); },
    get fred() { return ui("可选。为美国利率分析补充历史发布版本。","Optional. Provides historical vintages for US interest rates."); },
    get tavily() { return ui("可选。扩展新闻检索会消耗账户额度，可在证据接口页停用。","Optional. Expanded news searches use account credits. Disable in Evidence sources."); }
  };
  const logos = {
    deepseek:"deepseek.ico",gateway_claude:"claude.png",gateway_gpt:"openai.svg",openai:"openai.svg",
    kimi:"kimi.png",doubao:"doubao.png",dashscope:"dashscope.png",zhipu:"zhipu.png"
  };
  const marks = {akshare:"AK",tushare:"Tu",ifind:"iF",openmeteo:"OM",fred:"F",tavily:"T"};
  const shortSources = {get global() { return ui("全球市场","Global"); },get none() { return ui("不调用","Off"); },get demo() { return ui("离线演示","Offline"); },openmeteo:"ERA5"};
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const check = icon("M5 12l4 4 10-10");
  const providerIcon = id => logos[id]
    ? `<img src="./assets/providers/${logos[id]}" width="32" height="32" alt="" />`
    : id==="custom" ? icon("M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16") : escapeHtml(marks[id]);
  const pending = () => ui("待保存","Unsaved");
  const availability = ready => ready ? ui("已配置","Configured") : ui("未配置","Not set");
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
      return `<label><span>${ui("模型 ID","Model ID")}</span><input data-provider-field="model" type="text" spellcheck="false" maxlength="160" value="${escapeHtml(current)}" /></label>`;
    }
    const manual=!models.includes(current);
    return `<label><span>${ui("模型名称","Model name")}</span>
      <select data-provider-field="model">
        ${models.map(model=>modelOption(model,current)).join("")}
        <option value="" ${manual?"selected":""}>${ui("手动填写模型 ID","Enter a model ID")}</option>
      </select></label>
      <label ${manual?"":"hidden"}><span>${ui("模型 ID","Model ID")}</span>
        <input type="text" data-manual-model ${manual?"":"disabled"} spellcheck="false" maxlength="160" value="${manual?escapeHtml(current):""}" />
      </label>`;
  }
  function gatewayFields(profile) {
    const labels={"messages":"Claude Messages","responses":"OpenAI Responses","chat/completions":"Chat Completions"};
    const options=Object.entries(profile.model_groups).map(([path,models])=>
      `<optgroup label="${escapeHtml(labels[path] || path)}">${models.map(model=>modelOption(model,profile.model)).join("")}</optgroup>`).join("");
    return `<label><span>${ui("模型名称","Model name")}</span><select data-provider-field="model">${options}</select></label>
      <div class="ac-route" aria-live="polite"><strong></strong></div>
      ${profile.gateway_ready ? "" : `<p role="status">${ui("请先在后端配置 REPORT_GATEWAY_BASE_URL 并重启服务。","Set REPORT_GATEWAY_BASE_URL on the server and restart it before using this profile.")}</p>`}`;
  }

  function modelFields(key,id,preset,profile) {
    const hasKey = Boolean(profile.configured || profile.masked);
    const mask = profile.masked || "••••";
    const hint = hasKey ? ui(`已保存 ${mask}，留空保留原密钥`,`Saved ${mask} · leave blank to keep`) : ui("输入 API Key","Enter API key");
    return `<section data-provider-kind="${key}" data-provider-id="${id}" hidden>
      <label><span>API Key</span><input data-provider-field="api_key" type="password" autocomplete="new-password" placeholder="${escapeHtml(hint)}" /></label>
      ${profile.model_groups ? gatewayFields(profile) : `
      ${directModel(id,preset,profile)}
      <label><span>${ui("接口地址","Base URL")}${IS_ENGLISH?"":" <small>Base URL</small>"}</span><input data-provider-field="base_url" type="url" spellcheck="false" maxlength="500" value="${escapeHtml(profile.base_url||preset.baseUrl)}" /></label>
      `}
      <label class="ac-clear" ${hasKey?"":"hidden"}><input data-provider-field="clear_api_key" type="checkbox" /><span>${ui("清除已保存的 API Key","Clear saved API key")}</span></label>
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
        id,name,ready:Boolean(data[id]?.configured),detail:ui("可选扩展","Optional extension")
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
    if (item.panel.querySelector(".ac-clear input:checked")) return ui("待清除","Will clear");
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
    byId("apiListTitle").textContent=marketMode?ui("数据服务","Data services"):ui("模型服务商","Model providers");
    const count=items.filter(i=>i.ready).length;
    byId("apiListCount").textContent=ui(`已配置 ${count} / ${items.length}`,`${count} / ${items.length} configured`);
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
      const text=key==="evidence"?ui(`已配置 ${n} 项`,`${n} set up`):availability(main?.ready);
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
      const text=isDefault && !modified?ui("默认","Default"):state;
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
        use.innerHTML=isDefault ? check+(saved[kind]===item.id?ui("默认模型","Default model"):ui("保存后默认","Default after save"))
          : ui("设为默认","Set as default");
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
    msg.textContent=remove ? ui(`保存后将清除 ${remove} 组凭据，请确认。`,`Saving will remove credentials for ${remove} service(s).`)
      : missing ? ui(`${missing.name} 尚未填写密钥，保存后无法调用该模型。`,`${missing.name} needs a key before it can be used.`)
      : edits.length ? ui(`有 ${edits.length} 类配置待保存，保存后一起生效。`,`Unsaved categories: ${edits.length}. Save to apply all changes.`)
      : els.apiAdminSection.hidden?ui("密钥留空时保留原值。","Leave secret fields blank to keep saved values.")
      : ui("保存时需要管理令牌。","Enter an admin token to save.");
  }
  function validate() {
    for(const input of form.querySelectorAll("[data-manual-model]:enabled")){
      if(input.value.trim()) continue;
      const {providerKind,providerId}=input.closest("[data-provider-id]").dataset;
      if(providerKind!==kind) servicePages.navigate(groups[providerKind].path);
      pick(providerId);
      input.setCustomValidity(ui("请填写模型 ID 或选择已有型号。","Enter a model ID or choose an existing model."));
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
      input.setCustomValidity(ui("请填写以 https:// 或 http:// 开头的完整接口地址。","Use a full URL starting with https:// or http://."));
      input.focus();
      input.reportValidity();
      return false;
    }
    if(!els.apiAdminSection.hidden && !els.apiAdminToken.value.trim()) {
      els.apiAdminToken.setCustomValidity(ui("请输入管理令牌。","Enter the admin token."));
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
      else item.detail=ui("可选扩展","Optional extension");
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
