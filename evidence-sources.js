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
      intro: ui("\u67e5\u770b\u56fd\u5185\u671f\u8d27\u8fde\u7eed\u5408\u7ea6、ETF \u65e5\u884c\u60c5\u53ca\u5b8f\u89c2\u6307\u6807。", "Domestic futures, ETF daily prices and macro indicators."),
      access: ui("\u516c\u5f00\u6570\u636e · \u514d\u5bc6\u94a5", "Public · No key"),
      ranges: [
        [ui("\u671f\u8d27\u65e5\u7ebf", "Futures"), ui("\u6caa\u91d1 AU0、\u6caa\u94f6 AG0、\u6caa\u94dc CU0 \u548c\u6caa\u94dd AL0，\u53e6\u542b\u68c9\u82b1、\u7389\u7c73、\u8c46\u7c95\u548c\u767d\u7cd6。", "AU0, AG0, CU0, AL0, cotton, corn, soybean meal and sugar."), "futures_zh_daily_sina"],
        ["ETF", "510300 · 159915 · 512100", "fund_etf_hist_em"],
        [ui("\u4e2d\u56fd\u5b8f\u89c2\u6307\u6807", "China macro"), "CPI · PPI · PMI · GDP", "macro_china_cpi / macro_china_ppi / macro_china_pmi / macro_china_gdp"]
      ],
      limit: ui("\u9ec4\u91d1\u4ef7\u683c\u53d6\u6caa\u91d1\u8fde\u7eed\u5408\u7ea6，\u5355\u4f4d\u4e3a\u4eba\u6c11\u5e01\u5143/\u514b。\u9700\u8981\u56fd\u9645\u73b0\u8d27\u91d1\u4ef7\u65f6，\u8bf7\u8865\u5145\u76f8\u5e94\u5e02\u573a\u7684\u4ef7\u683c\u5e8f\u5217。", "Gold uses the Shanghai continuous futures series in CNY/g. Add a separate feed for international spot prices."),
      setup: ui("\u540e\u7aef\u9700\u5b89\u88c5 AkShare \u5e76\u5f00\u542f\u8be5\u6570\u636e\u6e90。\u516c\u5f00\u6570\u636e\u53ef\u80fd\u56e0\u4e0a\u6e38\u8c03\u6574\u6216\u4ea4\u6613\u65e5\u7f3a\u5931\u800c\u4e0d\u5b8c\u6574。", "Install AkShare on the backend and enable it. Provider changes and non-trading days can leave gaps."),
      example: ui("\u56de\u987e 2024 \u5e74 3 \u6708\u6caa\u91d1\u8fde\u7eed\u5408\u7ea6\u7684\u4ef7\u683c\u53d8\u5316，\u6bd4\u8f83\u6708\u521d\u4e0e\u6708\u672b\u7684\u6536\u76d8\u4ef7。", "Compare Shanghai gold continuous futures closes at the start and end of March 2024.")
    },
    tushare: {
      icon: "M4 19V11h3v8zM11 19V5h3v14zM18 19v-6h3v6zM3 21h19",
      intro: ui("\u6309\u4ea4\u6613\u65e5\u6838\u5bf9\u671f\u8d27\u4e0e ETF \u884c\u60c5，\u4e5f\u53ef\u67e5\u8be2\u56fd\u5185\u5b8f\u89c2\u6570\u636e。", "Check futures and ETF sessions, or access China macro series."),
      access: ui("Token \u8ba4\u8bc1", "Token required"),
      ranges: [
        [ui("\u671f\u8d27\u65e5\u7ebf", "Futures"), ui("\u6caa\u91d1\u4e3b\u529b AU.SHF，\u53ca\u91d1\u5c5e、\u68c9\u82b1\u548c\u519c\u4ea7\u54c1\u5408\u7ea6。", "Shanghai gold AU.SHF, metals, cotton and agricultural contracts."), "fut_daily"],
        ["ETF", "510300.SH · 159915.SZ · 512100.SH", "fund_daily"],
        [ui("\u4e2d\u56fd\u5b8f\u89c2\u6307\u6807", "China macro"), "CPI · PPI · PMI · GDP", "cn_cpi / cn_ppi / cn_pmi / cn_gdp"]
      ],
      limit: ui("\u6caa\u91d1\u4e3b\u529b\u548c\u8fde\u7eed\u5408\u7ea6\u7684\u4ef7\u683c\u53e3\u5f84\u53ef\u80fd\u4e0d\u540c。\u6bd4\u8f83\u4e24\u4e2a\u6765\u6e90\u524d，\u8bf7\u5148\u6838\u5bf9\u5408\u7ea6\u4ee3\u7801\u548c\u4ea4\u6613\u65e5。", "A main contract can differ from a continuous contract. Check the instrument codes and trading dates before comparing sources."),
      setup: ui("\u540e\u7aef\u9700\u5b89\u88c5 Tushare \u5e76\u4fdd\u5b58 Token。\u53ef\u67e5\u7684\u6307\u6807、\u8c03\u7528\u6b21\u6570\u548c\u5386\u53f2\u533a\u95f4\u53d6\u51b3\u4e8e\u8d26\u53f7\u6743\u9650。", "Install Tushare and save a token. Available indicators, limits and date coverage depend on your account."),
      example: ui("\u6bd4\u8f83 2024 \u5e74 3 \u6708 510300 \u548c 159915 \u4e24\u53ea ETF \u7684\u65e5\u6536\u76d8\u4ef7\u4e0e\u6210\u4ea4\u91cf。", "Compare the daily closes and volume of ETFs 510300 and 159915 in March 2024.")
    },
    ifind: {
      icon: "M3 9h18L12 3 3 9zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18",
      intro: ui("\u6309\u62a5\u544a\u6bb5\u843d\u6240\u9700\u7684\u6807\u7684\u548c\u6307\u6807，\u8c03\u53d6\u6388\u6743\u8303\u56f4\u5185\u7684\u5386\u53f2\u884c\u60c5。", "Retrieve licensed historical quotes for the instruments needed by each section."),
      access: ui("iFinDPy · \u8d26\u53f7\u767b\u5f55", "iFinDPy · Sign-in"),
      ranges: [
        [ui("\u6807\u7684\u8bc6\u522b", "Instrument lookup"), ui("\u6839\u636e\u6bb5\u843d\u6240\u9700\u6750\u6599，\u5728\u672c\u5730\u8bcd\u5178\u4e2d\u67e5\u627e\u884c\u60c5\u4ee3\u7801。", "Match the material requested by each section to instrument codes in the local dictionary."), "domain_dictionary.csv"],
        [ui("\u671f\u8d27\u6307\u6807", "Futures indicators"), ui("\u5305\u62ec\u7ed3\u7b97\u4ef7、\u6da8\u8dcc\u5e45、\u6210\u4ea4\u91cf\u548c\u6301\u4ed3\u91cf。", "Settlement, percentage change, volume and open interest."), "THS_HQ"],
        [ui("\u80a1\u7968\u884c\u60c5", "Stock quotes"), ui("\u6309\u5339\u914d\u7684\u4ee3\u7801\u68c0\u7d22\u5f00\u76d8\u4ef7、\u6700\u9ad8\u4ef7、\u6700\u4f4e\u4ef7\u548c\u6536\u76d8\u4ef7\u7b49\u6307\u6807。", "Open, high, low and closing prices for matched instruments."), "THS_HQ"]
      ],
      setup: ui("\u540e\u7aef\u9700\u5177\u5907 iFinDPy \u73af\u5883。\u5728\u5185\u7f6e\u914d\u7f6e\u4e2d\u586b\u5199\u8d26\u53f7\u548c\u5bc6\u7801，\u52fe\u9009\u542f\u7528\u5e76\u4fdd\u5b58。", "Set up iFinDPy on the backend, enter your credentials, enable iFinD and save."),
      limit: ui("\u9700\u8981\u624b\u52a8\u9009\u7528。\u8d26\u53f7\u5df2\u4fdd\u5b58\u4e0d\u4ee3\u8868\u5df2\u7ecf\u767b\u5f55\u6210\u529f，\u8bcd\u5178\u5339\u914d\u7ed3\u679c\u548c\u8d26\u53f7\u6388\u6743\u90fd\u4f1a\u5f71\u54cd\u53ef\u7528\u6570\u636e。", "Select it manually. Saved credentials do not verify sign-in, permissions or instrument matches."),
      example: ui("\u590d\u76d8 2024 \u5e74 3 \u6708\u6caa\u94dc\u671f\u8d27\u7684\u7ed3\u7b97\u4ef7、\u6210\u4ea4\u91cf\u548c\u6301\u4ed3\u91cf\u53d8\u5316。", "Review Shanghai copper futures settlement, volume and open interest in March 2024.")
    },
    openmeteo: {
      icon: "M8 10a5 5 0 0 1 9.5-2M13 2V.8M5 6 3.5 4.5M20 5l1-1M6 20h12a4 4 0 1 0-1.2-7.8A6 6 0 0 0 5.4 13 3.5 3.5 0 0 0 6 20z",
      intro: ui("\u6309\u6708\u6c47\u603b\u7696\u5317\u4e94\u5e02\u7684\u5386\u53f2\u6c14\u6e29、\u964d\u6c34\u548c\u964d\u96ea。", "Monthly temperature, rain and snowfall for five cities in northern Anhui."),
      access: ui("\u5386\u53f2\u6c14\u8c61 · \u514d\u5bc6\u94a5", "Weather archive · No key"),
      ranges: [
        [ui("\u5730\u533a", "Places"), ui("\u4eb3\u5dde、\u961c\u9633、\u6dee\u5317、\u5bbf\u5dde\u548c\u868c\u57e0。\u8f93\u5165“\u7696\u5317”\u53ef\u67e5\u8be2\u4e94\u4e2a\u57ce\u5e02。", "Bozhou, Fuyang, Huaibei, Suzhou and Bengbu. Use “northern Anhui” for all five."), "ERA5"],
        [ui("\u6c14\u6e29", "Temperature"), ui("\u9010\u65e5\u5747\u6e29、\u6700\u4f4e\u548c\u6700\u9ad8\u6c14\u6e29，\u6309\u6708\u7edf\u8ba1，\u5355\u4f4d\u4e3a ℃。", "Daily mean, minimum and maximum temperatures, summarized by month in °C."), "temperature_2m_mean / temperature_2m_min / temperature_2m_max"],
        [ui("\u964d\u6c34\u548c\u964d\u96ea", "Precipitation and snow"), ui("\u6708\u7d2f\u8ba1\u964d\u6c34\u91cf（\u6beb\u7c73）\u548c\u964d\u96ea\u91cf（\u5398\u7c73），\u5e76\u8bb0\u5f55\u964d\u6c34\u91cf\u6700\u5927\u7684\u4e00\u5929。", "Monthly precipitation (mm), snowfall (cm) and wettest day."), "precipitation_sum / snowfall_sum"]
      ],
      limit: ui("\u5386\u53f2\u6570\u636e\u6709\u66f4\u65b0\u5ef6\u8fdf，\u8bf7\u5c06\u7ed3\u675f\u65e5\u671f\u8bbe\u5728\u81f3\u5c11 5 \u5929\u524d。\u4e00\u6b21\u6700\u591a\u67e5 367 \u5929，\u672a\u586b\u5f00\u59cb\u65e5\u671f\u65f6\u67e5\u622a\u81f3\u7ed3\u675f\u65e5\u7684 30 \u5929。", "End at least 5 days ago. The maximum range is 367 days. Omit the start date to retrieve 30 days."),
      setup: ui("\u5728\u6570\u636e\u6e90\u4e2d\u5355\u72ec\u9009\u62e9\u6b64\u9879。\u6570\u636e\u6765\u81ea\u57ce\u5e02\u9644\u8fd1\u7684 ERA5 \u7f51\u683c\u518d\u5206\u6790，\u4e0d\u80fd\u7528\u4f5c\u6c14\u8c61\u7ad9\u5b9e\u6d4b\u6216\u672a\u6765\u9884\u62a5。", "Select this source explicitly. ERA5 provides gridded historical reanalysis near each city, not station measurements or forecasts."),
      example: ui("\u6c47\u603b 2023 \u5e74 11 \u6708\u81f3 2024 \u5e74 3 \u6708\u7696\u5317\u4e94\u5e02\u7684\u6708\u5747\u6e29、\u7d2f\u8ba1\u964d\u6c34\u548c\u964d\u96ea\u91cf。", "Summarize monthly temperature, precipitation and snowfall in northern Anhui from November 2023 to March 2024.")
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
      reference: ['{"results":[{"title":"…","text":"…"}]}', ui("\u8bb0\u5f55\u8def\u5f84\u586b results，\u4fdd\u7559\u5b57\u6bb5\u586b title, text。\u6ca1\u6709\u65e5\u671f\u7684\u8d44\u6599\u53ef\u7559\u7a7a\u65e5\u671f\u5b57\u6bb5。", "Set the path to results and fields to title, text. Leave the date blank for undated documents.")],
      observed: ['{"daily":{"time":["2024-03-01"],"temp":[7.2]}}', ui("\u8bb0\u5f55\u8def\u5f84\u586b daily，\u65e5\u671f\u5b57\u6bb5\u586b time，\u4fdd\u7559\u5b57\u6bb5\u586b temp。\u6570\u636e\u5bf9\u8c61\u53ef\u5199“\u4eb3\u5dde\u6c14\u6e29（℃）”。", "Use daily for the path, time for the date and temp for fields. Add a subject such as Bozhou temperature (°C).")],
      forecast: ['{"days":[{"valid_date":"2025-03-01","high":12}]}', ui("\u8bb0\u5f55\u8def\u5f84\u586b days，\u65e5\u671f\u5b57\u6bb5\u586b valid_date，\u4fdd\u7559\u5b57\u6bb5\u586b high。\u7528\u9884\u62a5\u751f\u6548\u65e5\u671f\u7b5b\u9009。", "Use days for the path, valid_date for the forecast date and high for fields.")],
      gold_price: ['{"prices":[{"date":"2024-03-01","close":2050}]}', ui("\u8bb0\u5f55\u8def\u5f84\u586b prices，\u65e5\u671f\u5b57\u6bb5\u586b date，\u4ef7\u683c\u5b57\u6bb5\u586b close。\u8bf7\u6ce8\u660e\u5e02\u573a\u548c\u5355\u4f4d，\u5982 XAU/USD \u73b0\u8d27（\u7f8e\u5143/\u76ce\u53f8）。", "Set the path to prices, date to date and price to close. Include the market and unit, e.g. XAU/USD spot (USD/oz).")]
    }[mode];
    byId("evidenceExample").innerHTML = `<h2>${ui("\u5b57\u6bb5\u586b\u5199\u793a\u4f8b", "Field mapping example")}</h2><p>${ui("\u5047\u8bbe\u63a5\u53e3\u8fd4\u56de\u4ee5\u4e0b\u793a\u4f8b\u6570\u636e", "Example response")}</p><pre>${escapeHtml(JSON.stringify(JSON.parse(sample), null, 2))}</pre><p>${tip}</p>`;
    byId("evidenceLimits").innerHTML = `<h2>${ui("\u63a5\u5165\u8981\u6c42", "Requirements")}</h2><ul>
      <li>${ui("\u4ec5\u652f\u6301\u540e\u7aef\u5141\u8bb8\u7684\u516c\u7f51 HTTPS \u57df\u540d。", "Use a public HTTPS host allowed by the server.")}</li>
      <li>${ui("\u5355\u6b21\u54cd\u5e94\u4e0d\u8d85\u8fc7 1 MB。\u6700\u591a\u9009\u62e9 15 \u4e2a\u5b57\u6bb5，\u4fdd\u7559\u7b26\u5408\u6761\u4ef6\u7684\u5168\u90e8\u8bb0\u5f55。", "Up to 1 MB per response and 15 fields. All matching records are retained.")}</li>
      <li>${ui("CSV \u987b\u5e26\u8868\u5934，\u8bb0\u5f55\u8def\u5f84\u7559\u7a7a。\u65e5\u671f\u8bf7\u4f7f\u7528 YYYY-MM-DD。", "Use CSV headers, leave the path blank for CSV, and use YYYY-MM-DD dates.")}</li></ul>`;
  }

  function describe(evidence) {
    const { akshare: ak, tushare: ts, ifind: i, openmeteo: weather } = evidence;
    const off = "disabled", missing = "missing";
    return [
      ["akshare", ["\u516c\u5f00\u5e02\u573a\u884c\u60c5 · \u514d\u5bc6\u94a5", "Public market data · No key"],
        !ak?.enabled ? off : !ak.installed ? missing : ""],
      ["tushare", ["\u91d1\u878d\u6570\u636e · Token", "Financial data · Token"],
        !ts?.configured ? "token" : !ts.installed ? missing : ""],
      ["ifind", ["\u91d1\u878d\u7ec8\u7aef · \u8d26\u53f7\u767b\u5f55", "Financial terminal · Sign-in"],
        !i?.configured ? "account" : !i.enabled ? "inactive" : ""],
      ["openmeteo", ["\u5386\u53f2\u5929\u6c14 · \u514d\u5bc6\u94a5", "Historical weather · No key"],
        weather?.configured ? "" : off]
    ].map(([id, description, issue]) => localizeProvider({
      id, name: providerNames[id], description, issue, ready: !issue
    }));
  }

  function localizeProvider(item) {
    item.guide = guides[item.id];
    item.detail = ui(...item.description);
    item.status = ({
      disabled: ui("\u5df2\u505c\u7528", "Disabled"), missing: ui("\u7f3a\u5c11\u4f9d\u8d56", "Package missing"),
      token: ui("\u672a\u914d\u7f6e Token", "Token missing"), account: ui("\u672a\u914d\u7f6e\u8d26\u53f7", "Sign-in missing"),
      inactive: ui("\u5df2\u914d\u7f6e · \u5df2\u505c\u7528", "Configured · Disabled")
    })[item.issue] || ui("\u5df2\u914d\u7f6e", "Configured");
    return item;
  }

  function sourceName(id) {
    return providerNames[id] || ({
      auto: ui("\u81ea\u52a8\u9009\u62e9", "Auto"), global: ui("\u5168\u7403\u5e02\u573a\u4e0e\u65b0\u95fb","Global markets & news"), none: ui("\u4e0d\u8c03\u7528\u5185\u7f6e\u63a5\u53e3", "No built-in source"),
      demo: ui("\u79bb\u7ebf\u6f14\u793a", "Offline demo")
    })[id] || "—";
  }

  function updateSummary() {
    const status = active ? ui("\u5df2\u9009\u8865\u5145\u63a5\u53e3", "Supplement on") : ui(`\u8865\u5145 ${saved.length}`, `${saved.length} saved`);
    const summary = byId("evidenceButtonStatus");
    summary.textContent = active || saved.length ? status : "";
    summary.hidden = !summary.textContent;
    byId("apiEvidenceLibrary").textContent = ui(
      `\u67e5\u770b\u8865\u5145\u63a5\u53e3（\u5df2\u4fdd\u5b58 ${saved.length}）`, `View supplemental sources (${saved.length} saved)`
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
      auto: ui("\u6309\u95ee\u9898\u9009\u7528\u56fd\u5185\u884c\u60c5\u6216\u5168\u7403\u5e02\u573a\u63a5\u53e3。\u5929\u6c14\u548c iFinD \u9700\u5355\u72ec\u9009\u62e9。","Routes by topic. Select weather and iFinD separately."),
      global: ui("\u4ece\u5df2\u542f\u7528\u7684\u5168\u7403\u63a5\u53e3\u4e2d\u6309\u9700\u68c0\u7d22。\u5b9e\u9645\u53d6\u6570\u4ee5\u62a5\u544a\u7684\u8bc1\u636e\u7ed1\u5b9a\u4e3a\u51c6。","Retrieves relevant enabled feeds. See the report for actual evidence."),
      none: ui("\u8df3\u8fc7\u5185\u7f6e\u63a5\u53e3。\u53ef\u5355\u72ec\u9009\u7528\u4e00\u4e2a\u8865\u5145\u63a5\u53e3。", "Skip built-in sources. You may select a supplemental source."),
      demo: ui("\u4f7f\u7528\u5185\u7f6e\u5386\u53f2\u6f14\u793a\u6570\u636e。", "Uses historical demonstration data."),
      openmeteo: ui("\u4ec5\u67e5\u8be2\u7696\u5317\u4e94\u5e02，\u7ed3\u675f\u65e5\u671f\u987b\u4e3a\u81f3\u5c11 5 \u5929\u524d。", "Five northern Anhui cities only. End at least five days ago."),
      ifind: ui("\u67e5\u8be2\u8303\u56f4\u53d6\u51b3\u4e8e iFinD \u8d26\u53f7\u6388\u6743。", "Coverage depends on your iFinD permissions.")
    };
    byId("sourceExplanation").textContent = !providers.length ? ui("\u6682\u672a\u8bfb\u53d6\u5230\u5185\u7f6e\u914d\u7f6e。", "Built-in settings not loaded.") :
      descriptions[selected] || ui(`\u53ea\u67e5\u8be2 ${sourceName(selected)}，\u4e0d\u81ea\u52a8\u5207\u6362\u5230\u5176\u4ed6\u5e02\u573a\u63a5\u53e3。`, `Uses only ${sourceName(selected)} for market data.`);
    byId("selectedSupplement").textContent = active?.name || ui("\u672a\u9009\u7528", "None");
    byId("clearSupplement").hidden = !active;
    const run = byId("lastEvidenceRun");
    const summary = state.analysis?.evidence_summary;
    run.hidden = !summary;
    if (summary) {
      const used = summary.providers?.join(" + ") || ui("\u672a\u53d6\u5f97\u6570\u636e", "No data retrieved");
      run.innerHTML = `<h2>${ui("\u5f53\u524d\u62a5\u544a\u53d6\u6570\u7ed3\u679c", "Current report results")}</h2><p>${escapeHtml(used)}</p>
        <p>${ui("\u5df2\u7ed1\u5b9a\u8bc1\u636e\u7684\u6bb5\u843d", "Sections with evidence")} · ${Number(summary.sections_verified || 0)} / ${Number(summary.sections_total || 0)}</p>
        <button type="button" data-bind-open="all" class="source-link" ${state.busy?"disabled":""}>${ui("\u67e5\u770b\u8bc1\u636e\u7ed1\u5b9a","Explore evidence")} →</button>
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
      button.textContent = auto ? ui("✓ \u81ea\u52a8\u9009\u7528", "✓ Auto") : chosen ? ui("✓ \u5df2\u9009\u7528", "✓ Selected") : ui("\u9009\u7528", "Select");
      button.title = auto ? ui("\u70b9\u51fb\u4ec5\u9009\u7528\u6b64\u63a5\u53e3", "Click to use this source alone") : button.textContent;
    });
  }

  function badge(item) {
    return `<span data-source-status class="${item.ready ? "is-ready" : ""}">${item.status}</span>`;
  }

  function renderProviders() {
    const count = providers.filter(item=>item.ready).length;
    byId("providerCount").textContent = ui(`\u53ef\u9009 ${count} / ${providers.length}`,`${count} / ${providers.length} available`);
    byId("evidenceProviders").innerHTML = providers.map((item) => {
      const guide = guides[item.id];
      return `<article class="source-card">
        <header>${icon(item.id)}<div><h3>${item.name}</h3><small>${guide.access}</small></div>${badge(item)}</header>
        <p>${guide.intro}</p>
        <footer><a href="#/evidence/${item.id}" class="source-link">${ui("\u67e5\u770b\u8be6\u60c5", "View details")} <span aria-hidden="true">→</span></a>
          ${item.ready ? `<button type="button" data-source="${item.id}"></button>` :
            `<button type="button" data-configure="${item.id}">${ui("\u67e5\u770b\u914d\u7f6e", "Settings")}</button>`}
        </footer>
      </article>`;
    }).join("");
    syncSource();
  }

  function renderDetail(item) {
    const guide = guides[item.id];
    detail.innerHTML = `<div class="sources-main">
      <section class="service-panel">
        <div class="evidence-section-title"><h2>${ui("\u53ef\u67e5\u8be2\u7684\u6570\u636e", "Supported data")}</h2>${badge(item)}</div>
        ${guide.ranges.map(([name, scope, endpoint]) => `<div class="data-range"><h3>${name}</h3><p>${scope}</p><code>${endpoint}</code></div>`).join("")}
      </section>
      <section class="service-panel"><h2>${ui("\u62a5\u544a\u9700\u6c42\u793a\u4f8b", "Example report request")}</h2><p>${guide.example}</p></section>
    </div>
    <aside class="sources-aside"><section class="service-panel">
      <h2>${ui("\u63a5\u5165\u65b9\u5f0f", "Access")}</h2><p>${guide.access}</p><p>${guide.setup}</p>
      ${item.ready ? `<button class="service-primary" data-source="${item.id}" type="button">${ui("\u9009\u7528\u5e76\u8fd4\u56de\u5217\u8868", "Select and return")}</button>` : ""}
      <button class="service-back" type="button" data-configure="${item.id}">${ui("\u7ba1\u7406\u5185\u7f6e\u914d\u7f6e", "Manage settings")}</button>
    </section><section class="service-panel"><h2>${ui("\u4f7f\u7528\u8bf4\u660e", "Usage notes")}</h2><p>${guide.limit}</p></section></aside>`;
  }

  async function refreshProviders(id) {
    const request = ++loadId;
    const container = id ? detail : byId("evidenceProviders");
    providers = [];
    byId("providerCount").textContent = "…";
    byId("evidenceDefault").textContent = "";
    picker.disabled = true;
    container.textContent = ui("\u6b63\u5728\u8bfb\u53d6\u5f53\u524d\u914d\u7f6e……", "Loading current configuration…");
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
        byId("evidenceDefault").textContent = ui(`\u7cfb\u7edf\u9ed8\u8ba4 · ${source}。\u672c\u9875\u9009\u62e9\u53ea\u5f71\u54cd\u5f53\u524d\u5de5\u4f5c\u53f0。`, `Default · ${source}. Changes here apply to this workspace only.`);
        picker.disabled = false;
        renderProviders();
      }
    } catch (_error) {
      if (request !== loadId || page.hidden) return;
      byId("providerCount").textContent = ui("\u52a0\u8f7d\u5931\u8d25","Unavailable");
      container.innerHTML = `<div class="evidence-unavailable">${ui("\u65e0\u6cd5\u8bfb\u53d6\u5185\u7f6e\u63a5\u53e3\u914d\u7f6e，\u8bf7\u68c0\u67e5\u540e\u7aef\u8fde\u63a5。", "Could not load built-in settings. Check the backend.")} <button type="button" class="source-link" data-retry="${id || ""}">${ui("\u91cd\u8bd5", "Retry")}</button></div>`;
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
    byId("savedEvidenceCount").textContent = ui(`\u5df2\u4fdd\u5b58 ${saved.length} \u4e2a`,`${saved.length} saved`)
      + (active && !active.id ? ui(" · \u4e34\u65f6 1 \u4e2a"," · 1 temporary") : "");
    list.innerHTML = items.map((item, index) => {
      const selected = active && item.id === active.id;
      const mode = item.kind_label || field("Kind").querySelector(`option[value="${item.kind}"]`).textContent;
      const details = [new URL(item.url).hostname, mode, item.instrument];
      if (!item.id) details.push(ui("\u4e34\u65f6\u4f7f\u7528", "Temporary"));
      if (item.requires_key && !selected) details.push(ui("\u9700\u586b\u5199\u5bc6\u94a5", "Key required"));
      const mapping = [
        [ui("\u8ba4\u8bc1\u65b9\u5f0f", "Authentication"), item.requires_key ? item.auth : ui("\u514d\u5bc6\u94a5", "No key")],
        [ui("\u8bb0\u5f55\u8def\u5f84", "Record path"), item.records_path || ui("\u9876\u5c42\u8bb0\u5f55", "Root records")],
        [ui("\u65e5\u671f\u5b57\u6bb5", "Date field"), item.date_field],
        [ui("\u4ef7\u683c\u5b57\u6bb5", "Price field"), item.price_field],
        [ui("\u4fdd\u7559\u5b57\u6bb5", "Fields"), item.fields || ui("\u9ed8\u8ba4\u524d 15 \u4e2a\u5b57\u6bb5", "First 15 fields")]
      ].filter(([, value]) => value);
      return `<div class="evidence-row ${selected ? "chosen" : ""}" data-index="${index}">
        <div><strong>${escapeHtml(item.name)}</strong>
          ${selected ? `<span class="evidence-current">${ui("\u4f7f\u7528\u4e2d", "Selected")}</span>` : ""}
          <small>${escapeHtml(details.filter(Boolean).join(" · "))}</small>
          <details><summary>${ui("\u67e5\u770b\u5b57\u6bb5\u4e0e\u8ba4\u8bc1\u65b9\u5f0f", "Fields and authentication")}</summary>
            <dl>${mapping.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
          </details></div>
        <div class="evidence-actions">
          <button type="button" data-action="toggle">${selected ? ui("\u505c\u7528", "Disable") : ui("\u4f7f\u7528", "Use")}</button>
          <button type="button" data-action="edit">${ui("\u7f16\u8f91", "Edit")}</button>
          ${item.id ? `<button type="button" data-action="delete">${ui("\u5220\u9664", "Delete")}</button>` : ""}
        </div></div>`;
    }).join("") || `<div class="evidence-empty">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v6m8-6v6M5 10h14v2a7 7 0 0 1-14 0zM12 19v4"/></svg>
      <h3>${ui("\u8fd8\u6ca1\u6709\u8865\u5145\u63a5\u53e3","No supplemental sources yet")}</h3>
      <p>${ui("\u63a5\u5165\u8fd4\u56de JSON \u6216 CSV \u7684\u516c\u5f00\u63a5\u53e3，\u4e5f\u53ef\u4ee5\u4f7f\u7528\u9700\u8981\u5bc6\u94a5\u7684\u670d\u52a1。","Connect a public or authenticated JSON or CSV endpoint.")}</p>
      <button type="button" class="service-primary" data-add-source>${ui("\u6dfb\u52a0\u7b2c\u4e00\u4e2a\u63a5\u53e3","Add your first source")}</button></div>`;
    const note = byId("evidenceLibraryMessage");
    note.textContent = message || (items.length ? ui("\u6bcf\u6b21\u53ef\u9009\u4e00\u4e2a\u8865\u5145\u63a5\u53e3，\u4e0e\u5185\u7f6e\u63a5\u53e3\u4e00\u8d77\u4f7f\u7528。\u5237\u65b0\u9875\u9762\u540e\u9700\u91cd\u65b0\u9009\u7528。", "Select one supplemental source alongside the built-in source. Reselect it after reloading.") : "");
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
    field("Title").textContent = provider ? providerNames[action] : ui("\u8bc1\u636e\u63a5\u53e3", "Evidence sources");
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
    field("Title").textContent = item ? ui("\u7f16\u8f91\u8865\u5145\u63a5\u53e3", "Edit supplemental source") : ui("\u65b0\u589e\u8865\u5145\u63a5\u53e3", "Add supplemental source");
    byId("evidenceSubtitle").textContent = ui("\u63a5\u53e3\u5730\u5740\u548c\u5b57\u6bb5\u53ef\u4fdd\u5b58\u5230\u6b64\u6d4f\u89c8\u5668。\u8bf7\u52ff\u5728\u5730\u5740\u4e2d\u5305\u542b\u5bc6\u94a5。", "Save the URL and fields in this browser. Keep credentials out of the URL.");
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
      ? ui("\u6b64\u63a5\u53e3\u9700\u8981\u5bc6\u94a5，\u8bf7\u91cd\u65b0\u586b\u5199。\u5bc6\u94a5\u4e0d\u4f1a\u4fdd\u5b58。", "Re-enter the key for this source. Keys are never saved.")
      : ui("\u4e34\u65f6\u4f7f\u7528\u7684\u63a5\u53e3\u53ea\u5728\u5f53\u524d\u9875\u9762\u751f\u6548。\u4fdd\u5b58\u65f6\u4e0d\u4f1a\u8bb0\u5f55 API Key。", "Temporary sources last until reload. API keys are never saved.");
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
    if (!validUrl(profile.url)) return fail(ui("\u8bf7\u586b\u5199\u4e0d\u542b\u767b\u5f55\u4fe1\u606f\u7684 HTTPS \u5730\u5740，\u4f7f\u7528\u9ed8\u8ba4\u7aef\u53e3。", "Use an HTTPS URL without sign-in information on the default port."));
    const url = new URL(profile.url);
    if ([...url.searchParams.keys()].some((name) => /^(?:.*[_-])?(?:key|apikey|token|password|secret|authorization|signature|auth|accesskey|accesstoken)$/i.test(name) ||
        (profile.auth === "query" && name === profile.key_param)) ||
        (key && Object.values(profile).some((value) => value.includes(key)))) {
      return fail(ui("\u8bf7\u79fb\u9664\u5730\u5740\u6216\u5176\u4ed6\u5b57\u6bb5\u4e2d\u7684\u51ed\u636e，\u5728\u4e0b\u65b9 API Key \u680f\u5355\u72ec\u586b\u5199。", "Remove credentials from the URL and other fields. Enter them in the API key box."));
    }
    if (editing?.requires_key && !key) return fail(ui("\u8bf7\u91cd\u65b0\u8f93\u5165\u6b64\u63a5\u53e3\u7684 API Key。", "Re-enter the API key for this source."));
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
        return fail(ui("\u6b64\u6d4f\u89c8\u5668\u65e0\u6cd5\u4fdd\u5b58\u914d\u7f6e，\u8bf7\u68c0\u67e5\u5b58\u50a8\u6743\u9650\u6216\u5269\u4f59\u7a7a\u95f4。", "Cannot save. Check browser storage access and space."));
      }
      saved = updated;
    }
    active = { ...profile, api_key: key };
    message = persist ? ui("\u5df2\u4fdd\u5b58\u5e76\u9009\u7528。\u5237\u65b0\u540e\u53ef\u4ece\u5217\u8868\u91cd\u65b0\u9009\u7528。", "Saved and selected. Reselect it after reloading.") :
      ui("\u5df2\u4e34\u65f6\u9009\u7528，\u5237\u65b0\u540e\u6e05\u9664。", "Selected until reload.");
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
        if (!window.confirm(ui(`\u786e\u5b9a\u5220\u9664\u8865\u5145\u63a5\u53e3「${item.name}」？`, `Delete “${item.name}”?`))) return;
        const remaining = readSaved().filter((entry) => entry.id !== item.id);
        if (!safeStorageSet(storageKey, JSON.stringify(remaining))) return renderList(ui("\u5220\u9664\u5931\u8d25，\u8bf7\u68c0\u67e5\u6d4f\u89c8\u5668\u5b58\u50a8\u6743\u9650。", "Deletion failed. Check storage permission."));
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
    byId("externalEvidenceCustomTypes").label = ui("\u6211\u7684\u7c7b\u578b","My types");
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
