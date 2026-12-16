(() => {
  const STORAGE_KEY = "autologic-language-v1";
  const safeStorageGet = (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch (_error) {
      return null;
    }
  };
  const safeStorageSet = (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch (_error) {
      // Anonymous GitHub embeds the site in a sandbox without storage access.
    }
  };
  const host = window.location.hostname.toLowerCase();
  const isPublicAnonymousBuild = (
    host.endsWith(".github.io")
    || host === "anonymous.4open.science"
    || host.endsWith(".4open.science")
  );
  const preferred = safeStorageGet(STORAGE_KEY);
  const englishDemo = isPublicAnonymousBuild || location.protocol === "file:";
  let language = !englishDemo && preferred === "zh" ? "zh" : "en";

  // Match only complete UI captions from ui(zh,en), including ones first
  // rendered in English. Never reverse-translate arbitrary English prose.
  const labels = {en:new Map(), zh:new Map()};
  function ui(zh, en) {
    if (typeof zh === "string" && typeof en === "string" && zh !== en &&
        zh.length < 160 && en.length < 360 && /[A-Za-z]/.test(en) && /[\u3400-\u9fff]/.test(zh) && !/[\u3400-\u9fff]/.test(en)) {
      for (const [map, key, value] of [[labels.en,zh,en], [labels.zh,en,zh]]) {
        if (!map.has(key.trim())) {
          if (map.size >= 2048) map.delete(map.keys().next().value);
          map.set(key.trim(), value.trim());
        }
      }
    }
    return language === "en" ? en : zh;
  }

  function translateLabel(value, map) {
    const full = value.trim();
    if (!full) return value;
    if (map.has(full)) return value.replace(full, () => map.get(full));
    const caption = value.replace(/^[\s⇄←◇◷⊕]+|[\s→↗›·]+$/gu,"");
    const label = map.get(caption);
    return label ? value.replace(caption, () => label) : value;
  }

  const exact = new Map(Object.entries({
    "Top-K \u515c\u5e95（0 \u5173\u95ed）": "Fallback top-K (0 disables)",
    "Top-K（0 \u5173）": "Top-K (0 disables)",
    "\u7bc7\u5e45 ·": "Length ·",
    "\u62a5\u544a\u7bc7\u5e45": "Report length",
    "\u603b\u5b57\u6570\u4f1a\u6309\u5b9e\u9645\u5199\u4f5c\u72b6\u6001\u6570\u91cf\u52a8\u6001\u5206\u914d\u5230\u5404\u6bb5。": "The word budget is distributed across the selected sections.",
    "\u914d\u7f6e\u6a21\u578b\u4e0e\u6570\u636e\u6e90 API": "Configure model and data APIs",
    "\u8bbe\u7f6e\u62a5\u544a\u7bc7\u5e45": "Set report length",
    "\u9009\u62e9\u62a5\u544a\u7bc7\u5e45": "Choose report length",
    "\u6bcf\u6279\u53ea\u653e\u540c\u4e00\u5f52\u7eb3\u5bf9\u8c61\u7684\u6837\u672c，\u7cfb\u7edf\u6309\u6587\u6863\u4e2d\u7684\u7ae0\u8282\u548c\u987a\u5e8f\u5f52\u7eb3\u5199\u4f5c\u7ed3\u6784。": "Use one field, institution or author per batch. The system learns the structure from section titles and order.",
    "\u5f52\u7eb3\u5bf9\u8c61": "Learn from",
    "\u673a\u6784": "Institution",
    "\u4f5c\u8005": "Author",
    "\u9886\u57df\u540d\u79f0（\u53ef\u9009）": "Field (optional)",
    "\u5982：\u534a\u5bfc\u4f53\u884c\u4e1a\u7814\u7a76": "e.g. Semiconductor research",
    "\u6309\u4f5c\u8005\u5f52\u7eb3\u65f6\u53ea\u4e0a\u4f20\u540c\u4e00\u4f5c\u8005\u7684\u4f5c\u54c1，\u6309\u673a\u6784\u5f52\u7eb3\u65f6\u53ea\u4e0a\u4f20\u8be5\u673a\u6784\u7684\u62a5\u544a。": "For an author or institution, use samples from that author or institution only.",
    "\u4e0a\u4f20\u6a21\u677f\u6784\u5efa\u7684 DFA": "DFA from uploaded templates",
    "\u6570\u503c\u6761\u4ef6\u793a\u4f8b　NVDA.pct_change > 0%　\u5229\u7387\u53d8\u5316 ≥ 10 bp": "Examples　NVDA.pct_change > 0%　Rate change ≥ 10 bp",
    "\u6570\u503c\u6761\u4ef6\u540c\u65f6\u6210\u7acb\u65f6，\u4f18\u5148\u7ea7\u6570\u5b57\u5c0f\u7684\u4f18\u5148。\u540c\u7ea7\u6309\u8f6c\u79fb\u7f16\u53f7\u6392\u5e8f。\u7559\u7a7a\u6dfb\u52a0\u76f4\u63a5\u8f6c\u79fb，\u7f3a\u6570\u636e\u65f6\u4e0d\u4f1a\u81ea\u52a8\u8d70\u9ed8\u8ba4\u5206\u652f。": "Lower priority numbers win. Ties use transition IDs. Leave blank for a direct transition. Missing data does not trigger the default branch.",
    "\u4f8b\u5982 \u6da8\u8dcc\u5e45 > 0%": "e.g. price change > 0%",
    "\u9009\u62e9\u751f\u6210\u4f7f\u7528\u7684 DFA": "Select the writing DFA",
    "0 \u6761": "0 transitions",
    "\u6bb5\u843d\u8282\u70b9": "Section node",
    "\u5165\u53e3\u8282\u70b9": "Entry node",
    "\u4fdd\u5b58\u7ed3\u6784 · \u672a\u4fdd\u5b58": "Save structure · Unsaved",
    "\u6b63\u5728\u7f16\u8f91\u7528\u6237\u526f\u672c；\u4fee\u6539\u5c1a\u672a\u4fdd\u5b58\u5230\u672c\u673a。": "You have unsaved changes to your copy.",
    "\u5df2\u7ed1\u5b9a\u8bc1\u636e": "Evidence linked",
    "\u90e8\u5206\u7ed1\u5b9a": "Partially linked",
    "\u8bc1\u636e\u53d7\u963b": "Missing evidence",
    "\u9700\u590d\u6838": "Review required",
    "\u9ad8\u7f6e\u4fe1\u5ea6": "High confidence",
    "\u4f4e\u7f6e\u4fe1\u5ea6": "Low confidence",
    "\u65b0\u5efa\u4efb\u52a1": "New Task",
    "\u8fdb\u5165\u7cfb\u7edf": "Enter Studio",
    "\u540e\u7aef\u672a\u8fde\u63a5": "Backend Disconnected",
    "\u7b49\u5f85\u8fde\u63a5": "Waiting for Connection",
    "API \u79bb\u7ebf": "API Offline",
    "\u8bf7\u6c42\u5931\u8d25": "Request Failed",
    "\u9009\u62e9\u8981\u5bfc\u5165\u7684\u5782\u7c7b": "Select a domain to import",
    "\u8f6c\u79fb\u8d77\u70b9": "Transition source",
    "\u8f6c\u79fb\u7ec8\u70b9": "Transition target",
    "\u7528\u6237 DFA": "User DFA",
    "\u5207\u6362\u56fd\u9645\u7248": "Switch Language",
    "\u67e5\u770b\u79bb\u7ebf\u5168\u5c40\u5199\u4f5c DFA": "View Offline Global Writing DFA",
    "\u67e5\u770b\u5168\u5c40\u5199\u4f5c DFA": "View Global Writing DFA",
    "\u6211\u7684 DFA": "My DFA",
    "\u4e0a\u4f20\u6a21\u677f\u6784\u5efa": "Build from Templates",
    "API \u914d\u7f6e": "API Settings",
    "\u5bc6\u94a5\u5b89\u5168": "Key security",
    "\u5bc6\u94a5\u7531\u540e\u7aef\u79c1\u6709\u914d\u7f6e\u6587\u4ef6\u4fdd\u5b58，\u9875\u9762\u53ea\u663e\u793a\u8131\u654f\u4fe1\u606f。\u90e8\u7f72\u5230\u670d\u52a1\u5668\u65f6\u8bf7\u4f7f\u7528 HTTPS，\u5e76\u8bbe\u7f6e\u7ba1\u7406\u4ee4\u724c。": "Keys are stored privately on the backend. Only masked values are displayed. Use HTTPS and an admin token for server deployments.",
    "\u914d\u7f6e\u7c7b\u522b": "Configuration categories",
    "\u4ee4\u724c\u4ec5\u7528\u4e8e\u672c\u6b21\u4fdd\u5b58。": "The token is only used for this save.",
    "\u6a21\u578b\u670d\u52a1\u5546": "Model providers",
    "\u4f7f\u7528\u5386\u53f2\u5929\u6c14\u63a5\u53e3\u65f6，\u7ed3\u675f\u65e5\u671f\u81f3\u5c11\u63d0\u524d 5 \u5929。": "The end date for historical weather must be at least five days ago.",
    "\u8bc1\u636e\u63a5\u53e3": "Evidence sources",
    "\u8bc1\u636e\u6765\u6e90\u5206\u7c7b": "Source categories",
    "\u53d6\u6d88\u9009\u7528": "Deselect",
    "\u8fd4\u56de\u5de5\u4f5c\u53f0": "Back to studio",
    "\u91cd\u8bd5": "Retry",
    "\u5b8c\u6210\u5e76\u8fd4\u56de\u5de5\u4f5c\u53f0": "Done and return to studio",
    "\u8fd4\u56de\u8bc1\u636e\u63a5\u53e3": "Back to evidence sources",
    "← \u8fd4\u56de\u63a5\u53e3\u5217\u8868": "← Back to sources",
    "＋ \u65b0\u589e\u8865\u5145\u63a5\u53e3": "+ Add supplemental source",
    "\u672c\u6b21\u62a5\u544a": "Report selection",
    "\u5185\u7f6e\u6570\u636e\u6e90": "Built-in source",
    "\u8865\u5145\u63a5\u53e3": "Supplemental source",
    "\u63a5\u53e3\u4e0e\u6570\u636e\u7c7b\u578b": "Endpoint and data type",
    "\u5b57\u6bb5\u6620\u5c04": "Field mapping",
    "\u53ef\u67e5\u8be2\u7696\u5317\u4e94\u5e02\u7684\u5386\u53f2\u6c14\u6e29、\u964d\u6c34\u548c\u964d\u96ea。\u4f7f\u7528\u65f6\u8bf7\u5355\u72ec\u9009\u62e9\u6b64\u63a5\u53e3，\u7ed3\u675f\u65e5\u671f\u81f3\u5c11\u63d0\u524d 5 \u5929。": "Historical temperature, precipitation and snowfall for five cities in northern Anhui. Select it explicitly and end the range at least five days ago.",
    "\u5173\u95ed\u8bc1\u636e\u63a5\u53e3": "Close evidence sources",
    "\u5185\u7f6e\u63a5\u53e3": "Built-in sources",
    "\u7ba1\u7406\u5185\u7f6e\u914d\u7f6e": "Manage settings",
    "\u672c\u6b21\u4f7f\u7528": "For this report",
    "\u6211\u7684\u8865\u5145\u63a5\u53e3": "My supplemental sources",
    "＋ \u65b0\u589e\u63a5\u53e3": "+ Add source",
    "\u67e5\u770b\u8865\u5145\u63a5\u53e3": "View supplemental sources",
    "\u67e5\u770b\u8be6\u60c5": "View details",
    "\u91cd\u65b0\u751f\u6210\u5f53\u524d\u62a5\u544a": "Regenerate current report",
    "\u63a5\u53e3\u540d\u79f0（\u9009\u586b）": "Source name (optional)",
    "\u4f8b\u5982 \u7696\u5317\u9010\u65e5\u6c14\u6e29": "e.g. Daily temperatures in northern Anhui",
    "\u8fd4\u56de\u5217\u8868": "Back to list",
    "\u4e34\u65f6\u4f7f\u7528": "Use temporarily",
    "\u4fdd\u5b58\u5e76\u4f7f\u7528": "Save and use",
    "\u4e0d\u8c03\u7528\u5185\u7f6e\u8bc1\u636e\u6e90": "No built-in source",
    "\u5982 apikey": "e.g. apikey",
    "\u5982 date \u6216 time": "e.g. date or time",
    "\u5982 close": "e.g. close",
    "\u5982 results \u6216 daily": "e.g. results or daily",
    "\u5982 close, volume": "e.g. close, volume",
    "\u5982 \u4eb3\u5dde\u6c14\u6e29（℃）\u6216 XAU/USD \u73b0\u8d27（\u7f8e\u5143/\u76ce\u53f8）": "e.g. Bozhou temperature (°C) or XAU/USD spot (USD/oz)",
    "HTTPS \u63a5\u53e3\u5730\u5740": "HTTPS endpoint URL",
    "\u652f\u6301\u8fd4\u56de JSON \u6216 CSV \u7684 GET \u63a5\u53e3。\u65e5\u671f\u53c2\u6570\u53ef\u7528 {start_date} \u548c {end_date}。\u5bc6\u94a5\u8bf7\u5355\u72ec\u586b\u5199。": "GET endpoints must return JSON or CSV. Use {start_date} and {end_date} for dates. Enter the API key separately.",
    "API Key（\u516c\u5f00\u63a5\u53e3\u53ef\u7559\u7a7a）": "API key (optional for public endpoints)",
    "\u8ba4\u8bc1\u65b9\u5f0f": "Authentication method",
    "URL \u67e5\u8be2\u53c2\u6570": "URL query parameter",
    "\u5bc6\u94a5\u53c2\u6570\u540d": "API key parameter name",
    "\u8bc1\u636e\u7c7b\u578b": "Evidence type",
    "\u6211\u7684\u7c7b\u578b": "My types",
    "＋ \u65b0\u589e\u7c7b\u578b": "+ Add type",
    "\u7c7b\u578b\u540d\u79f0": "Type name",
    "\u5982 \u5730\u9762\u6c14\u8c61\u7ad9\u89c2\u6d4b": "e.g. Weather station observations",
    "\u6309\u54ea\u79cd\u6570\u636e\u5904\u7406": "Handle data as",
    "\u6b64\u6d4f\u89c8\u5668\u53ea\u8bb0\u4f4f\u7c7b\u578b\u540d\u79f0\u548c\u5904\u7406\u65b9\u5f0f。": "Only the type name and handling mode are saved in this browser.",
    "\u6dfb\u52a0\u5e76\u9009\u7528": "Add and select",
    "\u63a5\u53e3\u9700\u8981\u5bc6\u94a5\u65f6\u586b\u5199": "Authentication for endpoints that require a key",
    "\u53c2\u8003\u8d44\u6599": "Reference material",
    "\u5386\u53f2\u65f6\u5e8f\u6570\u636e": "Historical time series",
    "\u9884\u6d4b\u6570\u636e": "Forecast data",
    "\u9ec4\u91d1\u4ef7\u683c\u5e8f\u5217": "Gold price series",
    "JSON \u8bb0\u5f55\u8def\u5f84（\u53ef\u9009）": "JSON record path (optional)",
    "\u65e5\u671f\u5b57\u6bb5（\u5fc5\u586b）": "Date field (required)",
    "\u65e5\u671f\u5b57\u6bb5（\u53ef\u9009）": "Date field (optional)",
    "\u4fdd\u7559\u5b57\u6bb5（\u53ef\u9009，\u9017\u53f7\u5206\u9694）": "Fields to keep (optional, comma-separated)",
    "\u6570\u636e\u5bf9\u8c61\u548c\u5355\u4f4d": "Data subject and units",
    "\u4ef7\u683c\u5b57\u6bb5": "Price field",
    "\u8865\u5145\u540e\u91cd\u65b0\u751f\u6210\u5f53\u524d\u62a5\u544a": "Regenerate this report with the supplemental source",
    "\u5b8c\u6210": "Done",
    "API \u914d\u7f6e\u72b6\u6001": "API settings status",
    "\u5173\u95ed API \u914d\u7f6e": "Close API Settings",
    "\u5bc6\u94a5\u53ea\u63d0\u4ea4\u7ed9\u672c\u673a\u540e\u7aef\u5e76\u4fdd\u5b58\u5230\u79c1\u6709\u914d\u7f6e\u6587\u4ef6；\u5df2\u4fdd\u5b58\u7684\u5b8c\u6574\u5bc6\u94a5\u4e0d\u4f1a\u8fd4\u56de\u6d4f\u89c8\u5668。": "Credentials are sent only to the backend and saved in a private configuration file. Saved secrets are never returned to the browser.",
    "\u6b63\u5728\u8bfb\u53d6\u5f53\u524d\u914d\u7f6e……": "Loading current configuration…",
    "\u670d\u52a1\u5668\u914d\u7f6e\u7ba1\u7406\u4ee4\u724c": "Server Configuration Admin Token",
    "\u586b\u5199 SUBDFA_CONFIG_ADMIN_TOKEN": "Enter SUBDFA_CONFIG_ADMIN_TOKEN",
    "\u670d\u52a1\u5668\u90e8\u7f72\u5fc5\u987b\u9a8c\u8bc1\u7ba1\u7406\u4ee4\u724c；\u4ee4\u724c\u4ec5\u7528\u4e8e\u672c\u6b21\u4fdd\u5b58，\u4e0d\u5199\u5165\u6d4f\u89c8\u5668\u5b58\u50a8。": "Server deployments require the admin token. It is used only for this save and is not stored in the browser.",
    "\u6b63\u6587\u751f\u6210\u6a21\u578b": "Report Generation Model",
    "\u8bed\u4e49 Embedding": "Semantic Embedding",
    "\u5e02\u573a\u6570\u636e\u63a5\u53e3": "Market Data APIs",
    "\u8bc1\u636e\u6570\u636e\u63a5\u53e3": "Evidence Data APIs",
    "\u5f53\u524d\u542f\u7528\u7684\u751f\u6210\u6a21\u578b": "Active Generation Model",
    "\u53ef\u4ee5\u540c\u65f6\u4fdd\u5b58\u591a\u5957\u914d\u7f6e；\u4e0b\u62c9\u6846\u51b3\u5b9a\u751f\u6210\u62a5\u544a\u65f6\u5b9e\u9645\u4f7f\u7528\u54ea\u4e00\u5957。": "Save multiple profiles and use the selector to choose which one generates reports.",
    "\u8c46\u5305 / Volcengine": "Doubao / Volcengine",
    "\u81ea\u5b9a\u4e49\u517c\u5bb9\u63a5\u53e3": "Custom Compatible API",
    "\u5f53\u524d\u542f\u7528\u7684\u8bed\u4e49\u6a21\u578b": "Active Embedding Model",
    "\u963f\u91cc\u4e91\u767e\u70bc / DashScope": "Alibaba Cloud / DashScope",
    "\u8c46\u5305 Embedding": "Doubao Embedding",
    "\u667a\u8c31 Embedding": "Zhipu Embedding",
    "\u8bed\u4e49\u6a21\u578b\u7528\u4e8e\u67e5\u8be2\u4e0e\u5199\u4f5c\u72b6\u6001\u5339\u914d；\u5173\u95ed“\u8fdc\u7a0b\u8bed\u4e49\u5d4c\u5165”\u65f6\u4ecd\u4f7f\u7528\u672c\u5730\u54c8\u5e0c\u8868\u793a。": "The embedding model matches queries to writing states. When remote embeddings are disabled, local hash vectors are used.",
    "\u9ed8\u8ba4\u8bc1\u636e\u6e90": "Default Evidence Source",
    "\u8fd9\u91cc\u8bbe\u7f6e\u4ea4\u4ed8\u540e\u7684\u9ed8\u8ba4\u503c；\u6bcf\u6b21\u751f\u6210\u4ecd\u53ef\u5728\u8fd0\u884c\u914d\u7f6e\u4e2d\u4e34\u65f6\u5207\u6362。": "This sets the delivery default; each report can still override it in Runtime Settings.",
    "\u4e0d\u8c03\u7528\u5e02\u573a\u6570\u636e": "Disable Market Data",
    "\u542f\u7528 AkShare": "Enable AkShare",
    "AkShare \u65e0\u9700 API Key，\u5b89\u88c5\u4f9d\u8d56\u540e\u5373\u53ef\u76f4\u63a5\u68c0\u7d22\u516c\u5f00\u5e02\u573a\u6570\u636e。": "AkShare requires no API key and can retrieve public market data once installed.",
    "\u672a\u68c0\u67e5": "Not checked",
    "\u6a21\u578b\u540d\u79f0": "Model Name",
    "\u63a5\u53e3\u5730\u5740": "Base URL",
    "\u7559\u7a7a\u5219\u4fdd\u6301\u73b0\u6709\u5bc6\u94a5": "Leave blank to keep the current key",
    "\u6e05\u9664\u5df2\u4fdd\u5b58\u7684\u6b63\u6587\u6a21\u578b\u5bc6\u94a5": "Remove the saved report-model key",
    "\u6e05\u9664\u5df2\u4fdd\u5b58\u7684\u8bed\u4e49\u6a21\u578b\u5bc6\u94a5": "Remove the saved embedding key",
    "\u7559\u7a7a\u5219\u4fdd\u6301\u73b0\u6709 Token": "Leave blank to keep the current token",
    "\u6e05\u9664\u5df2\u4fdd\u5b58\u7684 Tushare Token": "Remove the saved Tushare token",
    "AkShare \u65e0\u9700\u5bc6\u94a5，\u5b89\u88c5\u4f9d\u8d56\u540e\u5373\u53ef\u4f7f\u7528。": "AkShare requires no key and is available after its dependency is installed.",
    "\u542f\u7528 iFinD": "Enable iFinD",
    "\u7528\u6237\u540d": "Username",
    "\u5bc6\u7801": "Password",
    "\u7559\u7a7a\u5219\u4fdd\u6301\u73b0\u6709\u5bc6\u7801": "Leave blank to keep the current password",
    "\u6e05\u9664\u5df2\u4fdd\u5b58\u7684 iFinD \u8d26\u53f7\u548c\u5bc6\u7801": "Remove the saved iFinD username and password",
    "\u5b89\u5168\u63d0\u793a": "Security Note",
    "\u4e0d\u8981\u4f7f\u7528\u4ed6\u4eba\u7684\u5bc6\u94a5。\u670d\u52a1\u5668\u90e8\u7f72\u65f6\u8bf7\u901a\u8fc7 HTTPS \u8bbf\u95ee，\u5e76\u8bbe\u7f6e\u9ad8\u5f3a\u5ea6\u7684 SUBDFA_CONFIG_ADMIN_TOKEN。": "Use only credentials you own. For server deployments, use HTTPS and set a strong SUBDFA_CONFIG_ADMIN_TOKEN.",
    "\u53d6\u6d88": "Cancel",
    "\u4fdd\u5b58\u5e76\u7acb\u5373\u5e94\u7528": "Save and Apply",
    "\u6700\u8fd1\u4efb\u52a1": "Recent Tasks",
    "\u8fd0\u884c\u914d\u7f6e": "Runtime Settings",
    "\u62a5\u544a\u9886\u57df": "Report Domain",
    "\u81ea\u52a8\u8bc6\u522b": "Auto Detect",
    "\u8d35\u91d1\u5c5e / \u6709\u8272": "Precious & Base Metals",
    "\u5b8f\u89c2": "Macro",
    "\u68c9\u82b1": "Cotton",
    "\u519c\u4ea7\u54c1": "Agriculture",
    "\u533b\u7597": "Health",
    "\u6cd5\u5f8b": "Law",
    "\u6c14\u8c61": "Weather",
    "\u5199\u4f5c\u6a21\u5f0f\u9891\u7387\u9608\u503c θ": "Writing-pattern frequency θ",
    "\u9ad8\u7ea7\u53c2\u6570": "Advanced Parameters",
    "\u72b6\u6001\u5339\u914d\u9608\u503c τ": "State match threshold τ",
    "\u5e02\u573a\u8bc1\u636e\u6e90": "Market Evidence Source",
    "\u8bc1\u636e\u6570\u636e\u6e90": "Evidence Data Source",
    "Open-Meteo ERA5（\u5386\u53f2\u5929\u6c14）": "Open-Meteo ERA5 (Historical Weather)",
    "\u81ea\u52a8\u9009\u62e9（AkShare + Tushare）": "Auto Select (AkShare + Tushare)",
    "\u81ea\u52a8\u9009\u62e9（\u56fd\u5185\u4e0e\u5168\u7403\u5e02\u573a）": "Auto (China and global markets)",
    "\u5168\u7403\u5e02\u573a\u4e0e\u65b0\u95fb": "Global markets & news",
    "\u9009\u586b。\u67e5\u8be2\u7f8e\u56fd\u5229\u7387\u7684\u5386\u53f2\u53d1\u5e03\u7248\u672c。": "Optional. Access vintage US rate observations.",
    "\u9009\u586b。\u914d\u7f6e\u540e\u4f1a\u6269\u5c55\u65b0\u95fb\u68c0\u7d22\u5e76\u6d88\u8017\u8d26\u6237\u989d\u5ea6。\u53ef\u5728\u8bc1\u636e\u63a5\u53e3\u9875\u505c\u7528。": "Optional. Enables extra news searches and uses account credits. Disable in Evidence sources.",
    "\u6e05\u9664\u5df2\u4fdd\u5b58\u7684\u5bc6\u94a5": "Clear saved key",
    "\u79bb\u7ebf\u6f14\u793a": "Offline Demo",
    "\u8bed\u4e49 Embedding": "Semantic Embedding",
    "\u91cd\u65b0\u8bf1\u5bfc\u5168\u5c40\u5199\u4f5c DFA": "Re-induce Global Writing DFA",
    "\u5ffd\u7565\u672c\u5730\u5168\u5c40\u5199\u4f5c DFA \u7f13\u5b58": "Ignore Local Global Writing DFA Cache",
    "\u6b63\u5728\u68c0\u67e5\u670d\u52a1": "Checking Services",
    "\u670d\u52a1\u5df2\u8fde\u63a5": "Services Connected",
    "\u5199\u4f5c DFA": "Writing DFA",
    "\u8bc1\u636e\u6e90": "Evidence Source",
    "\u672c\u5730\u6750\u6599": "Local Materials",
    "\u7b49\u5f85\u4efb\u52a1": "Waiting for Task",
    "\u8bc1\u636e\u9a71\u52a8\u62a5\u544a\u5de5\u4f5c\u53f0": "Evidence-Driven Report Workspace",
    "\u8fde\u63a5\u4e2d": "Connecting",
    "GitHub Pages \u5728\u7ebf\u4ea4\u4e92\u6f14\u793a\u7248": "GitHub Pages Interactive Demo",
    "\u53ef\u76f4\u63a5\u4f53\u9a8c DFA \u6784\u5efa、\u72b6\u6001\u5339\u914d、Sub-DFA \u4e0e\u62a5\u544a\u7ec4\u88c5；\u6a21\u677f\u6784\u5efa\u8bb0\u5f55\u4fdd\u5b58\u5728\u5f53\u524d\u6d4f\u89c8\u5668\u6570\u636e\u5e93\u4e2d，\u5b9e\u65f6\u5e02\u573a\u6570\u636e\u4e0e AI \u7ed3\u8bba\u9700\u8981\u90e8\u7f72 Python \u540e\u7aef。": "Try DFA construction, state matching, Sub-DFA construction, and report assembly directly. Template-built DFA records stay in this browser database; live market data and AI conclusions require the Python backend.",
    "\u5c55\u793a\u7248\u76f8\u5173\u94fe\u63a5": "Showcase Links",
    "\u67e5\u770b\u5b8c\u6574\u6e90\u7801": "View Full Source",
    "\u672c\u5730\u542f\u52a8\u8bf4\u660e": "Local Setup Guide",
    "\u8ba9\u8bc1\u636e\u51b3\u5b9a\u62a5\u544a\u7684\u4e0b\u4e00\u6b65": "Let Evidence Determine the Next Step",
    "\u5168\u5c40\u5199\u4f5c DFA": "Global Writing DFA",
    "\u5bf9\u8bdd\u89e3\u6790": "Query Parsing",
    "\u72b6\u6001\u5339\u914d": "State Matching",
    "Query-Specific Sub-DFA": "Query-Specific Sub-DFA",
    "\u6570\u636e\u8bc1\u636e": "Data Evidence",
    "\u6570\u636e\u4e0e\u8bc1\u636e": "Data & Evidence",
    "\u62a5\u544a\u751f\u6210": "Report Generation",
    "\u9ec4\u91d1\u5468\u62a5": "Gold Weekly",
    "\u6709\u8272\u91d1\u5c5e\u8ddf\u8e2a": "Base Metals Tracker",
    "\u5b8f\u89c2\u4e13\u9898": "Macro Research",
    "\u9700\u6c42\u8303\u56f4": "Research Scope",
    "\u65f6\u95f4\u8303\u56f4": "Time Range",
    "\u5199\u4f5c\u72b6\u6001\u7ea6\u675f（\u53ef\u9009）": "Writing-State Constraints (Optional)",
    "\u5982：\u98ce\u9669\u63d0\u793a；\u7559\u7a7a\u5219\u7531 DFA \u6839\u636e\u67e5\u8be2\u4e0e\u8bc1\u636e\u9009\u62e9 writing states": "e.g. Risk Factors; leave blank for the DFA to select writing states from the query and evidence",
    "\u9009\u62e9\u793a\u4f8b": "Select Example",
    "\u8bc1\u636e\u9a71\u52a8": "Evidence Driven",
    "\u7cfb\u7edf\u5199\u4f5c DFA": "System Writing DFA",
    "\u6211\u7684 DFA · \u5b8f\u89c2\u7814\u7a76 · \u81ea\u5b9a\u4e49 DFA": "My DFA · Macro Research · Custom DFA",
    "\u6309\u5782\u7c7b\u81ea\u52a8\u9009\u62e9": "Auto-select by domain",
    "\u7ed3\u6784": "Structure",
    "\u5747\u8861": "Balanced",
    "\u6838\u5fc3": "Core",
    "\u5168\u9762": "Comprehensive",
    "\u8f93\u5165\u62a5\u544a\u4e3b\u9898、\u76ee\u6807\u8bfb\u8005\u548c\u5173\u6ce8\u91cd\u70b9": "Enter the report topic, target audience, and key focus",
    "\u53d1\u9001\u5e76\u751f\u6210\u62a5\u544a": "Send and Generate Report",
    "Enter \u53d1\u9001 · Shift+Enter \u6362\u884c": "Enter to send · Shift+Enter for a new line",
    "\u9009\u62e9\u751f\u6210\u62a5\u544a\u4f7f\u7528\u7684\u5199\u4f5c DFA": "Choose the writing DFA used to generate the report",
    "\u9009\u62e9\u751f\u6210\u62a5\u544a\u4f7f\u7528\u7684 DFA": "Choose the DFA used to generate the report",
    "\u9009\u62e9\u751f\u6210\u4f7f\u7528\u7684\u5199\u4f5c DFA": "Choose the writing DFA used for generation",
    "\u8bbe\u7f6e DFA \u72b6\u6001\u8986\u76d6\u8303\u56f4": "Configure DFA State Coverage",
    "\u9009\u62e9 DFA \u72b6\u6001\u8986\u76d6\u8303\u56f4": "Select DFA State Coverage",
    "\u672c\u6b21\u751f\u6210\u4f7f\u7528\u7684\u5199\u4f5c DFA": "Writing DFA Used for This Run",
    "\u672c\u6b21\u751f\u6210\u4f7f\u7528\u7684 DFA": "DFA Used for This Run",
    "DFA \u6765\u6e90": "DFA Source",
    "\u5199\u4f5c DFA \u6765\u6e90": "Writing DFA Source",
    "\u7cfb\u7edf\u5199\u4f5c DFA · \u6309\u5782\u7c7b\u81ea\u52a8\u9009\u62e9": "System Writing DFA · Auto-select by domain",
    "\u7ba1\u7406 / \u6784\u5efa\u6211\u7684 DFA": "Manage / Build My DFA",
    "\u624b\u52a8\u6784\u5efa / \u7f16\u8f91": "Build / Edit Manually",
    "\u4e0a\u4f20\u6a21\u677f\u81ea\u52a8\u6784\u5efa": "Build from Uploaded Templates",
    "DFA \u72b6\u6001\u8986\u76d6\u8303\u56f4": "DFA State Coverage",
    "\u9891\u7387\u9608\u503c θ": "Frequency Threshold θ",
    "\u5339\u914d\u9608\u503c τ": "Match Threshold τ",
    "\u5173\u95ed": "Close",
    "\u79bb\u7ebf\u5168\u5c40\u5199\u4f5c DFA": "Offline Global Writing DFA",
    "\u8bfb\u53d6\u672c\u5730\u5df2\u8bf1\u5bfc\u7684\u5199\u4f5c\u7ed3\u6784。": "Load the locally induced writing structure.",
    "\u62a5\u544a\u9886\u57df": "Report Domain",
    "\u5207\u6362\u7ed3\u6784": "Switch Structure",
    "DFA \u663e\u793a\u63a7\u5236": "DFA View Controls",
    "\u7f29\u5c0f DFA": "Zoom Out DFA",
    "\u653e\u5927 DFA": "Zoom In DFA",
    "\u9002\u5e94\u7a97\u53e3": "Fit to Window",
    "\u653e\u5927\u753b\u5e03": "Expand Canvas",
    "\u6211\u7684\u5782\u7c7b\u7ed3\u6784": "My Domain Structures",
    "\u5bfc\u5165\u7cfb\u7edf\u5782\u7c7b": "Import a System Domain",
    "\u5bfc\u5165\u4e3a\u6211\u7684 DFA": "Import as My DFA",
    "\u5bfc\u5165\u521b\u5efa\u72ec\u7acb\u526f\u672c，\u4e0d\u4fee\u6539\u7cfb\u7edf\u8bad\u7ec3\u6a21\u677f。": "Importing creates an independent copy and does not modify the system template.",
    "\u8fd8\u6ca1\u6709\u7528\u6237 DFA": "No User DFA Yet",
    "\u9009\u62e9\u4e00\u4e2a\u6bb5\u843d\u8282\u70b9": "Select a Section Node",
    "\u70b9\u51fb\u5de6\u4fa7\u8282\u70b9，\u67e5\u770b\u8be5\u6bb5\u843d\u7684\u6267\u884c\u8f68\u8ff9。": "Select a node on the left to inspect its section-level execution trace.",
    "\u4ece\u5de6\u4fa7\u9009\u62e9\u4e00\u4e2a\u7cfb\u7edf\u5782\u7c7b\u5bfc\u5165，\u5373\u53ef\u5f00\u59cb\u6784\u5efa\u81ea\u5df1\u7684\u6bb5\u843d\u72b6\u6001\u673a。": "Import a system domain from the left to start building your own paragraph state machine.",
    "DFA \u540d\u79f0": "DFA Name",
    "＋ \u6dfb\u52a0\u6bb5\u843d": "+ Add Section",
    "\u4fdd\u5b58\u7ed3\u6784": "Save Structure",
    "\u5220\u9664": "Delete",
    "\u57fa\u7840\u5782\u7c7b": "Base Domain",
    "\u6bb5\u843d\u72b6\u6001": "Section States",
    "\u72b6\u6001\u8f6c\u79fb": "State Transitions",
    "\u6750\u6599\u89c4\u5219": "Material Rules",
    "\u8282\u70b9\u540d\u79f0": "Node Name",
    "\u5199\u4f5c\u89c4\u5219": "Writing Rules",
    "\u4ef7\u683c\u8d70\u52bf (market.price)": "Price trend (market.price)",
    "\u63cf\u8ff0\u8be5\u6bb5\u843d\u5e94\u8be5\u5982\u4f55\u751f\u6210": "Describe how to write this section",
    "\u70b9\u51fb\u7ed3\u6784\u56fe\u4e2d\u7684\u8282\u70b9\u5f00\u59cb\u7f16\u8f91": "Select a node in the graph to edit it.",
    "\u6682\u65e0\u72b6\u6001\u8f6c\u79fb": "No transitions yet",
    "\u5220\u9664\u8fd9\u6761\u8f6c\u79fb": "Remove transition",
    "\u6750\u6599\u8981\u6c42": "Material Requirements",
    "\u6bcf\u884c\u4e00\u9879": "One per line",
    "\u5220\u9664\u8be5\u6bb5\u843d\u8282\u70b9": "Delete This Section Node",
    "\u6dfb\u52a0\u8f6c\u79fb": "Add Transition",
    "\u5173\u95ed\u6211\u7684 DFA": "Close My DFA",
    "\u7528\u6237 DFA \u4fdd\u5b58\u5728\u5f53\u524d\u6d4f\u89c8\u5668\u672c\u673a\u5b58\u50a8\u4e2d；\u7cfb\u7edf\u539f\u59cb\u5199\u4f5c DFA \u59cb\u7ec8\u4fdd\u6301\u53ea\u8bfb\u5e76\u53ef\u91cd\u65b0\u5bfc\u5165。": "User DFAs are stored locally in this browser. Original system writing DFAs remain read-only and can always be re-imported.",
    "\u4e0a\u4f20\u6a21\u677f\u81ea\u52a8\u6784\u5efa DFA": "Build a DFA from Templates",
    "\u4e0a\u4f20\u591a\u4efd\u540c\u7c7b\u62a5\u544a\u6216\u6a21\u677f，\u7cfb\u7edf\u5c06\u62bd\u53d6\u72b6\u6001、\u5bf9\u9f50\u8bed\u4e49\u5e76\u5f52\u7eb3\u7a33\u5b9a\u8f6c\u79fb。": "Upload reports or templates of the same type. The system extracts states, aligns semantics, and induces stable transitions.",
    "\u51c6\u5907\u6784\u5efa\u6750\u6599": "Prepare Source Templates",
    "\u5efa\u8bae\u4e0a\u4f20 2–10 \u4efd\u540c\u9886\u57df、\u540c\u62a5\u544a\u7c7b\u578b\u7684\u6837\u672c": "For best results, upload 2–10 samples from the same domain and report type",
    "\u6a21\u677f\u5206\u7c7b": "Template Category",
    "\u5468\u62a5\u6a21\u677f": "Weekly Report Template",
    "\u6708\u62a5\u6a21\u677f": "Monthly Report Template",
    "\u4e13\u9898\u62a5\u544a": "Special Report",
    "\u7b56\u7565\u62a5\u544a": "Strategy Report",
    "\u62a5\u544a\u9886\u57df": "Report Domain",
    "\u7a33\u5b9a\u6a21\u5f0f\u9608\u503c θ": "Stable-pattern Threshold θ",
    "\u9009\u62e9\u6587\u4ef6\u6216\u62d6\u5230\u8fd9\u91cc": "Choose Files or Drop Them Here",
    "\u652f\u6301 TXT、Markdown、CSV、JSON、HTML、Word、PPT、Excel \u548c PDF": "Supports TXT, Markdown, CSV, JSON, HTML, Word, PowerPoint, Excel, and PDF",
    "\u5c1a\u672a\u9009\u62e9\u6a21\u677f\u6587\u4ef6": "No template files selected",
    "\u5df2\u9009\u62e9 1 \u4e2a\u6587\u4ef6；\u540c\u7c7b\u6837\u672c\u8d8a\u591a，\u7a33\u5b9a\u72b6\u6001\u4e0e\u8f6c\u79fb\u8d8a\u5bb9\u6613\u88ab\u8bc6\u522b。": "1 file selected; additional samples make stable states and transitions easier to identify.",
    "\u79fb\u9664": "Remove",
    "\u600e\u6837\u83b7\u5f97\u66f4\u7a33\u5b9a\u7684 DFA？": "How to Build a More Stable DFA",
    "\u5f00\u59cb\u6784\u5efa DFA": "Start Building DFA",
    "\u6a21\u677f DFA \u5e93": "Template DFA Library",
    "\u6a21\u677f DFA": "Template DFA",
    "\u672a\u9009\u62e9 DFA": "No DFA Selected",
    "\u7b49\u5f85\u5f00\u59cb": "Waiting to Start",
    "\u6b63\u5728\u51c6\u5907\u6784\u5efa\u4efb\u52a1。": "Preparing the DFA build job.",
    "\u5168\u90e8\u9886\u57df": "All Domains",
    "\u641c\u7d22": "Search",
    "\u540d\u79f0\u6216\u5206\u7c7b": "Name or category",
    "\u5237\u65b0": "Refresh",
    "\u6784\u5efa\u5b8c\u6210\u7684 DFA \u4f1a\u6309\u9886\u57df\u548c\u5206\u7c7b\u4fdd\u5b58\u5728\u8fd9\u91cc。": "Completed DFAs are saved here by domain and category.",
    "\u5982：\u8d35\u91d1\u5c5e\u5468\u62a5 DFA": "e.g. Precious-Metals Weekly DFA",
    "\u5982：\u5468\u62a5 / \u7b56\u7565\u62a5\u544a": "e.g. Weekly Report / Strategy Report",
    "\u6837\u672c\u5c11\u65f6\u5efa\u8bae 0.20–0.35；\u6837\u672c\u591a\u65f6\u53ef\u63d0\u9ad8\u9608\u503c\u8fc7\u6ee4\u5076\u7136\u7ed3\u6784。": "Use 0.20–0.35 for small sample sets; raise the threshold with more samples to filter incidental structures.",
    "\u5355\u6587\u4ef6\u4e0d\u8d85\u8fc7 10 MB，\u4e00\u6b21\u6700\u591a 20 \u4e2a；\u626b\u63cf\u7248 PDF \u8bf7\u5148\u8fdb\u884c OCR。": "Maximum 10 MB per file and 20 files per upload; run OCR on scanned PDFs first.",
    "\u5c3d\u91cf\u4e0a\u4f20\u540c\u9886\u57df、\u540c\u673a\u6784\u6216\u540c\u62a5\u544a\u7c7b\u578b\u7684\u6a21\u677f。": "Upload templates from the same domain, organization, or report type whenever possible.",
    "\u4fdd\u7559\u7ae0\u8282\u6807\u9898\u548c\u6bb5\u843d\u987a\u5e8f，\u7cfb\u7edf\u4f1a\u636e\u6b64\u8bc6\u522b\u5199\u4f5c\u72b6\u6001。": "Preserve section headings and paragraph order so the system can identify writing states.",
    "\u81f3\u5c11\u4e24\u4efd\u6837\u672c\u6709\u52a9\u4e8e\u533a\u5206\u7a33\u5b9a\u7ed3\u6784\u4e0e\u5076\u7136\u6bb5\u843d。": "At least two samples help separate stable structures from incidental sections.",
    "\u6ca1\u6709\u7b26\u5408\u5f53\u524d\u7b5b\u9009\u6761\u4ef6\u7684\u6a21\u677f DFA。": "No template DFA matches the current filters.",
    "\u4ece\u7cfb\u7edf\u5782\u7c7b\u5bfc\u5165\u526f\u672c，\u81ea\u4e3b\u8c03\u6574\u6bb5\u843d\u72b6\u6001\u4e0e\u8f6c\u79fb\u7ed3\u6784。": "Import a system-domain copy and customize its section states and transitions.",
    "\u7528\u6237 DFA \u4fdd\u5b58\u5728\u5f53\u524d\u6d4f\u89c8\u5668\u672c\u673a\u5b58\u50a8\u4e2d；\u7cfb\u7edf\u539f\u59cb\u5168\u5c40\u5199\u4f5c DFA \u59cb\u7ec8\u4fdd\u6301\u53ea\u8bfb\u5e76\u53ef\u91cd\u65b0\u5bfc\u5165。": "User DFAs are stored locally in this browser. Original system Global Writing DFAs remain read-only and can always be re-imported.",
    "\u9886\u57df": "Domain",
    "\u672a\u5206\u7c7b\u6a21\u677f": "Uncategorized Templates",
    "\u9700\u590d\u6838": "Review Recommended",
    "\u6837\u672c": "Samples",
    "\u8f6c\u79fb": "Transitions",
    "\u9884\u89c8\u7ed3\u6784": "Preview Structure",
    "\u7528\u4e8e\u62a5\u544a\u751f\u6210": "Use for Report Generation",
    "\u590d\u5236\u540e\u7f16\u8f91": "Copy and Edit",
    "\u5f52\u6863": "Archive",
    "\u6e90\u6587\u4ef6": "Source Files",
    "\u5199\u4f5c\u72b6\u6001": "Writing States",
    "\u7a33\u5b9a\u8f6c\u79fb": "Stable Transitions",
    "\u8d28\u91cf\u63d0\u793a": "Quality Note",
    "\u5efa\u8bae\u4eba\u5de5\u590d\u6838": "Manual Review Recommended",
    "\u57fa\u4e8e\u6a21\u677f\u6784\u5efa\u7684 DFA": "DFA Built from Templates",
    "\u4efb\u52a1\u5165\u53e3": "Task Entry",
    "\u5b8f\u89c2\u4e0e\u653f\u7b56": "Macro & Policy",
    "\u4f9b\u7ed9\u5206\u6790": "Supply Analysis",
    "\u7ed3\u8bba\u4e0e\u5c55\u671b": "Conclusion & Outlook",
    "\u552f\u4e00\u7a33\u5b9a\u540e\u7ee7，\u76f4\u63a5\u8f6c\u79fb": "Only stable successor; direct transition",
    "\u7528\u6237\u610f\u56fe\u6216\u6a21\u677f\u8bc1\u636e\u9700\u8981": "User intent or template evidence requires",
    "\u5f00\u59cb\u6784\u5efa\u4e0b\u4e00\u4e2a DFA": "Build Another DFA",
    "1 \u4e2a\u7ed3\u6784": "1 structure",
    "\u6784\u5efa\u5b8c\u6210：4 \u4e2a\u72b6\u6001、6 \u6761\u8f6c\u79fb，\u5df2\u6309\u5206\u7c7b\u4fdd\u5b58。": "Build complete: 4 states, 6 transitions, saved by category.",
    "2026\u5e747\u67081\u65e5，\u5168\u56fdCPI\u540c\u6bd4\u4e0a\u6da80.5%，\u73af\u6bd4\u4e0b\u964d0.1%；2026\u5e747\u67081\u65e5，PPI\u540c\u6bd4\u4e0a\u6da83.5%": "On July 1, 2026, China CPI rose 0.5% YoY and fell 0.1% MoM; PPI rose 3.5% YoY.",
    "\u6587\u4ef6\u89e3\u6790": "File Parsing",
    "\u9886\u57df\u8bc6\u522b": "Domain Detection",
    "\u72b6\u6001\u5bf9\u9f50": "State Alignment",
    "\u8f6c\u79fb\u5f52\u7eb3": "Transition Induction",
    "\u5206\u7c7b\u4fdd\u5b58": "Categorized Storage",
    "\u6536\u8d77\u9884\u89c8": "Close Preview",
    "\u5173\u95ed\u6a21\u677f\u6784\u5efa\u5668": "Close Template Builder",
    "\u4f60\u7684\u95ee\u9898": "Your Request",
    "\u6b63\u5728\u542f\u52a8 AutoLogic": "Starting AutoLogic",
    "\u8fd0\u884c\u4e2d": "Running",
    "\u8df3\u5230\u7ed3\u679c": "Skip to Result",
    "Primary Output": "Primary Output",
    "\u751f\u6210\u62a5\u544a": "Generated Report",
    "\u7b49\u5f85\u751f\u6210": "Waiting to Generate",
    "\u590d\u5236\u62a5\u544a": "Copy Report",
    "\u4e0b\u8f7d Markdown \u62a5\u544a": "Download Markdown Report",
    "Query-Specific Sub-DFA \u4e0e\u6267\u884c\u8f68\u8ff9": "Query-Specific Sub-DFA & Execution Trace",
    "\u52a8\u6001\u6784\u5efa": "Dynamic Construction",
    "\u653e\u5927\u67e5\u770b Query-Specific Sub-DFA": "Expand Query-Specific Sub-DFA",
    "\u7b49\u5f85 Query-Specific Sub-DFA \u6784\u5efa": "Waiting for Query-Specific Sub-DFA",
    "\u5f53\u524d\u6784\u5efa\u5bf9\u8c61": "Current Construction Target",
    "\u521d\u59cb\u5316\u5168\u5c40\u5199\u4f5c DFA": "Initialize Global Writing DFA",
    "\u6784\u5efa\u4f9d\u636e": "Construction Basis",
    "\u5f53\u524d\u4ea7\u51fa": "Current Output",
    "\u7b49\u5f85\u89e3\u6790\u7528\u6237\u5bf9\u8bdd": "Waiting to Parse the User Request",
    "\u7b49\u5f85\u6784\u5efa\u672c\u6b21 Query-Specific Sub-DFA": "Waiting to Build This Query-Specific Sub-DFA",
    "\u8fd0\u884c\u660e\u7ec6\u4e0e\u6570\u636e\u6765\u6e90": "Runtime Details & Data Sources",
    "\u7ee7\u7eed\u8c03\u6574\u62a5\u544a": "Refine Report",
    "\u53d1\u9001\u4fee\u6539\u8981\u6c42": "Send Revision Request",
    "\u5b8c\u6574\u62a5\u544a": "Full Report",
    "\u62a5\u544a\u7ec4\u88c5\u5b8c\u6210": "Report Assembly Complete",
    "\u5df2\u5b8c\u6210": "Complete",
    "\u56de\u770b": "Review",
    "\u6267\u884c\u4e2d": "Executing",
    "\u6b63\u5728\u6267\u884c": "Executing",
    "\u7b49\u5f85\u6267\u884c": "Waiting",
    "\u5df2\u5b8c\u6210": "Complete",
    "\u8bfb\u53d6\u6211\u7684 DFA": "Load My DFA",
    "\u8bfb\u53d6\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA": "Load System Global Writing DFA",
    "\u8f7d\u5165\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA": "Load System Global Writing DFA",
    "\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA": "System Global Writing DFA",
    "\u7cfb\u7edf\u7ed3\u6784": "System Structure",
    "\u7528\u6237\u7ed3\u6784": "User Structure",
    "\u62a5\u544a\u4efb\u52a1": "Report Task",
    "\u67e5\u8be2\u4e13\u7528\u62a5\u544a": "Query-Specific Report",
    "\u5f53\u524d\u5bf9\u8bdd\u7ea6\u675f": "Current Query Constraints",
    "\u6784\u5efa\u672c\u6b21 Query-Specific Sub-DFA": "Build This Query-Specific Sub-DFA",
    "\u672c\u6b21 Query-Specific Sub-DFA": "This Query-Specific Sub-DFA",
    "\u5f53\u524d Sub-DFA": "Current Sub-DFA",
    "Query-Specific Sub-DFA \u6784\u5efa\u6b65\u9aa4": "Query-Specific Sub-DFA Construction Steps",
    "\u89e3\u6790\u5f53\u524d\u5bf9\u8bdd": "Parse Current Query",
    "\u8ba1\u7b97 Query \u4e0e\u72b6\u6001\u7684\u8bed\u4e49\u5339\u914d": "Match Query Semantics to States",
    "\u7b5b\u9009\u547d\u4e2d\u72b6\u6001": "Filter Matched States",
    "\u5408\u5e76\u5019\u9009\u72b6\u6001\u8def\u5f84": "Merge Candidate State Paths",
    "\u5e94\u7528\u6761\u4ef6\u7ea6\u675f\u9009\u62e9\u8def\u5f84": "Apply Conditions and Select Path",
    "\u672c\u6b21 Query-Specific Sub-DFA \u6784\u5efa\u5b8c\u6210": "Query-Specific Sub-DFA Ready",
    "\u672c\u6b21 Query-Specific Sub-DFA \u5df2\u6784\u5efa\u5b8c\u6210": "Query-Specific Sub-DFA Ready",
    "Query-Specific Sub-DFA \u6784\u5efa\u5b8c\u6210": "Query-Specific Sub-DFA Ready",
    "Query-Specific Sub-DFA \u5df2\u6784\u5efa\u5b8c\u6210": "Query-Specific Sub-DFA Ready",
    "Query-Specific Sub-DFA \u6784\u5efa\u8fc7\u7a0b": "Query-Specific Sub-DFA Construction",
    "\u62a5\u544a\u751f\u6210\u8fc7\u7a0b": "Report Generation Process",
    "\u5f53\u524d\u5199\u4f5c\u72b6\u6001": "Current Writing State",
    "\u5f53\u524d\u8bc1\u636e\u72b6\u6001": "Current Evidence State",
    "\u72b6\u6001\u7ea7\u8bc1\u636e": "State-Level Evidence",
    "\u6570\u636e\u5904\u7406": "Data Processing",
    "\u62a5\u544a\u4ea7\u51fa": "Report Output",
    "\u6700\u7ec8\u62a5\u544a": "Final Report",
    "\u62a5\u544a\u7ec4\u88c5\u53d7\u963b": "Report Assembly Blocked",
    "\u62a5\u544a\u672a\u751f\u6210": "Report Not Generated",
    "\u8bc1\u636e\u53d7\u963b": "Evidence Blocked",
    "\u5168\u90e8\u7ed1\u5b9a": "Fully Bound",
    "\u90e8\u5206\u7ed1\u5b9a": "Partially Bound",
    "\u7b49\u5f85\u8bc1\u636e\u7ed1\u5b9a": "Waiting for Evidence Binding",
    "\u6570\u636e\u83b7\u53d6\u4e0e\u8bc1\u636e\u8840\u7f18": "Data Retrieval & Evidence Lineage",
    "\u6570\u636e\u6e90\u8fde\u63a5": "Data Source Connections",
    "\u5df2\u83b7\u53d6\u6570\u636e": "Retrieved Data",
    "\u8fde\u63a5\u6570\u636e\u6e90": "Connected Sources",
    "\u5df2\u7ed1\u5b9a\u6570\u636e\u96c6": "Provider-Bound Datasets",
    "\u8bc1\u636e\u5df2\u7ed1\u5b9a": "Evidence Bound",
    "\u5f53\u524d\u72b6\u6001\u6ca1\u6709\u53ef\u7528\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e": "No provider evidence is available for the current state",
    "\u65f6\u70b9\u8bb0\u5f55": "Point-in-Time Records",
    "\u6700\u65b0\u6570\u636e\u671f": "Latest Available Data Period",
    "\u63a5\u53e3\u7ea7\u53bb\u91cd": "Endpoint-Level Deduplication",
    "\u7eb3\u5165\u8bc1\u636e\u7f13\u5b58": "Included in Evidence Cache",
    "\u53d1\u5e03\u65e5\u6821\u9a8c\u901a\u8fc7": "Release-Date Validation Passed",
    "\u6765\u6e90 / \u6807\u7684": "Source / Instrument",
    "\u63a5\u53e3 / \u5173\u952e\u4fe1\u53f7": "Endpoint / Key Signal",
    "\u6570\u636e\u671f": "Data Period",
    "\u8986\u76d6\u72b6\u6001": "Covered State",
    "\u8d28\u91cf": "Quality",
    "\u72b6\u6001\u7ed1\u5b9a": "State Binding",
    "\u62a5\u544a\u6b63\u6587\u672a\u751f\u6210": "Report Body Was Not Generated",
    "\u63d0\u4f9b\u65b9\u8bc1\u636e\u53ef\u7528": "Provider Evidence Available",
    "\u8ba1\u5212\u7ae0\u8282": "Planned Sections",
    "\u67e5\u770b\u6bb5\u843d\u6267\u884c\u8f68\u8ff9": "View Section Trace",
    "\u6536\u8d77\u6bb5\u843d\u6267\u884c\u8f68\u8ff9": "Collapse Section Trace",
    "\u5165\u53e3\u72b6\u6001": "Entry State",
    "\u6750\u6599\u7ed1\u5b9a": "Material Binding",
    "\u8bc1\u636e\u6c47\u5408": "Evidence Aggregation",
    "\u8bc1\u636e\u4e8b\u4ef6": "Evidence Event",
    "\u6761\u4ef6\u51b3\u7b56": "Condition Decision",
    "\u6bb5\u843d\u751f\u6210": "Section Generation",
    "\u5f15\u7528\u5ba1\u67e5\u5143\u6570\u636e": "Citation Review Metadata",
    "\u6bb5\u843d\u8f93\u51fa": "Section Output",
    "\u9ad8\u9891\u6570\u636e\u89c2\u5bdf": "High-Frequency Indicators",
    "\u5de5\u4e1a": "Industrial Activity",
    "\u5730\u4ea7": "Real Estate",
    "\u5185\u9700": "Domestic Demand",
    "\u5916\u9700": "External Demand",
    "\u4ef7\u683c": "Prices and Inflation",
    "\u98ce\u9669\u63d0\u793a": "Risk Factors",
    "\u653f\u7b56\u8ddf\u8e2a": "Policy Tracking",
    "\u884c\u60c5\u56de\u987e": "Market Review",
    "\u884c\u4e1a\u8ddf\u8e2a": "Industry Tracking",
    "\u884c\u4e1a\u89c2\u70b9": "Industry View",
    "\u6295\u8d44\u5efa\u8bae": "Investment Recommendations"
    ,"\u6a21\u578b": "Model"
    ,"\u672a\u914d\u7f6e": "Not Configured"
    ,"AutoLogic \u65b9\u6cd5\u6d41\u7a0b": "AutoLogic Workflow"
    ,"\u91d1\u878d\u7814\u7a76\u5de5\u4f5c\u53f0": "Financial Research Workspace"
    ,"AutoLogic \u81ea\u52a8\u5316\u4e0e\u4e1a\u52a1\u589e\u957f\u5de5\u4f5c\u53f0": "AutoLogic Automation and Business Growth Workspace"
    ,"\u591a\u72b6\u6001 · \u6df1\u5ea6\u5468\u62a5": "Multi-state · In-depth Weekly"
    ,"\u591a\u72b6\u6001 · \u94dc\u94dd\u4f9b\u9700": "Multi-state · Copper & Aluminum Supply-Demand"
    ,"\u5168\u94fe\u8def · \u5b8f\u89c2\u4e13\u9898": "Full Pipeline · Macro Research"
    ,"\u5982：\u9ec4\u91d1\u73b0\u8d27、COMEX \u4e0e\u56fd\u5185\u5e02\u573a": "e.g. spot gold, COMEX, and the domestic market"
    ,"\u5982：2025-06-02 \u81f3 2025-06-08": "e.g. 2025-06-02 to 2025-06-08"
    ,"\u9009\u62e9\u65f6\u95f4\u793a\u4f8b": "Select a Time Example"
    ,"\u63a8\u8350 · 2025-06-02 \u81f3 2025-06-08": "Recommended · 2025-06-02 to 2025-06-08"
    ,"2025\u5e7412\u67081\u65e5\u81f312\u67087\u65e5": "Dec 1–7, 2025"
    ,"2026\u5e741\u6708": "January 2026"
    ,"2026\u5e74\u7b2c\u4e00\u5b63\u5ea6": "Q1 2026"
    ,"\u622a\u81f3 2026-03-31": "As of 2026-03-31"
    ,"\u5b8f\u89c2\u7814\u7a76": "Macro Research"
    ,"\u5b8f\u89c2\u7814\u7a76 · \u81ea\u5b9a\u4e49 DFA": "Macro Research · Custom DFA"
    ,"\u81ea\u5b9a\u4e49 DFA": "Custom DFA"
    ,"iFinD（\u672a\u914d\u7f6e）": "iFinD (Not Configured)"
    ,"\u5f53\u524d\u8fd0\u884c\u6a21\u5f0f": "Current Runtime Mode"
    ,"\u6267\u884c\u89c6\u56fe": "Execution View"
    ,"Query-Specific Sub-DFA": "Query-Specific Sub-DFA"
    ,"\u5c1a\u672a\u68c0\u7d22\u8bc1\u636e": "No evidence retrieved yet"
    ,"\u7b49\u5f85\u6761\u4ef6\u5224\u5b9a": "Waiting for condition evaluation"
    ,"\u6b63\u5728\u51c6\u5907 AutoLogic": "Preparing AutoLogic"
    ,"\u6b63\u5728\u8f7d\u5165\u79bb\u7ebf\u5168\u5c40\u5199\u4f5c DFA": "Loading the offline global writing DFA"
    ,"\u8df3\u5230\u6700\u7ec8\u7ed3\u679c": "Skip to Final Result"
    ,"\u7ee7\u7eed\u8c03\u6574\u62a5\u544a，\u4f8b\u5982：\u7f29\u77ed\u7ed3\u8bba，\u5e76\u52a0\u5f3a\u98ce\u9669\u63d0\u793a": "Refine the report, e.g. shorten the conclusion and strengthen risk factors"
    ,"\u751f\u6210\u8fc7\u7684\u62a5\u544a\u4f1a\u4fdd\u7559\u5728\u8fd9\u91cc。": "Generated reports will be saved here."
    ,"\u81ea\u52a8\u8bc6\u522b": "Auto Detect"
    ,"\u5931\u8d25": "Failed"
    ,"\u521a\u521a": "Just now"
    ,"\u4f60": "You"
    ,"\u81ea\u5b9a\u4e49": "Custom"
    ,"\u72b6\u6001": "states"
    ,"\u622a\u6b62": "As of"
    ,"\u5df2\u6821\u9a8c": "Validated"
    ,"\u5df2\u8fde\u63a5": "Connected"
    ,"\u63a5\u53e3\u8fd4\u56de": "endpoints returned"
    ,"\u89e3\u6790\u5bf9\u8bdd\u5e76\u5339\u914d\u8bed\u4e49\u72b6\u6001": "Parsing the query and matching semantic states"
    ,"\u7b49\u5f85\u6807\u6ce8 DFA \u8f6c\u79fb\u6761\u4ef6": "Waiting to annotate DFA transition conditions"
    ,"\u6cbf\u5df2\u6267\u884c\u8def\u5f84\u7ec4\u88c5": "Assembled along the executed path:"
    ,"\u5230\u8fbe\u7ec8\u6b62\u72b6\u6001 F，\u6309\u6267\u884c\u987a\u5e8f\u7ec4\u88c5\u6587\u6863": "Reached terminal state F and assembled the document in execution order"
    ,"\u5b8c\u6210\u622a\u6b62\u65e5、\u53d1\u5e03\u65e5\u4e0e\u8bb0\u5f55\u5b8c\u6574\u6027\u6821\u9a8c": "Cutoff date, release date, and record completeness validated"
    ,"\u4e2d\u56fdCPI": "China CPI"
    ,"\u4e2d\u56fdPPI": "China PPI"
    ,"\u4e2d\u56fdPMI": "China PMI"
    ,"\u4e2d\u56fdGDP": "China GDP"
    ,"CPI\u540c\u6bd4": "CPI YoY"
    ,"CPI\u73af\u6bd4": "CPI MoM"
    ,"PPI\u540c\u6bd4": "PPI YoY"
    ,"\u5f53\u6708": "Current month"
    ,"\u5236\u9020\u4e1aPMI": "Manufacturing PMI"
    ,"\u975e\u5236\u9020\u4e1aPMI": "Non-manufacturing PMI"
    ,"GDP\u540c\u6bd4": "GDP YoY"
    ,"\u56fd\u5185\u751f\u4ea7\u603b\u503c-\u7edd\u5bf9\u503c": "GDP (absolute value)"
    ,"2026\u5e746\u67081\u65e5，\u5168\u56fdCPI\u540c\u6bd4\u4e0a\u6da81%，\u73af\u6bd4\u4e0b\u964d0.3%；2026\u5e746\u67081\u65e5，PPI\u540c\u6bd4\u4e0a\u6da84.1%": "On June 1, 2026, China CPI rose 1% YoY and fell 0.3% MoM; PPI rose 4.1% YoY."
    ,"\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f31/\u51cf\u5c11，\u8f6c\u5165": "Supply conditions weaken or decline; transition to "
    ,"\u4ef7\u683c\u8d70\u52bf\u51fa\u73b0，\u8f6c\u5165": "A price trend emerges; transition to "
    ,"\u4f9b\u7ed9\u53d8\u5316\u8d70\u5f3a/\u589e\u52a0，\u8f6c\u5165": "Supply conditions strengthen or increase; transition to "
    ,"\u98ce\u9669\u4fe1\u53f7\u6ce2\u52a8/\u4e0d\u786e\u5b9a，\u8f6c\u5165": "Risk signals fluctuate or remain uncertain; transition to "
    ,"\u6765\u81ea": "From"
    ,"\u7b2c\u4e00\u4ea7\u4e1a-\u7edd\u5bf9\u503c": "Primary industry (absolute value)"
    ,"\u751f\u6210\u62a5\u544a\u7247\u6bb5": "Generate Report Section"
    ,"\u57fa\u4e8e\u5df2\u7ed1\u5b9a\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e\u751f\u6210\u7247\u6bb5": "Generate section from bound provider evidence"
    ,"\u8be5 DFA \u6765\u81ea\u672c\u673a\u7f13\u5b58\u7684\u5168\u5c40\u5199\u4f5c DFA；\u672c\u7a97\u53e3\u4e0d\u4f1a\u8c03\u7528\u5e02\u573a\u6570\u636e\u6216\u751f\u6210\u62a5\u544a。": "This DFA comes from the locally cached global writing DFA. This window does not call market-data services or generate a report."
    ,"\u79bb\u7ebf\u5168\u5c40\u5199\u4f5c DFA": "Offline Global Writing DFA"
    ,"\u5b8c\u6574\u6e90\u7801\u4e0e\u672c\u5730\u542f\u52a8\u8bf4\u660e\u8bf7\u67e5\u770b\u5f53\u524d\u533f\u540d\u4ed3\u5e93\u7684 README。": "See the current anonymous repository README for the source code and local setup guide."
    ,"\u5185\u7f6e\u6f14\u793a\u8bc1\u636e": "Built-in Historical Demo Evidence"
    ,"\u79bb\u7ebf\u6f14\u793a\u8bc1\u636e": "Historical Demo Evidence"
    ,"\u751f\u6210\u5b8c\u6210 · \u79bb\u7ebf\u6f14\u793a\u8bc1\u636e": "Generation Complete · Historical Demo Evidence"
  }));

  const replacements = [
    ["\u4e0a\u4f20\u6a21\u677f DFA", "Uploaded Template DFA"],
    ["\u4e0a\u4f20Template DFA", "Uploaded Template DFA"],
    ["\u4e0a\u4f20\u6a21\u677f", "Uploaded Template"],
    ["\u672a\u5206\u7c7b\u6a21\u677f", "Uncategorized Template"],
    ["\u5c1a\u672a\u5bfc\u5165\u5782\u7c7b\u7ed3\u6784", "No domain structure imported yet"],
    ["\u5c1a\u672a\u5bfc\u5165\u805a\u7c7bstructure", "No domain structure imported yet"],
    ["\u6b63\u5728\u6839\u636e\u5168\u5c40\u5199\u4f5c DFA \u4e0e\u5f53\u524d\u5bf9\u8bdd\u6784\u5efa Query-Specific Sub-DFA。", "Building a Query-Specific Sub-DFA from the Global Writing DFA and the current query."],
    ["\u5f53\u524d\u53ea\u5c55\u793a\u7ed3\u6784\u63a8\u5bfc，\u4e0d\u63d0\u524d\u663e\u793a\u62a5\u544a\u6b63\u6587。", "Only structural reasoning is shown at this stage; report prose remains hidden."],
    ["\u7ed3\u6784\u5df2\u9501\u5b9a，\u4e0b\u4e00\u6b65\u5f00\u59cb\u9010\u72b6\u6001\u68c0\u7d22\u8bc1\u636e；\u5b8c\u6574\u6b63\u6587\u5c06\u5728\u5168\u90e8\u72b6\u6001\u751f\u6210\u540e\u7edf\u4e00\u5c55\u793a。", "The structure is locked. Evidence retrieval now runs state by state; the full report will appear only after every state is complete."],
    ["\u6240\u6709\u72b6\u6001\u7247\u6bb5\u5b8c\u6210\u5e76\u6309\u786e\u5b9a\u6027\u6267\u884c\u987a\u5e8f\u7ec4\u88c5\u540e，\u518d\u7edf\u4e00\u663e\u793a\u6700\u7ec8\u6587\u7ae0。", "The final report will appear only after all state sections are completed and assembled in deterministic execution order."],
    ["\u7cfb\u7edf DFA \u6216\u4f60\u4fdd\u5b58\u7684\u81ea\u5b9a\u4e49 DFA，\u5c06\u7528\u4e8e\u6784\u5efa\u672c\u6b21 Query-Specific Sub-DFA。", "Choose a system DFA or a saved custom DFA for this Query-Specific Sub-DFA."],
    ["\u5f53\u524d\u5c06\u4f7f\u7528\u7cfb\u7edf\u8bad\u7ec3\u5f97\u5230\u7684\u5168\u5c40\u5199\u4f5c DFA。", "The system-trained Global Writing DFA will be used."],
    ["\u672c\u6b21\u5c06\u4f7f\u7528", "This run will use "],
    ["\u6784\u5efa Query-Specific Sub-DFA", "to build the Query-Specific Sub-DFA"],
    ["\u4e2a\u53ef\u6267\u884c\u5199\u4f5c\u72b6\u6001", " executable writing states"],
    ["\u4e2a\u5199\u4f5c\u72b6\u6001\u5df2\u786e\u5b9a", " writing states selected"],
    ["\u4e2a\u5199\u4f5c\u72b6\u6001", " writing states"],
    ["\u4e2a\u72b6\u6001\u7247\u6bb5", " state sections"],
    ["\u4e2a\u72b6\u6001", " states"],
    ["\u6761\u7a33\u5b9a\u8f6c\u79fb", " stable transitions"],
    ["\u6761\u5019\u9009\u8f6c\u79fb", " candidate transitions"],
    ["\u6761\u53ef\u6267\u884c\u8f6c\u79fb", " executable transitions"],
    ["\u6761\u8f6c\u79fb", " transitions"],
    ["\u4e2a\u6570\u636e\u6e90", " data sources"],
    ["\u4e2a\u6570\u636e\u96c6", " datasets"],
    ["\u4e2a\u5df2\u6784\u5efa DFA", " built DFAs"],
    ["\u4e2aStructure", " structures"],
    [" \u4e2a", ""],
    [" \u6761", ""],
    ["\u6761\u65f6\u70b9\u8bb0\u5f55", " point-in-time records"],
    ["\u6761\u8bb0\u5f55", " records"],
    ["\u7b2c ", "Step "],
    ["\u6b65\u9aa4 ", "Step "],
    ["\u72b6\u6001\u7247\u6bb5\u5df2\u751f\u6210", "State section generated"],
    ["\u6b63\u5728\u751f\u6210", "Generating"],
    ["\u751f\u6210\u4e2d", "Generating"],
    ["\u5df2\u7b49\u5f85", "Elapsed"],
    ["\u7b49\u5f85\u524d\u5e8f\u72b6\u6001", "Waiting for previous state"],
    ["\u7528\u6237\u526f\u672c", "User Copy"],
    ["\u81ea\u5b9a\u4e49\u7ed3\u6784", "Custom Structure"],
    ["\u6211\u7684 DFA", "My DFA"],
    ["\u7cfb\u7edf\u5199\u4f5c DFA", "System Writing DFA"],
    ["\u7528\u6237\u610f\u56fe\u8981\u6c42\u8be5\u6bb5\u843d", "User intent requests this section"],
    ["\u7528\u6237\u610f\u56fe\u8981\u6c42", "User intent requests"],
    ["\u6267\u884c\u987a\u5e8f", "Execution order"],
    ["\u5f53\u524d Sub-DFA", "Current Sub-DFA"],
    ["\u5f53\u524d Sub-DFA", "Current Sub-DFA"],
    ["\u5f53\u524d", "Current"],
    ["\u62a5\u544a\u7247\u6bb5", "report section"],
    ["\u57fa\u4e8e\u5df2\u7ed1\u5b9a\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e\u751f\u6210\u7247\u6bb5", "Generate section from bound provider evidence"],
    ["\u751f\u6210", "Generate"],
    ["\u83b7\u53d6\u6570\u636e\u4e0e\u8bc1\u636e", "Retrieve Data & Evidence"],
    ["\u7ec4\u88c5\u8def\u5f84\u5224\u5b9a", "Assembly Path Decision"],
    ["\u62a5\u544a\u7ec4\u88c5", "Report Assembly"],
    ["\u590d\u7528\u7f13\u5b58", "Cache Reused"],
    ["\u672c\u6b21\u91cd\u5efa", "Rebuilt for This Run"],
    ["\u6b63\u5728\u8c03\u7528\u6a21\u578b\u751f\u6210\u62a5\u544a", "Generating Report with the Model"],
    ["\u62a5\u544a\u751f\u6210\u4e2d", "Generating Report"],
    ["\u751f\u6210\u5b8c\u6210", "Generation Complete"],
    ["\u8fd0\u884c\u5931\u8d25", "Run Failed"],
    ["\u8bf7\u5148\u8f93\u5165\u62a5\u544a\u9700\u6c42", "Please enter a report request first"],
    ["\u5199\u4f5c\u9886\u57df", "Domain"],
    ["\u8bed\u4e49\u8868\u793a", "Semantic Representation"],
    ["\u8bc1\u636e\u6765\u6e90", "Evidence Source"],
    ["\u81ea\u52a8\u8bc6\u522b", "Auto-detect"],
    ["\u5019\u9009\u8bed\u4e49\u72b6\u6001", "Candidate Semantic States"],
    ["\u6ca1\u6709\u5019\u9009\u72b6\u6001", "No candidate states"],
    ["\u5bf9\u8bdd\u547d\u4e2d\u72b6\u6001", "Query-Matched States"],
    ["\u5f53\u524d\u5bf9\u8bdd\u7ea6\u675f", "Current Query Constraints"],
    ["Query \u4e0e\u5168\u5c40\u72b6\u6001\u7d22\u5f15\u7684\u76f8\u4f3c\u5ea6\u8d85\u8fc7\u9608\u503c", "Similarity to the global state index exceeds the threshold"],
    ["\u6309\u8bed\u4e49\u76f8\u4f3c\u5ea6\u6392\u5e8f", "Ranked by semantic similarity"],
    ["\u8def\u5f84\u4e0e\u8f6c\u79fb\u95ed\u5305", "Path and Transition Closure"],
    ["\u8865\u5165\u8fde\u63a5\u72b6\u6001", "Add connecting states"],
    ["\u5019\u9009 Sub-DFA \u5df2\u7ecf\u8fde\u901a", "The candidate Sub-DFA is connected"],
    ["\u4ece Global Writing DFA \u7684\u516c\u5171\u7956\u5148", "From the Global Writing DFA common ancestor"],
    ["\u62bd\u53d6\u76f8\u5173\u8def\u5f84", "extract the relevant paths"],
    ["\u672c\u6b21 Query-Specific Sub-DFA", "This Query-Specific Sub-DFA"],
    ["\u5019\u9009 Query-Specific Sub-DFA", "Candidate Query-Specific Sub-DFA"],
    ["\u79bb\u7ebf\u5168\u5c40\u5199\u4f5c DFA", "Offline Global Writing DFA"],
    ["\u5168\u5c40\u5199\u4f5c DFA \u672c\u6b21\u5df2\u91cd\u5efa", "Global Writing DFA rebuilt for this run"],
    ["\u76f4\u63a5\u590d\u7528\u5df2\u6784\u5efa\u7684\u5168\u5c40\u5199\u4f5c DFA \u7f13\u5b58", "Reuse the built Global Writing DFA cache directly"],
    ["\u672c\u6b21\u91cd\u5efa", "Rebuilt for this run"],
    ["\u5df2\u590d\u7528", "Reused"],
    ["\u5230\u8fbe\u7ec8\u6b62\u72b6\u6001 F，\u6309\u6267\u884c\u987a\u5e8f\u7ec4\u88c5\u6587\u6863", "Reach terminal state F and assemble the document in execution order"],
    ["\u5b8c\u6210\u622a\u6b62\u65e5、\u53d1\u5e03\u65e5\u4e0e\u8bb0\u5f55\u5b8c\u6574\u6027\u6821\u9a8c", "Complete cutoff-date, release-date, and record-completeness checks"],
    ["\u62a5\u544a\u751f\u6210\u8fc7\u7a0b", "Report Generation Process"],
    ["\u7b49\u5f85\u72b6\u6001\u7ea7\u8bc1\u636e", "Waiting for state-level evidence"],
    ["\u6240\u6709\u72b6\u6001\u7247\u6bb5\u5b8c\u6210\u5e76\u6309\u786e\u5b9a\u6027\u6267\u884c\u987a\u5e8f\u7ec4\u88c5\u540e，\u518d\u7edf\u4e00\u663e\u793a\u6700\u7ec8\u6587\u7ae0。", "The final article is shown only after every state section is completed and assembled in deterministic execution order."],
    ["\u7ed3\u6784\u5df2\u9501\u5b9a，\u4e0b\u4e00\u6b65\u5f00\u59cb\u9010\u72b6\u6001\u68c0\u7d22\u8bc1\u636e；\u5b8c\u6574\u6b63\u6587\u5c06\u5728\u5168\u90e8\u72b6\u6001\u751f\u6210\u540e\u7edf\u4e00\u5c55\u793a。", "The structure is locked; state-level evidence retrieval begins next, and the full text is shown after every state is generated."],
    ["\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA", "System Global Writing DFA"],
    ["\u63d0\u4f9b\u65b9\u8bc1\u636e\u53ef\u7528", "Provider Evidence Available"],
    ["\u5168\u90e8\u7ed1\u5b9a", "Fully Bound"],
    ["\u90e8\u5206\u7ed1\u5b9a", "Partially Bound"],
    ["\u8bc1\u636e\u53d7\u963b", "Evidence Blocked"],
    ["\u7b49\u5f85\u8bc1\u636e\u7ed1\u5b9a", "Waiting for Evidence Binding"],
    ["\u5df2\u5b8c\u6210", "Completed"],
    ["\u6b63\u5728\u6267\u884c", "In Progress"],
    ["\u7b49\u5f85\u6267\u884c", "Pending"],
    ["\u6b63\u5728\u751f\u6210", "Generating"],
    ["\u7b49\u5f85\u524d\u5e8f\u72b6\u6001", "Waiting for prior states"],
    ["\u72b6\u6001\u7247\u6bb5\u5df2\u751f\u6210", "Section generated"],
    ["\u7b49\u5f85\u72b6\u6001\u8f93\u51fa", "Waiting for state output"],
    ["\u56de\u770b", "Review"],
    ["\u6267\u884c\u4e2d", "Running"],
    ["\u5b8c\u6574\u62a5\u544a", "Complete Report"],
    ["\u672a\u751f\u6210", "Not Generated"],
    ["\u6211\u7684 DFA", "My DFA"],
    ["\u81ea\u5b9a\u4e49\u7ed3\u6784", "Custom Structure"],
    ["\u7528\u6237\u7ed3\u6784", "User Structure"],
    ["\u7cfb\u7edf\u7ed3\u6784", "System Structure"],
    ["\u5e02\u573a\u6570\u636e\u5f85\u7ed1\u5b9a", "Market data pending binding"],
    ["\u65e0\u771f\u5b9e\u8bc1\u636e", "No live evidence"],
    ["\u751f\u6210\u5b8c\u6210", "Generation Complete"],
    ["\u6b65\u9aa4", "Step"],
    ["Query-Specific Sub-DFA \u5df2\u5c31\u7eea，\u6b63\u5728\u51c6\u5907\u62a5\u544a\u72b6\u6001\u7247\u6bb5。", "The Query-Specific Sub-DFA is ready; report sections are being prepared."],
    ["Query-Specific Sub-DFA \u5df2\u9501\u5b9a", "Query-Specific Sub-DFA Locked"],
    ["\u672c\u5730\u56de\u9000", "Local Fallback"],
    ["\u79bb\u7ebf\u6f14\u793a\u8bc1\u636e", "Built-in Demo Evidence"],
    ["\u62a5\u544a\u672a\u751f\u6210", "Report Not Generated"],
    ["\u8bc1\u636e\u53d7\u963b", "Evidence Blocked"],
    ["\u62a5\u544a\u53d7\u963b · \u68c0\u67e5\u8bc1\u636e\u6e90", "Report Blocked · Check Evidence Sources"],
    ["\u62a5\u544a\u5df2\u90e8\u5206\u751f\u6210 · \u68c0\u67e5\u672a\u7ed1\u5b9a\u72b6\u6001", "Report Partially Generated · Check Unbound States"],
    ["\u8c03\u6574\u5b8c\u6210", "Revision Complete"],
    ["\u8c03\u6574\u5931\u8d25", "Revision Failed"],
    ["\u539f\u59cb\u7248\u672c · \u5df2\u4fdd\u7559", "Original Version · Preserved"]
  ];

  const phrases = [...replacements, ...exact.entries()].sort((left, right) => right[0].length - left[0].length);
  function translateText(value) {
    if (language !== "en" || !value || !/[\u3400-\u9fff]/.test(value)) return value;
    const label = translateLabel(value,labels.en);
    if (label !== value) return label;
    const trimmed = value.trim();
    if (exact.has(trimmed)) return value.replace(trimmed, exact.get(trimmed));
    let output = value;

    // Pass 1 (demo completion): specific parameterized rules applied to the ORIGINAL Chinese,
    // before the generic dictionary, so interpolated numbers/ids are preserved. English-mode only.
    const DEMO_MONTHS = { 1: "January", 2: "February", 3: "March", 4: "April", 5: "May", 6: "June", 7: "July", 8: "August", 9: "September", 10: "October", 11: "November", 12: "December" };
    const demoRules = [
      [/(\d{4})\u5e74(\d{1,2})\u6708(\d{1,2})\u65e5/g, (m, y, mo, d) => `${DEMO_MONTHS[Number(mo)] || mo} ${Number(d)}, ${y}`],
      // backend market evidence facts
      [/\u8f83\u4e0a\u4e00\u671f\u4e0a\u6da8\s*([\d.]+)%/g, "up $1% from the prior period"],
      [/\u8f83\u4e0a\u4e00\u671f\u4e0b\u8dcc\s*([\d.]+)%/g, "down $1% from the prior period"],
      [/\u8f83\u4e0a\u4e00\u671f\u6301\u5e73/g, "flat versus the prior period"],
      [/\u671f\u5185\u9ad8\u4f4e\u70b9\u4e3a\s*([\d.,]+)\u548c([\d.,]+)/g, "session high/low $1 / $2"],
      [/\u6536\u76d8\u4ef7\u4e3a/g, " closed at "],
      [/\u6210\u4ea4\u91cf/g, " volume "],
      [/\u6301\u4ed3\u91cf/g, " open interest "],
      [/\u53ef\u6838\u9a8c\u6570\u636e/g, "verifiable data"],
      [/\u63a5\u53e3=/g, "endpoint="],
      [/\u6807\u7684=/g, "instrument="],
      [/\u8bb0\u5f55=/g, "records="],
      [/\u67e5\u8be2\u622a\u6b62/g, "query cutoff"],
      // dynamic UI subtitles (original source forms)
      [/\u590d\u7528\s*(\d+)\s*\u4e2a\u72b6\u6001\u4e0e\s*(\d+)\s*\u6761\u7a33\u5b9a\u8f6c\u79fb[，,]\s*\u672c\u6b21\u4e0d\u91cd\u65b0\u5b66\u4e60/g, "Reuse $1 states and $2 stable transitions, with no relearning for this run"],
      [/\u672c\u6b21\u4e0d\u91cd\u65b0\u5b66\u4e60/g, "with no relearning for this run"],
      [/\u590d\u7528\u7f13\u5b58/g, "Reused cache"],
      [/\u5df2\u590d\u7528/g, "reused"],
      [/\u590d\u7528/g, "Reuse"],
      [/\u5f97\u5230\s*Top-(\d+)\s*\u5019\u9009\u72b6\u6001[，,]?\s*\u51c6\u5907\u5e94\u7528\u9608\u503c\s*τ=([\d.]+)/g, "Obtain Top-$1 candidate states; preparing to apply threshold τ=$2"],
      [/(\d+)\s*\u4e2a\u5019\u9009\u72b6\u6001/g, "$1 candidate states"],
      [/(\d+)\s*\u4e2a\u72b6\u6001\u901a\u8fc7\u7b5b\u9009/g, "$1 states passed filtering"],
      [/(\d+)\s*\u4e2a\u72b6\u6001\s*·\s*(\d+)\s*\u6761\u5019\u9009\u8f6c\u79fb/g, "$1 states · $2 candidate transitions"],
      [/\u6309\u8bed\u4e49\u76f8\u4f3c\u5ea6\u6392\u5e8f[，,]\s*\u4e0b\u4e00\u6b65\u5e94\u7528\s*τ=([\d.]+)/g, "ranked by semantic similarity; apply τ=$1 next"],
      [/\u4fdd\u7559\s*(\d+)\s*\u4e2a\u72b6\u6001；\u4f4e\u4e8e\u9608\u503c\u65f6\u6309\s*fallback top-k\s*\u8865\u8db3/g, "keep $1 states; below threshold, fill via fallback top-k"],
      [/\u4fdd\u7559\s*(\d+)\s*\u4e2a\u72b6\u6001\u548c\s*(\d+)\s*\u6761\u53ef\u6267\u884c\u8f6c\u79fb/g, "keep $1 states and $2 executable transitions"],
      [/\u4ece\u521d\u59cb\u72b6\u6001\u5230\u547d\u4e2d\u72b6\u6001\u5f62\u6210\s*(\d+)\s*\u4e2a\u72b6\u6001、(\d+)\s*\u6761\u6761\u4ef6\u8f6c\u79fb\u7684\u5019\u9009\s*Sub-DFA/g, "form a candidate Sub-DFA from the initial state to the matched states, with $1 states and $2 conditional transitions"],
      [/\u4ece\u521d\u59cbstates?\u5230\u547d\u4e2dstates?\u5f62\u6210\s*(\d+)\s*\u4e2a\u72b6\u6001、(\d+)\s*\u6761\u6761\u4ef6Transitions?\u7684\u5019\u9009\s*Sub-DFA/g, "form a candidate Sub-DFA from the initial state to the matched states, with $1 states and $2 conditional transitions"],
      [/\u4f9d\u636e\u5f53\u524d\u5bf9\u8bdd[，,、]\s*\u5386\u53f2\u9891\u7387\u548c\u6761\u4ef6\u4f18\u5148\u7ea7\u6392\u9664\s*(\d+)\s*\u6761\u5206\u652f/g, "exclude $1 branches using the current query, historical frequency, and condition priority"],
      [/\u4f9d\u636eCurrent\u5bf9\u8bdd[，,、]\s*\u5386\u53f2\u9891\u7387\u548c\u6761\u4ef6\u4f18\u5148\u7ea7\u6392\u9664\s*(\d+)\s*\u5206\u652f/g, "exclude $1 branches using the current query, historical frequency, and condition priority"],
      [/\u4ece\s*Global Writing DFA\s*\u7684\u516c\u5171\u7956\u5148\s*(\S+?)\s*\u62bd\u53d6\u76f8\u5173\u8def\u5f84/g, "extract relevant paths from the Global Writing DFA common ancestor $1"],
      [/(\d+)\s*\u4e2a\u5199\u4f5c\u72b6\u6001\u5df2\u786e\u5b9a/g, "$1 writing states confirmed"],
      [/\u5019\u9009 Sub-DFA \u5df2\u7ecf\u662f\u4e00\u6761\u786e\u5b9a\u6027\u7684\u53ef\u6267\u884c\u8def\u5f84/g, "the candidate Sub-DFA is already a deterministic executable path"],
      [/\u57fa\u4e8e\u5df2\u7ed1\u5b9a\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e\u751f\u6210\u7247\u6bb5\s*(\d+)\s*\/\s*(\d+)/g, "generate section $1 / $2 from bound provider evidence"],
      [/\u5f15\u7528\u5df2\u7ed1\u5b9a\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e[，,]\s*[A-Za-z]*\u751f\u6210\u7b2c\s*(\d+)\s*\/\s*(\d+)\s*\u4e2a\u72b6\u6001\u7247\u6bb5/g, "using bound provider evidence, generate state section $1 / $2"],
      [/\u5f15\u7528\u5df2\u7ed1\u5b9a\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e/g, "using bound provider evidence"],
      [/\u6cbf\u5df2\u6267\u884c\u8def\u5f84\u7ec4\u88c5\s*(\d+)\s*\u4e2a\u72b6\u6001\u7247\u6bb5/g, "assemble $1 state sections along the executed path"],
      [/0\s*\/\s*(\d+)\s*\u4e2a\u72b6\u6001\u7247\u6bb5\u53d6\u5f97\u63d0\u4f9b\u65b9\u8bc1\u636e\u7ed1\u5b9a/g, "0 / $1 state sections obtained provider-evidence binding"],
      [/\u8fbe\u5230\u7ec8\u6b62\u72b6\u6001\s*F/g, "reach terminal state F"],
      [/\u552f\u4e00\u7a33\u5b9a\u540e\u7ee7[，,]\s*\u76f4\u63a5\u8f6c\u79fb/g, "only stable successor; direct transition"],
      [/\u63d0\u53d6\u9886\u57df、\u65f6\u95f4\u8303\u56f4\u4e0e\u62a5\u544a\u7ea6\u675f/g, "extract the domain, time range, and report constraints"],
      // counters / classifiers
      [/(\d+)\s*\u4e2a\u72b6\u6001\s*·\s*(\d+)\s*\u6761\u8f6c\u79fb\s*·\s*(\d+)\s*\u4e2a\u53ef\u6267\u884c\u5199\u4f5c\u72b6\u6001/g, "$1 states · $2 transitions · $3 executable writing states"],
      [/(\d+)\s*\u4e2a\u8bed\u4e49\u72b6\u6001[，,]\s*(\d+)\s*\u6761\u7a33\u5b9a\u8f6c\u79fb/g, "$1 semantic states, $2 stable transitions"],
      [/\u6765\u81ea\s*(.+?)\s*·\s*(\d+)\s*\u4e2a\u6570\u636e\u96c6\s*·\s*(\d+)\s*\u6761\u65f6\u70b9\u8bb0\u5f55/g, "from $1 · $2 datasets · $3 point-in-time records"],
      [/(\d+)\s*\u4e2a\u72b6\u6001\s*·\s*(\d+)\s*\u6761\u8f6c\u79fb/g, "$1 states · $2 transitions"],
      [/(\d+)\s*\u4e2a\u72b6\u6001\u7247\u6bb5\u5df2\u751f\u6210/g, "$1 state sections generated"],
      [/(\d+)\s*\u4e2a\u72b6\u6001\u7247\u6bb5/g, "$1 state sections"],
      [/(\d+)\s*\u4e2a\u6570\u636e\u96c6/g, "$1 datasets"],
      [/(\d+)\s*\u4e2a\u5df2\u6784\u5efa DFA/g, "$1 built DFAs"],
      [/(\d+)\s*\u4e2a\u7ed3\u6784/g, "$1 structures"],
      [/^(\d+)\s*\u9879$/g, "$1 items"],
      [/^(\d+)\s*\u6761$/g, "$1 transitions"],
      [/(\d+)\s*\u6761\u65f6\u70b9\u8bb0\u5f55/g, "$1 point-in-time records"],
      [/(\d+)\s*\u6761(?:\u7a33\u5b9a|\u53ef\u6267\u884c|\u6761\u4ef6)?\u8f6c\u79fb/g, "$1 transitions"],
      [/(\d+)\s*\u4e2a(?:\u8bed\u4e49|\u5199\u4f5c)?\u72b6\u6001/g, "$1 states"],
      [/(\d+)\s*\u6761\u5206\u652f/g, "$1 branches"],
      [/\u5728(?=[A-Za-z0-9])/g, " on "]
    ];
    for (const [re, rep] of demoRules) output = output.replace(re, rep);

    // Pass 2: dictionary phrases (longest first).
    for (const [zh, en] of phrases) output = output.split(zh).join(en);

    // Pass 3: generic leftovers + punctuation normalization.
    output = output.replace(/(\d+)\s*\u6bb5/g, "$1 sections");
    output = output.replace(/(\d+)\s*\u4e2aState section generated/g, "$1 state sections generated");
    output = output.replaceAll("\u4e0e", " and ");
    output = output.replaceAll("、", ", ").replaceAll("：", ": ");
    output = output.replaceAll("，", ", ").replaceAll("；", "; ").replaceAll("。", ". ");
    output = output.replace(/\s{2,}/g, " ");
    return output;
  }

  // Remember the source on each live DOM node. An updated status belongs to
  // the application, so never restore an old value over a newer one.
  const originals = new WeakMap();
  const attributes = ["placeholder", "title", "aria-label", "alt"];
  const skip = [
    "script", "style", "[data-language-toggle]", "[data-i18n-skip]", "[contenteditable=true]",
    ".history-query", ".history-report-query", ".history-report-sections", ".user-bubble p",
    ".report-section-main > p", ".source-review li span", "#reportOutline button", ".bv-fact", ".bv-content h2",
    ".bv-list button strong", ".bv-fields dd", ".bv-scroll td", ".bv-snippet p",
    ".earlier-news article", ".wl-url", "#externalEvidenceCustomTypes",
    ".upload-library-card header strong", ".upload-library-card > p", "#uploadDfaPreviewName", "#uploadDfaPreviewFiles", "#myDfaSvg", "#uploadDfaPreviewSvg",
    "#myDfaNodeEditor header strong", "#myDfaEdgeList article > div", "#myDfaEdgeList article > p",
    "#myDfaEdgeSource option", "#myDfaEdgeTarget option", "[data-my-dfa-id] strong",
    "#uploadDfaFileList strong", ".ac-model option"
  ].join(",");
  function localize(node, key) {
    const text = key === "text";
    const value = text ? node.nodeValue : node.getAttribute(key);
    if (!value?.trim()) return;
    const previous = originals.get(node)?.[key];
    if (previous && previous.output === value) {
      if (language === "en") return;
      if (text) node.nodeValue = previous.source;
      else node.setAttribute(key, previous.source);
      delete originals.get(node)[key];
      return;
    }
    if (previous) delete originals.get(node)[key];
    const output = language === "en" ? translateText(value) : translateLabel(value, labels.zh);
    if (output === value) return;
    if (language === "en") {
      if (!originals.has(node)) originals.set(node, {});
      originals.get(node)[key] = {source: value, output};
    }
    if (text) node.nodeValue = output;
    else node.setAttribute(key, output);
  }

  function translateTree(root) {
    if (!root) return;
    const parent = root.parentElement;
    if (parent?.closest(skip)) return;
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.parentElement?.matches("textarea, .report-section-main h4")) localize(node,"text");
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        for (const key of attributes) if (node.hasAttribute(key)) localize(node,key);
      }
    }
    if (root.matches?.(skip)) return;
    visit(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: node => node.matches?.(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) visit(node);
  }

  const options = {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:attributes};
  const observer = new MutationObserver(records => {
    const roots = new Set();
    for (const record of records) {
      if (record.type === "childList") record.addedNodes.forEach(node => roots.add(node));
      else roots.add(record.target);
    }
    observer.disconnect();
    try {
      for (const root of roots) if (root.isConnected) translateTree(root);
    } finally {
      if (language === "en") observer.observe(document.body,options);
    }
  });

  function updateButtons() {
    const en = language === "en";
    for (const button of document.querySelectorAll("[data-language-toggle]")) {
      if (englishDemo) { button.hidden = true; button.setAttribute("aria-label", "English"); continue; }
      const title = en ? "Switch to Chinese" : "Switch to English";
      button.title = title;
      button.setAttribute("aria-label", title);
      button.lang = en ? "zh-CN" : "en";
      if (button.id === "languageToggleButton") {
        const label = button.querySelector("strong");
        label.lang = en ? "en" : "zh-CN";
        label.textContent = en ? "Language" : "\u754c\u9762\u8bed\u8a00";
        button.querySelector("small").textContent = en ? "ZH" : "English";
        button.querySelector(".lang-short").textContent = en ? "ZH" : "EN";
      } else button.textContent = en ? "ZH" : "EN";
    }
  }

  function setLanguage(next) {
    if (englishDemo || !["zh","en"].includes(next) || next === language) return;
    observer.disconnect();
    language = next;
    safeStorageSet(STORAGE_KEY, language);
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
    updateButtons();
    // Restore/switch the existing labels first, then let views refresh any
    // composed labels from their own models without restarting the task.
    translateTree(document.body);
    if (language === "en") observer.observe(document.body,options);
    window.dispatchEvent(new CustomEvent("autologic:language", {detail:language}));
  }

  document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  window.AutoLogicI18n = {get language() { return language; }, ui, translateText, translateTree, setLanguage, updateButtons};
  // Keep a partially edited text field and its selection active on a pointer switch.
  document.addEventListener("mousedown", event => {
    if (event.button === 0 && event.target.closest("[data-language-toggle]") &&
        document.activeElement?.matches("input, textarea")) event.preventDefault();
  });
  document.addEventListener("click", event => {
    if (!event.target.closest("[data-language-toggle]")) return;
    setLanguage(language === "en" ? "zh" : "en");
  }, true);
  if (language === "en") {
    translateTree(document.body);
    observer.observe(document.body,options);
  }
  updateButtons();
})();
