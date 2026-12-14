// Shares the runtime selector and the existing report request format in app.js.
function createEvidenceSources() {
  const byId = (id) => document.getElementById(id);
  const field = (suffix) => byId(`externalEvidence${suffix}`);
  const page = els.externalEvidence;
  const detail = byId("providerDetail");
  let providers = [];
  let message = "";
  const overview = byId("evidenceOverview");
  const editor = byId("evidenceEditor");
  const picker = byId("taskEvidenceSource");
  const list = byId("savedEvidenceList");
  const storageKey = "autologic-evidence-sources-v1";
  const providerNames = { akshare: "AkShare", tushare: "Tushare", ifind: "iFinD", openmeteo: "Open-Meteo ERA5" };
  const fields = {
    name: "Name", url: "Url", records_path: "Path", date_field: "Date", price_field: "Price",
    fields: "Fields", instrument: "Instrument", auth: "Auth", key_param: "KeyParam"
  };
  let saved = [];
  let active = null;
  let editing = null;
  let loadId = 0;

  const buildGuides = () => ({
    akshare: {
      icon: "M3 19h18M5 15l5-6 4 3 6-8M15 4h5v5",
      intro: ui("查看国内期货连续合约、ETF 日行情及宏观指标。", "Domestic futures, ETF daily prices and macro indicators."),
      access: ui("公开数据 · 免密钥", "Public · No key"),
      ranges: [
        [ui("期货日线", "Futures"), ui("沪金 AU0、沪银 AG0、沪铜 CU0 和沪铝 AL0，另含棉花、玉米、豆粕和白糖。", "AU0, AG0, CU0, AL0, cotton, corn, soybean meal and sugar."), "futures_zh_daily_sina"],
        ["ETF", "510300 · 159915 · 512100", "fund_etf_hist_em"],
        [ui("中国宏观指标", "China macro"), "CPI · PPI · PMI · GDP", "macro_china_cpi / macro_china_ppi / macro_china_pmi / macro_china_gdp"]
      ],
      limit: ui("黄金价格取沪金连续合约，单位为人民币元/克。需要国际现货金价时，请补充相应市场的价格序列。", "Gold uses the Shanghai continuous futures series in CNY/g. Add a separate feed for international spot prices."),
      setup: ui("后端需安装 AkShare 并开启该数据源。公开数据可能因上游调整或交易日缺失而不完整。", "Install AkShare on the backend and enable it. Provider changes and non-trading days can leave gaps."),
      example: ui("回顾 2024 年 3 月沪金连续合约的价格变化，比较月初与月末的收盘价。", "Compare Shanghai gold continuous futures closes at the start and end of March 2024.")
    },
    tushare: {
      icon: "M4 19V11h3v8zM11 19V5h3v14zM18 19v-6h3v6zM3 21h19",
      intro: ui("按交易日核对期货与 ETF 行情，也可查询国内宏观数据。", "Check futures and ETF sessions, or access China macro series."),
      access: ui("Token 认证", "Token required"),
      ranges: [
        [ui("期货日线", "Futures"), ui("沪金主力 AU.SHF，及金属、棉花和农产品合约。", "Shanghai gold AU.SHF, metals, cotton and agricultural contracts."), "fut_daily"],
        ["ETF", "510300.SH · 159915.SZ · 512100.SH", "fund_daily"],
        [ui("中国宏观指标", "China macro"), "CPI · PPI · PMI · GDP", "cn_cpi / cn_ppi / cn_pmi / cn_gdp"]
      ],
      limit: ui("沪金主力和连续合约的价格口径可能不同。比较两个来源前，请先核对合约代码和交易日。", "A main contract can differ from a continuous contract. Check the instrument codes and trading dates before comparing sources."),
      setup: ui("后端需安装 Tushare 并保存 Token。可查的指标、调用次数和历史区间取决于账号权限。", "Install Tushare and save a token. Available indicators, limits and date coverage depend on your account."),
      example: ui("比较 2024 年 3 月 510300 和 159915 两只 ETF 的日收盘价与成交量。", "Compare the daily closes and volume of ETFs 510300 and 159915 in March 2024.")
    },
    ifind: {
      icon: "M3 9h18L12 3 3 9zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18",
      intro: ui("按报告段落所需的标的和指标，调取授权范围内的历史行情。", "Retrieve licensed historical quotes for the instruments needed by each section."),
      access: ui("iFinDPy · 账号登录", "iFinDPy · Sign-in"),
      ranges: [
        [ui("标的识别", "Instrument lookup"), ui("根据段落所需材料，在本地词典中查找行情代码。", "Match the material requested by each section to instrument codes in the local dictionary."), "domain_dictionary.csv"],
        [ui("期货指标", "Futures indicators"), ui("包括结算价、涨跌幅、成交量和持仓量。", "Settlement, percentage change, volume and open interest."), "THS_HQ"],
        [ui("股票行情", "Stock quotes"), ui("按匹配的代码检索开盘价、最高价、最低价和收盘价等指标。", "Open, high, low and closing prices for matched instruments."), "THS_HQ"]
      ],
      setup: ui("后端需具备 iFinDPy 环境。在内置配置中填写账号和密码，勾选启用并保存。", "Set up iFinDPy on the backend, enter your credentials, enable iFinD and save."),
      limit: ui("需要手动选用。账号已保存不代表已经登录成功，词典匹配结果和账号授权都会影响可用数据。", "Select it manually. Saved credentials do not verify sign-in, permissions or instrument matches."),
      example: ui("复盘 2024 年 3 月沪铜期货的结算价、成交量和持仓量变化。", "Review Shanghai copper futures settlement, volume and open interest in March 2024.")
    },
    openmeteo: {
      icon: "M8 10a5 5 0 0 1 9.5-2M13 2V.8M5 6 3.5 4.5M20 5l1-1M6 20h12a4 4 0 1 0-1.2-7.8A6 6 0 0 0 5.4 13 3.5 3.5 0 0 0 6 20z",
      intro: ui("按月汇总皖北五市的历史气温、降水和降雪。", "Monthly temperature, rain and snowfall for five cities in northern Anhui."),
      access: ui("历史气象 · 免密钥", "Weather archive · No key"),
      ranges: [
        [ui("地区", "Places"), ui("亳州、阜阳、淮北、宿州和蚌埠。输入“皖北”可查询五个城市。", "Bozhou, Fuyang, Huaibei, Suzhou and Bengbu. Use “northern Anhui” for all five."), "ERA5"],
        [ui("气温", "Temperature"), ui("逐日均温、最低和最高气温，按月统计，单位为 ℃。", "Daily mean, minimum and maximum temperatures, summarized by month in °C."), "temperature_2m_mean / temperature_2m_min / temperature_2m_max"],
        [ui("降水和降雪", "Precipitation and snow"), ui("月累计降水量（毫米）和降雪量（厘米），并记录降水量最大的一天。", "Monthly precipitation (mm), snowfall (cm) and wettest day."), "precipitation_sum / snowfall_sum"]
      ],
      limit: ui("历史数据有更新延迟，请将结束日期设在至少 5 天前。一次最多查 367 天，未填开始日期时查截至结束日的 30 天。", "End at least 5 days ago. The maximum range is 367 days. Omit the start date to retrieve 30 days."),
      setup: ui("在数据源中单独选择此项。数据来自城市附近的 ERA5 网格再分析，不能用作气象站实测或未来预报。", "Select this source explicitly. ERA5 provides gridded historical reanalysis near each city, not station measurements or forecasts."),
      example: ui("汇总 2023 年 11 月至 2024 年 3 月皖北五市的月均温、累计降水和降雪量。", "Summarize monthly temperature, precipitation and snowfall in northern Anhui from November 2023 to March 2024.")
    }
  });
  let guides = buildGuides();

  function icon(id) {
    return `<span class="source-icon ${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${guides[id].icon}"/></svg></span>`;
  }

  function showExample(mode) {
    if (editor.hidden || editor.dataset.example === mode) return;
    editor.dataset.example = mode;
    const [sample, tip] = {
      reference: ['{"results":[{"title":"…","text":"…"}]}', ui("记录路径填 results，保留字段填 title, text。没有日期的资料可留空日期字段。", "Set the path to results and fields to title, text. Leave the date blank for undated documents.")],
      observed: ['{"daily":{"time":["2024-03-01"],"temp":[7.2]}}', ui("记录路径填 daily，日期字段填 time，保留字段填 temp。数据对象可写“亳州气温（℃）”。", "Use daily for the path, time for the date and temp for fields. Add a subject such as Bozhou temperature (°C).")],
      forecast: ['{"days":[{"valid_date":"2025-03-01","high":12}]}', ui("记录路径填 days，日期字段填 valid_date，保留字段填 high。用预报生效日期筛选。", "Use days for the path, valid_date for the forecast date and high for fields.")],
      gold_price: ['{"prices":[{"date":"2024-03-01","close":2050}]}', ui("记录路径填 prices，日期字段填 date，价格字段填 close。请注明市场和单位，如 XAU/USD 现货（美元/盎司）。", "Set the path to prices, date to date and price to close. Include the market and unit, e.g. XAU/USD spot (USD/oz).")]
    }[mode];
    byId("evidenceExample").innerHTML = `<h2>${ui("字段填写示例", "Field mapping example")}</h2><p>${ui("假设接口返回以下示例数据", "Example response")}</p><pre>${escapeHtml(JSON.stringify(JSON.parse(sample), null, 2))}</pre><p>${tip}</p>`;
    byId("evidenceLimits").innerHTML = `<h2>${ui("接入要求", "Requirements")}</h2><ul>
      <li>${ui("仅支持后端允许的公网 HTTPS 域名。", "Use a public HTTPS host allowed by the server.")}</li>
      <li>${ui("单次响应不超过 1 MB。最多选择 15 个字段，保留符合条件的全部记录。", "Up to 1 MB per response and 15 fields. All matching records are retained.")}</li>
      <li>${ui("CSV 须带表头，记录路径留空。日期请使用 YYYY-MM-DD。", "Use CSV headers, leave the path blank for CSV, and use YYYY-MM-DD dates.")}</li></ul>`;
  }

  function describe(evidence) {
    const { akshare: ak, tushare: ts, ifind: i, openmeteo: weather } = evidence;
    const off = "disabled", missing = "missing";
    return [
      ["akshare", ["公开市场行情 · 免密钥", "Public market data · No key"],
        !ak?.enabled ? off : !ak.installed ? missing : ""],
      ["tushare", ["金融数据 · Token", "Financial data · Token"],
        !ts?.configured ? "token" : !ts.installed ? missing : ""],
      ["ifind", ["金融终端 · 账号登录", "Financial terminal · Sign-in"],
        !i?.configured ? "account" : !i.enabled ? "inactive" : ""],
      ["openmeteo", ["历史天气 · 免密钥", "Historical weather · No key"],
        weather?.configured ? "" : off]
    ].map(([id, description, issue]) => localizeProvider({
      id, name: providerNames[id], description, issue, ready: !issue
    }));
  }

  function localizeProvider(item) {
    item.guide = guides[item.id];
    item.detail = ui(...item.description);
    item.status = ({
      disabled: ui("已停用", "Disabled"), missing: ui("缺少依赖", "Package missing"),
      token: ui("未配置 Token", "Token missing"), account: ui("未配置账号", "Sign-in missing"),
      inactive: ui("已配置 · 已停用", "Configured · Disabled")
    })[item.issue] || ui("已配置", "Configured");
    return item;
  }

  function sourceName(id) {
    return providerNames[id] || ({
      auto: ui("自动选择", "Auto"), global: ui("全球市场与新闻","Global markets & news"), none: ui("不调用内置接口", "No built-in source"),
      demo: ui("离线演示", "Offline demo")
    })[id] || "—";
  }

  function updateSummary() {
    const status = active ? ui("已选补充接口", "Supplement on") : ui(`补充 ${saved.length}`, `${saved.length} saved`);
    const summary = byId("evidenceButtonStatus");
    summary.textContent = active || saved.length ? status : "";
    summary.hidden = !summary.textContent;
    byId("apiEvidenceLibrary").textContent = ui(
      `查看补充接口（已保存 ${saved.length}）`, `View supplemental sources (${saved.length} saved)`
    );
    if (!state.analysis && !IS_GITHUB_PAGES) {
      const { value } = els.dataSource;
      const health = state.health?.data_sources;
      const sources = value === "none" && active ? [] : [sourceName(value)];
      if (value === "auto" && health) {
        const names = ["akshare", "tushare"].filter((id) => health[id]?.installed && health[id].configured);
        sources[0] = [...names.map(sourceName),sourceName("global")].join(" + ");
      }
      if (active) sources.push(active.name);
      els.evidenceRuntime.textContent = sources.join(" + ");
      els.evidenceRuntime.title = els.evidenceRuntime.textContent;
    }
    if (!page.hidden && !overview.hidden) showSelection();
    updateEvidenceRetry();
  }

  function showSelection() {
    const selected = els.dataSource.value;
    const descriptions = {
      auto: ui("按问题选用国内行情或全球市场接口。天气和 iFinD 需单独选择。","Routes by topic. Select weather and iFinD separately."),
      global: ui("从已启用的全球接口中按需检索。实际取数以报告的证据绑定为准。","Retrieves relevant enabled feeds. See the report for actual evidence."),
      none: ui("跳过内置接口。可单独选用一个补充接口。", "Skip built-in sources. You may select a supplemental source."),
      demo: ui("使用内置历史演示数据。", "Uses historical demonstration data."),
      openmeteo: ui("仅查询皖北五市，结束日期须为至少 5 天前。", "Five northern Anhui cities only. End at least five days ago."),
      ifind: ui("查询范围取决于 iFinD 账号授权。", "Coverage depends on your iFinD permissions.")
    };
    byId("sourceExplanation").textContent = !providers.length ? ui("暂未读取到内置配置。", "Built-in settings not loaded.") :
      descriptions[selected] || ui(`只查询 ${sourceName(selected)}，不自动切换到其他市场接口。`, `Uses only ${sourceName(selected)} for market data.`);
    byId("selectedSupplement").textContent = active?.name || ui("未选用", "None");
    byId("clearSupplement").hidden = !active;
    const run = byId("lastEvidenceRun");
    const summary = state.analysis?.evidence_summary;
    run.hidden = !summary;
    if (summary) {
      const used = summary.providers?.join(" + ") || ui("未取得数据", "No data retrieved");
      run.innerHTML = `<h2>${ui("当前报告取数结果", "Current report results")}</h2><p>${escapeHtml(used)}</p>
        <p>${ui("已绑定证据的段落", "Sections with evidence")} · ${Number(summary.sections_verified || 0)} / ${Number(summary.sections_total || 0)}</p>
        <button type="button" data-bind-open="all" class="source-link" ${state.busy?"disabled":""}>${ui("查看证据绑定","Explore evidence")} →</button>
        ${(summary.gaps || []).map((gap) => `<p class="source-gap"><b>${escapeHtml(gap.label)}</b> ${escapeHtml(gap.detail)}</p>`).join("")}`;
    }
  }

  function syncSource() {
    updateSummary();
    if (page.hidden || overview.hidden) return;
    if (picker.innerHTML !== els.dataSource.innerHTML) {
      picker.replaceChildren(...Array.from(els.dataSource.childNodes, (node) => node.cloneNode(true)));
    }
    picker.value = els.dataSource.value;
    globalEvidence.sync();
    const selected = picker.value;
    byId("evidenceProviders").querySelectorAll("[data-source]").forEach((button) => {
      const auto = selected === "auto" && ["akshare", "tushare"].includes(button.dataset.source);
      const chosen = auto || button.dataset.source === selected;
      button.closest("article").classList.toggle("chosen", chosen);
      button.setAttribute("aria-pressed", String(chosen));
      button.textContent = auto ? ui("✓ 自动选用", "✓ Auto") : chosen ? ui("✓ 已选用", "✓ Selected") : ui("选用", "Select");
      button.title = auto ? ui("点击仅选用此接口", "Click to use this source alone") : button.textContent;
    });
  }

  function badge(item) {
    return `<span data-source-status class="${item.ready ? "is-ready" : ""}">${item.status}</span>`;
  }

  function renderProviders() {
    const count = providers.filter(item=>item.ready).length;
    byId("providerCount").textContent = ui(`可选 ${count} / ${providers.length}`,`${count} / ${providers.length} available`);
    byId("evidenceProviders").innerHTML = providers.map((item) => {
      const guide = guides[item.id];
      return `<article class="source-card">
        <header>${icon(item.id)}<div><h3>${item.name}</h3><small>${guide.access}</small></div>${badge(item)}</header>
        <p>${guide.intro}</p>
        <footer><a href="#/evidence/${item.id}" class="source-link">${ui("查看详情", "View details")} <span aria-hidden="true">→</span></a>
          ${item.ready ? `<button type="button" data-source="${item.id}"></button>` :
            `<button type="button" data-configure="${item.id}">${ui("查看配置", "Settings")}</button>`}
        </footer>
      </article>`;
    }).join("");
    syncSource();
  }

  function renderDetail(item) {
    const guide = guides[item.id];
    detail.innerHTML = `<div class="sources-main">
      <section class="service-panel">
        <div class="evidence-section-title"><h2>${ui("可查询的数据", "Supported data")}</h2>${badge(item)}</div>
        ${guide.ranges.map(([name, scope, endpoint]) => `<div class="data-range"><h3>${name}</h3><p>${scope}</p><code>${endpoint}</code></div>`).join("")}
      </section>
      <section class="service-panel"><h2>${ui("报告需求示例", "Example report request")}</h2><p>${guide.example}</p></section>
    </div>
    <aside class="sources-aside"><section class="service-panel">
      <h2>${ui("接入方式", "Access")}</h2><p>${guide.access}</p><p>${guide.setup}</p>
      ${item.ready ? `<button class="service-primary" data-source="${item.id}" type="button">${ui("选用并返回列表", "Select and return")}</button>` : ""}
      <button class="service-back" type="button" data-configure="${item.id}">${ui("管理内置配置", "Manage settings")}</button>
    </section><section class="service-panel"><h2>${ui("使用说明", "Usage notes")}</h2><p>${guide.limit}</p></section></aside>`;
  }

  async function refreshProviders(id) {
    const request = ++loadId;
    const container = id ? detail : byId("evidenceProviders");
    providers = [];
    byId("providerCount").textContent = "…";
    byId("evidenceDefault").textContent = "";
    picker.disabled = true;
    container.textContent = ui("正在读取当前配置……", "Loading current configuration…");
    syncSource();
    try {
      const result = await apiGet("/settings/api");
      if (request !== loadId || page.hidden) return;
      if (!result.evidence) throw new Error("Missing evidence settings");
      providers = describe(result.evidence);
      if (id) {
        renderDetail(providers.find((item) => item.id === id));
      } else {
        const source = sourceName(result.evidence.active_source);
        byId("evidenceDefault").textContent = ui(`系统默认 · ${source}。本页选择只影响当前工作台。`, `Default · ${source}. Changes here apply to this workspace only.`);
        picker.disabled = false;
        renderProviders();
      }
    } catch (_error) {
      if (request !== loadId || page.hidden) return;
      byId("providerCount").textContent = ui("加载失败","Unavailable");
      container.innerHTML = `<div class="evidence-unavailable">${ui("无法读取内置接口配置，请检查后端连接。", "Could not load built-in settings. Check the backend.")} <button type="button" class="source-link" data-retry="${id || ""}">${ui("重试", "Retry")}</button></div>`;
    }
  }

  function readSaved() {
    try {
      const items = JSON.parse(safeStorageGet(storageKey) || "[]");
      return items.filter((item) => item && typeof item.id === "string" && /^[\w-]+$/.test(item.id) &&
        Object.hasOwn(EVIDENCE_TYPE_HINTS, item.kind) && typeof item.kind_label === "string" &&
        Object.keys(fields).every((key) => typeof item[key] === "string") &&
        validUrl(item.url) && !item.api_key);
    } catch (_error) {
      return [];
    }
  }

  function validUrl(value) {
    try {
      const url = new URL(value);
      return /^https:\/\/[^/?#]+/i.test(value) && !/[\s\\]/.test(value) &&
        !url.port && !url.username && !url.password && !url.hash;
    } catch (_error) {
      return false;
    }
  }

  function reloadProfiles() {
    saved = readSaved();
    if (!active?.id) return;
    // Don't keep using an old endpoint or its key after another tab edits or deletes it.
    const current = saved.find((item) => item.id === active.id);
    if (!current || Object.keys(current).some((key) => current[key] !== active[key])) active = null;
  }

  function visibleProfiles() {
    return active && !active.id ? [active, ...saved] : saved;
  }

  function renderList(message = "") {
    const items = visibleProfiles();
    byId("savedEvidenceCount").textContent = ui(`已保存 ${saved.length} 个`,`${saved.length} saved`)
      + (active && !active.id ? ui(" · 临时 1 个"," · 1 temporary") : "");
    list.innerHTML = items.map((item, index) => {
      const selected = active && item.id === active.id;
      const mode = item.kind_label || field("Kind").querySelector(`option[value="${item.kind}"]`).textContent;
      const details = [new URL(item.url).hostname, mode, item.instrument];
      if (!item.id) details.push(ui("临时使用", "Temporary"));
      if (item.requires_key && !selected) details.push(ui("需填写密钥", "Key required"));
      const mapping = [
        [ui("认证方式", "Authentication"), item.requires_key ? item.auth : ui("免密钥", "No key")],
        [ui("记录路径", "Record path"), item.records_path || ui("顶层记录", "Root records")],
        [ui("日期字段", "Date field"), item.date_field],
        [ui("价格字段", "Price field"), item.price_field],
        [ui("保留字段", "Fields"), item.fields || ui("默认前 15 个字段", "First 15 fields")]
      ].filter(([, value]) => value);
      return `<div class="evidence-row ${selected ? "chosen" : ""}" data-index="${index}">
        <div><strong>${escapeHtml(item.name)}</strong>
          ${selected ? `<span class="evidence-current">${ui("使用中", "Selected")}</span>` : ""}
          <small>${escapeHtml(details.filter(Boolean).join(" · "))}</small>
          <details><summary>${ui("查看字段与认证方式", "Fields and authentication")}</summary>
            <dl>${mapping.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
          </details></div>
        <div class="evidence-actions">
          <button type="button" data-action="toggle">${selected ? ui("停用", "Disable") : ui("使用", "Use")}</button>
          <button type="button" data-action="edit">${ui("编辑", "Edit")}</button>
          ${item.id ? `<button type="button" data-action="delete">${ui("删除", "Delete")}</button>` : ""}
        </div></div>`;
    }).join("") || `<div class="evidence-empty">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v6m8-6v6M5 10h14v2a7 7 0 0 1-14 0zM12 19v4"/></svg>
      <h3>${ui("还没有补充接口","No supplemental sources yet")}</h3>
      <p>${ui("接入返回 JSON 或 CSV 的公开接口，也可以使用需要密钥的服务。","Connect a public or authenticated JSON or CSV endpoint.")}</p>
      <button type="button" class="service-primary" data-add-source>${ui("添加第一个接口","Add your first source")}</button></div>`;
    const note = byId("evidenceLibraryMessage");
    note.textContent = message || (items.length ? ui("每次可选一个补充接口，与内置接口一起使用。刷新页面后需重新选用。", "Select one supplemental source alongside the built-in source. Reselect it after reloading.") : "");
    note.hidden = !note.textContent;
    updateSummary();
  }

  async function show(action, id, fromList = false) {
    reloadProfiles();
    const provider = Object.hasOwn(guides, action);
    const editingSource = action === "edit" && visibleProfiles().find((item) => (item.id || "temp") === id);
    const editingPage = action === "new" || Boolean(editingSource);
    editor.hidden = !editingPage;
    detail.hidden = !provider;
    overview.hidden = provider || editingPage;
    byId("newExternalEvidence").hidden = overview.hidden;
    byId("backToEvidence").hidden = !overview.hidden;
    byId("evidenceSubtitle").hidden = !overview.hidden;
    if (editingPage) {
      edit(editingSource || null, Boolean(editingSource?.requires_key));
      return;
    }
    field("Title").textContent = provider ? providerNames[action] : ui("证据接口", "Evidence sources");
    byId("evidenceSubtitle").textContent = provider ? guides[action].intro : "";
    if (!provider) {
      const current=action==="supplemental" || action==="builtin" ? action : "global";
      for(const link of byId("sourceCategories").children){
        if(link.dataset.library===current) link.setAttribute("aria-current","page");
        else link.removeAttribute("aria-current");
      }
      byId("globalSources").hidden=current!=="global";
      byId("sourceExamples").hidden=current!=="global";
      byId("builtinSources").hidden=current!=="builtin";
      byId("supplementalSection").hidden=current!=="supplemental";
      if(!fromList) globalEvidence.show();
      renderList(message);
      message = "";
      if(fromList && providers.length){syncSource();return;}
    }
    await refreshProviders(provider ? action : "");
  }

  function leave() {
    loadId++;
    field("Key").value = "";
    editing = null;
  }

  function edit(item = null, focusKey = false) {
    editing = item;
    editor.reset();
    field("TypeEditor").hidden = true;
    byId("addExternalEvidenceType").setAttribute("aria-expanded", "false");
    field("Title").textContent = item ? ui("编辑补充接口", "Edit supplemental source") : ui("新增补充接口", "Add supplemental source");
    byId("evidenceSubtitle").textContent = ui("接口地址和字段可保存到此浏览器。请勿在地址中包含密钥。", "Save the URL and fields in this browser. Keep credentials out of the URL.");
    if (item) {
      for (const [name, suffix] of Object.entries(fields)) field(suffix).value = item[name];
      const custom = Array.from(field("Kind").options).find((option) =>
        option.value === `custom:${item.kind_label}` && option.dataset.mode === item.kind);
      field("Kind").value = custom?.value || item.kind;
    }
    field("Key").value = "";
    field("Credentials").open = Boolean(item?.requires_key);
    field("Key").required = Boolean(item?.requires_key);
    byId("useTemporaryEvidence").hidden = Boolean(item?.id);
    const note = byId("evidenceSaveNote");
    note.classList.remove("error");
    note.textContent = item?.requires_key
      ? ui("此接口需要密钥，请重新填写。密钥不会保存。", "Re-enter the key for this source. Keys are never saved.")
      : ui("临时使用的接口只在当前页面生效。保存时不会记录 API Key。", "Temporary sources last until reload. API keys are never saved.");
    updateEvidenceTypeFields();
    field(focusKey ? "Key" : "Name").focus();
  }

  function applyEditor(persist) {
    if (!editor.reportValidity()) return;
    const fail = (message) => {
      const note = byId("evidenceSaveNote");
      note.textContent = message;
      note.classList.add("error");
      note.scrollIntoView({ block: "nearest" });
    };
    const profile = Object.fromEntries(Object.entries(fields).map(([key, suffix]) => [key, field(suffix).value.trim()]));
    const key = field("Key").value.trim();
    if (!validUrl(profile.url)) return fail(ui("请填写不含登录信息的 HTTPS 地址，使用默认端口。", "Use an HTTPS URL without sign-in information on the default port."));
    const url = new URL(profile.url);
    if ([...url.searchParams.keys()].some((name) => /^(?:.*[_-])?(?:key|apikey|token|password|secret|authorization|signature|auth|accesskey|accesstoken)$/i.test(name) ||
        (profile.auth === "query" && name === profile.key_param)) ||
        (key && Object.values(profile).some((value) => value.includes(key)))) {
      return fail(ui("请移除地址或其他字段中的凭据，在下方 API Key 栏单独填写。", "Remove credentials from the URL and other fields. Enter them in the API key box."));
    }
    if (editing?.requires_key && !key) return fail(ui("请重新输入此接口的 API Key。", "Re-enter the API key for this source."));
    const type = selectedEvidenceType();
    profile.name ||= profile.instrument.slice(0, 60) || url.hostname;
    profile.kind = type.mode;
    profile.kind_label = type.name;
    profile.requires_key = Boolean(key);
    if (!key) profile.auth = "bearer";
    if (profile.auth !== "query") profile.key_param = "";
    if (profile.kind !== "gold_price") profile.price_field = "";
    if (persist) {
      // Use a separate profile object so the session key never enters local storage.
      profile.id = editing?.id || crypto.getRandomValues(new Uint32Array(4)).join("-");
      const latest = readSaved();
      const updated = [profile, ...latest.filter((entry) => entry.id !== profile.id)];
      if (!safeStorageSet(storageKey, JSON.stringify(updated))) {
        return fail(ui("此浏览器无法保存配置，请检查存储权限或剩余空间。", "Cannot save. Check browser storage access and space."));
      }
      saved = updated;
    }
    active = { ...profile, api_key: key };
    message = persist ? ui("已保存并选用。刷新后可从列表重新选用。", "Saved and selected. Reselect it after reloading.") :
      ui("已临时选用，刷新后清除。", "Selected until reload.");
    servicePages.backToSources("evidence/supplemental");
  }

  function open() {
    servicePages.navigate("evidence");
  }

  function chooseSource(id) {
    els.dataSource.value = id;
    els.dataSource.dispatchEvent(new Event("change"));
  }

  function bind() {
    if (IS_GITHUB_PAGES) return;
    reloadProfiles();
    window.addEventListener("storage", (event) => {
      if (event.key !== storageKey && event.key !== null) return;
      reloadProfiles();
      if (!page.hidden && !overview.hidden) renderList();
      else updateSummary();
    });
    els.externalEvidenceButton.hidden = els.composerExternalEvidenceButton.hidden = false;
    els.externalEvidenceButton.addEventListener("click", open);
    els.composerExternalEvidenceButton.addEventListener("click", open);
    byId("apiEvidenceLibrary").addEventListener("click", () => servicePages.navigate("evidence/supplemental"));
    byId("clearSupplement").addEventListener("click", () => {active=null;renderList();});
    byId("closeExternalEvidenceButton").addEventListener("click", servicePages.close);
    byId("configureEvidence").addEventListener("click", () => openApiSettings(true));
    els.dataSource.addEventListener("change", syncSource);
    picker.addEventListener("change", () => chooseSource(picker.value));
    page.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-retry")) refreshProviders(button.dataset.retry);
      if (button.hasAttribute("data-configure")) openApiSettings(true,button.dataset.configure);
      if (button.hasAttribute("data-add-source") || button.id === "newExternalEvidence") servicePages.navigate("evidence/new");
      if (button.dataset.source) {
        chooseSource(button.dataset.source);
        if (!detail.hidden) servicePages.backToSources();
      }
    });
    byId("backToEvidence").addEventListener("click", servicePages.backToSources);
    byId("cancelEvidenceEditor").addEventListener("click", servicePages.backToSources);
    byId("useTemporaryEvidence").addEventListener("click", () => applyEditor(false));
    editor.addEventListener("submit", (event) => {
      event.preventDefault();
      applyEditor(true);
    });
    list.addEventListener("click", (event) => {
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (!action) return;
      const index = Number(event.target.closest("[data-index]").dataset.index);
      const item = visibleProfiles()[index];
      const selected = active && active.id === item.id;
      if (action === "edit" || (action === "toggle" && !selected && item.requires_key)) {
        servicePages.navigate(`evidence/edit/${item.id || "temp"}`);
        return;
      }
      if (action === "delete") {
        if (!window.confirm(ui(`确定删除补充接口「${item.name}」？`, `Delete “${item.name}”?`))) return;
        const remaining = readSaved().filter((entry) => entry.id !== item.id);
        if (!safeStorageSet(storageKey, JSON.stringify(remaining))) return renderList(ui("删除失败，请检查浏览器存储权限。", "Deletion failed. Check storage permission."));
        saved = remaining;
        if (selected) active = null;
      } else if (selected) {
        active = null;
      } else {
        active = item;
      }
      renderList();
    });
    updateSummary();
  }

  function requestConfig() {
    if (!active) return null;
    const { id, name, requires_key, ...config } = active;
    return config;
  }

  function localize() {
    guides = buildGuides();
    providers.forEach(localizeProvider);
    byId("externalEvidenceCustomTypes").label = ui("我的类型","My types");
    updateSummary();
    if (page.hidden) return;
    if (!editor.hidden) {
      delete editor.dataset.example;
      updateEvidenceTypeFields();
    } else if (!detail.hidden) {
      const provider = providers.find(p=>p.id===location.hash.split("/").pop());
      if (provider) renderDetail(provider);
    } else {
      if (providers.length) renderProviders();
      globalEvidence.localize();
    }
  }
  return { bind, open, show, leave, showExample, syncSource, updateSummary, describe, sourceName, requestConfig, localizeProvider, localize };
}
