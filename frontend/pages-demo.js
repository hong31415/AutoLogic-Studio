(() => {
  const DB_NAME = "autologic-pages-demo-v1";
  const DB_VERSION = 1;
  const STORES = ["templateDfas", "jobs", "runs"];
  const memoryStores = Object.fromEntries(STORES.map((name) => [name, new Map()]));
  const DOMAIN_DEFINITIONS = {
    precious_metals: {
      domain: "Precious Metals",
      labels: ["\u6295\u8d44\u5efa\u8bae", "\u884c\u4e1a\u89c2\u70b9", "\u884c\u60c5\u56de\u987e", "\u884c\u4e1a\u8ddf\u8e2a", "\u98ce\u9669\u63d0\u793a"],
      labelsEn: ["Investment Recommendations", "Industry View", "Market Review", "Industry Tracking", "Risk Factors"],
      materials: ["\u4ef7\u683c\u8d70\u52bf", "\u5229\u7387\u4e0e\u6c47\u7387", "\u4f9b\u7ed9\u53d8\u5316", "\u9700\u6c42\u53d8\u5316", "\u5e93\u5b58\u53d8\u5316", "\u98ce\u9669\u4fe1\u53f7"],
      materialsEn: ["Price trend", "Rates and FX", "Supply", "Demand", "Inventories", "Risk signals"]
    },
    etf: {
      domain: "ETF",
      labels: ["\u5e02\u573a\u6982\u89c8", "\u8d44\u91d1\u6d41\u5411", "\u884c\u4e1a\u914d\u7f6e", "\u4ea7\u54c1\u7b5b\u9009", "\u98ce\u9669\u63d0\u793a"],
      labelsEn: ["Market Overview", "Fund Flows", "Sector Allocation", "Product Selection", "Risk Factors"],
      materials: ["\u6307\u6570\u8868\u73b0", "\u6210\u4ea4\u989d", "\u8d44\u91d1\u51c0\u6d41\u5165", "\u4f30\u503c\u6c34\u5e73", "\u8ddf\u8e2a\u8bef\u5dee", "\u98ce\u9669\u4fe1\u53f7"],
      materialsEn: ["Index performance", "Turnover", "Net flows", "Valuation", "Tracking error", "Risk signals"]
    },
    macro: {
      domain: "Macro",
      labels: ["\u5236\u9020\u4e1a\u4e0e\u5de5\u4e1a", "\u623f\u5730\u4ea7", "\u6d88\u8d39\u4e0e\u6295\u8d44", "\u51fa\u53e3\u5916\u9700", "\u4ef7\u683c\u4e0e\u653f\u7b56", "\u98ce\u9669\u63d0\u793a"],
      labelsEn: ["Manufacturing and Industry", "Real Estate", "Consumption and Investment", "External Demand", "Prices and Policy", "Risk Factors"],
      materials: ["\u5236\u9020\u4e1a PMI", "\u5de5\u4e1a\u589e\u52a0\u503c", "\u623f\u5730\u4ea7\u9500\u552e", "\u793e\u4f1a\u6d88\u8d39\u54c1\u96f6\u552e", "\u51fa\u53e3", "CPI / PPI"],
      materialsEn: ["Manufacturing PMI", "Industrial output", "Property sales", "Retail sales", "Exports", "CPI / PPI"]
    },
    cotton: {
      domain: "Cotton",
      labels: ["\u884c\u60c5\u56de\u987e", "\u4f9b\u7ed9\u5206\u6790", "\u9700\u6c42\u5206\u6790", "\u5e93\u5b58\u4e0e\u57fa\u5dee", "\u7b56\u7565\u5efa\u8bae", "\u98ce\u9669\u63d0\u793a"],
      labelsEn: ["Market Review", "Supply Analysis", "Demand Analysis", "Inventory and Basis", "Strategy", "Risk Factors"],
      materials: ["\u671f\u73b0\u4ef7\u683c", "\u79cd\u690d\u9762\u79ef", "\u4ea7\u91cf", "\u7eba\u7ec7\u5f00\u5de5", "\u5546\u4e1a\u5e93\u5b58", "\u57fa\u5dee"],
      materialsEn: ["Futures and spot", "Acreage", "Output", "Textile utilization", "Commercial inventory", "Basis"]
    },
    agriculture: {
      domain: "Agriculture",
      labels: ["\u5e02\u573a\u7efc\u8ff0", "\u4f9b\u7ed9\u8ddf\u8e2a", "\u9700\u6c42\u8ddf\u8e2a", "\u5e93\u5b58\u4e0e\u8d38\u6613", "\u7b56\u7565\u5efa\u8bae", "\u98ce\u9669\u63d0\u793a"],
      labelsEn: ["Market Overview", "Supply Tracking", "Demand Tracking", "Inventory and Trade", "Strategy", "Risk Factors"],
      materials: ["\u73b0\u8d27\u4ef7\u683c", "\u4ea7\u91cf", "\u6d88\u8d39", "\u5e93\u5b58", "\u8fdb\u51fa\u53e3", "\u5929\u6c14\u4e0e\u653f\u7b56"],
      materialsEn: ["Spot prices", "Output", "Consumption", "Inventory", "Imports and exports", "Weather and policy"]
    }
  };

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        STORES.forEach((name) => {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: "id" });
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("\u6d4f\u89c8\u5668\u6570\u636e\u5e93\u521d\u59cb\u5316\u5931\u8d25"));
    });
  }

  async function transact(storeName, mode, action) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const request = action(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("\u6d4f\u89c8\u5668\u6570\u636e\u5e93\u64cd\u4f5c\u5931\u8d25"));
      transaction.oncomplete = () => database.close();
      transaction.onerror = () => reject(transaction.error || new Error("\u6d4f\u89c8\u5668\u6570\u636e\u5e93\u4e8b\u52a1\u5931\u8d25"));
    });
  }

  const dbPut = async (store, value) => {
    try {
      return await transact(store, "readwrite", (target) => target.put(value));
    } catch (_error) {
      memoryStores[store].set(value.id, structuredClone(value));
      return value.id;
    }
  };
  const dbGet = async (store, id) => {
    try {
      return await transact(store, "readonly", (target) => target.get(id));
    } catch (_error) {
      const value = memoryStores[store].get(id);
      return value ? structuredClone(value) : undefined;
    }
  };
  const dbGetAll = async (store) => {
    try {
      return await transact(store, "readonly", (target) => target.getAll());
    } catch (_error) {
      return [...memoryStores[store].values()].map((value) => structuredClone(value));
    }
  };

  function domainKey(payload = {}) {
    const requested = String(payload.custom_dfa?.baseDomain || payload.domain || "").toLowerCase();
    if (DOMAIN_DEFINITIONS[requested]) return requested;
    const query = String(payload.query || "");
    const score = (patterns) => patterns.reduce((total, [pattern, weight]) => {
      const matches = query.match(pattern);
      return total + (matches ? matches.length * weight : 0);
    }, 0);
    const scores = {
      precious_metals: score([[/\b(?:gold|silver|comex|precious\s+metals|non[- ]ferrous|copper|aluminum|aluminium)\b|\u9ec4\u91d1|\u767d\u94f6|\u8d35\u91d1\u5c5e|\u6709\u8272|\u94dc|\u94dd/gi, 4], [/\bmetal(?:s)?\b|\u91d1\u5c5e/gi, 1]]),
      etf: score([[/\b(?:ETF|fund|index)\b|\u57fa\u91d1|\u6307\u6570/gi, 5], [/\b(?:tracking|holding|holdings|valuation|turnover)\b|\u8ddf\u8e2a\u8bef\u5dee|\u8d44\u91d1\u6d41|\u6301\u4ed3/gi, 1]]),
      macro: score([[/\b(?:macro|GDP|CPI|PMI|inflation|employment|fiscal|monetary)\b|\u5b8f\u89c2|\u7ecf\u6d4e|\u901a\u80c0|\u5c31\u4e1a|\u8d22\u653f|\u8d27\u5e01|\u793e\u878d|\u5730\u4ea7|\u5185\u9700|\u5916\u9700/gi, 4]]),
      cotton: score([[/\bcotton\b|\u68c9\u82b1|\u68c9\u7eba|\u68c9\u7eb1/gi, 4]]),
      agriculture: score([[/\b(?:agriculture|soybean|corn|hog|grain)\b|\u519c\u4ea7\u54c1|\u5927\u8c46|\u7389\u7c73|\u751f\u732a|\u7cae\u98df/gi, 4]])
    };
    const ranked = ["precious_metals", "etf", "macro", "cotton", "agriculture"]
      .sort((a, b) => scores[b] - scores[a]);
    if (scores[ranked[0]] > 0) return ranked[0];
    return "precious_metals";
  }

  function internalDfa(label, materials, support, english = false) {
    const states = [
      { id: "I00", stage: "entry", label: english ? "State Entry" : "\u72b6\u6001\u5165\u53e3", detail: english ? `Receive user constraints and the upstream summary for “${label}”.` : `\u63a5\u6536“${label}”\u7684\u7528\u6237\u7ea6\u675f\u4e0e\u4e0a\u6e38\u6458\u8981。`, support_documents: support },
      ...materials.slice(0, 4).map((material, index) => ({ id: `M0${index + 1}`, stage: "material", label: material, detail: english ? `Bind demo material: ${material}` : `\u7ed1\u5b9a\u6f14\u793a\u6750\u6599：${material}`, support_documents: support })),
      { id: "V00", stage: "evidence", label: english ? "Evidence Aggregation" : "\u8bc1\u636e\u6c47\u5408", detail: english ? "Validate cutoff dates, provenance, and field completeness." : "\u68c0\u67e5\u6570\u636e\u671f、\u6765\u6e90\u548c\u5b57\u6bb5\u5b8c\u6574\u6027。", support_documents: support },
      { id: "C01", stage: "condition", label: english ? `Entry Condition · “${label}” requested` : `\u8fdb\u5165\u6761\u4ef6 · \u7528\u6237\u8981\u6c42“${label}”`, detail: `query.intent == '${label}'`, support_documents: support },
      { id: "G00", stage: "generation", label: english ? `Generate “${label}”` : `\u751f\u6210“${label}”`, detail: english ? "Organize demo facts and judgments under the state rule." : "\u6309\u72b6\u6001\u89c4\u5219\u7ec4\u7ec7\u6f14\u793a\u4e8b\u5b9e\u4e0e\u5224\u65ad。", support_documents: support },
      { id: "Q00", stage: "validation", label: english ? "Citation and Conflict Review" : "\u5f15\u7528\u4e0e\u51b2\u7a81\u590d\u6838", detail: english ? "Label demonstration evidence and preserve its limitations." : "\u6807\u8bb0\u6f14\u793a\u8bc1\u636e，\u4e0d\u4f5c\u4e3a\u771f\u5b9e\u6295\u8d44\u4f9d\u636e。", support_documents: support },
      { id: "O00", stage: "output", label: english ? "Section Output" : "\u6bb5\u843d\u8f93\u51fa", detail: english ? "Emit the section and pass its state summary downstream." : "\u8f93\u51fa\u6bb5\u843d\u5e76\u4f20\u9012\u72b6\u6001\u6458\u8981。", support_documents: support }
    ];
    const materialIds = states.filter((state) => state.stage === "material").map((state) => state.id);
    const transitions = [
      ...materialIds.map((id) => ({ source: "I00", target: id, condition: "required binding", support_documents: support })),
      ...materialIds.map((id) => ({ source: id, target: "V00", condition: "binding ready", support_documents: support })),
      { source: "V00", target: "C01", condition: `query.intent == '${label}'`, support_documents: support },
      { source: "C01", target: "G00", condition: "branch accepted", support_documents: support },
      { source: "G00", target: "Q00", condition: "draft ready", support_documents: support },
      { source: "Q00", target: "O00", condition: "validation passed", support_documents: support }
    ];
    return { states, transitions, sequence_patterns: [], source_case_files: 24, source_documents: 48 };
  }

  function buildTemplate(payload = {}) {
    if (payload.custom_dfa?.nodes?.length) {
      const custom = structuredClone(payload.custom_dfa);
      custom.nodes = custom.nodes.map((node, index) => ({
        ...node,
        x: Number(node.x ?? (index === 0 ? 50 : 310 + ((index - 1) % 3) * 260)),
        y: Number(node.y ?? (index === 0 ? 240 : 80 + Math.floor((index - 1) / 3) * 170)),
        internal_dfa: node.internal_dfa || internalDfa(node.label || node.id, node.materials || [], 24, payload.language === "en")
      }));
      custom.viewport = custom.viewport || [0, 0, 1100, 600];
      return custom;
    }
    const key = domainKey(payload);
    const sourceDefinition = DOMAIN_DEFINITIONS[key];
    const english = payload.language === "en";
    const definition = {
      ...sourceDefinition,
      labels: english ? sourceDefinition.labelsEn : sourceDefinition.labels,
      materials: english ? sourceDefinition.materialsEn : sourceDefinition.materials
    };
    const nodes = [{
      id: "S0", label: english ? `${definition.domain} Report Entry` : `${definition.domain} \u62a5\u544a\u4efb\u52a1\u5165\u53e3`, type: "root", x: 50, y: 245,
      guideline: english ? "Select executable writing states from the user intent and constraints." : "\u6839\u636e\u7528\u6237\u610f\u56fe\u9009\u62e9\u53ef\u6267\u884c\u5199\u4f5c\u72b6\u6001。", materials: [], parent: null, level: 0,
      support_documents: null, internal_dfa: internalDfa(english ? "Report Entry" : "\u62a5\u544a\u4efb\u52a1\u5165\u53e3", english ? ["User intent", "Research scope", "Time range", "Thresholds"] : ["\u7528\u6237\u610f\u56fe", "\u9700\u6c42\u8303\u56f4", "\u65f6\u95f4\u8303\u56f4", "\u9608\u503c\u914d\u7f6e"], 48, english)
    }];
    definition.labels.forEach((label, index) => {
      const column = Math.floor(index / 2);
      const row = index % 2;
      const support = 4200 - index * 370;
      nodes.push({
        id: `S${index + 1}`, label, type: "leaf", x: 310 + column * 270, y: 95 + row * 300,
        guideline: english ? `Organize verifiable facts, judgments, and risk boundaries for “${label}”.` : `\u56f4\u7ed5“${label}”\u7ec4\u7ec7\u53ef\u6838\u9a8c\u4e8b\u5b9e、\u5224\u65ad\u4e0e\u98ce\u9669\u8fb9\u754c。`,
        materials: definition.materials.slice(index % 2, index % 2 + 4), parent: "S0", level: 1,
        support_documents: support, frequency: Number((0.72 - index * 0.06).toFixed(2)),
        internal_dfa: internalDfa(label, definition.materials.slice(index % 2, index % 2 + 4), support, english)
      });
    });
    const edges = [];
    definition.labels.forEach((label, index) => {
      edges.push({ id: `T${String(edges.length + 1).padStart(3, "0")}`, source: "S0", target: `S${index + 1}`, condition_label: english ? `User intent requires “${label}”` : `\u7528\u6237\u610f\u56fe\u8981\u6c42“${label}”`, support_documents: 4200 - index * 370 });
      if (index > 0) edges.push({ id: `T${String(edges.length + 1).padStart(3, "0")}`, source: `S${index}`, target: `S${index + 1}`, condition_label: english ? "Stable successor" : "\u7a33\u5b9a\u540e\u7ee7", direct: true, support_documents: 2600 - index * 210 });
    });
    return { nodes, edges, viewport: [0, 0, 1120, 600] };
  }

  function selectStates(payload, template) {
    const query = String(payload.query || "");
    const leaves = template.nodes.filter((node) => node.type !== "root");
    const scores = leaves.map((node, index) => {
      const direct = query.includes(node.label);
      const risk = /(\u98ce\u9669|risk)/i.test(query) && /(\u98ce\u9669|risk)/i.test(node.label);
      const score = direct || risk ? 0.94 : Math.max(0.31, 0.78 - index * 0.08);
      return { id: node.id, label: node.label, score, similarity: score };
    }).sort((left, right) => right.score - left.score);
    const comprehensive = /\u540c\u65f6|\u5b8c\u6574|\u5168\u90e8|\u5168\u94fe\u8def|\u6df1\u5ea6|\u5468\u62a5|complete|comprehensive|full|weekly/i.test(query);
    const requestedCount = comprehensive ? Math.min(5, leaves.length) : Math.min(Math.max(3, Number(payload.fallback_top_k || 3)), leaves.length);
    const chosen = scores.slice(0, requestedCount).sort((left, right) => leaves.findIndex((node) => node.id === left.id) - leaves.findIndex((node) => node.id === right.id));
    return { ranked: scores, matched: chosen };
  }

  function routeFor(template, matched) {
    const ids = matched.map((item) => item.id);
    const edgeIds = [];
    let source = "S0";
    ids.forEach((target) => {
      const direct = template.edges.find((edge) => edge.source === source && edge.target === target)
        || template.edges.find((edge) => edge.source === "S0" && edge.target === target);
      if (direct) edgeIds.push(direct.id);
      source = target;
    });
    return { node_ids: ["S0", ...ids], edge_ids: edgeIds };
  }

  function requestedCutoff(payload = {}) {
    const matches = String(payload.query || "").match(/(?:19|20)\d{2}-\d{2}-\d{2}/g) || [];
    return matches.at(-1) || "2025-06-08";
  }

  function recentDates(cutoff) {
    const parsed = new Date(`${cutoff}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return [cutoff];
    return [6, 4, 2, 0].map((days) => {
      const date = new Date(parsed);
      date.setUTCDate(date.getUTCDate() - days);
      return date.toISOString().slice(0, 10);
    });
  }

  function demoBindings(key, node, index, cutoff) {
    const dates = recentDates(cutoff);
    const base = key === "precious_metals" ? 2330 : key === "etf" ? 1080 : key === "macro" ? 50 : 720;
    const priceRecords = dates.map((date, offset) => ({
      date,
      close: Number((base + index * 18.4 + offset * 7.3).toFixed(2)),
      pct_chg: Number((-0.35 + index * 0.17 + offset * 0.21).toFixed(2)),
      volume: 118400 + index * 9200 + offset * 4700
    }));
    const macroRecords = dates.map((date, offset) => ({
      date,
      dxy: Number((104.25 - offset * 0.31).toFixed(2)),
      usd_cny: Number((7.205 - offset * 0.008).toFixed(3)),
      real_yield: Number((2.03 - offset * 0.04).toFixed(2))
    }));
    const industryRecords = dates.map((date, offset) => ({
      date,
      inventory: 174200 - index * 2600 - offset * 900,
      holdings: Number((824.6 + index * 3.1 - offset * 1.4).toFixed(1)),
      change: Number((-0.7 + index * 0.22 + offset * 0.13).toFixed(2))
    }));
    const instrument = key === "precious_metals" ? ["COMEX Gold", "USD/CNY and DXY", "Gold inventories and ETF holdings"][index % 3]
      : key === "macro" ? ["Manufacturing activity", "Property and demand", "Prices and policy"][index % 3]
        : node.label;
    return [
      { status: "found", provider: "AkShare", endpoint: `${key}.point_in_time_market`, instrument, state_label: node.label, date: cutoff, records: priceRecords, provenance: "Curated offline snapshot using the public provider schema" },
      { status: "found", provider: "Tushare", endpoint: `${key}.macro_context`, instrument: "Rates, FX, and macro context", state_label: node.label, date: cutoff, records: macroRecords, provenance: "Curated offline snapshot using the public provider schema" },
      { status: "found", provider: "Demo Evidence Archive", endpoint: `${key}.industry_lineage`, instrument: node.materials?.slice(0, 2).join(" + ") || "Industry evidence", state_label: node.label, date: cutoff, records: industryRecords, provenance: "Bundled historical demonstration snapshot; not live market data" }
    ];
  }

  function demoSection(label, query, date, index, language) {
    if (language === "en") {
      const statements = {
        "Investment Recommendations": "The evidence trace separates directional signals from allocation constraints: prices, real yields, the dollar, and liquidity are bound to distinct DFA states before the recommendation is assembled. The resulting action remains conditional rather than presenting an unsupported point forecast.",
        "Industry View": "The section combines macro, supply-demand, inventory, and positioning states, and preserves the source and cutoff attached to each observation. Conflicting signals remain visible in the execution trace instead of being silently averaged away.",
        "Market Review": "Point-in-time price, return, and volume records are aligned to the requested historical window. Each displayed statistic can be opened in the evidence inspector to verify its provider schema, endpoint, period, and bound writing state.",
        "Industry Tracking": "Inventory, holdings, supply, demand, and policy observations are routed to the tracking state and then summarized for downstream sections. This prevents a later paragraph from consuming evidence outside its declared state-level scope.",
        "Risk Factors": "Rate, FX, price, liquidity, and coverage risks are kept as explicit conditions. Missing records would appear as coverage gaps and can block or qualify generation rather than being replaced by unverified claims."
      };
      return `${statements[label] || `AutoLogic matched “${label}” to the request, bound point-in-time records, and executed it as section ${index + 1}.`} Cutoff: ${date}. This GitHub Pages report uses a bundled historical demonstration snapshot; the Python deployment provides live providers and model-generated conclusions.`;
    }
    const statements = {
      \u6295\u8d44\u5efa\u8bae: "\u6f14\u793a\u8def\u5f84\u5efa\u8bae\u5148\u786e\u8ba4\u5b9e\u9645\u5229\u7387\u4e0e\u7f8e\u5143\u65b9\u5411，\u518d\u7ed3\u5408\u4ef7\u683c\u8d8b\u52bf\u5206\u5c42\u914d\u7f6e；\u5728\u771f\u5b9e\u8fd0\u884c\u4e2d，\u7cfb\u7edf\u4f1a\u7528\u6700\u65b0\u5e02\u573a\u6570\u636e\u66ff\u6362\u6b64\u793a\u4f8b。",
      \u884c\u4e1a\u89c2\u70b9: "\u6f14\u793a\u72b6\u6001\u663e\u793a\u4ef7\u683c、\u5b8f\u89c2\u4e0e\u4f9b\u9700\u4fe1\u606f\u9700\u8981\u8054\u5408\u5224\u65ad，\u5f53\u524d\u4ec5\u7528\u4e8e\u5c55\u793a\u8bc1\u636e\u7ed1\u5b9a\u548c\u72b6\u6001\u8f6c\u79fb\u65b9\u5f0f。",
      \u884c\u60c5\u56de\u987e: "\u6f14\u793a\u6570\u636e\u8bb0\u5f55\u4e86\u4ef7\u683c、\u6da8\u8dcc\u5e45\u4e0e\u6210\u4ea4\u53d8\u5316，\u5e76\u6309\u67e5\u8be2\u65f6\u95f4\u8303\u56f4\u8fdb\u884c\u65f6\u70b9\u6821\u9a8c；\u8fd9\u91cc\u4e0d\u4ee3\u8868\u5b9e\u65f6\u884c\u60c5。",
      \u884c\u4e1a\u8ddf\u8e2a: "\u6f14\u793a\u6d41\u7a0b\u5c06\u5e93\u5b58、\u4f9b\u7ed9、\u9700\u6c42\u53ca\u653f\u7b56\u4e8b\u4ef6\u7ed1\u5b9a\u5230\u540c\u4e00\u5199\u4f5c\u72b6\u6001，\u518d\u5411\u540e\u7ee7\u72b6\u6001\u4f20\u9012\u6458\u8981。",
      \u98ce\u9669\u63d0\u793a: "\u9700\u5173\u6ce8\u5229\u7387、\u6c47\u7387、\u4ef7\u683c\u6ce2\u52a8、\u6d41\u52a8\u6027\u53ca\u6570\u636e\u6ede\u540e\u98ce\u9669；\u6b63\u5f0f\u7ed3\u8bba\u5fc5\u987b\u4f7f\u7528\u53ef\u6838\u9a8c\u7684\u5b9e\u65f6\u6765\u6e90。"
    };
    return `${statements[label] || `\u7cfb\u7edf\u5df2\u5c06“${label}”\u5339\u914d\u5230\u5f53\u524d\u67e5\u8be2，\u5e76\u5b8c\u6210\u6f14\u793a\u8bc1\u636e\u7ed1\u5b9a\u4e0e\u6bb5\u843d\u7ec4\u88c5。`} \u672c\u6bb5\u751f\u6210\u4e8e ${date}，\u8f93\u5165\u4e3b\u9898\u4e3a“${query.slice(0, 60)}${query.length > 60 ? "…" : ""}”。`;
  }

  function buildAnalysis(payload = {}) {
    const key = domainKey(payload);
    const definition = DOMAIN_DEFINITIONS[key];
    const template = buildTemplate(payload);
    const selection = selectStates(payload, template);
    const route = routeFor(template, selection.matched);
    const date = requestedCutoff(payload);
    const language = payload.language === "en" ? "en" : "zh";
    const requestedLength = ["concise", "standard", "detailed"].includes(payload.report_length) ? payload.report_length : "standard";
    const lengthRanges = language === "en"
      ? { concise: [500, 800], standard: [1000, 1600], detailed: [2200, 3200] }
      : { concise: [800, 1200], standard: [1800, 2500], detailed: [3500, 5000] };
    const lengthLabels = language === "en"
      ? { concise: "Concise", standard: "Standard", detailed: "Detailed" }
      : { concise: "\u7cbe\u7b80", standard: "\u6807\u51c6", detailed: "\u8be6\u7ec6" };
    const [lengthMin, lengthMax] = lengthRanges[requestedLength];
    const reportLength = { key: requestedLength, label: lengthLabels[requestedLength], min: lengthMin, max: lengthMax, unit: language === "en" ? "words" : "Chinese characters" };
    const order = selection.matched.map((item) => item.id);
    const materials = {};
    const sections = order.map((nodeId, index) => {
      const node = template.nodes.find((item) => item.id === nodeId);
      const bindings = demoBindings(key, node, index, date);
      materials[nodeId] = {
        node_id: nodeId, label: node.label, required_materials: node.materials || [],
        retrieved_facts: language === "en"
          ? [`Three point-in-time datasets are bound to “${node.label}”.`, `Evidence cutoff: ${date}.`]
          : [`\u5df2\u5c06\u4e09\u7ec4\u65f6\u70b9\u6570\u636e\u7ed1\u5b9a\u5230“${node.label}”`, `\u6570\u636e\u622a\u6b62\u65e5\u671f：${date}`],
        ifind_bindings: bindings
      };
      return { node_id: nodeId, label: node.label, order: index + 1, content: demoSection(node.label, String(payload.query || (language === "en" ? "AutoLogic interactive demo" : "\u6f14\u793a\u67e5\u8be2")), date, index, language), evidence_verified: true, evidence_status: "demo" };
    });
    const allBindings = Object.values(materials).flatMap((material) => material.ifind_bindings || []);
    const providerNames = [...new Set(allBindings.map((binding) => binding.provider))];
    const providers = Object.fromEntries(providerNames.map((provider) => {
      const calls = allBindings.filter((binding) => binding.provider === provider).length;
      return [provider, { status: "found", calls, found: calls, errors: [] }];
    }));
    return {
      query: String(payload.query || (language === "en" ? "AutoLogic Interactive Demo" : "AutoLogic \u5728\u7ebf\u6f14\u793a")), tau: Number(payload.tau || 0.2), theta: Number(payload.theta || 0.5), date,
      domain: definition.domain, constraints: { date, domain: definition.domain, report_type: "query-specific demo report", report_length: reportLength },
      template, ranked: selection.ranked, matched: selection.matched,
      subtree_root: "S0", raw_subdfa: route, subdfa: route, execution_order: order, materials,
      report_sections: sections, report_status: "complete",
      evidence_summary: { total_bindings: allBindings.length, found_bindings: allBindings.length, provider: providerNames.join(" + ") },
      runtime: {
        domain_key: key, domain: definition.domain, language, report_length: reportLength, artifact_mode: "browser-demo", dfa_source: payload.custom_dfa ? "user" : "system",
        user_dfa: payload.custom_dfa ? { name: payload.custom_dfa.name || (language === "en" ? "User DFA" : "\u7528\u6237 DFA") } : null,
        rebuilt: false, fallback_top_k: Number(payload.fallback_top_k || 3),
        induction: { documents: 48, case_files: 24, frequency_threshold: 0.3, sequence_patterns: 6 },
        evidence: { enabled: true, requested: true, used: true, mode: "demo-snapshot", source: "browser-indexeddb", status: "found", providers_used: providerNames, summary: { total: allBindings.length, found: allBindings.length }, providers }
      }
    };
  }

  function decodeTextFile(file) {
    try {
      const extension = String(file.name || "").split(".").pop().toLowerCase();
      if (!["txt", "md", "csv", "json", "html", "htm"].includes(extension)) return "";
      const binary = atob(String(file.content_base64 || ""));
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes).slice(0, 250000);
    } catch (_error) {
      return "";
    }
  }

  function extractHeadings(files, fallbackLabels) {
    const headings = [];
    files.forEach((file) => {
      const text = decodeTextFile(file);
      text.split(/\r?\n/).forEach((line) => {
        const cleaned = line.trim().replace(/^#{1,6}\s*/, "").replace(/^[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u53410-9]+[、.．]\s*/, "").trim();
        if (cleaned.length >= 2 && cleaned.length <= 28 && (/^#{1,6}\s/.test(line.trim()) || /^[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u53410-9]+[、.．]/.test(line.trim()))) headings.push(cleaned);
      });
      fallbackLabels.forEach((label) => { if (text.includes(label)) headings.push(label); });
    });
    return [...new Set(headings)].slice(0, 8);
  }

  async function createTemplateJob(payload) {
    const english = payload.language === "en";
    const key = DOMAIN_DEFINITIONS[payload.domain] ? payload.domain : domainKey({ query: `${payload.name || ""} ${payload.category || ""}` });
    const definition = DOMAIN_DEFINITIONS[key];
    const labels = extractHeadings(payload.files || [], definition.labels);
    const selectedLabels = labels.length >= 2 ? labels : definition.labels.slice(0, Math.max(3, Math.min(6, (payload.files || []).length + 2)));
    const id = `browser-dfa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nodes = [{ id: "S0", label: `${payload.name || (english ? "Uploaded Template" : "\u4e0a\u4f20\u6a21\u677f")} ${english ? "Entry" : "\u5165\u53e3"}`, type: "root", materials: [], parent: null, level: 0 }];
    selectedLabels.forEach((label, index) => nodes.push({
      id: `S${index + 1}`,
      label,
      type: "leaf",
      materials: definition.materials.slice(index % 2, index % 2 + 4),
      parent: "S0",
      level: 1,
      guideline: english ? `Induce the writing contract for “${label}” from the uploaded template.` : `\u6839\u636e\u4e0a\u4f20\u6a21\u677f\u5f52\u7eb3“${label}”\u7684\u5199\u4f5c\u8981\u6c42。`,
      support_documents: (payload.files || []).length
    }));
    const edges = selectedLabels.map((_label, index) => ({
      id: `T${String(index + 1).padStart(3, "0")}`,
      source: index === 0 ? "S0" : `S${index}`,
      target: `S${index + 1}`,
      condition_label: index === 0 ? (english ? "User intent match" : "\u7528\u6237\u610f\u56fe\u5339\u914d") : (english ? "Stable template order" : "\u6a21\u677f\u7a33\u5b9a\u987a\u5e8f"),
      direct: index > 0
    }));
    const files = (payload.files || []).map((file) => ({ name: file.name, type: file.type, size: file.size }));
    const quality = { document_count: files.length, state_count: selectedLabels.length, transition_count: edges.length, frequency_threshold: Number(payload.frequency_threshold || 0.3), confidence: files.length >= 3 ? "high" : "medium", file_errors: [] };
    const graph = { id, name: payload.name || `${definition.domain} · ${english ? "Browser Template DFA" : "\u6d4f\u89c8\u5668\u6a21\u677f DFA"}`, baseDomain: key, category: payload.category || (english ? "Uncategorized Templates" : "\u672a\u5206\u7c7b\u6a21\u677f"), nodes, edges, files, quality, origin: "browser-template-demo", createdAt: new Date().toISOString() };
    await dbPut("templateDfas", { id, name: graph.name, domain: key, category: graph.category, graph, files, quality, archived: false });
    const jobId = `browser-job-${Date.now()}`;
    const now = new Date().toLocaleTimeString();
    const job = { id: jobId, job_id: jobId, status: "complete", stage: "complete", progress: 100, message: english ? "Template parsing and DFA induction completed in the browser." : "\u6d4f\u89c8\u5668\u7aef\u6a21\u677f\u89e3\u6790\u4e0e DFA \u5f52\u7eb3\u5df2\u5b8c\u6210。", result_dfa_id: id, quality, logs: [
      { time: now, message: english ? `Read ${files.length} template files` : `\u8bfb\u53d6 ${files.length} \u4e2a\u6a21\u677f\u6587\u4ef6` },
      { time: now, message: english ? `Extracted and aligned ${selectedLabels.length} writing states` : `\u62bd\u53d6\u5e76\u5bf9\u9f50 ${selectedLabels.length} \u4e2a\u5199\u4f5c\u72b6\u6001` },
      { time: now, message: english ? `Induced ${edges.length} stable transitions` : `\u5f52\u7eb3 ${edges.length} \u6761\u7a33\u5b9a\u8f6c\u79fb` },
      { time: now, message: english ? "Saved to the current browser database" : "\u5df2\u4fdd\u5b58\u5230\u5f53\u524d\u6d4f\u89c8\u5668\u6570\u636e\u5e93" }
    ] };
    await dbPut("jobs", job);
    return { ...job, status: "running", stage: "extracting", progress: 12, message: english ? "Parsing templates in the browser." : "\u6b63\u5728\u6d4f\u89c8\u5668\u4e2d\u89e3\u6790\u6a21\u677f。" };
  }

  const loadedExamples = new Map();
  function loadExample(video) {
    const name = video ? "nvda-replay" : "hub-snapshots";
    if (!loadedExamples.has(name)) {
      const load = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "./" + name + ".js?v=equity3";
        script.onload = () => resolve(video ? window.nvdaReplays : window.hubSnapshots);
        script.onerror = () => {
          loadedExamples.delete(name);
          reject(new Error("Could not load this example. Check your connection and try again."));
        };
        document.head.appendChild(script);
      });
      loadedExamples.set(name, load);
    }
    return loadedExamples.get(name);
  }

  async function apiPost(path, payload = {}) {
    if (["/pipeline/preview","/reports/generate"].includes(path)) {
      const q = String(payload.query || "").trim();
      const example = studioExamples.match(q);
      if (example && !payload.custom_dfa) {
        const video = example[0] === "nvda";
        const data = await loadExample(video);
        const analysis = JSON.parse(JSON.stringify(video ? data[studioExamples.cutoff()] : data[example[2]]));
        const result = { analysis, report_sections: analysis.report_sections, report_status: analysis.report_status,
          ai_used:false, model:video ? "Public rerun" : "Public snapshot", status:analysis.report_status };
        if (path==="/reports/generate") {
          result.id = result.run_id = `browser-run-${Date.now()}`;
          await dbPut("runs",result);
        }
        return result;
      }
      if (/\u82f1\u4f1f\u8fbe|\u9ec4\u4ec1\u52cb|\u7f8e\u80a1|\u7f8e\u56fd|\u7f8e\u8054\u50a8|\u975e\u519c|\u8bae\u606f|\u52a0\u606f|\u6218\u4e89|\u6d77\u5ce1|\u539f\u6cb9|\u7279\u6717\u666e|\u77f3\u6cb9|nvidia|nvda|jensen huang|fomc|adp|cpi|spy|soxx|qqq|xlk|nonfarm|hormuz|brent|trump|wti|US stocks?|US ETF/i.test(q) || payload.data_source==="global") {
        throw new Error(payload.language==="en" ? "Static demo: choose a public snapshot on the home page. Custom market searches require the Python backend." : "\u9759\u6001\u7248\u4ec5\u652f\u6301\u9996\u9875\u7684\u5168\u7403\u5e02\u573a\u5feb\u7167\u793a\u4f8b。\u81ea\u5b9a\u4e49\u5e02\u573a\u67e5\u8be2\u8bf7\u4f7f\u7528\u672c\u5730\u6216\u670d\u52a1\u5668\u7248。");
      }
    }
    if (path === "/pipeline/preview") return { analysis: buildAnalysis(payload), run_id: null, ai_used: false, model: "Browser Demo Engine" };
    if (path === "/reports/generate") {
      const analysis = buildAnalysis(payload);
      const runId = `browser-run-${Date.now()}`;
      const result = { id: runId, run_id: runId, analysis, report_sections: analysis.report_sections, ai_used: false, model: "Browser Demo Engine", status: "complete" };
      await dbPut("runs", result);
      return result;
    }
    if (path === "/reports/refine") {
      const instruction = String(payload.instruction || "").trim();
      const english = payload.language === "en";
      const sections = (payload.sections || []).map((section) => ({ ...section, content: `${section.content}\n\n${english ? `Demo revision: this section was reorganized in response to “${instruction}”.` : `\u6f14\u793a\u8c03\u6574：\u5df2\u6839\u636e“${instruction}”\u91cd\u65b0\u7ec4\u7ec7\u672c\u8282\u8868\u8fbe。`}` }));
      return { report_sections: sections, ai_used: false, model: "Browser Demo Engine" };
    }
    if (path === "/template-dfa-jobs") return createTemplateJob(payload);
    if (path === "/template-dfas/archive") {
      const item = await dbGet("templateDfas", String(payload.id || ""));
      if (item) await dbPut("templateDfas", { ...item, archived: true });
      return { ok: true };
    }
    throw new Error(`\u5728\u7ebf\u6f14\u793a\u6682\u4e0d\u652f\u6301：${path}`);
  }

  async function apiGet(path) {
    if (path.startsWith("/writing-dfa?")) {
      const params = new URLSearchParams(path.split("?")[1]);
      const domain = params.get("domain");
      if (domain === "macro" && params.get("language") === "en") {
        const sample = await loadExample(true);
        return { domain, template: JSON.parse(JSON.stringify(sample.template)), source: "demo",
          automaton: {initial_state:"S0"}, training: sample.runtime.induction };
      }
      const template = buildTemplate({ domain, language: params.get("language") });
      return { domain, template, source: "demo", automaton: { initial_state: template.nodes[0]?.id }, training: {} };
    }
    if (path === "/template-dfas") {
      const items = (await dbGetAll("templateDfas")).filter((item) => !item.archived);
      return { items };
    }
    if (path.startsWith("/template-dfa-jobs/")) return dbGet("jobs", decodeURIComponent(path.split("/").pop()));
    if (path.startsWith("/template-dfas/")) return dbGet("templateDfas", decodeURIComponent(path.split("/").pop()));
    if (path.startsWith("/runs/")) return dbGet("runs", decodeURIComponent(path.split("/").pop()));
    throw new Error(`\u5728\u7ebf\u6f14\u793a\u6682\u4e0d\u652f\u6301：${path}`);
  }

  window.AutoLogicPagesDemo = { apiPost, apiGet, buildAnalysis, databaseName: DB_NAME };
})();
