// The frontend proxy keeps API calls same-origin, which also makes a single
// Cpolar HTTP tunnel sufficient for sharing the complete application.
const CAPTURE_MODE = new URLSearchParams(window.location.search).get("capture");
const IS_CAPTURE_MODE = CAPTURE_MODE === "1";
const IS_REPORT_CAPTURE_MODE = CAPTURE_MODE === "report";
const IS_WORKFLOW_CAPTURE_MODE = CAPTURE_MODE === "workflow";
if (IS_CAPTURE_MODE) document.documentElement.classList.add("capture-mode");
if (IS_REPORT_CAPTURE_MODE) document.documentElement.classList.add("capture-report-mode");
if (IS_WORKFLOW_CAPTURE_MODE) document.documentElement.classList.add("capture-workflow-mode");
const API_BASE = "/api/v1";
const STORAGE_KEY = "autologic-history-v2";
const MY_DFA_STORAGE_KEY = "autologic-user-dfas-v1";
const COMPOSER_DFA_STORAGE_KEY = "autologic-composer-dfa-v1";
const EVIDENCE_TYPES_STORAGE_KEY = "autologic-evidence-types-v1";
const IS_GITHUB_PAGES = (
  window.location.hostname.endsWith(".github.io")
  || window.location.hostname === "anonymous.4open.science"
  || window.location.hostname.endsWith(".4open.science")
  || window.location.protocol === "file:"
);
function safeStorageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (_error) {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (_error) {
    return false;
  }
}

const { ui } = window.AutoLogicI18n;
let IS_ENGLISH = window.AutoLogicI18n.language === "en";
const EVIDENCE_TYPE_HINTS = Object.freeze({
  get reference() { return ui("适合说明书、指南和研究登记。", "For labels, guidelines, and study registries."); },
  get observed() { return ui("适合已发生的观测或统计数据。按报告时间范围筛选。", "For observations and statistics. Filters by the report date range."); },
  get forecast() { return ui("适合天气预报等预测数据。按预测有效日期筛选。", "For forecasts. Filters by their valid dates."); },
  get gold_price() { return ui("用于补充有日期和报价单位的黄金现货或期货价格。", "For dated gold spot or futures prices with a quoted unit."); }
});
const THRESHOLD_PRESETS = Object.freeze({
  core: { theta: 0.70, tau: 0.45, topK: 2, get summary() { return ui("核心 · 只保留关键状态", "Core · Key states only"); } },
  balanced: { theta: 0.50, tau: 0.20, topK: 3, get summary() { return ui("均衡 · 兼顾核心与覆盖", "Balanced · Core and coverage"); } },
  comprehensive: { theta: 0.30, tau: 0.10, topK: 8, get summary() { return ui("全面 · 扩大状态覆盖", "Comprehensive · Expanded coverage"); } }
});
const REPORT_LENGTH_PRESETS = Object.freeze({
  concise: {
    get label() { return ui("精简", "Concise"); },
    get range() { return ui("800–1200 字", "500–800 words"); },
    get hint() { return ui("适合摘要、快评和快速阅读。", "Best for briefs, quick takes, and fast reading."); }
  },
  standard: {
    get label() { return ui("标准", "Standard"); },
    get range() { return ui("1800–2500 字", "1000–1600 words"); },
    get hint() { return ui("适合完整研究报告，兼顾分析深度与阅读效率。", "Balances analytical depth with reading efficiency."); }
  },
  detailed: {
    get label() { return ui("详细", "Detailed"); },
    get range() { return ui("3500–5000 字", "2200–3200 words"); },
    get hint() { return ui("适合需要充分展开证据、逻辑和风险讨论的深度报告。", "Best for deeper evidence, reasoning, and risk discussion."); }
  }
});
const GENERATION_PROVIDER_PRESETS = Object.freeze({
  deepseek: { label: "DeepSeek", model: "deepseek-flash", baseUrl: "https://api.deepseek.com" },
  gateway_claude: { label: "Claude / API" },
  gateway_gpt: { label: "GPT / API" },
  openai: { get label() { return ui("GPT / OpenAI 直连", "GPT / OpenAI Direct"); }, model: "gpt-4.1-mini", baseUrl: "https://api.openai.com/v1" },
  kimi: { label: "Kimi / Moonshot", model: "moonshot-v1-32k", baseUrl: "https://api.moonshot.cn/v1" },
  doubao: { get label() { return ui("豆包 / 火山引擎", "Doubao / Volcengine"); }, model: "doubao-seed-1-6-250615", baseUrl: "https://ark.cn-beijing.volces.com/api/v3" },
  custom: { get label() { return ui("自定义兼容接口", "Custom Compatible API"); }, model: "custom-model", baseUrl: "https://example.com/v1" }
});
const EMBEDDING_PROVIDER_PRESETS = Object.freeze({
  dashscope: { get label() { return ui("阿里云百炼 / DashScope", "Alibaba Cloud / DashScope"); }, model: "text-embedding-v4", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  openai: { label: "OpenAI Embedding", model: "text-embedding-3-large", baseUrl: "https://api.openai.com/v1" },
  doubao: { get label() { return ui("豆包 Embedding", "Doubao Embedding"); }, model: "doubao-embedding-large-text-250515", baseUrl: "https://ark.cn-beijing.volces.com/api/v3" },
  zhipu: { get label() { return ui("智谱 Embedding", "Zhipu Embedding"); }, model: "embedding-3", baseUrl: "https://open.bigmodel.cn/api/paas/v4" },
  custom: { get label() { return ui("自定义兼容接口", "Custom Compatible API"); }, model: "embedding-model", baseUrl: "https://example.com/v1" }
});
// Presentation only. Requests, settings and history keep the provider's exact API ID.
// Versioned aliases follow https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
// and the OpenAI and Claude public model catalogs. Unknown IDs pass through unchanged.
const MODEL_DISPLAY_NAMES = new Map([
  ["deepseek-flash", "DeepSeek-V4.1-Flash-1017"],
  ["deepseek-v4-pro", "DeepSeek-V4-Pro-0813"],
  ["gpt-4.1-mini", "GPT-4.1 mini"],
  ["gpt-5.6-sol", "GPT-5.6 Sol"],
  ["gpt-5.6-terra", "GPT-5.6 Terra"],
  ["gpt-6", "GPT-6"],
  ["gpt-6-astra", "GPT-6 Astra"],
  ["gpt-6-luna", "GPT-6 Luna"],
  ["gpt-6-sol", "GPT-6 Sol"],
  ["gpt-6.1-sol", "GPT-6.1 Sol"],
  ["gpt-6.1-terra", "GPT-6.1 Terra"],
  ["gpt-6.2-astra", "GPT-6.2 Astra"],
  ["gpt-6.2-sol", "GPT-6.2 Sol"],
  ["gpt-6.3-astra", "GPT-6.3 Astra"],
  ["claude-sonnet-5", "Claude Sonnet 5"],
  ["claude-haiku-5-5", "Claude Haiku 5.5"],
  ["claude-opus-4-6", "Claude Opus 4.6"],
  ["claude-opus-4-7", "Claude Opus 4.7"],
  ["claude-opus-4-8", "Claude Opus 4.8"],
  ["claude-opus-5", "Claude Opus 5"],
  ["claude-opus-5-5", "Claude Opus 5.5"],
  ["claude-fable-5", "Claude Fable 5"],
  ["claude-fable-5-1", "Claude Fable 5.1"],
  ["claude-fable-5-2", "Claude Fable 5.2"],
  ["doubao-seed-1-6-250615", "Doubao-Seed-1.6"],
  ["doubao-embedding-large-text-250515", "Doubao-embedding-large"],
  ["embedding-3", "Embedding-3"]
]);

function modelDisplayName(id) {
  return MODEL_DISPLAY_NAMES.get(id) || id || "";
}

const INTERNAL_DFA_STAGE_LABELS = Object.freeze({
  get entry() { return ui("入口状态", "Entry State"); },
  get material() { return ui("材料绑定", "Material Binding"); },
  get evidence() { return ui("证据汇合", "Evidence Aggregation"); },
  get event() { return ui("证据事件", "Evidence Event"); },
  get condition() { return ui("条件决策", "Condition Decision"); },
  get generation() { return ui("段落生成", "Section Generation"); },
  get validation() { return ui("引用审查元数据", "Citation Review Metadata"); },
  get output() { return ui("段落输出", "Section Output"); }
});
const DFA_SYSTEM_DOMAINS = {
  precious_metals: ["贵金属 / 有色", "Precious & Base Metals"],
  etf: ["ETF", "ETF"],
  macro: ["宏观", "Macro"],
  cotton: ["棉花", "Cotton"],
  agriculture: ["农产品", "Agriculture"]
};
const DFA_DOMAIN_LABELS = Object.freeze({
  get precious_metals() { return ui(...DFA_SYSTEM_DOMAINS.precious_metals); },
  etf: "ETF",
  get macro() { return ui(...DFA_SYSTEM_DOMAINS.macro); },
  get cotton() { return ui(...DFA_SYSTEM_DOMAINS.cotton); },
  get agriculture() { return ui(...DFA_SYSTEM_DOMAINS.agriculture); },
  get general() { return ui("通用","General"); }, get medical() { return ui("医疗","Health"); }, get legal() { return ui("法律","Law"); }, get weather() { return ui("气象","Weather"); }
});
const myDfaText = createMyDfaText(apiGet, DFA_SYSTEM_DOMAINS);

const state = {
  language: IS_ENGLISH ? "en" : "zh",
  health: null,
  analysis: null,
  response: null,
  activeQuery: "",
  activeHistoryId: null,
  reportReady: false,
  busy: false,
  playToken: 0,
  pendingTimer: null,
  pendingStartedAt: 0,
  reportGenerationTimer: null,
  reportGenerationStartedAt: 0,
  healthCheckInFlight: false,
  healthCheckTimer: null,
  revisions: [],
  expandedReportDfaKey: null,
  myDfas: loadMyDfas(),
  libraryDfas: [],
  composerDfaId: loadComposerDfaId(),
  activeMyDfaId: null,
  myDfaDraft: null,
  myDfaSelectedNodeId: null,
  myDfaDirty: false,
  uploadedDfas: [],
  uploadedDfasLoaded: false,
  uploadFiles: [],
  uploadBuildJobId: null,
  uploadBuildPollTimer: null,
  uploadPreviewDfaId: null,
  history: loadHistory()
};

const els = {
  newChat: document.getElementById("newChatButton"),
  historyList: document.getElementById("historyList"),
  historyCount: document.getElementById("historyCount"),
  domain: document.getElementById("domainSelect"),
  theta: document.getElementById("thetaInput"),
  thetaValue: document.getElementById("thetaValue"),
  tau: document.getElementById("tauInput"),
  tauValue: document.getElementById("tauValue"),
  fallbackTopK: document.getElementById("fallbackTopKInput"),
  thresholdPresetSummary: document.getElementById("thresholdPresetSummary"),
  thresholdPresetControl: document.getElementById("composerThresholdControl"),
  thresholdPresetButtonLabel: document.getElementById("thresholdPresetButtonLabel"),
  thresholdPresetButtonMeta: document.getElementById("thresholdPresetButtonMeta"),
  reportLengthControl: document.getElementById("reportLengthControl"),
  reportLengthLabel: document.getElementById("reportLengthLabel"),
  reportLengthMeta: document.getElementById("reportLengthMeta"),
  reportLengthHint: document.getElementById("reportLengthHint"),
  composerDfaSourceControl: document.getElementById("composerDfaSourceControl"),
  composerDfaSourceLabel: document.getElementById("composerDfaSourceLabel"),
  composerDfaSourceMeta: document.getElementById("composerDfaSourceMeta"),
  composerDfaSelect: document.getElementById("composerDfaSelect"),
  manageComposerDfa: document.getElementById("manageComposerDfaButton"),
  composerTheta: document.getElementById("composerThetaInput"),
  composerThetaValue: document.getElementById("composerThetaValue"),
  composerTau: document.getElementById("composerTauInput"),
  composerTauValue: document.getElementById("composerTauValue"),
  composerFallbackTopK: document.getElementById("composerFallbackTopKInput"),
  remoteEmbedding: document.getElementById("remoteEmbeddingInput"),
  dataSource: document.getElementById("dataSourceSelect"),
  externalEvidence: document.getElementById("externalEvidenceSettings"),
  externalEvidenceButton: document.getElementById("externalEvidenceButton"),
  composerExternalEvidenceButton: document.getElementById("composerExternalEvidenceButton"),
  externalEvidenceKind: document.getElementById("externalEvidenceKind"),
  evidenceGapNotice: document.getElementById("evidenceGapNotice"),
  rerunWithEvidence: document.getElementById("rerunWithEvidence"),
  sourceLearning: document.getElementById("sourceLearningInput"),
  forceRelearn: document.getElementById("forceRelearnInput"),
  runtimeDot: document.getElementById("runtimeDot"),
  runtimeStatus: document.getElementById("runtimeStatus"),
  dfaRuntime: document.getElementById("dfaRuntime"),
  evidenceRuntime: document.getElementById("evidenceRuntime"),
  modelRuntime: document.getElementById("modelRuntime"),
  apiStatus: document.getElementById("apiStatus"),
  pagesDemoBanner: document.getElementById("pagesDemoBanner"),
  conversation: document.getElementById("conversationScroll"),
  emptyState: document.getElementById("emptyState"),
  pastMessages: document.getElementById("pastMessages"),
  currentTurn: document.getElementById("currentTurn"),
  queryEcho: document.getElementById("queryEcho"),
  runTitle: document.getElementById("runTitle"),
  runSubtitle: document.getElementById("runSubtitle"),
  runBadge: document.getElementById("runBadge"),
  stageRail: document.getElementById("stageRail"),
  primaryKicker: document.getElementById("primaryKicker"),
  primaryTitle: document.getElementById("primaryTitle"),
  reportProgress: document.getElementById("reportProgress"),
  reportMeta: document.getElementById("reportMeta"),
  reportPreview: document.getElementById("reportPreview"),
  copyReport: document.getElementById("copyReportButton"),
  downloadReport: document.getElementById("downloadReportButton"),
  revisionThread: document.getElementById("revisionThread"),
  offlineDfa: document.getElementById("offlineDfaButton"),
  offlineDfaModal: document.getElementById("offlineDfaModal"),
  myDfa: document.getElementById("myDfaButton"),
  uploadDfa: document.getElementById("uploadDfaButton"),
  apiSettings: document.getElementById("apiSettingsButton"),
  composerApiSettings: document.getElementById("composerApiSettingsButton"),
  apiSettingsIndicator: document.getElementById("apiSettingsIndicator"),
  apiSettingsForm: document.getElementById("apiSettingsForm"),
  apiSettingsMessage: document.getElementById("apiSettingsMessage"),
  cancelApiSettings: document.getElementById("cancelApiSettingsButton"),
  saveApiSettings: document.getElementById("saveApiSettingsButton"),
  apiAdminSection: document.getElementById("apiAdminSection"),
  apiAdminToken: document.getElementById("apiAdminTokenInput"),
  generationProviderProfiles: document.getElementById("generationProviderProfiles"),
  embeddingProviderProfiles: document.getElementById("embeddingProviderProfiles"),
  evidenceActiveSource: document.getElementById("evidenceActiveSourceSelect"),
  akshareEnabled: document.getElementById("akshareEnabledInput"),
  akshareStatus: document.getElementById("akshareStatusText"),
  tushareToken: document.getElementById("tushareTokenInput"),
  clearTushareToken: document.getElementById("clearTushareTokenInput"),
  ifindEnabled: document.getElementById("ifindEnabledInput"),
  ifindUsername: document.getElementById("ifindUsernameInput"),
  ifindPassword: document.getElementById("ifindPasswordInput"),
  clearIfindCredentials: document.getElementById("clearIfindCredentialsInput"),
  uploadComposerDfa: document.getElementById("uploadComposerDfaButton"),
  uploadDfaModal: document.getElementById("uploadDfaModal"),
  closeUploadDfa: document.getElementById("closeUploadDfaButton"),
  uploadDfaSummary: document.getElementById("uploadDfaSummary"),
  uploadDfaName: document.getElementById("uploadDfaNameInput"),
  uploadDfaCategory: document.getElementById("uploadDfaCategoryInput"),
  uploadDfaDomain: document.getElementById("uploadDfaDomainSelect"),
  uploadDfaTheta: document.getElementById("uploadDfaThetaInput"),
  uploadDfaThetaValue: document.getElementById("uploadDfaThetaValue"),
  uploadDfaDropzone: document.getElementById("uploadDfaDropzone"),
  uploadDfaFileInput: document.getElementById("uploadDfaFileInput"),
  uploadDfaFileList: document.getElementById("uploadDfaFileList"),
  startUploadDfaBuild: document.getElementById("startUploadDfaBuildButton"),
  uploadDfaProgress: document.getElementById("uploadDfaProgress"),
  uploadDfaProgressStage: document.getElementById("uploadDfaProgressStage"),
  uploadDfaProgressPercent: document.getElementById("uploadDfaProgressPercent"),
  uploadDfaProgressMessage: document.getElementById("uploadDfaProgressMessage"),
  uploadDfaProgressBar: document.getElementById("uploadDfaProgressBar"),
  uploadDfaProgressSteps: document.getElementById("uploadDfaProgressSteps"),
  uploadDfaProgressLog: document.getElementById("uploadDfaProgressLog"),
  uploadDfaLibraryCount: document.getElementById("uploadDfaLibraryCount"),
  uploadDfaLibraryDomain: document.getElementById("uploadDfaLibraryDomain"),
  uploadDfaLibrarySearch: document.getElementById("uploadDfaLibrarySearch"),
  refreshUploadDfaLibrary: document.getElementById("refreshUploadDfaLibraryButton"),
  uploadDfaLibrary: document.getElementById("uploadDfaLibrary"),
  uploadDfaPreview: document.getElementById("uploadDfaPreview"),
  uploadDfaPreviewCategory: document.getElementById("uploadDfaPreviewCategory"),
  uploadDfaPreviewName: document.getElementById("uploadDfaPreviewName"),
  closeUploadDfaPreview: document.getElementById("closeUploadDfaPreviewButton"),
  uploadDfaPreviewMetrics: document.getElementById("uploadDfaPreviewMetrics"),
  uploadDfaPreviewSvg: document.getElementById("uploadDfaPreviewSvg"),
  uploadDfaPreviewFiles: document.getElementById("uploadDfaPreviewFiles"),
  myDfaModal: document.getElementById("myDfaModal"),
  closeMyDfa: document.getElementById("closeMyDfaButton"),
  myDfaSummary: document.getElementById("myDfaSummary"),
  myDfaDomain: document.getElementById("myDfaDomainSelect"),
  importMyDfa: document.getElementById("importMyDfaButton"),
  myDfaCount: document.getElementById("myDfaCount"),
  myDfaList: document.getElementById("myDfaList"),
  myDfaEmpty: document.getElementById("myDfaEmpty"),
  myDfaEditor: document.getElementById("myDfaEditor"),
  myDfaName: document.getElementById("myDfaNameInput"),
  addMyDfaNode: document.getElementById("addMyDfaNodeButton"),
  saveMyDfa: document.getElementById("saveMyDfaButton"),
  deleteMyDfa: document.getElementById("deleteMyDfaButton"),
  myDfaMetrics: document.getElementById("myDfaMetrics"),
  myDfaSvg: document.getElementById("myDfaSvg"),
  myDfaNodeEditor: document.getElementById("myDfaNodeEditor"),
  myDfaEdgeCount: document.getElementById("myDfaEdgeCount"),
  myDfaEdgeList: document.getElementById("myDfaEdgeList"),
  myDfaEdgeSource: document.getElementById("myDfaEdgeSource"),
  myDfaEdgeTarget: document.getElementById("myDfaEdgeTarget"),
  myDfaEdgeCondition: document.getElementById("myDfaEdgeCondition"),
  addMyDfaEdge: document.getElementById("addMyDfaEdgeButton"),
  scope: document.getElementById("scopeInput"),
  timeRange: document.getElementById("timeRangeInput"),
  stateConstraints: document.getElementById("stateConstraintsInput"),
  timeRangePreset: document.getElementById("timeRangePresetSelect"),
  composer: document.getElementById("mainComposer"),
  composerFields: document.getElementById("composerFields"),
  modeButton: document.getElementById("modeButton"),
  query: document.getElementById("queryInput"),
  composerRun: document.getElementById("composerRunButton")
};
const servicePages = createServicePages();
const evidenceSources = createEvidenceSources();
const apiEditor = createApiEditor();

function buildTimeRangeChoices() {
  const english = state.language === "en";
  return {
    presets: {
      "complete-week": english ? "2025-06-02 to 2025-06-08" : "2025-06-02 至 2025-06-08",
      "earlier-week": "2025/11/24-2025/11/30",
      "chinese-week": english ? "Dec 1–7, 2025" : "2025年12月1日至12月7日",
      "complete-data-month": english ? "January 2026" : "2026年1月",
      "complete-quarter": english ? "Q1 2026" : "2026年第一季度",
      cutoff: english ? "As of 2026-03-31" : "截至 2026-03-31"
    },
    recommendations: [
      { preset: "complete-week", label: english ? "2025-06-02 to 2025-06-08" : "2025-06-02 至 2025-06-08", title: english ? "Historical week in hyphenated format" : "2025 年历史周区间，横线日期格式", recommended: true },
      { preset: "earlier-week", label: "2025/11/24-2025/11/30", title: english ? "Historical week in slash format" : "2025 年历史周区间，斜杠日期格式" },
      { preset: "chinese-week", label: english ? "Dec 1–7, 2025" : "2025年12月1日至12月7日", title: english ? "Historical week in written-date format" : "2025 年历史周区间，中文日期格式" },
      { preset: "complete-data-month", label: english ? "January 2026" : "2026年1月", title: english ? "An earlier month in 2026" : "2026 年较早月份" },
      { preset: "complete-quarter", label: english ? "Q1 2026" : "2026年第一季度", title: english ? "A complete quarter in 2026" : "2026 年完整季度" },
      { preset: "cutoff", label: english ? "As of 2026-03-31" : "截至 2026-03-31", title: english ? "Explicit historical cutoff date" : "明确历史截止日期" }
    ]
  };
}

function initializeTimeRangeChoices() {
  const selected = els.timeRangePreset.value;
  const choices = buildTimeRangeChoices();
  els.timeRangePreset.innerHTML = `<option value="">${state.language === "en" ? "Select Example" : "选择示例"}</option>`;
  choices.recommendations.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.preset;
    option.textContent = item.recommended ? `${state.language === "en" ? "Recommended" : "推荐"} · ${item.label}` : item.label;
    option.title = item.title;
    els.timeRangePreset.appendChild(option);
  });
  els.timeRangePreset.value = selected;
}

function updateThresholdPresetUi() {
  const theta = Number(els.theta.value);
  const tau = Number(els.tau.value);
  const topK = Number(els.fallbackTopK.value);
  const matched = Object.entries(THRESHOLD_PRESETS).find(([, preset]) => (
    Math.abs(theta - preset.theta) < 0.001
    && Math.abs(tau - preset.tau) < 0.001
    && topK === preset.topK
  ));
  document.querySelectorAll("[data-threshold-preset]").forEach((button) => {
    const active = button.dataset.thresholdPreset === matched?.[0];
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  els.thresholdPresetSummary.textContent = matched
    ? `${matched[1].summary} · θ ${theta.toFixed(2)} / τ ${tau.toFixed(2)} / Top-${topK}`
    : `${ui("自定义", "Custom")} · θ ${theta.toFixed(2)} / τ ${tau.toFixed(2)} / Top-${topK}`;
  els.thresholdPresetButtonLabel.textContent = matched ? matched[1].summary.split(" · ")[0] : ui("自定义", "Custom");
  els.thresholdPresetButtonMeta.textContent = `θ ${theta.toFixed(2)} · τ ${tau.toFixed(2)} · Top-${topK}`;
  els.composerTheta.value = String(theta);
  els.composerThetaValue.textContent = theta.toFixed(2);
  els.composerTau.value = String(tau);
  els.composerTauValue.textContent = tau.toFixed(2);
  els.composerFallbackTopK.value = String(topK);
}

function applyComposerThresholdControls() {
  els.theta.value = els.composerTheta.value;
  els.tau.value = els.composerTau.value;
  els.fallbackTopK.value = els.composerFallbackTopK.value;
  els.thetaValue.textContent = Number(els.theta.value).toFixed(2);
  els.tauValue.textContent = Number(els.tau.value).toFixed(2);
  updateThresholdPresetUi();
}

function applyThresholdPreset(name) {
  const preset = THRESHOLD_PRESETS[name];
  if (!preset) return;
  els.theta.value = String(preset.theta);
  els.tau.value = String(preset.tau);
  els.fallbackTopK.value = String(preset.topK);
  els.thetaValue.textContent = preset.theta.toFixed(2);
  els.tauValue.textContent = preset.tau.toFixed(2);
  updateThresholdPresetUi();
}

function applyReportLengthPreset(name, close = true) {
  const key = REPORT_LENGTH_PRESETS[name] ? name : "standard";
  const preset = REPORT_LENGTH_PRESETS[key];
  document.querySelectorAll("[data-report-length]").forEach((button) => {
    const preset = REPORT_LENGTH_PRESETS[button.dataset.reportLength];
    button.querySelector("strong").textContent = preset.label;
    button.querySelector("span").textContent = preset.range;
    const active = button.dataset.reportLength === key;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  els.reportLengthLabel.textContent = preset.label;
  els.reportLengthMeta.textContent = preset.range;
  els.reportLengthHint.textContent = preset.hint;
  if (close) els.reportLengthControl.open = false;
}

function resolveTimePreset(preset) {
  return buildTimeRangeChoices().presets[preset] || "";
}

function loadMyDfas() {
  try {
    const value = JSON.parse(safeStorageGet(MY_DFA_STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch (_error) {
    return [];
  }
}

function loadComposerDfaId() {
  return safeStorageGet(COMPOSER_DFA_STORAGE_KEY) || "system";
}

function selectedComposerDfa() {
  if (state.composerDfaId === "system") return null;
  return state.libraryDfas.find((dfa) => dfa.id === state.composerDfaId)
    || state.myDfas.find((dfa) => dfa.id === state.composerDfaId)
    || state.uploadedDfas.find((dfa) => dfa.id === state.composerDfaId)
    || null;
}

function renderComposerDfaOptions() {
  writingLibrary.sync();
  safeStorageSet(COMPOSER_DFA_STORAGE_KEY, state.composerDfaId);
}

function persistMyDfas() {
  safeStorageSet(MY_DFA_STORAGE_KEY, JSON.stringify(state.myDfas));
  renderComposerDfaOptions();
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadHistory() {
  try {
    const value = JSON.parse(safeStorageGet(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch (_error) {
    return [];
  }
}

function saveHistory() {
  const persisted = state.history.slice(0, 20).map((item) => ({ ...item }));
  while (persisted.length) {
    try {
      if (!safeStorageSet(STORAGE_KEY, JSON.stringify(persisted))) return;
      return;
    } catch (_error) {
      const snapshotIndex = persisted.map((item) => Boolean(item.analysisSnapshot)).lastIndexOf(true);
      if (snapshotIndex >= 0) {
        delete persisted[snapshotIndex].analysisSnapshot;
      } else {
        persisted.pop();
      }
    }
  }
}

function compactAnalysisForHistory(analysis) {
  if (!analysis) return null;
  const snapshot = JSON.parse(JSON.stringify(analysis));
  delete snapshot.steps;
  delete snapshot.raw_subtree;
  if (snapshot.evidence_steps) snapshot.evidence_steps.forEach(step => delete step.evidence_cards);
  delete snapshot.logicrag_source;
  Object.values(snapshot.materials || {}).forEach((material) => {
    // Keep one complete binding list for reopening and revising a saved report.
    material.evidence_bindings = material.evidence_bindings?.length ? material.evidence_bindings : material.ifind_bindings || [];
    delete material.ifind_bindings;
    material.retrieved_facts = (material.retrieved_facts || []).slice(0, 3);
    material.evidence_bindings.forEach(binding => {
      if (binding.raw_text === binding.canonical_fact_text) delete binding.raw_text;
    });
  });
  return snapshot;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "刚刚";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function renderHistory() {
  els.historyCount.textContent = String(state.history.length);
  els.historyList.innerHTML = "";
  if (!state.history.length) {
    els.historyList.innerHTML = '<div class="history-empty">生成过的报告会保留在这里。</div>';
    return;
  }

  state.history.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `history-item ${item.id === state.activeHistoryId ? "active" : ""}`;
    const status = {
      complete: ui(`已绑定证据 · ${item.sectionCount || 0} 段`, `Evidence linked · ${item.sectionCount || 0} sections`),
      partial: ui("部分绑定", "Partially linked"),
      blocked: ui("证据受阻", "Missing evidence"),
      failed: ui("失败", "Failed")
    }[item.status] || ui("运行中","Running");
    button.innerHTML = `
      <span class="history-query">${escapeHtml(item.query)}</span>
      <span class="history-meta"><span data-i18n-skip>${escapeHtml(item.domain || ui("自动识别","Automatic"))}</span><span>${status} · ${formatTime(item.createdAt)}</span></span>
    `;
    button.addEventListener("click", () => showHistoryItem(item));
    els.historyList.appendChild(button);
  });
}

function renderHistoryFallback(item, message = "") {
  const sections = Array.isArray(item.sections) ? item.sections : [];
  els.currentTurn.classList.add("turn-hidden");
  els.pastMessages.innerHTML = `
    <section class="history-report-view">
      <header class="history-report-header">
        <div>
          <span>Archived Report</span>
          <h2>${escapeHtml(item.domain || "AutoLogic 报告")}</h2>
        </div>
        <span>${sections.length} 个状态片段</span>
      </header>
      <div class="history-report-query">${escapeHtml(item.query)}</div>
      ${message ? `<p class="history-report-notice">${escapeHtml(message)}</p>` : ""}
      <div class="history-report-sections">
        ${sections.length ? sections.map((section, index) => `
          <article class="report-section">
            <h4><span>S${String(index + 1).padStart(2, "0")}</span>${escapeHtml(section.order || index + 1)}. ${escapeHtml(section.label || "报告片段")}</h4>
            <p>${escapeHtml(section.content || "")}</p>
            ${reviewNotes(section)}
          </article>
        `).join("") : '<div class="report-empty">该历史任务没有保存可恢复的报告内容。</div>'}
      </div>
    </section>
  `;
  window.requestAnimationFrame(() => els.conversation.scrollTo({ top: 0, behavior: "auto" }));
}

function restoreHistoryRun(item, run) {
  const analysis = run?.analysis;
  if (!analysis || !Array.isArray(analysis.report_sections)) {
    renderHistoryFallback(item, "该任务来自早期版本，已展示当时保存的报告正文。完整执行轨迹不可用。");
    return;
  }

  state.activeQuery = item.query;
  state.analysis = analysis;
  state.response = {
    run_id: run.run_id,
    model: run.model,
    ai_used: run.ai_used,
    report_status: analysis.report_status || run.status
  };
  state.expandedReportDfaKey = null;
  state.reportReady = true;
  state.revisions = Array.isArray(item.revisions)
    ? item.revisions.map((revision, index) => ({
        ...revision,
        version: Number(revision.version || index + 2),
        status: "complete",
        sections: Array.isArray(revision.sections) ? revision.sections : []
      }))
    : [];
  resultViews.reset(analysis.report_status === "blocked" ? "evidence" : "body");
  els.pastMessages.innerHTML = "";
  els.currentTurn.classList.remove("turn-hidden");
  els.queryEcho.textContent = item.query;
  els.query.value = "";
  autoResizeComposer();
  renderRevisionThread();
  updateComposerMode();
  renderCompletedRun();
  window.requestAnimationFrame(() => els.conversation.scrollTo({ top: 0, behavior: "auto" }));
}

async function showHistoryItem(item) {
  if (state.busy) return;
  const token = ++state.playToken;
  state.activeHistoryId = item.id;
  state.analysis = null;
  state.response = null;
  state.reportReady = false;
  state.revisions = [];
  state.expandedReportDfaKey = null;
  renderRevisionThread();
  updateComposerMode();
  els.currentTurn.classList.add("turn-hidden");
  els.emptyState.classList.add("hidden");
  els.pastMessages.innerHTML = `
    <section class="history-loading" aria-live="polite">
      <img class="history-loading-mark" src="./assets/autologic-studio-mark-light.png?v=20260802a" alt="" aria-hidden="true" />
      <div><strong>正在恢复历史任务</strong><p>加载子 DFA、证据和完整报告</p></div>
    </section>
  `;
  renderHistory();
  window.requestAnimationFrame(() => els.conversation.scrollTo({ top: 0, behavior: "auto" }));

  if (!item.runId) {
    if (item.analysisSnapshot) {
      restoreHistoryRun(item, { analysis: item.analysisSnapshot, model: "Local snapshot", run_id: null });
    } else {
      renderHistoryFallback(item, "该任务来自早期版本，未保存完整执行轨迹。已展示可用的报告正文。");
    }
    return;
  }

  try {
    const run = await apiGet(`/runs/${encodeURIComponent(item.runId)}`);
    if (token !== state.playToken || state.activeHistoryId !== item.id) return;
    restoreHistoryRun(item, run);
  } catch (error) {
    if (token !== state.playToken || state.activeHistoryId !== item.id) return;
    if (item.analysisSnapshot) {
      restoreHistoryRun(item, { analysis: item.analysisSnapshot, model: "Local snapshot", run_id: item.runId });
    } else {
      renderHistoryFallback(item, `完整运行轨迹加载失败：${error.message}`);
    }
  }
}

function createHistoryRun(query) {
  const item = {
    id: `run-${Date.now()}`,
    query,
    status: "running",
    createdAt: new Date().toISOString(),
    domain: "自动识别",
    sectionCount: 0,
    sections: [],
    revisions: []
  };
  state.history.unshift(item);
  state.activeHistoryId = item.id;
  saveHistory();
  renderHistory();
  return item;
}

function updateHistoryRun(patch) {
  const item = state.history.find((entry) => entry.id === state.activeHistoryId);
  if (!item) return;
  Object.assign(item, patch);
  saveHistory();
  renderHistory();
}

async function apiPost(path, payload, extraHeaders = {}) {
  if (IS_GITHUB_PAGES) {
    if (!window.AutoLogicPagesDemo) throw new Error(ui("在线演示引擎加载失败，请刷新页面", "The online demo engine failed to load. Refresh the page."));
    return window.AutoLogicPagesDemo.apiPost(path, payload);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || ui(`请求失败 (${response.status})`, `Request failed (${response.status})`));
  }
  return data;
}

async function apiGet(path) {
  if (IS_GITHUB_PAGES) {
    if (!window.AutoLogicPagesDemo) throw new Error(ui("在线演示引擎加载失败，请刷新页面", "The online demo engine failed to load. Refresh the page."));
    return window.AutoLogicPagesDemo.apiGet(path);
  }
  const response = await fetch(`${API_BASE}${path}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || ui(`请求失败 (${response.status})`, `Request failed (${response.status})`));
  }
  return data;
}

function updateApiSettingsIndicator(settingsData) {
  if (!els.apiSettingsIndicator) return;
  const generationReady = Boolean(settingsData?.generation?.configured ?? settingsData?.deepseek?.configured ?? settingsData?.has_api_key);
  const embeddingReady = Boolean(settingsData?.embedding?.configured ?? settingsData?.embedding?.has_api_key);
  const evidence = settingsData?.evidence || {};
  const akshareReady = Boolean(evidence.akshare?.configured);
  const tushareReady = Boolean(evidence.tushare?.configured ?? settingsData?.tushare?.configured ?? settingsData?.data_sources?.tushare?.configured);
  const ifindReady = Boolean(evidence.ifind?.configured ?? settingsData?.ifind?.configured ?? settingsData?.ifind?.has_credentials);
  const configuredCount = [generationReady, embeddingReady, akshareReady, tushareReady, ifindReady].filter(Boolean).length;
  els.apiSettingsIndicator.className = generationReady ? "ready" : configuredCount ? "partial" : "";
  els.apiSettingsIndicator.title = generationReady
    ? ui("正文模型 API 已配置", "Report model API configured")
    : configuredCount
      ? ui("部分 API 已配置", "Some APIs configured")
      : ui("尚未配置 API", "No APIs configured");
}

function collectProviderProfiles(container) {
  return Object.fromEntries([...container.querySelectorAll("[data-provider-id]")].map((profile) => {
    const field = (name) => profile.querySelector(`[data-provider-field="${name}"]`);
    return [profile.dataset.providerId, {
      api_key: field("clear_api_key").checked ? "" : field("api_key").value.trim(),
      clear_api_key: field("clear_api_key").checked,
      model: apiEditor.modelId(profile),
      // The report gateway address stays on the server.
      base_url: field("base_url")?.value.trim()
    }];
  }));
}

function renderApiSettings(data, applyDefault = false) {
  const generation = data.generation || {
    active_provider: "deepseek",
    configured: Boolean(data.deepseek?.configured),
    providers: { deepseek: data.deepseek || {} }
  };
  const embedding = data.embedding || {};
  const evidence = data.evidence || {};
  const tushare = evidence.tushare || data.tushare || {};
  const ifind = evidence.ifind || data.ifind || {};
  const akshare = evidence.akshare || {};
  els.apiAdminSection.hidden = !data.requires_admin_token;
  els.evidenceActiveSource.value = evidence.active_source || "auto";
  for (const id of ["fred","tavily"]) {
    const input = document.getElementById(id+"Key");
    const info = evidence[id];
    input.value = "";
    input.placeholder = info?.configured ? info.masked + ui(" · 留空保持不变"," · leave blank to keep") : ui("可留空","Optional");
    document.getElementById(id+"Clear").checked = false;
  }
  els.akshareEnabled.checked = akshare.enabled !== false;
  els.akshareStatus.textContent = akshare.installed
    ? ui("AkShare 已安装，无需 API Key，可直接使用。", "AkShare is installed and requires no API key.")
    : ui("AkShare 无需 API Key，但当前后端尚未安装依赖。", "AkShare needs no API key, but the backend package is not installed.");

  els.tushareToken.value = "";
  els.tushareToken.placeholder = tushare.configured
    ? `${ui("已保存", "Saved")} ${tushare.masked || ""} · ${ui("留空保持不变", "leave blank to keep")}`
    : ui("输入自己的 Tushare Token", "Enter your Tushare token");
  els.clearTushareToken.checked = false;
  els.ifindEnabled.checked = Boolean(ifind.enabled);
  els.ifindUsername.value = "";
  els.ifindUsername.placeholder = ifind.username_masked
    ? `${ui("已保存", "Saved")} ${ifind.username_masked} · ${ui("留空保持不变", "leave blank to keep")}`
    : ui("输入自己的 iFinD 用户名", "Enter your iFinD username");
  els.ifindPassword.value = "";
  els.ifindPassword.placeholder = ifind.password_masked
    ? `${ui("已保存", "Saved")} ${ifind.password_masked} · ${ui("留空保持不变", "leave blank to keep")}`
    : ui("输入自己的 iFinD 密码", "Enter your iFinD password");
  els.clearIfindCredentials.checked = false;
  els.apiAdminToken.value = "";
  apiEditor.populate(generation, embedding, evidence);
  evidenceSources.updateSummary();
  if (applyDefault && [...els.dataSource.options].some((option) => option.value === els.evidenceActiveSource.value)) {
    els.dataSource.value = els.evidenceActiveSource.value;
    evidenceSources.syncSource();
  }
  updateApiSettingsIndicator(data);
}

async function loadApiSettings() {
  const request = apiEditor.startLoad();
  const retry = document.getElementById("retryApiSettings");
  retry.hidden = true;
  els.apiSettingsMessage.className = "api-settings-message";
  els.apiSettingsMessage.textContent = ui("正在读取当前配置……", "Loading current configuration…");
  els.saveApiSettings.disabled = true;
  try {
    const data = await apiGet("/settings/api");
    if (!apiEditor.current(request)) return;
    renderApiSettings(data);
    els.saveApiSettings.disabled = false;
    apiEditor.status();
  } catch (error) {
    if (!apiEditor.current(request)) return;
    els.apiSettingsMessage.className = "api-settings-message error";
    els.apiSettingsMessage.textContent = `${ui("读取失败", "Load failed")}: ${error.message}`;
    retry.hidden = false;
  }
}

function openApiSettings(focusEvidence = false, sourceId = "") {
  if (IS_GITHUB_PAGES) {
    window.alert(ui("在线演示版不保存 API 密钥，请在本地或服务器部署版中配置。", "The online demo does not store API keys. Configure them in a local or server deployment."));
    return;
  }
  servicePages.navigate(focusEvidence ? "api/evidence" + (sourceId ? "/" + sourceId : "") : "api");
}

async function submitApiSettings(event) {
  event.preventDefault();
  if (els.saveApiSettings.disabled || !apiEditor.validate()) return;
  const request = apiEditor.startSave();
  els.saveApiSettings.disabled = true;
  els.apiSettingsMessage.className = "api-settings-message";
  els.apiSettingsMessage.textContent = ui("正在保存并应用配置……", "Saving and applying configuration…");
  const payload = {
    generation: {
      active_provider: apiEditor.active("generation"),
      providers: collectProviderProfiles(els.generationProviderProfiles)
    },
    embedding: {
      active_provider: apiEditor.active("embedding"),
      providers: collectProviderProfiles(els.embeddingProviderProfiles)
    },
    evidence: {
      active_source: els.evidenceActiveSource.value,
      fred: {api_key:document.getElementById("fredClear").checked ? "" : document.getElementById("fredKey").value.trim(),clear_key:document.getElementById("fredClear").checked},
      tavily: {api_key:document.getElementById("tavilyClear").checked ? "" : document.getElementById("tavilyKey").value.trim(),clear_key:document.getElementById("tavilyClear").checked},
      akshare: { enabled: els.akshareEnabled.checked },
      tushare: {
        token: els.clearTushareToken.checked ? "" : els.tushareToken.value.trim(),
        clear_token: els.clearTushareToken.checked
      },
      ifind: {
        enabled: els.ifindEnabled.checked,
        username: els.clearIfindCredentials.checked ? "" : els.ifindUsername.value.trim(),
        password: els.clearIfindCredentials.checked ? "" : els.ifindPassword.value,
        clear_credentials: els.clearIfindCredentials.checked
      }
    }
  };
  const adminToken = els.apiAdminToken.value.trim();
  try {
    const result = await apiPost(
      "/settings/api",
      payload,
      adminToken ? { "X-Config-Token": adminToken } : {}
    );
    if (!apiEditor.current(request)) { await checkApi(); return; }
    renderApiSettings(result.settings || {}, true);
    els.apiSettingsMessage.className = "api-settings-message success";
    els.apiSettingsMessage.textContent = ui("已保存并应用配置。", "Settings saved and applied.");
    await checkApi();
  } catch (error) {
    if (!apiEditor.current(request)) return;
    els.apiSettingsMessage.className = "api-settings-message error";
    els.apiSettingsMessage.textContent = `${ui("保存失败", "Save failed")}: ${error.message}`;
  } finally {
    if (apiEditor.current(request)) apiEditor.finishSave();
  }
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").split(",", 2)[1] || "");
    reader.onerror = () => reject(new Error(`无法读取文件：${file.name}`));
    reader.readAsDataURL(file);
  });
}

function renderUploadFileList() {
  els.uploadDfaFileList.innerHTML = state.uploadFiles.length ? state.uploadFiles.map((file, index) => `
    <article>
      <span>${escapeHtml((file.name.split(".").pop() || "file").slice(0, 5))}</span>
      <div><strong>${escapeHtml(file.name)}</strong><small>${formatBytes(file.size)} · ${escapeHtml(file.type || "模板文件")}</small></div>
      <button type="button" data-upload-file-remove="${index}" title="移除文件" aria-label="移除 ${escapeHtml(file.name)}">×</button>
    </article>
  `).join("") : `<div class="upload-file-empty">${ui("尚未选择模板文件", "No template files selected")}</div>`;
  els.startUploadDfaBuild.disabled = !state.uploadFiles.length || Boolean(state.uploadBuildJobId);
}

function addUploadFiles(fileList) {
  const supported = new Set(["txt", "md", "csv", "json", "html", "htm", "docx", "pptx", "xlsx", "pdf"]);
  const existing = new Set(state.uploadFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
  const errors = [];
  for (const file of Array.from(fileList || [])) {
    const suffix = (file.name.split(".").pop() || "").toLowerCase();
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!supported.has(suffix)) { errors.push(`${file.name} 格式不支持`); continue; }
    if (file.size > 10 * 1024 * 1024) { errors.push(`${file.name} 超过 10 MB`); continue; }
    if (!existing.has(key) && state.uploadFiles.length < 20) {
      state.uploadFiles.push(file);
      existing.add(key);
    }
  }
  if (errors.length) els.uploadDfaSummary.textContent = errors.slice(0, 3).join("；");
  else if (state.uploadFiles.length) els.uploadDfaSummary.textContent = `已选择 ${state.uploadFiles.length} 个文件；同类样本越多，稳定状态与转移越容易被识别。`;
  renderUploadFileList();
}

function uploadedDfaFromItem(item) {
  const graph = cloneJson(item?.graph || item || {});
  graph.id = String(graph.id || item?.id || "");
  graph.serverId = String(item?.id || graph.serverId || graph.id);
  graph.name = String(graph.name || item?.name || "上传模板 DFA");
  graph.baseDomain = String(graph.baseDomain || item?.domain || "macro");
  graph.category = String(graph.category || item?.category || "未分类模板");
  graph.origin = "uploaded-template";
  graph.quality = item?.quality || graph.quality || {};
  graph.files = item?.files || graph.files || [];
  return graph;
}

async function loadUploadedDfaLibrary() {
  try {
    const data = await apiGet("/template-dfas");
    state.uploadedDfas = (data.items || []).map(uploadedDfaFromItem).filter((item) => item.id);
    state.uploadedDfasLoaded = true;
    renderComposerDfaOptions();
    renderUploadedDfaLibrary();
  } catch (error) {
    if (els.uploadDfaLibrary) els.uploadDfaLibrary.innerHTML = `<div class="upload-library-empty">${ui("无法读取模板库", "Unable to load the template library")}: ${escapeHtml(error.message)}</div>`;
  }
}

function renderUploadedDfaLibrary() {
  const domain = els.uploadDfaLibraryDomain?.value || "all";
  const search = (els.uploadDfaLibrarySearch?.value || "").trim().toLowerCase();
  const items = state.uploadedDfas.filter((dfa) => (
    (domain === "all" || dfa.baseDomain === domain)
    && (!search || `${dfa.name} ${dfa.category} ${dfa.subjectName||""}`.toLowerCase().includes(search))
  ));
  els.uploadDfaLibraryCount.textContent = ui(`${state.uploadedDfas.length} 个已构建 DFA`, `${state.uploadedDfas.length} built DFAs`);
  if (!items.length) {
    els.uploadDfaLibrary.innerHTML = '<div class="upload-library-empty">没有符合当前筛选条件的模板 DFA。</div>';
    return;
  }
  const groups = new Map();
  items.forEach((dfa) => {
    const key = `${dfa.baseDomain}::${dfa.category}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(dfa);
  });
  els.uploadDfaLibrary.innerHTML = [...groups.entries()].map(([key, group]) => {
    const [domainKey, category] = key.split("::");
    return `<section class="upload-library-group">
      <header><strong>${escapeHtml(DFA_DOMAIN_LABELS[domainKey] || domainKey)} · ${escapeHtml(category)}</strong><span>${group.length} 个结构</span></header>
      ${group.map((dfa) => {
        const quality = dfa.quality || {};
        const confidence = ({high: "高置信度", medium: "需复核", low: "低置信度"})[quality.confidence] || "已构建";
        return `<article class="upload-library-card">
          <header><div><span>Uploaded Template DFA</span><strong>${escapeHtml(dfa.name)}</strong></div><em>${escapeHtml(confidence)}</em></header>
          <p>${escapeHtml((dfa.sourceFiles || dfa.files?.map((file) => file.name) || []).slice(0, 4).join(" · ") || "已归档模板样本")}</p>
          <div class="upload-card-metrics">
            <div><span>样本</span><strong>${Number(quality.document_count || dfa.files?.length || 0)}</strong></div>
            <div><span>状态</span><strong>${Math.max(0, (dfa.nodes || []).length - 1)}</strong></div>
            <div><span>转移</span><strong>${(dfa.edges || []).length}</strong></div>
            <div><span>θ</span><strong>${Number(quality.frequency_threshold || 0).toFixed(2)}</strong></div>
          </div>
          <div class="upload-card-actions">
            <button type="button" data-upload-dfa-action="preview" data-upload-dfa-id="${escapeHtml(dfa.id)}">预览结构</button>
            <button type="button" class="primary" data-upload-dfa-action="use" data-upload-dfa-id="${escapeHtml(dfa.id)}">用于报告生成</button>
            <button type="button" data-upload-dfa-action="edit" data-upload-dfa-id="${escapeHtml(dfa.id)}">复制后编辑</button>
            <button type="button" class="danger" data-upload-dfa-action="archive" data-upload-dfa-id="${escapeHtml(dfa.id)}">归档</button>
          </div>
        </article>`;
      }).join("")}
    </section>`;
  }).join("");
}

const drawUploadedDfaPreview = createDfaBoard(els.uploadDfaPreviewSvg);

function showMyDfaPanel(panel, reveal = false) {
  const inspector = els.myDfaNodeEditor.closest(".my-dfa-inspector");
  const edges = panel === "edge";
  els.myDfaNodeEditor.hidden = edges;
  document.getElementById("myDfaEdgeEditor").hidden = !edges;
  for (const button of inspector.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === panel));
  }
  inspector.scrollTop = 0;
  if (reveal && matchMedia("(max-width:940px)").matches) inspector.scrollIntoView({block:"start"});
}

function selectMyDfaSource(id) {
  if (!state.myDfaDraft?.nodes.some(node => node.id === id)) return;
  state.myDfaSelectedNodeId = id;
  renderMyDfaNodeEditor();
  drawMyDfa();
}

function syncMyDfaSource() {
  const id = state.myDfaSelectedNodeId;
  els.addMyDfaNode.textContent = ui(`＋ 在 ${id} 后添加段落`, `+ Add Section after ${id}`);
  els.myDfaEdgeSource.value = id;
  const target = els.myDfaEdgeTarget;
  if (!target.value || target.value === id) {
    const other = state.myDfaDraft.nodes.find(node => node.id !== id && node.type !== "root");
    target.value = other?.id || "";
  }
}

const renderMyDfaGraph = createDfaBoard(els.myDfaSvg, id => {
  selectMyDfaSource(id);
  showMyDfaPanel("node",true);
}, index => {
  const edge = state.myDfaDraft?.edges[index];
  if (!edge) return;
  selectMyDfaSource(edge.source);
  els.myDfaEdgeTarget.value = edge.target;
  showMyDfaPanel("edge",true);
  const priority = els.myDfaEdgeList.querySelector(`[data-edge-priority="${index}"]`);
  priority?.focus({preventScroll:true});
  priority?.scrollIntoView({block:"center"});
});

function drawMyDfa(draft = myDfaText.view(state.myDfaDraft)) {
  renderMyDfaGraph(draft, state.myDfaSelectedNodeId);
}

function previewUploadedDfa(id) {
  const dfa = state.uploadedDfas.find((item) => item.id === id);
  if (!dfa) return;
  state.uploadPreviewDfaId = id;
  els.uploadDfaPreview.hidden = false;
  els.uploadDfaPreviewCategory.textContent = `${DFA_DOMAIN_LABELS[dfa.baseDomain] || dfa.baseDomain} · ${dfa.category}`;
  els.uploadDfaPreviewName.textContent = dfa.name;
  const quality = dfa.quality || {};
  els.uploadDfaPreviewMetrics.innerHTML = [
    ["源文件", `${quality.document_count || dfa.files?.length || 0} 个`],
    ["写作状态", `${Math.max(0, (dfa.nodes || []).length - 1)} 个`],
    ["稳定转移", `${(dfa.edges || []).length} 条`],
    ["质量提示", ({high: "高置信度", medium: "建议人工复核", low: "建议补充样本"})[quality.confidence] || "已通过结构检查"]
  ].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("");
  els.uploadDfaPreviewFiles.innerHTML = (dfa.files || dfa.sourceFiles || []).map((file) => `<span>${escapeHtml(file.name || file)}</span>`).join("");
  drawUploadedDfaPreview(dfa);
  els.uploadDfaPreview.scrollIntoView({block: "nearest", behavior: "smooth"});
}

function useUploadedDfa(id, closeModal = true) {
  const dfa = state.uploadedDfas.find((item) => item.id === id);
  if (!dfa) return;
  writingLibrary.choose(dfa.id);
  if (closeModal && els.uploadDfaModal.open) els.uploadDfaModal.close();
}

function copyUploadedDfaToEditor(id) {
  const source = state.uploadedDfas.find((item) => item.id === id)
    || state.libraryDfas.find(item=>item.id===id);
  if (!source) return;
  const copy = cloneJson(source);
  if (source.origin === "library") {
    copy.libraryOrigin = id;
    if (["medical","legal","weather"].includes(id.split(":")[1])) copy.baseDomain=id.split(":")[1];
    delete copy.samples;
  }
  copy.id = `my-dfa-${Date.now()}`;
  copy.name = `${source.name} · 编辑副本`;
  copy.origin = "uploaded-template-copy";
  copy.createdAt = new Date().toISOString();
  copy.updatedAt = copy.createdAt;
  state.myDfas.unshift(copy);
  persistMyDfas();
  if (els.uploadDfaModal.open) els.uploadDfaModal.close();
  openMyDfaStudio();
  selectMyDfa(copy.id);
}

function updateUploadBuildProgress(job) {
  const progress = Math.max(0, Math.min(100, Number(job.progress || 0)));
  const stageLabels = {
    queued: ui("等待处理", "Queued"),
    validating: ui("检查文件", "Validating files"),
    extracting: ui("解析文件", "Extracting content"),
    classifying: ui("识别领域", "Classifying domain"),
    aligning: ui("对齐状态", "Aligning states"),
    inducing: ui("归纳转移", "Inducing transitions"),
    validating_graph: ui("检查结构", "Validating DFA"),
    saving: ui("分类保存", "Saving by category"),
    complete: ui("构建完成", "DFA constructed"),
    error: ui("构建失败", "Build failed")
  };
  els.uploadDfaProgress.hidden = false;
  els.uploadDfaProgressStage.textContent = stageLabels[job.stage] || job.stage || ui("正在构建", "Building DFA");
  stageTiming.show(job.timing, document.getElementById("uploadTiming"));
  els.uploadDfaProgressPercent.textContent = `${progress}%`;
  els.uploadDfaProgressMessage.textContent = job.error || job.message || ui("正在处理上传模板。", "Processing uploaded templates.");
  els.uploadDfaProgressBar.style.width = `${progress}%`;
  const order = ["extracting", "classifying", "aligning", "inducing", "saving"];
  const current = job.stage === "validating_graph" ? 3 : job.stage === "complete" ? 5 : order.indexOf(job.stage);
  els.uploadDfaProgressSteps.querySelectorAll("span").forEach((element, index) => {
    element.classList.toggle("complete", index < current || job.status === "complete");
    element.classList.toggle("active", index === current && job.status === "running");
  });
  els.uploadDfaProgressLog.innerHTML = (job.logs || []).slice(-8).map((item) => `<div><span>${escapeHtml(item.time || "")}</span><p>${escapeHtml(item.message || "")}</p></div>`).join("");
  els.uploadDfaProgressLog.scrollTop = els.uploadDfaProgressLog.scrollHeight;
}

async function pollUploadDfaBuild() {
  if (!state.uploadBuildJobId) return;
  try {
    const job = await apiGet(`/template-dfa-jobs/${encodeURIComponent(state.uploadBuildJobId)}`);
    updateUploadBuildProgress(job);
    if (job.status === "complete") {
      state.uploadBuildJobId = null;
      els.startUploadDfaBuild.disabled = false;
      els.startUploadDfaBuild.textContent = ui("开始构建下一个 DFA", "Build another DFA");
      const skipped = job.quality?.file_errors?.length || 0;
      els.uploadDfaSummary.textContent = ui(
        `构建完成：${job.quality?.state_count || 0} 个状态、${job.quality?.transition_count || 0} 条转移，已按分类保存${skipped ? `；${skipped} 个文件解析失败，可在构建日志中查看原因` : ""}。`,
        `DFA constructed with ${job.quality?.state_count || 0} states and ${job.quality?.transition_count || 0} transitions and saved by category${skipped ? `; ${skipped} file(s) could not be parsed—see the build log` : ""}.`
      );
      await loadUploadedDfaLibrary();
      if (job.result_dfa_id) previewUploadedDfa(job.result_dfa_id);
      return;
    }
    if (job.status === "error") {
      state.uploadBuildJobId = null;
      els.startUploadDfaBuild.disabled = false;
      els.startUploadDfaBuild.textContent = ui("修正后重新构建", "Fix and rebuild");
      return;
    }
    state.uploadBuildPollTimer = window.setTimeout(pollUploadDfaBuild, 650);
  } catch (error) {
    els.uploadDfaProgressMessage.textContent = ui(`进度读取暂时失败：${error.message}`, `Unable to read progress: ${error.message}`);
    state.uploadBuildPollTimer = window.setTimeout(pollUploadDfaBuild, 1400);
  }
}

async function startUploadDfaBuild() {
  if (!state.uploadFiles.length || state.uploadBuildJobId) return;
  const subjectKind = document.getElementById("uploadDfaKind").value;
  const subjectName = document.getElementById("uploadDfaOwner").value.trim();
  if (subjectKind !== "domain" && !subjectName) {
    document.getElementById("uploadDfaOwner").focus();
    els.uploadDfaSummary.textContent = ui("请填写这批样本所属的作者或机构。","Enter the author or institution for this batch.");
    return;
  }
  const totalSize = state.uploadFiles.reduce((sum, file) => sum + file.size, 0);
  if (totalSize > 40 * 1024 * 1024) {
    els.uploadDfaSummary.textContent = ui("本次文件总大小超过 40 MB，请分批构建。", "The selected files exceed 40 MB; build them in smaller batches.");
    return;
  }
  els.startUploadDfaBuild.disabled = true;
  els.startUploadDfaBuild.textContent = ui("正在准备上传…", "Preparing upload…");
  els.uploadDfaProgress.hidden = false;
  updateUploadBuildProgress({status: "queued", stage: "queued", progress: 1, message: ui("正在读取本地文件并创建构建任务。", "Reading local files and creating the DFA build job."), logs: []});
  try {
    const files = [];
    for (let index = 0; index < state.uploadFiles.length; index += 1) {
      const file = state.uploadFiles[index];
      els.uploadDfaProgressMessage.textContent = ui(`正在读取 ${index + 1} / ${state.uploadFiles.length}：${file.name}`, `Reading ${index + 1} / ${state.uploadFiles.length}: ${file.name}`);
      files.push({name: file.name, type: file.type, size: file.size, content_base64: await fileToBase64(file)});
    }
    const job = await apiPost("/template-dfa-jobs", {
      subject_kind: subjectKind, subject_name: subjectName,
      name: els.uploadDfaName.value.trim() || `${subjectName || DFA_DOMAIN_LABELS[els.uploadDfaDomain.value] || "自动识别"} · 上传模板 DFA`,
      category: els.uploadDfaCategory.value.trim() || "未分类模板",
      domain: els.uploadDfaDomain.value,
      language: state.language,
      frequency_threshold: Number(els.uploadDfaTheta.value || 0.3),
      files
    });
    state.uploadBuildJobId = job.job_id;
    els.startUploadDfaBuild.textContent = ui("构建进行中…", "Building DFA…");
    updateUploadBuildProgress(job);
    pollUploadDfaBuild();
  } catch (error) {
    state.uploadBuildJobId = null;
    els.startUploadDfaBuild.disabled = false;
    els.startUploadDfaBuild.textContent = ui("重新开始构建", "Restart build");
    updateUploadBuildProgress({status: "error", stage: "error", progress: 0, error: error.message, logs: [{time: new Date().toLocaleTimeString(), message: error.message}]});
  }
}

async function archiveUploadedDfa(id) {
  const dfa = state.uploadedDfas.find((item) => item.id === id);
  const storageNote = IS_GITHUB_PAGES
    ? "派生 DFA 与文件元数据将从当前列表中归档。"
    : "已上传的源文件仍保留在本机数据目录中。";
  if (!dfa || !window.confirm(`确定归档“${dfa.name}”吗？${storageNote}`)) return;
  await apiPost("/template-dfas/archive", {id: dfa.serverId || dfa.id});
  if (state.composerDfaId === id) state.composerDfaId = "system";
  if (state.uploadPreviewDfaId === id) els.uploadDfaPreview.hidden = true;
  await loadUploadedDfaLibrary();
}

function openUploadDfaBuilder() {
  if (!els.uploadDfaModal.open) els.uploadDfaModal.showModal();
  renderUploadFileList();
  loadUploadedDfaLibrary();
}

function closeUploadDfaBuilder() {
  if (state.uploadBuildJobId) {
    els.uploadDfaSummary.textContent = "构建任务正在后台运行。可以关闭窗口，稍后重新打开查看进度与结果。";
  }
  if (els.uploadDfaModal.open) els.uploadDfaModal.close();
}

function scheduleApiCheck(delay) {
  window.clearTimeout(state.healthCheckTimer);
  state.healthCheckTimer = window.setTimeout(checkApi, delay);
}

async function checkApi() {
  if (IS_GITHUB_PAGES) {
    state.health = null;
    els.runtimeDot.className = "runtime-dot ready";
    els.runtimeStatus.textContent = ui("在线演示已就绪", "Online Demo Ready");
    if (!state.analysis) els.dfaRuntime.textContent = ui("等待任务", "Waiting for Task");
    els.evidenceRuntime.textContent = ui("内置演示证据", "Built-in Demo Evidence");
    els.modelRuntime.textContent = "Browser Demo";
    els.apiStatus.textContent = ui("在线演示引擎 · 浏览器数据库", "Online Demo · Browser Database");
    els.apiStatus.classList.remove("error");
    if (els.apiSettingsIndicator) els.apiSettingsIndicator.className = "";
    return;
  }
  if (state.healthCheckInFlight) return;
  state.healthCheckInFlight = true;
  let connected = false;
  try {
    const response = await fetch(`${API_BASE}/health`, { cache: "no-store" });
    if (!response.ok) throw new Error("offline");
    const data = await response.json();
    const firstConnection = !state.health;
    state.health = data;
    updateApiSettingsIndicator(data);
    connected = true;
    const embeddingReady = Boolean(data.embedding?.has_api_key);
    const sources = data.data_sources || {};
    const akshareReady = Boolean(sources.akshare?.installed && sources.akshare?.enabled !== false);
    const tushareReady = Boolean(sources.tushare?.installed && sources.tushare?.configured);
    const ifindReady = Boolean(data.ifind?.has_credentials);
    const demoMode = Boolean(data.demo_mode);
    if (firstConnection) els.remoteEmbedding.checked = embeddingReady;
    if (firstConnection && [...els.dataSource.options].some((option) => option.value === sources.default)) {
      els.dataSource.value = sources.default;
    }
    const akshareOption = els.dataSource.querySelector('option[value="akshare"]');
    const tushareOption = els.dataSource.querySelector('option[value="tushare"]');
    const ifindOption = els.dataSource.querySelector('option[value="ifind"]');
    const demoOption = els.dataSource.querySelector('option[value="demo"]');
    akshareOption.disabled = !akshareReady;
    tushareOption.disabled = !tushareReady;
    tushareOption.textContent = tushareReady ? "Tushare" : !sources.tushare?.installed
      ? ui("Tushare（缺少依赖）", "Tushare (package missing)") : ui("Tushare（需配置 Token）", "Tushare (token required)");
    ifindOption.disabled = !ifindReady;
    ifindOption.textContent = ifindReady ? "iFinD" : data.ifind?.enabled
      ? ui("iFinD（未配置）", "iFinD (not configured)") : ui("iFinD（已停用）", "iFinD (disabled)");
    demoOption.disabled = false;
    if (els.dataSource.selectedOptions[0]?.disabled) els.dataSource.value = "auto";
    if (demoMode && !akshareReady && els.dataSource.value === "auto") els.dataSource.value = "demo";
    els.runtimeDot.className = "runtime-dot ready";
    els.runtimeStatus.textContent = "服务已连接";
    if (!state.analysis) els.dfaRuntime.textContent = "等待任务";
    const liveModel = modelDisplayName(data.model);
    els.modelRuntime.textContent = modelDisplayName(state.response?.model)
      || (data.has_api_key ? liveModel : ui("本地回退", "Local fallback"));
    evidenceSources.syncSource();
    const parts = [data.has_api_key ? liveModel : "Fallback"];
    parts.push(embeddingReady ? "Semantic" : "Local embedding");
    if (demoMode) parts.push("Demo evidence");
    if (akshareReady) parts.push("AkShare");
    if (tushareReady) parts.push("Tushare");
    if (data.database?.connected) parts.push("DB Ready");
    els.apiStatus.textContent = parts.join(" · ");
    els.apiStatus.classList.remove("error");
  } catch (_error) {
    state.health = null;
    els.runtimeDot.className = "runtime-dot error";
    els.runtimeStatus.textContent = ui("后端未连接", "Backend Disconnected");
    if (!state.analysis) els.dfaRuntime.textContent = ui("等待连接", "Waiting for Connection");
    els.modelRuntime.textContent = "-";
    els.apiStatus.textContent = ui("API 离线", "API Offline");
    els.apiStatus.classList.add("error");
    if (els.apiSettingsIndicator) els.apiSettingsIndicator.className = "";
  } finally {
    state.healthCheckInFlight = false;
    scheduleApiCheck(connected ? 15000 : 2500);
  }
}

function requestPayload(query) {
  const customDfa = selectedComposerDfa();
  const offlineReplay = customDfa?.id === "library:nvda" && els.dataSource.value === "demo";
  const external = offlineReplay ? null : evidenceSources.requestConfig();
  return {
    query,
    domain: customDfa?.baseDomain || writingLibrary.systemDomain(),
    dfa_source: customDfa?.origin==="library" ? "library" : customDfa ? "user" : "system",
    ...(customDfa?.origin==="library" ? {library_id:customDfa.id} : {}),
    custom_dfa: customDfa && customDfa.origin!=="library" ? cloneJson(customDfa) : null,
    language: state.language,
    tau: Number(els.tau.value),
    theta: Number(els.theta.value),
    fallback_top_k: Number(els.fallbackTopK.value),
    report_length: document.querySelector("[data-report-length].active")?.dataset.reportLength || "standard",
    preview_top_k: 8,
    remote_embedding: els.dataSource.value !== "demo" && els.remoteEmbedding.checked,
    disabled_connectors: globalEvidence.disabled(),
    data_source: els.dataSource.value,
    ...(external ? { external_evidence: external } : {}),
    use_ifind: els.dataSource.value === "ifind",
    source_learning: els.sourceLearning.checked,
    force_relearn: els.forceRelearn.checked,
    use_ai: els.dataSource.value !== "demo"
  };
}

function composeQuery() {
  const request = els.query.value.trim();
  const scope = els.scope.value.trim();
  const timeRange = els.timeRange.value.trim();
  const stateConstraints = els.stateConstraints.value.trim();
  return [
    request,
    scope ? `${state.language === "en" ? "Research scope" : "需求范围"}：${scope}` : "",
    timeRange ? `${state.language === "en" ? "Time range" : "时间范围"}：${timeRange}` : "",
    stateConstraints
      ? `${state.language === "en" ? "Optional writing-state constraints" : "可选写作状态约束"}：${stateConstraints}`
      : ""
  ].filter(Boolean).join("\n");
}

function canRefineCurrentReport() {
  return Boolean(
    state.reportReady
    && state.analysis?.report_status !== "blocked"
    && state.analysis?.report_sections?.length
  );
}

function updateComposerMode() {
  const revisionMode = canRefineCurrentReport();
  els.composer.classList.toggle("revision-mode", revisionMode);
  els.composerFields.hidden = revisionMode;
  els.query.placeholder = revisionMode
    ? ui("继续调整报告，例如：缩短结论，并加强风险提示", "Refine the report, e.g. shorten the conclusion and strengthen risk factors")
    : ui("输入报告主题、目标读者和关注重点", "Enter the report topic, target audience, and key focus");
  els.modeButton.innerHTML = revisionMode
    ? `<span></span> ${ui("继续调整报告", "Refine Report")}`
    : `<span></span> ${ui("证据驱动", "Evidence Driven")}`;
  els.composerRun.title = revisionMode
    ? ui("发送修改要求", "Send Revision Request")
    : ui("发送并生成报告", "Send and Generate Report");
  els.composerRun.setAttribute("aria-label", els.composerRun.title);
}

function renderRevisionThread() {
  const links=state.analysis && state.revisions.length ? bindingView.model(state.analysis) : null;
  els.revisionThread.innerHTML = state.revisions.map((revision) => {
    const pending = revision.status === "pending";
    const failed = revision.status === "error";
    const sections = Array.isArray(revision.sections) ? revision.sections : [];
    const hasReport = revision.status === "complete" && sections.length > 0;
    const replyTitle = pending
      ? ui("正在调整报告", "Revising Report")
      : failed
        ? ui("调整失败", "Revision Failed")
        : ui("报告已更新", "Report Updated");
    const revisionModel = modelDisplayName(revision.model || state.response?.model);
    const message = String(revision.message || "");
    const storedRevisionMessage = hasReport && revision.model
      ? message.replace(revision.model, () => revisionModel) : message;
    const localizedRevisionMessage = IS_ENGLISH && /[\u3400-\u9fff]/.test(storedRevisionMessage)
      ? ui(
        storedRevisionMessage,
        `${revisionModel || "The current model"} generated V${Number(revision.version || 2)}. V${Math.max(1, Number(revision.version || 2) - 1)} is preserved.`
      )
      : storedRevisionMessage;
    const replyText = pending
      ? ui(
        "正在根据你的要求重写报告，并保留当前证据与时间边界。",
        "The report is being revised while preserving the current evidence and time boundaries."
      )
      : failed
        ? localizedRevisionMessage
        : localizedRevisionMessage || ui(
          "已按要求生成完整的新版本，上一版本继续保留。",
          "A complete revised version has been generated; the previous version is preserved."
        );
    const trace=hasReport && links ? evidenceTrace.build(links,revision.version) : null;
    const reportContent = hasReport ? `
      <header class="revision-report-header">
        <div><span>Revised Report · V${Number(revision.version || 2)}</span><h3>${ui("完整修订报告", "Complete Revised Report")}</h3></div>
        <div class="revision-report-tools">
          <small>${escapeHtml(revisionModel || "AutoLogic")}</small>
          <button type="button" class="icon-button" data-revision-action="copy" data-revision-id="${escapeHtml(revision.id)}" title="${ui(`复制 V${Number(revision.version || 2)} 报告`, `Copy V${Number(revision.version || 2)} Report`)}" aria-label="${ui(`复制 V${Number(revision.version || 2)} 报告`, `Copy V${Number(revision.version || 2)} Report`)}">⧉</button>
          <button type="button" class="icon-button" data-revision-action="download" data-revision-id="${escapeHtml(revision.id)}" title="${ui(`下载 V${Number(revision.version || 2)} Markdown 报告`, `Download V${Number(revision.version || 2)} Markdown Report`)}" aria-label="${ui(`下载 V${Number(revision.version || 2)} Markdown 报告`, `Download V${Number(revision.version || 2)} Markdown Report`)}">⇩</button>
        </div>
      </header>
      <div class="revision-report-note">${escapeHtml(replyText)}</div>
      <div class="revision-report-body">
        ${sections.map((section, index) => reportSectionHtml(section, index, `v${Number(revision.version || 2)}`, links,trace)).join("")}
      </div>
    ` : `
      <span>${escapeHtml(replyTitle)}</span>
      <p>${escapeHtml(replyText)}</p>
    `;
    return `
      <section class="revision-exchange">
        <div class="user-message-row revision-user-row">
          <div class="user-bubble"><span>${ui("你的调整", "Your Revision")}</span><p>${escapeHtml(revision.instruction)}</p></div>
          <div class="user-avatar" aria-hidden="true">${ui("你", "You")}</div>
        </div>
        <div class="assistant-message-row revision-assistant-row">
          <img class="assistant-avatar" src="./assets/autologic-studio-mark-light.png?v=20260802a" alt="" aria-hidden="true" />
          <article class="revision-reply ${failed ? "error" : pending ? "pending" : "complete"} ${hasReport ? "has-report" : ""}">${reportContent}</article>
        </div>
      </section>
    `;
  }).join("");
}

function latestReportSections() {
  for (let index = state.revisions.length - 1; index >= 0; index -= 1) {
    const revision = state.revisions[index];
    if (revision.status === "complete" && Array.isArray(revision.sections) && revision.sections.length) {
      return revision.sections;
    }
  }
  return state.analysis?.report_sections || [];
}

function submitComposer() {
  if (canRefineCurrentReport()) {
    refineReport();
    return;
  }
  generateReport();
}

function setBusy(busy) {
  state.busy = busy;
  updateEvidenceRetry();
  els.composerRun.disabled = busy;
  els.query.disabled = busy;
  els.newChat.disabled = busy;
}

function updateEvidenceRetry() {
  els.rerunWithEvidence.hidden = !state.activeQuery;
  els.rerunWithEvidence.disabled = state.busy || !state.activeQuery;
  document.getElementById("closeExternalEvidenceButton").classList.toggle("secondary", Boolean(state.activeQuery));
}

function startPendingClock() {
  stopPendingClock();
  state.pendingStartedAt = Date.now();
  const customDfa = selectedComposerDfa();
  const phases = [
    customDfa ? [`载入写作 DFA · ${customDfa.name || "自定义结构"}`, `Loading writing DFA · ${customDfa.name || "Custom structure"}`]
      : ["载入系统全局写作 DFA", "Loading the global writing DFA"],
    ["解析对话并匹配语义状态", "Matching the request to writing states"],
    ["构建本次 Query-Specific Sub-DFA", "Building the Sub-DFA for this request"],
    ["等待模型返回状态片段", "Waiting for report sections"]
  ];
  let phaseIndex = 0;
  const update = () => {
    const seconds = Math.max(1, Math.round((Date.now() - state.pendingStartedAt) / 1000));
    const [zh,en] = phases[phaseIndex % phases.length];
    els.runSubtitle.textContent = ui(`${zh} · ${seconds}s`, `${en} · ${seconds}s`);
    els.apiStatus.textContent = ui(`AutoLogic 运行中 · ${seconds}s`,`AutoLogic running · ${seconds}s`);
    phaseIndex += 1;
  };
  update();
  state.pendingTimer = window.setInterval(update, 1600);
}

function stopPendingClock() {
  if (state.pendingTimer) {
    window.clearInterval(state.pendingTimer);
    state.pendingTimer = null;
  }
}

function startReportGenerationClock() {
  stopReportGenerationClock();
  state.reportGenerationStartedAt = Date.now();
  const update = () => {
    const seconds = Math.max(1, Math.round((Date.now() - state.reportGenerationStartedAt) / 1000));
    els.runTitle.textContent = ui("正在调用模型生成报告", "Generating the report with the model");
    els.runSubtitle.textContent = ui(`报告生成中 · 已等待 ${seconds}s`, `Generating report · elapsed ${seconds}s`);
    els.runBadge.textContent = ui("生成中", "Generating");
    els.runBadge.className = "run-badge running";
    els.apiStatus.textContent = ui(`正在调用模型生成报告 · ${seconds}s`, `Calling the model to generate the report · ${seconds}s`);
    els.apiStatus.classList.remove("error");
  };
  update();
  state.reportGenerationTimer = window.setInterval(update, 1000);
}

function stopReportGenerationClock() {
  if (state.reportGenerationTimer) {
    window.clearInterval(state.reportGenerationTimer);
    state.reportGenerationTimer = null;
  }
}

function beginRun(query) {
  stopReportGenerationClock();
  state.playToken += 1;
  state.activeQuery = query;
  state.analysis = null;
  state.response = null;
  state.reportReady = false;
  state.revisions = [];
  state.expandedReportDfaKey = null;
  stageTiming.begin();
  createHistoryRun(query);
  setBusy(true);
  els.emptyState.classList.add("hidden");
  els.pastMessages.innerHTML = "";
  els.currentTurn.classList.remove("turn-hidden");
  els.queryEcho.textContent = query;
  els.query.value = "";
  els.scope.value = "";
  els.timeRange.value = "";
  els.stateConstraints.value = "";
  autoResizeComposer();
  renderRevisionThread();
  updateComposerMode();
  els.runTitle.textContent = ui("正在启动 AutoLogic", "Starting AutoLogic");
  const customDfa = selectedComposerDfa();
  els.runSubtitle.textContent = customDfa
    ? ui(`载入写作 DFA · ${customDfa.name || "自定义结构"}`, `Loading writing DFA · ${customDfa.name || "Custom Structure"}`)
    : ui("载入系统全局写作 DFA", "Loading the system Global Writing DFA");
  els.runBadge.textContent = ui("运行中", "Running");
  els.runBadge.className = "run-badge running";
  renderPending();
  startPendingClock();
  scrollRunToTop(false);
}

function renderPending() {
  resultViews.reset();
  resultViews.waiting();
}

const EVIDENCE_PERIOD_KEYS = new Set([
  "date", "trade_date", "month", "quarter", "DATE", "TRADE_DATE", "MONTH", "QUARTER",
  "日期", "月份", "季度", "报告期", "统计时间"
]);

function periodSortKey(value) {
  const text = String(value ?? "").trim();
  const quarter = text.match(/((?:19|20)\d{2})\s*[Qq]([1-4])/);
  if (quarter) return `${quarter[1]}${String(Number(quarter[2]) * 3).padStart(2, "0")}01`;
  const digits = text.replace(/[^0-9]/g, "");
  if (digits.length >= 8) return digits.slice(0, 8);
  if (digits.length === 6) return `${digits}01`;
  return text;
}

function recordPeriod(record) {
  if (!record || typeof record !== "object") return "";
  for (const key of EVIDENCE_PERIOD_KEYS) {
    if (record[key] != null && record[key] !== "") return String(record[key]);
  }
  return "";
}

function latestEvidenceRecord(records) {
  if (!Array.isArray(records) || !records.length) return null;
  return [...records].sort((left, right) => periodSortKey(recordPeriod(left)).localeCompare(periodSortKey(recordPeriod(right)))).at(-1);
}

function evidencePeriodRange(records) {
  const periods = (Array.isArray(records) ? records : [])
    .map((record) => recordPeriod(record))
    .filter(Boolean)
    .sort((left, right) => periodSortKey(left).localeCompare(periodSortKey(right)));
  if (!periods.length) return "";
  return periods[0] === periods.at(-1) ? periods[0] : `${periods[0]} — ${periods.at(-1)}`;
}

function evidenceInventory(analysis = state.analysis) {
  const inventory = new Map();
  Object.entries(analysis?.materials || {}).forEach(([nodeId, material]) => {
    const stateLabel = material?.label || nodeId;
    const bindings = material?.evidence_bindings?.length ? material.evidence_bindings : material?.ifind_bindings || [];
    bindings.forEach((binding) => {
      if (binding?.status !== "found" || binding?.error) return;
      const records = Array.isArray(binding.records) ? binding.records : [];
      if (!binding.catalog_id && !records.length && !binding.raw_text && !binding.canonical_fact_text && !binding.key_metrics) return;
      const provider = binding.provider || "Market Data";
      const endpoint = binding.endpoint || binding.indicator || "verified-source";
      const instrument = binding.instrument || binding.state_label || stateLabel;
      const catalogId=/^E[1-9]\d{0,8}$/.test(binding.catalog_id || "") ? binding.catalog_id : "";
      const key = catalogId || JSON.stringify([provider,endpoint,binding.instrument || "",binding.evidence_kind,binding.source_url,
        binding.date,binding.start_date,binding.end_date,binding.canonical_fact_text || binding.raw_text,
        records.length ? records : binding.key_metrics]);
      const identity = key;
      if (!inventory.has(identity)) {
        inventory.set(identity, {
          key, provider, catalogId, storyGroup:binding.story_group, duplicateOf:binding.duplicate_of,
          endpoint,
          instrument,
          evidenceLabel: binding.evidence_label || "",
          sourceUrl: binding.source_url || "",
          priceSource: binding.price_source_url || "",
          simulated: provider==="demo" || /demonstration snapshot|curated offline/i.test(binding.provenance || ""),
          fact: binding.canonical_fact_text || binding.raw_text || "",
          kind: binding.evidence_kind, metrics: binding.key_metrics, origin: binding.origin,
          publishedAt: binding.published_at, count: binding.record_count,
          dataType: binding.data_type || "",
          records,
          contextRecords: Array.isArray(binding.context_records) ? binding.context_records : [],
          queryDate: binding.date || analysis?.date || "",
          nodeIds: new Set(),
          stateLabels: new Set()
        });
      }
      const item = inventory.get(identity);
      if (records.length > item.records.length) item.records = records;
      const contextRecords = Array.isArray(binding.context_records) ? binding.context_records : [];
      if (contextRecords.length > item.contextRecords.length) item.contextRecords = contextRecords;
      item.nodeIds.add(nodeId);
      item.stateLabels.add(binding.state_label || stateLabel);
    });
  });
  return [...inventory.values()].map((item) => ({
    ...item,
    nodeIds: [...item.nodeIds],
    stateLabels: [...item.stateLabels]
  }));
}

function signalLabel(key) {
  const labels = {
    month: ui("月份", "Month"), mean_temperature_c: ui("月平均气温", "Monthly mean temperature"),
    minimum_temperature_c: ui("月最低气温", "Monthly minimum"), maximum_temperature_c: ui("月最高气温", "Monthly maximum"),
    precipitation_mm: ui("月累计降水", "Monthly precipitation"), snowfall_cm: ui("月累计降雪", "Monthly snowfall"),
    wettest_day_mm: ui("最湿日降水", "Wettest day precipitation"),
    close: ui("收盘", "Close"), open: ui("开盘", "Open"), high: ui("最高", "High"), low: ui("最低", "Low"), volume: ui("成交量", "Volume"), vol: ui("成交量", "Volume"),
    pct_chg: ui("涨跌幅", "Change"), change: ui("变动", "Change"), oi: ui("持仓量", "Open interest"), gdp_yoy: ui("GDP同比", "GDP YoY"), cpi_yoy: ui("CPI同比", "CPI YoY"),
    ppi_yoy: ui("PPI同比", "PPI YoY"), PMI010000: ui("制造业PMI", "Manufacturing PMI"), "制造业-指数": ui("制造业PMI", "Manufacturing PMI"),
    "非制造业-指数": ui("非制造业PMI", "Non-manufacturing PMI"), "全国-同比增长": ui("CPI同比", "CPI YoY"), "全国-环比增长": ui("CPI环比", "CPI MoM"),
    "当月同比增长": ui("PPI同比", "PPI YoY"), "国内生产总值-同比增长": ui("GDP同比", "GDP YoY"),
    dxy: "DXY", usd_cny: "USD/CNY", real_yield: ui("实际利率", "Real yield"), inventory: ui("库存", "Inventory"), holdings: ui("持仓", "Holdings")
  };
  return Object.hasOwn(labels, key) ? labels[key] : key;
}

function formatSignalValue(key, value) {
  if (typeof value !== "number") return String(value);
  const formatted = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value);
  if (/_temperature_c$/.test(key)) return `${formatted} °C`;
  if (/_mm$/.test(key)) return `${formatted} mm`;
  if (/_cm$/.test(key)) return `${formatted} cm`;
  return /(yoy|mom|pct|chg|同比|环比|涨跌|增长)/i.test(key) ? `${formatted}%` : formatted;
}

function bindingSignals(binding) {
  if (binding.fact) return binding.fact;
  const record = latestEvidenceRecord(binding.records);
  if (!record) return ui("未保留记录明细，请核对来源。", "No records retained. Check the original source.");
  const preferred = [
    "mean_temperature_c", "precipitation_mm", "minimum_temperature_c", "snowfall_cm",
    "全国-同比增长", "全国-环比增长", "当月同比增长", "制造业-指数",
    "非制造业-指数", "国内生产总值-同比增长", "gdp_yoy", "cpi_yoy", "ppi_yoy",
    "pct_chg", "close", "change", "volume", "vol", "oi", "high", "low"
  ];
  const usable = Object.entries(record).filter(([key, value]) => (
    value != null && value !== "" && !EVIDENCE_PERIOD_KEYS.has(key) && !/^(id|create_|update_)/i.test(key)
  ));
  usable.sort(([left], [right]) => {
    const leftRank = preferred.indexOf(left);
    const rightRank = preferred.indexOf(right);
    return (leftRank < 0 ? 999 : leftRank) - (rightRank < 0 ? 999 : rightRank);
  });
  return usable.slice(0, 2).map(([key, value]) => `${signalLabel(key)} ${formatSignalValue(key, value)}`).join(" · ") || ui("提供方记录可用", "Provider record available");
}

function evidenceSourceLabel(analysis = state.analysis) {
  const runtime = analysis?.runtime?.evidence || analysis?.runtime?.ifind || {};
  if (runtime.mode === "global-evidence") return ui("全球市场与新闻","Global markets & news") + " · " + evidenceInventory(analysis).length;
  if (runtime.mode === "public-reference") return runtime.providers_used?.join(" + ") || ui("公开文献","Public references");
  if (runtime.mode === "historical-weather") return runtime.status === "found"
    ? ui("Open-Meteo ERA5 · 历史天气网格数据", "Open-Meteo ERA5 · Historical gridded weather")
    : runtime.status === "partial" ? ui("Open-Meteo ERA5 · 部分城市数据可用", "Open-Meteo ERA5 · Partial city coverage")
    : ui("历史天气数据未取得", "Historical weather unavailable");
  if (runtime.mode === "demo-snapshot") return ui("内置演示证据", "Built-in Historical Demo Evidence");
  const providers = Array.isArray(runtime.providers_used) ? runtime.providers_used : [];
  if (runtime.status === "found" && Number(runtime.summary?.found || 0) > 0) {
    return `${providers.join(" + ") || analysis?.evidence_summary?.provider || "市场数据"} · 提供方证据可用`;
  }
  if (runtime.status === "error") return "市场数据接口异常";
  if (runtime.status === "unresolved") return "指标未映射";
  if (runtime.status === "no_data") return "市场数据无记录";
  if (runtime.status === "not_configured") return "数据源未配置";
  if (runtime.status === "disabled") return "真实证据未启用";
  return runtime.enabled ? "市场数据待绑定" : "无真实证据";
}

function evidenceBindingStatusLabel(analysis = state.analysis) {
  if (analysis?.report_status === "blocked") return ui("证据受阻","Evidence blocked");
  if (analysis?.runtime?.evidence?.mode === "demo-snapshot") return ui("离线示例","Demo snapshot");
  if (analysis?.generation_summary?.interrupted) return ui("仅显示预览","Preview only");
  if (analysis?.generation_summary?.failed) return ui("模型请求失败 · 本地摘要","Model request failed · Local summary");
  if (analysis?.generation_summary?.skip_reason==="missing_key") return ui("未配置模型密钥 · 本地摘要","Model key missing · Local summary");
  if (analysis?.generation_summary?.attempted && analysis.generation_summary.local_sections) return ui("使用本地摘要","Local summaries used");
  if (analysis?.evidence_summary?.gaps?.length) return ui("有证据待补充", "Evidence gaps");
  if (analysis?.report_status === "complete") return ui("已绑定证据","Evidence linked");
  if (analysis?.report_status === "partial") return "部分绑定";
  if (analysis?.report_status === "ready") return ui("证据已就绪","Evidence ready");
  return "等待证据绑定";
}

function evidenceProblem(analysis = state.analysis) {
  if (analysis?.routing?.stop) return analysis.routing.stop.label;
  if (analysis?.run_status === "STOPPED_UNSUPPORTED_CONDITION") return analysis.evidence_summary.gaps.at(-1)?.label || ui("缺少有效证据","Insufficient evidence");
  const runtime = analysis?.runtime?.evidence || analysis?.runtime?.ifind || {};
  const error = String(runtime.error || analysis?.evidence_summary?.error || "");
  if (runtime.mode === "historical-weather") return error || ui("所选城市和日期未取得完整历史天气数据。", "No complete historical weather data for the selected cities and dates.");
  if (error.includes("code -9")) return "iFinD 登录失败（错误码 -9），当前账号凭据或数据权限不可用。";
  if (error.includes("TUSHARE_TOKEN")) return "尚未配置 Tushare Token，请切换为 AkShare 或在后端环境变量中配置 Token。";
  if (error.includes("No futures CODES resolved")) return "当前领域的状态材料尚未映射到可查询的 iFinD 代码与指标。";
  if (error) return `市场数据接口返回错误：${error}`;
  if (runtime.status === "disabled") return "本次运行没有启用真实数据源，报告生成器没有可引用的市场证据。";
  if (runtime.status === "not_configured") return "所选数据源尚未配置访问凭据。";
  if (runtime.status === "no_data") return "数据源已执行检索，但目标日期和指标没有返回可用记录。";
  return "所选写作状态均未取得可用的提供方证据。";
}

function blockedLabel(a) {
  if(a.routing?.stop?.code==="unsupported_transition") return ui("转移中止","Transition stopped");
  if(a.routing?.stop?.code==="out_of_scope" || a.routing?.stop?.code==="weather_scope") return ui("超出数据范围","Outside data coverage");
  if(a.run_status==="STOPPED_ROUTING") return ui("未匹配可用结构","No usable structure");
  return ui("证据受阻","Evidence missing");
}

function renderCompletedRun() {
  const a = state.analysis;
  stageTiming.show(a.timing);
  const blocked = a.report_status === "blocked";
  els.runTitle.textContent = blocked ? ui("报告未生成","Report unavailable") : ui("报告已生成","Report ready");
  els.runSubtitle.textContent = blocked ? evidenceProblem(a)
    : [a.runtime?.user_dfa?.name || a.domain, a.constraints?.time_range?.replace(" to "," — ") || a.date].filter(Boolean).join("  ·  ");
  els.runBadge.textContent = blocked ? blockedLabel(a) : evidenceBindingStatusLabel(a);
  els.runBadge.className = "run-badge " + (blocked ? "error" : a.report_status === "partial" ? "running" : "complete");
  resultViews.sync(true);
  renderRuntimeDetail();
}

function templateNodeForReportSection(section) {
  const nodes = state.analysis?.template?.nodes || [];
  const nodeId = String(section?.node_id || section?.nodeId || "");
  return nodes.find((node) => node.id === nodeId)
    || nodes.find((node) => node.label === section?.label)
    || null;
}

function reportInternalDfaHtml(node) {
  const internalDfa = node?.internal_dfa || {};
  const states = Array.isArray(internalDfa.states) ? internalDfa.states : [];
  const transitions = Array.isArray(internalDfa.transitions) ? internalDfa.transitions : [];
  const patterns = Array.isArray(internalDfa.sequence_patterns) ? internalDfa.sequence_patterns : [];
  if (!states.length) return "";
  const groups = Object.keys(INTERNAL_DFA_STAGE_LABELS)
    .map((stage) => ({ stage, states: states.filter((item) => item.stage === stage) }))
    .filter((group) => group.states.length);
  return `
    <section class="report-internal-dfa" aria-label="${escapeHtml(ui(`${node.label || node.id}段落执行轨迹`, `${node.label || node.id} section execution trace`))}">
      <header>
        <div><span>Section Trace</span><strong>${escapeHtml(node.label || node.id)} · ${ui("段落执行轨迹", "Section Execution Trace")}</strong></div>
        <small>${ui(`${states.length} 个状态 · ${transitions.length} 条转移`, `${states.length} states · ${transitions.length} transitions`)}${internalDfa.source_case_files ? ` · ${Number(internalDfa.source_case_files).toLocaleString()} ${ui("个 Case", "Cases")}` : ""}</small>
      </header>
      <div class="report-dfa-flow" aria-label="${ui("段落执行阶段顺序", "Section execution stage order")}">
        ${groups.map((group, index) => `
          <span><b>${escapeHtml(INTERNAL_DFA_STAGE_LABELS[group.stage])}</b><small>${group.states.length}</small></span>
          ${index < groups.length - 1 ? '<i aria-hidden="true">→</i>' : ""}
        `).join("")}
      </div>
      <div class="report-dfa-state-groups">
        ${groups.map((group) => `
          <section data-stage="${escapeHtml(group.stage)}">
            <header><strong>${escapeHtml(INTERNAL_DFA_STAGE_LABELS[group.stage])}</strong><small>${group.states.length} states</small></header>
            <div>${group.states.map((item) => `
              <article>
                <div><span>${escapeHtml(item.id)}</span>${item.support_documents ? `<small>${ui(`${Number(item.support_documents).toLocaleString()} 篇支持`, `${Number(item.support_documents).toLocaleString()} supporting documents`)}</small>` : ""}</div>
                <strong>${escapeHtml(item.label || item.id)}</strong>
                <p>${escapeHtml(item.detail || "")}</p>
              </article>
            `).join("")}</div>
          </section>
        `).join("")}
      </div>
      <details class="report-dfa-transitions">
        <summary>${ui(`查看全部 ${transitions.length} 条内部转移`, `View all ${transitions.length} internal transitions`)}</summary>
        <div>${transitions.map((item) => `
          <article><strong>${escapeHtml(item.source)} → ${escapeHtml(item.target)}</strong><span>${escapeHtml(item.condition || "TRUE")}</span>${item.support_documents ? `<small>${ui(`${Number(item.support_documents).toLocaleString()} 篇关联支持`, `${Number(item.support_documents).toLocaleString()} linked supporting documents`)}</small>` : ""}</article>
        `).join("")}</div>
      </details>
      ${patterns.length ? `
        <details class="report-dfa-patterns">
          <summary>${ui(`查看 ${patterns.length} 种关联训练序列`, `View ${patterns.length} associated training sequences`)}</summary>
          <div>${patterns.map((pattern, index) => `
            <article><span>P${String(index + 1).padStart(2, "0")}</span><strong>${(pattern.states || []).map((item) => escapeHtml(item)).join(" → ")}</strong><small>${Number(pattern.documents || 0).toLocaleString()} ${ui("篇", "documents")} · ${(Number(pattern.frequency || 0) * 100).toFixed(2)}%</small></article>
          `).join("")}</div>
        </details>
      ` : ""}
    </section>
  `;
}

function modelEvidenceLabel(stats) {
  if (!stats) return "";
  const msg = [ui(`模型已接收 ${stats.cards} 份证据`, `${stats.cards} evidence items sent to the model`)];
  if (stats.news) msg.push(ui(`区间新闻 ${stats.news} 条`, `${stats.news} in-period news items`));
  if (stats.prior_news) msg.push(ui(`期前新闻 ${stats.prior_news} 条`, `${stats.prior_news} earlier news items`));
  if (stats.reading_batches) msg.push(ui(`分 ${stats.reading_batches} 批阅读后汇总`, `${stats.reading_batches} batches synthesized`));
  return msg.join(" · ");
}

function reviewNotes(section) {
  const flags = section.validation?.warnings || [];
  if (!flags.length) return "";
  const labels = {
    unsupported_number: ui("数值或单位需核对","Check figure or unit"),
    unknown_date: ui("日期需核对","Check date"),
    unknown_month: ui("月份需核对","Check month"),
    direction_conflict: ui("涨跌方向需核对","Check direction"),
    unverified_personnel: ui("人事变动可对照公司公告","Check personnel changes against issuer announcements"),
    unsupported_causality: ui("请区分时间先后与因果关系","Check the causal interpretation"),
    unverified_absence: ui("请核对持仓披露范围","Check holdings coverage"),
    unsupported_supply_trend: ui("供需变化需核对基期","Check the comparison period"),
    missing_evidence: ui("本节没有直接绑定的证据","No evidence bound directly to this section"),
    review_unavailable: ui("自动核对未完成","Automated review unavailable")
  };
  return `<details class="source-review"><summary>${ui(`${flags.length} 处待复核 · 原文已保留`, `${flags.length} review notes · Original text retained`)}</summary>
    <ol>${flags.map(flag => `<li><b>${escapeHtml(labels[flag.reason] || ui("请核对原始证据","Check source"))}</b>
    ${flag.text ? `<span>${escapeHtml(flag.text)}</span>` : ""}</li>`).join("")}</ol></details>`;
}

function validationLabel(section) {
  const reason = section.validation?.fallback_reason;
  if (reason==="revision_missing") return ui("模型未返回本节修订，保留上一版正文","No revised text returned. Previous version retained.");
  if (reason==="revision_rejected") return ui("修订未通过核验，保留上一版正文","Revision failed validation. Previous text retained.");
  const labels = {
    missing_section:ui("模型未返回该节","Section missing from model output"),
    missing_evidence:ui("缺少本节证据","Missing section evidence"),
    no_valid_sentences:ui("正文未通过证据核验","No usable sentences after validation"),
    invalid_content:ui("模型未返回可用正文","Unusable model output")
  };
  if (reason) return ui("本节使用本地证据摘要","Local evidence summary")+" · "+(labels[reason] || labels.invalid_content);
  const count = section.validation?.rejected?.length;
  return count ? ui(`已滤除 ${count} 句缺少依据的内容`, `Unsupported sentences removed · ${count}`) : "";
}

function reportSectionHtml(section, index, versionKey = "v1", links = null, trace = null) {
  const node = templateNodeForReportSection(section);
  const nodeId = node?.id || String(section?.node_id || section?.nodeId || "");
  const dfaKey = `${versionKey}:${nodeId || index}`;
  const hasInternalDfa = Boolean(node?.internal_dfa?.states?.length);
  const expanded = hasInternalDfa && state.expandedReportDfaKey === dfaKey;
  const {text,table} = globalEvidence.fundDisplay(section);
  const validation = validationLabel(section);
  const item = trace?.rows.find(item=>item.row.id===String(section.node_id));
  const linked = item?.quotes.length && text;
  const traceAttrs = hasInternalDfa ? ` role="button" tabindex="0" data-report-dfa-node="${escapeHtml(nodeId)}" data-report-dfa-key="${escapeHtml(dfaKey)}" aria-expanded="${expanded}"` : "";
  return `
    <article data-trace-row="${item?.row.i ?? ""}" data-version="${trace?.version || 1}" class="report-section${hasInternalDfa ? " has-internal-dfa" : ""}${expanded ? " dfa-expanded" : ""}">
      <div class="report-section-main"${linked?"":traceAttrs}>
        <h4${linked?traceAttrs:""}>
          ${escapeHtml(section.order || index + 1)}. ${escapeHtml(section.label || ui("报告片段", "Report Section"))}
          ${hasInternalDfa ? `<small class="report-dfa-hint">◇ ${ui(expanded ? "收起段落执行轨迹" : "查看段落执行轨迹", expanded ? "Collapse Section Trace" : "View Section Trace")}</small>` : ""}
        </h4>
        <p>${linked?evidenceTrace.prose(item,text,trace.version):escapeHtml(text)}</p>
        ${validation ? `<small class="section-review">${escapeHtml(validation)}</small>` : ""}
      </div>
      ${reviewNotes(section)}
      ${table}
      ${bindingView.sectionButton(links || bindingView.model(state.analysis),nodeId,item,trace?.version)}
      ${expanded ? reportInternalDfaHtml(node) : ""}
    </article>
  `;
}

function toggleReportInternalDfa(target) {
  const key = target?.dataset?.reportDfaKey;
  if (!key) return;
  state.expandedReportDfaKey = state.expandedReportDfaKey === key ? null : key;
  renderReport();
  renderRevisionThread();
}

function renderReport() {
  const analysis = state.analysis;
  if (!analysis || !state.reportReady) return;
  const gaps = analysis.evidence_summary?.gaps || [];
  const sections = analysis.report_sections || [];
  const hasCompleteRevision = state.revisions.some((revision) => revision.status === "complete");
  els.primaryKicker.textContent = hasCompleteRevision ? ui("原始版本 · V1","Original · V1") : ui("研究报告","Research report");
  els.primaryTitle.textContent = analysis.domain || ui("报告正文","Report");
  const blocked = analysis.report_status==="blocked";
  els.copyReport.hidden = els.downloadReport.hidden = blocked;
  document.getElementById("reportOutline").innerHTML = blocked ? "" : sections.map((s,i)=>
    `<button type="button" data-paragraph="${i}"><b>${String(i+1).padStart(2,"0")}</b>${escapeHtml(s.label)}</button>`).join("");
  els.reportMeta.innerHTML = [
    analysis.constraints?.time_range?.replace(" to "," — ") || analysis.date,
    ui(`${sections.length} 个章节`,`${sections.length} sections`),
    analysis.constraints?.report_length && !analysis.query_context?.offline && analysis.runtime?.data_source !== "demo"
      ? `${analysis.constraints.report_length.label} · ${analysis.constraints.report_length.min}–${analysis.constraints.report_length.max} ${analysis.constraints.report_length.unit === "words" ? "words" : "字"}`
      : "",
    analysis.generation_summary?.attempted ? ui(`模型正文 ${analysis.generation_summary.model_sections}/${sections.length} 节`,`Model text ${analysis.generation_summary.model_sections}/${sections.length}`)
      : analysis.query_context && analysis.query_context.offline ? ui("离线演示 · 本地摘要","Offline demo · Local summary") : ""
  ].filter(Boolean).map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  els.reportProgress.textContent = analysis.report_status==="partial" || analysis.generation_summary?.failed
    ? evidenceBindingStatusLabel(analysis) : gaps.length ? ui("证据待补充","Evidence needed")
    : analysis.query_context && !analysis.generation_summary?.model_sections ? ui("本地证据摘要","Local evidence summary") : ui("完整报告","Complete report");

  const links = bindingView.model(analysis);
  if (analysis.report_status === "blocked") {
    const labels = sections.map((section) => section.label).filter(Boolean);
    els.reportProgress.textContent = "未生成";
    els.reportPreview.className = "report-preview";
    els.reportPreview.innerHTML = `
      <section class="report-blocked" role="alert">
        <span class="report-blocked-code">${escapeHtml(blockedLabel(analysis))}</span>
        <h4>报告正文未生成</h4>
        <p>${escapeHtml(evidenceProblem(analysis))}</p>
        ${analysis.routing?.stop?.detail?`<p>${escapeHtml(analysis.routing.stop.detail)}</p>`:""}
        <dl>
          <div><dt>提供方证据可用</dt><dd>${links.cards.length} 条</dd></div>
          <div><dt>计划章节</dt><dd>${sections.length} 个</dd></div>
        </dl>
        <div class="report-blocked-sections">${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join("")}</div>
      </section>`;
    els.reportPreview.insertAdjacentHTML("beforeend",bindingView.sectionButton(links,sections[0]?.node_id));
    return;
  }

  els.reportPreview.className = "report-preview";
  const failure = analysis.generation_summary?.failure_code;
  const modelNotice = failure ? `<aside class="model-request-notice" role="status">
    <span>${ui("正文模型请求失败，以下为本地证据摘要。","Model request failed. Showing local evidence summaries.")}
    ${/^\d{3}$/.test(failure) ? "HTTP "+failure : ""}</span>
    <button class="trace-chip" type="button" data-switch-writer>${ui("检查正文模型","Check writing model")}</button>
  </aside>` : "";
  const trace=evidenceTrace.build(links);
  els.reportPreview.innerHTML = modelNotice + evidenceTrace.reportBanner(trace) +
    sections.map((section, index) => reportSectionHtml(section, index, "v1", links,trace)).join("");
}

function markdownForSections(sections, { title, version = "", instruction = "" } = {}) {
  if (!Array.isArray(sections) || !sections.length) return "";
  const versionLabel = version ? ` · V${version}` : "";
  const lines = [
    `# ${title || `${state.analysis?.domain || "AutoLogic"}研究报告`}${versionLabel}`,
    "",
    `- 生成日期：${state.analysis?.date || new Date().toISOString().slice(0, 10)}`,
    `- 报告需求：${state.analysis?.query || state.activeQuery}`
  ];
  if (instruction) lines.push(`- 调整要求：${instruction}`);
  const gaps = state.analysis?.evidence_summary?.gaps || [];
  if (gaps.length) {
    lines.push("", "## 待补充证据", "", ...gaps.map((gap) => `- ${gap.label}。${gap.detail}`));
  }
  lines.push("", "---", "");
  const trace=evidenceTrace.build(bindingView.model(state.analysis),version || 1);
  const byNode=new Map(trace.rows.map(item=>[item.row.id,item]));
  sections.forEach((section, index) => {
    lines.push(`## ${section.order || index + 1}. ${section.label || "报告章节"}`, "", section.content || "", "");
    const item=byNode.get(String(section.node_id));
    if(item?.cited.length) lines.push(ui("正文引用","Cited sources")+"　"+item.cited.map(c=>c.ref).join(" · "),"");
    if(item?.matched.length) lines.push(ui("文本匹配（无原始引用记录）","Text matches (no original citation log)")+"　"+item.matched.map(c=>c.ref).join(" · "),"");
  });
  const sources=trace.sources;
  if (sources.length) lines.push("## " + ui("证据来源","Sources"),"");
  // Keep one entry per catalog ID. Per-section pointers never duplicate the source list.
  for(const [group,heading] of [[trace.cited,ui("正文引用","Cited sources")],[trace.matched,ui("文本匹配","Text matches")],[trace.rest,evidenceTrace.restLabel(trace)]]) {
    if(!group.length) continue;
    if(trace.mentioned.size) lines.push("### "+heading+" · "+group.length,"");
    for(const item of group) {
      const name=item.provider+" · "+item.instrument;
      const source=bindingView.publicUrl(item.sourceUrl);
      const link=source?`[${name}](${source})`:name;
      const title=item.type==="POLICY_RISK_NEWS"?item.records[0]?.title:item.title!==item.instrument?item.title:"";
      lines.push(`- ${item.ref} · ${item.queryDate} ${link}${title?" · "+title:""}`);
    }
    lines.push("");
  }
  const earlier = sources.filter(item=>item.kind==="POLICY_RISK_NEWS").flatMap(item=>item.contextRecords);
  if (earlier.length) lines.push("", "## "+ui("期前新闻（背景）","Earlier news (context)"),"",
    ...earlier.map(r=>`- ${r.date} [${r.publisher}](${r.url}) · ${r.title}`));
  return lines.join("\n");
}

function reportMarkdown() {
  const analysis = state.analysis;
  const sections = analysis?.report_sections || [];
  if (!analysis) return "";
  return markdownForSections(sections);
}

function downloadMarkdown(markdown, filename) {
  if (!markdown) return;
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function showReportFeedback(message) {
  const progress = els.reportProgress;
  const previous = progress.textContent === progress.dataset.feedback ? progress.dataset.original : progress.textContent;
  progress.dataset.feedback = message;
  progress.dataset.original = previous;
  progress.textContent = message;
  window.clearTimeout(progress.feedbackTimer);
  progress.feedbackTimer = window.setTimeout(() => {
    if (progress.textContent === message) progress.textContent = previous;
    delete progress.dataset.original;
    delete progress.dataset.feedback;
  }, 1200);
}

function downloadReport() {
  const markdown = reportMarkdown();
  if (!markdown) return;
  const slug = String(state.analysis?.domain || "report").replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, "-");
  const date = state.analysis?.date || new Date().toISOString().slice(0, 10);
  downloadMarkdown(markdown, `${slug}-${date}.md`);
  showReportFeedback(ui("已下载","Downloaded"));
}

function revisionMarkdown(revision) {
  return markdownForSections(revision.sections, {
    title: `${state.analysis?.domain || "AutoLogic"}修订报告`,
    version: Number(revision.version || 2),
    instruction: revision.instruction || ""
  });
}

function downloadRevisionReport(revision) {
  const markdown = revisionMarkdown(revision);
  if (!markdown) return;
  const slug = String(state.analysis?.domain || "report").replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, "-");
  const date = state.analysis?.date || new Date().toISOString().slice(0, 10);
  downloadMarkdown(markdown, `${slug}-${date}-V${Number(revision.version || 2)}.md`);
}

async function refineReport() {
  const instruction = els.query.value.trim();
  if (!instruction || state.busy || !state.analysis?.report_sections?.length) return;
  const revision = {
    id: `revision-${Date.now()}`,
    version: state.revisions.filter((item) => item.status === "complete").length + 2,
    instruction,
    status: "pending",
    message: "",
    sections: []
  };
  resultViews.show("body",true);
  state.revisions.push(revision);
  els.query.value = "";
  autoResizeComposer();
  setBusy(true);
  renderRevisionThread();
  els.apiStatus.textContent = ui("正在按要求调整报告", "Revising Report as Requested");
  els.apiStatus.classList.remove("error");
  scrollToBottom();
  try {
    const data = await apiPost("/reports/refine", {
      instruction,
      query: state.analysis.query || state.activeQuery,
      date: state.analysis.date,
      sections: latestReportSections(),
      materials: state.analysis.materials || {},
      language: state.language,
      report_length: state.analysis.constraints?.report_length || "standard"
    });
    if (!Array.isArray(data.report_sections) || data.report_sections.length === 0) {
      throw new Error("模型未返回完整报告，请重新发送调整要求");
    }
    state.response = { ...state.response, ai_used: data.ai_used, model: data.model };
    revision.status = "complete";
    revision.sections = data.report_sections;
    revision.model = data.model;
    const displayModel = modelDisplayName(data.model) || ui("当前模型", "The current model");
    els.modelRuntime.textContent = displayModel;
    revision.message = data.ai_used
      ? ui(
        `已使用 ${displayModel} 生成完整 V${revision.version}，V${revision.version - 1} 继续保留。`,
        `${displayModel} generated V${revision.version}. V${revision.version - 1} is preserved.`
      )
      : ui(
        `本次未采用模型修订文字，保留 V${revision.version - 1} 的原文。`,
        `No new model text was accepted. The prose from V${revision.version - 1} was retained.`
      );
    if (data.ai_used && data.report_sections[0]?.model_input) {
      revision.message += " " + modelEvidenceLabel(data.report_sections[0].model_input);
    }
    renderRevisionThread();
    renderReport();
    resultViews.live();
    els.reportProgress.textContent = ui("原始版本 · 已保留", "Original Version · Preserved");
    els.apiStatus.textContent = data.ai_used
      ? ui(`调整完成 · ${displayModel}`, `Revision Complete · ${displayModel}`)
      : ui("模型未返回修订 · 保留原文", "No revision returned · Previous text retained");
    updateHistoryRun({
      sections: state.analysis.report_sections,
      analysisSnapshot: compactAnalysisForHistory(state.analysis),
      revisions: state.revisions.filter((item) => item.status === "complete").map((item) => ({
        id: item.id,
        version: item.version,
        instruction: item.instruction,
        status: item.status,
        message: item.message,
        model: item.model,
        sections: item.sections
      }))
    });
  } catch (error) {
    revision.status = "error";
    revision.message = error.message;
    els.reportProgress.textContent = ui(`重写失败：${error.message}`, `Revision failed: ${error.message}`);
    els.apiStatus.textContent = ui("调整失败", "Revision Failed");
    els.apiStatus.classList.add("error");
  } finally {
    setBusy(false);
    updateComposerMode();
    renderRevisionThread();
    if (!els.revisionThread.hidden) scrollToBottom();
  }
}

function userDfaFromTemplate(template, domain) {
  const now = new Date().toISOString();
  return {
    id: `user-dfa-${Date.now()}`,
    name: defaultMyDfaName(domain),
    baseDomain: domain,
    createdAt: now,
    updatedAt: now,
    nodes: (template?.nodes || []).map((node) => ({
      id: String(node.id),
      label: String(node.label || node.id),
      type: String(node.type || "leaf"),
      level: Number(node.level || 0),
      parent: node.parent == null ? null : String(node.parent),
      children: Array.isArray(node.children) ? node.children.map(String) : [],
      guideline: String(node.guideline || ""),
      materials: Array.isArray(node.materials) ? node.materials.map(String) : [],
      support_documents: Number(node.support_documents || 0),
      frequency: node.frequency == null ? null : Number(node.frequency)
    })),
    edges: (template?.edges || []).map((edge, index) => ({
      priority: Number(edge.priority || index+1),
      id: String(edge.id || `E${index + 1}`),
      source: String(edge.source || ""),
      target: String(edge.target || ""),
      condition_label: String(edge.condition_label || edge.label || "稳定转移"),
      predicate: String(edge.predicate || (edge.direct ? "TRUE" : "user.condition")),
      support_documents: Number(edge.support_documents || 0),
      origin: "system"
    }))
  };
}

function defaultMyDfaName(domain) {
  return (DFA_DOMAIN_LABELS[domain] || domain) + " · " + ui("我的 DFA","My DFA");
}

// Older copies only have the source text. Reuse the bilingual system templates
// without sending the user’s draft to the server or replacing it when a fetch finishes.
function loadMyDfaLabels() {
  const draft = state.myDfaDraft;
  if (!IS_ENGLISH || !draft || draft.origin === "uploaded-template-copy") return;
  myDfaText.load(draft.baseDomain)?.then(() => {
    if (IS_ENGLISH && els.myDfaModal.open && draft === state.myDfaDraft) renderMyDfaStudio(true);
  }).catch(() => { /* A saved copy remains editable offline in its source language. */ });
}

function markMyDfaDirty() {
  state.myDfaDirty = true;
  els.saveMyDfa.textContent = ui("保存结构 · 未保存","Save structure · Unsaved");
  els.myDfaSummary.textContent = ui("正在编辑用户副本；修改尚未保存到本机。","You have unsaved changes to your copy.");
}

function renderMyDfaLibrary() {
  els.myDfaCount.textContent = String(state.myDfas.length);
  els.myDfaList.innerHTML = state.myDfas.length ? state.myDfas.map((dfa) => `
    <button type="button" data-my-dfa-id="${escapeHtml(dfa.id)}" class="${dfa.id === state.activeMyDfaId ? "active" : ""}">
      <strong>${escapeHtml(myDfaText.name(dfa) || ui("未命名 DFA","Untitled DFA"))}</strong>
      <span>${escapeHtml(DFA_DOMAIN_LABELS[dfa.baseDomain] || dfa.baseDomain || ui("自定义","Custom"))} · ${ui("已保存","Saved")} · ${(dfa.nodes || []).length} ${ui("状态","states")} · ${(dfa.edges || []).length} ${ui("转移","transitions")}</span>
    </button>
  `).join("") : '<div class="my-dfa-list-empty">尚未导入垂类结构</div>';
}

function selectMyDfa(id) {
  const saved = state.myDfas.find((dfa) => dfa.id === id);
  if (!saved) return;
  showMyDfaPanel("node");
  state.activeMyDfaId = id;
  state.myDfaDraft = cloneJson(saved);
  state.myDfaSelectedNodeId = state.myDfaDraft.nodes.find((node) => node.type !== "root" && Number(node.level || 0) > 0)?.id
    || state.myDfaDraft.nodes[0]?.id
    || null;
  state.myDfaDirty = false;
  renderMyDfaStudio();
  loadMyDfaLabels();
}

function renderMyDfaNodeEditor(draft = myDfaText.view(state.myDfaDraft), relabel = false) {
  const node = draft?.nodes?.find((item) => item.id === state.myDfaSelectedNodeId);
  if (!node) {
    els.myDfaNodeEditor.innerHTML = '<div class="my-dfa-inspector-empty">点击结构图中的节点开始编辑</div>';
    return;
  }
  syncMyDfaSource();
  const link = sectionLinkFor(draft, node.id);
  const sourceOptions = link ? sectionSources(draft, node.id).map(source => {
    const duplicate = source.id !== link.source && draft.edges.some(edge =>
      edge.target === node.id && edge.source === source.id && edge.predicate === "TRUE");
    return `<option value="${escapeHtml(source.id)}" ${source.id === link.source ? "selected" : ""} ${duplicate ? "disabled" : ""}>${escapeHtml(source.id)} · ${escapeHtml(source.label || source.id)}</option>`;
  }).join("") : "";
  // Keep the active control, selection and any unsaved text during a language switch.
  const editor = els.myDfaNodeEditor;
  if (relabel && editor.querySelector("header strong")) {
    editor.querySelector("header strong").textContent = node.label || node.id;
    const picker = editor.querySelector("#myDfaSectionSource");
    if (picker) picker.innerHTML = sourceOptions;
    for (const field of editor.querySelectorAll("[data-my-dfa-node-field]")) {
      const key = field.dataset.myDfaNodeField;
      let next = node[key] || "";
      if (key === "materials") {
        // Preserve blank lines and spaces in a partially written requirements list.
        let i = 0;
        next = field.value.split("\n").map(line => line.trim()
          ? line.replace(line.trim(), () => node.materials?.[i++] ?? line.trim()) : line).join("\n");
      }
      if (field.value !== next) field.value = next;
    }
    return;
  }
  const root = node.type === "root" || Number(node.level || 0) === 0;
  els.myDfaNodeEditor.innerHTML = `
    <header><div><span>${escapeHtml(node.id)}</span><strong>${escapeHtml(node.label || node.id)}</strong></div><small>${root ? "入口节点" : "段落节点"}</small></header>
    <label><span>节点名称</span><input data-my-dfa-node-field="label" type="text" maxlength="60" value="${escapeHtml(node.label || "")}" /></label>
    ${link ? `<label class="my-dfa-section-source"><span>${ui("连接起点","Connect from")}</span><select id="myDfaSectionSource" data-i18n-skip>${sourceOptions}</select></label>` : ""}
    <label><span>写作规则</span><textarea data-my-dfa-node-field="guideline" rows="5" placeholder="描述该段落应该如何生成">${escapeHtml(node.guideline || "")}</textarea></label>
    <label><span>材料要求 <small>每行一项</small></span><textarea data-my-dfa-node-field="materials" rows="6" placeholder="价格走势 (market.price)">${escapeHtml((node.materials || []).join("\n"))}</textarea></label>
    <button data-my-dfa-node-action="delete" type="button" ${root ? "disabled" : ""}>删除该段落节点</button>
  `;
}

function renderMyDfaEdges(draft = myDfaText.view(state.myDfaDraft)) {
  if (!draft) return;
  const labelById = Object.fromEntries(draft.nodes.map((node) => [node.id, node.label || node.id]));
  els.myDfaEdgeCount.textContent = ui(`${draft.edges.length} 条`, `${draft.edges.length} ${draft.edges.length === 1 ? "transition" : "transitions"}`);
  els.myDfaEdgeList.innerHTML = draft.edges.length ? draft.edges.map((edge,index) => `
    <article>
      <div><strong>${escapeHtml(edge.source)} → ${escapeHtml(edge.target)}</strong><span>${escapeHtml(labelById[edge.source] || edge.source)} → ${escapeHtml(labelById[edge.target] || edge.target)}</span></div>
      <p>${escapeHtml(edge.condition_label || ui("稳定转移","Stable transition"))}</p>
      <label class="dfa-priority">${ui("优先级","Priority")} <input type="number" min="1" max="9999" step="1" data-edge-priority="${index}" value="${Number(edge.priority)||index+1}"></label>
      <button type="button" data-my-dfa-edge-remove="${escapeHtml(edge.id)}" title="${ui("删除这条转移","Remove transition")}" aria-label="${ui("删除转移","Remove transition")} ${escapeHtml(edge.source)} → ${escapeHtml(edge.target)}">×</button>
    </article>
  `).join("") : '<div class="my-dfa-edge-empty">暂无状态转移</div>';
  const options = draft.nodes.map((node) => `<option value="${escapeHtml(node.id)}">${escapeHtml(node.id)} · ${escapeHtml(node.label || node.id)}</option>`).join("");
  const previousTarget = els.myDfaEdgeTarget.value;
  els.myDfaEdgeSource.innerHTML = options;
  els.myDfaEdgeTarget.innerHTML = options;
  els.myDfaEdgeTarget.value = previousTarget;
  syncMyDfaSource();
}

function renderMyDfaStudio(relabel = false) {
  renderMyDfaLibrary();
  const draft = myDfaText.view(state.myDfaDraft);
  els.myDfaSvg.setAttribute("aria-label", ui("用户 DFA","My DFA graph"));
  els.myDfaEmpty.hidden = Boolean(draft);
  els.myDfaEditor.hidden = !draft;
  if (!draft) {
    els.myDfaSummary.textContent = "从系统垂类导入副本，自主调整段落状态与转移结构。";
    return;
  }
  if (!draft.nodes.some(node => node.id===state.myDfaSelectedNodeId)) state.myDfaSelectedNodeId=draft.nodes[0]?.id;
  const name = myDfaText.name(draft);
  if (els.myDfaName.value !== name) els.myDfaName.value = name;
  els.saveMyDfa.textContent = state.myDfaDirty ? ui("保存结构 · 未保存","Save structure · Unsaved") : ui("保存结构","Save Structure");
  const counts = ui(`用户副本 · ${draft.nodes.length} 个状态 · ${draft.edges.length} 条转移`,
    `User Copy · ${draft.nodes.length} states · ${draft.edges.length} transitions`);
  els.myDfaSummary.textContent = [DFA_DOMAIN_LABELS[draft.baseDomain] || draft.baseDomain, counts,
    state.myDfaDirty && ui("有未保存修改","Unsaved changes")].filter(Boolean).join(" · ");
  renderMyDfaMetrics(draft);
  drawMyDfa(draft);
  renderMyDfaNodeEditor(draft, relabel);
  renderMyDfaEdges(draft);
}

function renderMyDfaMetrics(draft) {
  const count = draft.nodes.filter(node => node.type !== "root").length;
  const materials = draft.nodes.reduce((sum, node) => sum + (node.materials || []).length, 0);
  els.myDfaMetrics.innerHTML = [
    [ui("基础垂类","Base domain"), DFA_DOMAIN_LABELS[draft.baseDomain] || draft.baseDomain],
    [ui("段落状态","Sections"), ui(`${count} 个`, String(count))],
    [ui("状态转移","Transitions"), ui(`${draft.edges.length} 条`, String(draft.edges.length))],
    [ui("材料规则","Material rules"), ui(`${materials} 项`, String(materials))]
  ].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("");
}

async function importMyDfaDomain() {
  if (state.myDfaDirty && !window.confirm(ui("导入会放弃当前未保存的修改，是否继续？","Importing will discard unsaved changes. Continue?"))) return;
  const domain = els.myDfaDomain.value;
  els.importMyDfa.disabled = true;
  els.importMyDfa.textContent = ui("正在导入…","Importing…");
  const title = DFA_DOMAIN_LABELS[domain] || domain;
  els.myDfaSummary.textContent = ui(`正在读取${title}系统模板。`, `Loading the ${title} template…`);
  try {
    const preview = await apiPost("/pipeline/preview", {
      query: "用户 DFA 工作区垂类模板导入",
      domain,
      language: "zh", // Preserve source rules and examples. The editor applies a separate display language.
      data_source: "none",
      use_ai: false,
      source_learning: false,
      force_relearn: false,
      remote_embedding: false
    });
    const template = preview.analysis?.template || {};
    const dfa = userDfaFromTemplate(template, domain);
    if (IS_ENGLISH) await myDfaText.load(domain, template)?.catch(() => { /* selectMyDfa will retry from the system cache. */ });
    state.myDfas.unshift(dfa);
    persistMyDfas();
    selectMyDfa(dfa.id);
  } catch (error) {
    els.myDfaSummary.textContent = ui("导入失败：","Import failed: ") + error.message;
  } finally {
    els.importMyDfa.disabled = false;
    els.importMyDfa.textContent = "导入为我的 DFA";
  }
}

function saveMyDfaDraft() {
  const draft = state.myDfaDraft;
  if (!draft) return;
  draft.name = draft.name?.trim() || defaultMyDfaName(draft.baseDomain);
  draft.updatedAt = new Date().toISOString();
  const index = state.myDfas.findIndex((dfa) => dfa.id === draft.id);
  if (index >= 0) state.myDfas[index] = cloneJson(draft);
  else state.myDfas.unshift(cloneJson(draft));
  state.myDfaDirty = false;
  persistMyDfas();
  renderMyDfaStudio();
}

function addMyDfaNode() {
  const draft = state.myDfaDraft;
  if (!draft) return;
  const node = appendMyDfaSection(draft, state.myDfaSelectedNodeId);
  if (!node) return;
  state.myDfaSelectedNodeId = node.id;
  markMyDfaDirty();
  renderMyDfaStudio();
  showMyDfaPanel("node",true);
}

function deleteMyDfaNode(nodeId) {
  const draft = state.myDfaDraft;
  const node = draft?.nodes?.find((item) => item.id === nodeId);
  if (!draft || !node || node.type === "root" || Number(node.level || 0) === 0) return;
  draft.nodes = draft.nodes.filter((item) => item.id !== nodeId);
  draft.edges = draft.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId);
  draft.nodes.forEach(item => {
    item.children = (item.children || []).filter(child => child !== nodeId);
    if (item.parent === nodeId) item.parent = null;
  });
  state.myDfaSelectedNodeId = draft.nodes.find(item => item.id === node.parent)?.id
    || draft.nodes.find(item => item.type !== "root")?.id || draft.nodes[0]?.id || null;
  markMyDfaDirty();
  renderMyDfaStudio();
}

function addMyDfaEdge() {
  const draft = state.myDfaDraft;
  if (!draft) return;
  const source = els.myDfaEdgeSource.value;
  const target = els.myDfaEdgeTarget.value;
  if (!source || !target || source === target) {
    els.myDfaSummary.textContent = ui("转移起点和终点必须是两个不同节点。","Choose different source and target nodes.");
    return;
  }
  const condition = els.myDfaEdgeCondition.value.trim() || "稳定直接转移";
  draft.edges.push({
    id: `U${Date.now()}`,
    priority:draft.edges.length+1,
    source,
    target,
    condition_label: condition,
    predicate: condition === "稳定直接转移" ? "TRUE" : "user.condition",
    support_documents: 0,
    origin: "user"
  });
  els.myDfaEdgeCondition.value = "";
  markMyDfaDirty();
  renderMyDfaStudio();
}

function removeMyDfaEdge(edgeId) {
  if (!state.myDfaDraft) return;
  const draft = state.myDfaDraft;
  const edge = draft.edges.find(item => item.id === edgeId);
  if (!edge) return;
  draft.edges = draft.edges.filter(item => item.id !== edgeId);
  if (!draft.edges.some(item => item.source === edge.source && item.target === edge.target)) {
    const source = draft.nodes.find(item => item.id === edge.source);
    const target = draft.nodes.find(item => item.id === edge.target);
    if (source) source.children = (source.children || []).filter(id => id !== edge.target);
    if (target?.parent === edge.source) target.parent = null;
  }
  markMyDfaDirty();
  renderMyDfaStudio();
}

function deleteActiveMyDfa() {
  const draft = state.myDfaDraft;
  if (!draft || !window.confirm(ui(`确定删除“${draft.name}”吗？系统原始模板不会受影响。`, `Delete “${myDfaText.name(draft)}”? The system template will be kept.`))) return;
  state.myDfas = state.myDfas.filter((dfa) => dfa.id !== draft.id);
  persistMyDfas();
  state.activeMyDfaId = null;
  state.myDfaDraft = null;
  state.myDfaSelectedNodeId = null;
  state.myDfaDirty = false;
  if (state.myDfas.length) selectMyDfa(state.myDfas[0].id);
  else renderMyDfaStudio();
}

function openMyDfaStudio() {
  if (!els.myDfaModal.open) els.myDfaModal.showModal();
  if (!state.myDfaDraft && state.myDfas.length) selectMyDfa(state.myDfas[0].id);
  else {
    renderMyDfaStudio();
    loadMyDfaLabels();
  }
}

function closeMyDfaStudio() {
  if (state.myDfaDirty && !window.confirm(ui("当前 DFA 有未保存修改，确定放弃并关闭吗？","Discard unsaved changes and close My DFA?"))) return;
  if (state.activeMyDfaId) {
    const saved = state.myDfas.find((dfa) => dfa.id === state.activeMyDfaId);
    state.myDfaDraft = saved ? cloneJson(saved) : null;
  }
  state.myDfaDirty = false;
  els.myDfaModal.close();
}

function renderRuntimeDetail() {
  const analysis = state.analysis;
  if (!analysis) return;
  const runtime = analysis.runtime || {};
  els.dfaRuntime.textContent = runtime.library?.name || (runtime.dfa_source === "user" ? ui("我的 DFA", "My DFA") : (runtime.rebuilt ? ui("本次重建", "Rebuilt for this run") : ui("复用缓存", "Cache reused")));
  els.evidenceRuntime.textContent = evidenceSourceLabel(analysis);
  els.evidenceRuntime.title = els.evidenceRuntime.textContent;
  els.modelRuntime.textContent = modelDisplayName(state.response?.model || state.health?.model) || "Fallback";
}

function reportText() {
  const sections = state.analysis?.report_sections || [];
  return sections.map((section) => `${section.order}. ${section.label}\n${section.content}`).join("\n\n");
}

function finishRun() {
  stopReportGenerationClock();
  if (!state.analysis) return;
  if (state.busy && !state.reportReady) return;
  setBusy(false);
  renderCompletedRun();
  updateComposerMode();
  const blocked = state.analysis.report_status === "blocked";
  const partial = state.analysis.report_status === "partial";
  if (blocked) {
    els.runTitle.textContent = "报告未生成";
    els.runSubtitle.textContent = evidenceProblem(state.analysis);
    els.runBadge.textContent = blockedLabel(state.analysis);
    els.runBadge.className = "run-badge error";
    els.apiStatus.textContent = blockedLabel(state.analysis)+" · "+ui("查看处理建议","Review guidance");
    els.apiStatus.classList.add("error");
  } else {
    const demoEvidence = (state.analysis.runtime?.evidence || state.analysis.runtime?.ifind)?.mode === "demo-snapshot";
    els.runBadge.textContent = evidenceBindingStatusLabel(state.analysis);
    els.runBadge.className = `run-badge ${partial ? "running" : "complete"}`;
    const generation = state.analysis.generation_summary;
    els.apiStatus.textContent = generation?.interrupted ? ui("生成连接中断 · 仅显示预览","Stream interrupted · preview only")
      : generation?.failed || generation?.skip_reason==="missing_key" ? evidenceBindingStatusLabel(state.analysis)
      : generation?.attempted && generation.local_sections ? ui(`模型正文 ${generation.model_sections} 节 · 本地摘要 ${generation.local_sections} 节`,`Model text ${generation.model_sections} · Local summaries ${generation.local_sections}`)
      : state.analysis?.query_context && !state.response?.ai_used
      ? ui("本地证据摘要","Local evidence summary") + (partial ? ui(" · 部分证据缺失"," · Evidence gaps") : "")
      : partial
      ? "报告已生成 · 有证据待补充"
      : state.response?.ai_used
      ? `${ui("生成完成","Generation complete")} · ${modelDisplayName(state.response.model)}`
      : state.analysis?.query_context ? ui("生成完成 · 依据检索结果整理","Complete · Based on retrieved evidence") : demoEvidence ? "生成完成 · 离线演示证据" : "生成完成 · 本地回退";
    els.apiStatus.classList.remove("error");
  }
  updateHistoryRun({
    status: blocked ? "blocked" : partial ? "partial" : "complete",
    domain: state.analysis.domain,
    sectionCount: state.analysis.report_sections?.length || 0,
    sections: state.analysis.report_sections || [],
    runId: state.response?.run_id || null,
    analysisSnapshot: compactAnalysisForHistory(state.analysis)
  });
}

async function generateReport(savedQuery = "") {
  if (state.busy || !writingLibrary.ready()) return;
  const query = savedQuery || composeQuery();
  if (!query) {
    els.query.focus();
    els.apiStatus.textContent = "请先输入报告需求";
    return;
  }

  beginRun(query);
  const token = state.playToken;
  const payload = requestPayload(query);
  try {
    const stream = !IS_GITHUB_PAGES && window.ReadableStream ? globalEvidence.start(payload,token) : null;
    const preview = await (stream ? stream.preview : apiPost("/pipeline/preview", { ...payload, use_ai: false, use_ifind: false }));
    if (token !== state.playToken) return;
    stopPendingClock();
    state.analysis = preview.analysis;
    state.response = { ...preview, ai_used: false };
    renderRuntimeDetail();
    resultViews.sync(false);

    const reportPromise = stream ? stream.result : apiPost("/reports/generate", payload).then(
      (data) => ({ data, error: null }),
      (error) => ({ data: null, error })
    );
    if (payload.use_ai && !IS_GITHUB_PAGES && preview.analysis.report_status!=="blocked") startReportGenerationClock();

    const reportResult = await reportPromise;
    stopReportGenerationClock();
    if (token !== state.playToken) return;
    const data = reportResult.data || {
      ...preview,
      analysis: {...preview.analysis, report_status:preview.analysis.report_status==="blocked"?"blocked":"partial", generation_summary:{interrupted:true}},
      report_sections: preview.analysis.report_sections,
      ai_used: false,
      ai_error: reportResult.error?.message || "报告模型暂不可用"
    };
    state.analysis = data.analysis;
    state.response = data;
    state.reportReady = true;
    finishRun();
  } catch (error) {
    stopPendingClock();
    stopReportGenerationClock();
    setBusy(false);
    state.reportReady = false;
    updateComposerMode();
    stageTiming.fail();
    els.runTitle.textContent = "生成失败";
    els.runSubtitle.textContent = error.message;
    els.runBadge.textContent = "失败";
    els.runBadge.className = "run-badge error";
    els.reportPreview.className = "report-preview";
    els.reportPreview.innerHTML = `<div class="report-empty">${escapeHtml(error.message)}</div>`;
    resultViews.failed(error.message);
    els.apiStatus.textContent = "运行失败";
    els.apiStatus.classList.add("error");
    updateHistoryRun({ status: "failed", error: error.message });
  }
}

function resetWorkspace() {
  if (state.busy) return;
  stageTiming.show(null);
  stopPendingClock();
  stopReportGenerationClock();
  state.playToken += 1;
  state.activeQuery = "";
  state.activeHistoryId = null;
  state.analysis = null;
  state.response = null;
  state.reportReady = false;
  state.revisions = [];
  state.expandedReportDfaKey = null;
  evidenceSources.updateSummary();
  subDfaView.reset();
  els.currentTurn.classList.add("turn-hidden");
  els.emptyState.classList.remove("hidden");
  els.pastMessages.innerHTML = "";
  els.query.value = "";
  els.scope.value = "";
  els.timeRange.value = "";
  els.stateConstraints.value = "";
  autoResizeComposer();
  renderRevisionThread();
  updateComposerMode();
  renderHistory();
  els.query.focus();
}

function autoResizeComposer() {
  els.query.style.height = "auto";
  els.query.style.height = `${Math.min(160, Math.max(52, els.query.scrollHeight))}px`;
}

function scrollToBottom(smooth = true) {
  window.requestAnimationFrame(() => {
    els.conversation.scrollTo({
      top: els.conversation.scrollHeight,
      behavior: smooth ? "smooth" : "auto"
    });
  });
}

function scrollRunToTop(smooth = true) {
  window.requestAnimationFrame(() => {
    const conversationBox = els.conversation.getBoundingClientRect();
    const turnBox = els.currentTurn.getBoundingClientRect();
    els.conversation.scrollTo({
      top: Math.max(0, els.conversation.scrollTop + turnBox.top - conversationBox.top - 12),
      behavior: smooth ? "smooth" : "auto"
    });
  });
}

function selectedEvidenceType() {
  const option = els.externalEvidenceKind.selectedOptions[0];
  return option?.dataset.mode
    ? { mode: option.dataset.mode, name: option.value.slice("custom:".length) }
    : { mode: option?.value || "reference", name: "" };
}

function updateEvidenceTypeFields() {
  const { mode, name } = selectedEvidenceType();
  const field = (suffix) => document.getElementById(`externalEvidence${suffix}`);
  const useEndpoint = Boolean(field("Url").value.trim());
  const isSeries = mode !== "reference";
  const isGold = mode === "gold_price";
  const keyByQuery = field("Auth").value === "query";
  field("DateLabel").textContent = isSeries ? ui("日期字段（必填）", "Date field (required)") : ui("日期字段（可选）", "Date field (optional)");
  field("Date").required = useEndpoint && isSeries;
  field("PriceRow").hidden = !isGold;
  field("Price").required = useEndpoint && isGold;
  field("Instrument").required = useEndpoint && isGold;
  field("KeyParamRow").hidden = !keyByQuery;
  field("KeyParam").required = useEndpoint && keyByQuery && Boolean(field("Key").value.trim());
  const builtIn = els.externalEvidenceKind.querySelector(`option[value="${mode}"]`).textContent.trim();
  field("TypeHint").textContent = (name ? ui(`按「${builtIn}」处理。`, `Processed as ${builtIn}. `) : "") + EVIDENCE_TYPE_HINTS[mode];
  evidenceSources.showExample(mode);
  updateEvidenceRetry();
}

function bindCustomEvidenceTypes() {
  const group = document.getElementById("externalEvidenceCustomTypes");
  group.label = ui("我的类型", "My types");
  const editor = document.getElementById("externalEvidenceTypeEditor");
  const toggle = document.getElementById("addExternalEvidenceType");
  const nameInput = document.getElementById("externalEvidenceTypeName");
  const modeSelect = document.getElementById("externalEvidenceTypeMode");
  const message = document.getElementById("externalEvidenceTypeMessage");
  const normalise = (name) => name.trim().normalize("NFKC").toLowerCase();
  let types;
  try {
    const stored = JSON.parse(safeStorageGet(EVIDENCE_TYPES_STORAGE_KEY));
    types = Array.isArray(stored) ? stored.filter((type) => typeof type?.name === "string" && type.name.trim()
      && type.name.length <= 40 && Object.hasOwn(EVIDENCE_TYPE_HINTS, type.mode)).slice(0, 50) : [];
  } catch (_error) {
    types = [];
  }

  function addOption({ name, mode }) {
    const option = new Option(name, `custom:${name}`);
    option.dataset.mode = mode;
    group.append(option);
    group.hidden = false;
  }
  types.forEach(addOption);

  function setEditor(open) {
    editor.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      nameInput.value = "";
      modeSelect.value = selectedEvidenceType().mode;
      message.classList.remove("error");
      message.textContent = ui("此浏览器只记住类型名称和处理方式。", "Only the type name and handling mode are saved in this browser.");
      nameInput.focus();
    }
  }

  function saveType() {
    const name = nameInput.value.trim();
    let error = "";
    if (!name || /[\u0000-\u001f\u007f]/.test(name)) error = ui("请输入类型名称。", "Enter a type name.");
    else if ([...els.externalEvidenceKind.options].some((option) => normalise(option.textContent) === normalise(name))) {
      error = ui("已有同名类型，请直接选用或换一个名称。", "That name already exists. Select it or choose another name.");
    } else if (types.length >= 50) error = ui("最多可自定义 50 种类型。", "You can add up to 50 types.");
    if (error) {
      message.classList.add("error");
      message.textContent = error;
      nameInput.focus();
      return;
    }
    const type = { name, mode: modeSelect.value };
    types.push(type);
    const saved = safeStorageSet(EVIDENCE_TYPES_STORAGE_KEY, JSON.stringify(types));
    addOption(type);
    els.externalEvidenceKind.value = `custom:${name}`;
    setEditor(false);
    updateEvidenceTypeFields();
    if (!saved) document.getElementById("externalEvidenceTypeHint").textContent += ui(" 当前浏览器无法保存，本次仍可使用。", " Browser storage is unavailable. This type is usable on this page.");
    els.externalEvidenceKind.focus();
  }

  toggle.addEventListener("click", () => setEditor(editor.hidden));
  document.getElementById("cancelExternalEvidenceType").addEventListener("click", () => {
    setEditor(false);
    toggle.focus();
  });
  document.getElementById("saveExternalEvidenceType").addEventListener("click", saveType);
  nameInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    saveType();
  });
}

function bindEvents() {
  bindCustomEvidenceTypes();
  evidenceSources.bind();
  document.getElementById("externalEvidenceUrl").addEventListener("input", updateEvidenceTypeFields);
  document.getElementById("externalEvidenceKey").addEventListener("input", updateEvidenceTypeFields);
  els.externalEvidenceKind.addEventListener("change", updateEvidenceTypeFields);
  document.getElementById("externalEvidenceAuth").addEventListener("change", updateEvidenceTypeFields);
  const credentials = document.getElementById("externalEvidenceCredentials");
  credentials.addEventListener("invalid", () => { credentials.open = true; }, true);
  els.rerunWithEvidence.addEventListener("click", () => {
    if (state.busy || !state.activeQuery) return;
    servicePages.close();
    generateReport(state.activeQuery);
  });
  els.evidenceGapNotice.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-evidence]")) evidenceSources.open();
  });
  els.theta.addEventListener("input", () => {
    els.thetaValue.textContent = Number(els.theta.value).toFixed(2);
    updateThresholdPresetUi();
  });
  els.tau.addEventListener("input", () => {
    els.tauValue.textContent = Number(els.tau.value).toFixed(2);
    updateThresholdPresetUi();
  });
  els.fallbackTopK.addEventListener("input", updateThresholdPresetUi);
  els.composerTheta.addEventListener("input", applyComposerThresholdControls);
  els.composerTau.addEventListener("input", applyComposerThresholdControls);
  els.composerFallbackTopK.addEventListener("input", applyComposerThresholdControls);
  document.querySelectorAll("[data-threshold-preset]").forEach((button) => {
    button.addEventListener("click", () => applyThresholdPreset(button.dataset.thresholdPreset));
  });
  document.querySelectorAll("[data-report-length]").forEach((button) => {
    button.addEventListener("click", () => applyReportLengthPreset(button.dataset.reportLength));
  });
  els.composerDfaSelect.addEventListener("change", () => writingLibrary.choose(els.composerDfaSelect.value));
  els.domain.addEventListener("change", () => writingLibrary.choose(els.domain.value in DFA_DOMAIN_LABELS
    ? "system:"+els.domain.value : els.domain.value || "system"));
  els.myDfaEdgeList.addEventListener("change",event=>{
    const input=event.target.closest("[data-edge-priority]");
    const edge=input && state.myDfaDraft?.edges[Number(input.dataset.edgePriority)];
    if(!edge) return;
    edge.priority=Math.min(9999,Math.max(1,Math.trunc(Number(input.value)||1)));
    input.value=String(edge.priority);
    markMyDfaDirty();
  });
  els.manageComposerDfa.addEventListener("click", () => {
    document.getElementById("writingLibrary").close();
    openMyDfaStudio();
  });
  els.uploadComposerDfa.addEventListener("click", () => {
    document.getElementById("writingLibrary").close();
    openUploadDfaBuilder();
  });
  els.sourceLearning.addEventListener("change", () => {
    if (!els.sourceLearning.checked) els.forceRelearn.checked = false;
  });
  els.forceRelearn.addEventListener("change", () => {
    if (els.forceRelearn.checked) els.sourceLearning.checked = true;
  });
  els.query.addEventListener("input", autoResizeComposer);
  els.query.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitComposer();
    }
  });
  els.composerRun.addEventListener("click", submitComposer);
  [els.reportPreview, els.revisionThread].forEach((container) => {
    container.addEventListener("click", (event) => {
      if (event.target.closest("button,a")) return;
      const target = event.target.closest?.(".report-section-main")?.closest("article")?.querySelector("[data-report-dfa-key]");
      if (target) toggleReportInternalDfa(target);
    });
    container.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target.closest?.("[data-report-dfa-key]");
      if (!target) return;
      event.preventDefault();
      toggleReportInternalDfa(target);
    });
  });
  els.timeRangePreset.addEventListener("change", () => {
    if (!els.timeRangePreset.value) return;
    els.timeRange.value = resolveTimePreset(els.timeRangePreset.value);
    els.timeRangePreset.value = "";
    els.timeRange.focus();
  });
  els.newChat.addEventListener("click", resetWorkspace);
  els.copyReport.addEventListener("click", async () => {
    const text = reportText();
    if (!text) return;
    await navigator.clipboard.writeText(text);
    showReportFeedback(ui("已复制","Copied"));
  });
  els.downloadReport.addEventListener("click", downloadReport);
  els.revisionThread.addEventListener("click", async (event) => {
    const button = event.target.closest?.("[data-revision-action]");
    if (!button) return;
    const revision = state.revisions.find((item) => item.id === button.dataset.revisionId);
    if (!revision || revision.status !== "complete" || !revision.sections?.length) return;
    if (button.dataset.revisionAction === "download") {
      downloadRevisionReport(revision);
      return;
    }
    if (button.dataset.revisionAction === "copy") {
      const text = revision.sections
        .map((section, index) => `${section.order || index + 1}. ${section.label || "报告章节"}\n${section.content || ""}`)
        .join("\n\n");
      await navigator.clipboard.writeText(text);
      const previousText = button.textContent;
      button.textContent = "✓";
      button.title = `V${Number(revision.version || 2)} 已复制`;
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = previousText;
        button.title = `复制 V${Number(revision.version || 2)} 报告`;
      }, 900);
    }
  });
  window.createGlobalDfaViewer({ buttons: [els.offlineDfa, document.getElementById("mobileGlobalDfaButton")],
    dialog: els.offlineDfaModal, get: apiGet, ui });
  els.uploadDfa.addEventListener("click", openUploadDfaBuilder);
  els.reportPreview.addEventListener("click", event => {
    if (event.target.closest("[data-switch-writer]")) openApiSettings();
  });
  els.apiSettings.addEventListener("click", () => openApiSettings());
  els.composerApiSettings.addEventListener("click", () => openApiSettings());
  els.apiSettingsForm.addEventListener("submit", submitApiSettings);
  els.closeUploadDfa.addEventListener("click", closeUploadDfaBuilder);
  els.uploadDfaTheta.addEventListener("input", () => {
    els.uploadDfaThetaValue.textContent = Number(els.uploadDfaTheta.value).toFixed(2);
  });
  els.uploadDfaFileInput.addEventListener("change", () => {
    addUploadFiles(els.uploadDfaFileInput.files);
    els.uploadDfaFileInput.value = "";
  });
  ["dragenter", "dragover"].forEach((type) => els.uploadDfaDropzone.addEventListener(type, (event) => {
    event.preventDefault();
    els.uploadDfaDropzone.classList.add("is-dragover");
  }));
  ["dragleave", "drop"].forEach((type) => els.uploadDfaDropzone.addEventListener(type, (event) => {
    event.preventDefault();
    els.uploadDfaDropzone.classList.remove("is-dragover");
  }));
  els.uploadDfaDropzone.addEventListener("drop", (event) => addUploadFiles(event.dataTransfer?.files));
  els.uploadDfaDropzone.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    els.uploadDfaFileInput.click();
  });
  els.uploadDfaFileList.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-upload-file-remove]");
    if (!button || state.uploadBuildJobId) return;
    state.uploadFiles.splice(Number(button.dataset.uploadFileRemove), 1);
    renderUploadFileList();
  });
  document.getElementById("uploadDfaKind").addEventListener("change",event=>{
    const [label,example]={
      domain:[ui("领域名称（可选）","Field (optional)"),ui("半导体行业研究","Semiconductors")],
      author:[ui("作者姓名","Author"),ui("鲍威尔","Jerome Powell")],
      institution:[ui("机构名称","Institution"),ui("欧洲央行","European Central Bank")]
    }[event.target.value];
    document.getElementById("uploadDfaOwnerLabel").textContent=label;
    const input=document.getElementById("uploadDfaOwner");
    input.value="";
    input.placeholder=example;
  });
  els.startUploadDfaBuild.addEventListener("click", startUploadDfaBuild);
  els.refreshUploadDfaLibrary.addEventListener("click", loadUploadedDfaLibrary);
  els.uploadDfaLibraryDomain.addEventListener("change", renderUploadedDfaLibrary);
  els.uploadDfaLibrarySearch.addEventListener("input", renderUploadedDfaLibrary);
  els.uploadDfaLibrary.addEventListener("click", async (event) => {
    const button = event.target.closest?.("[data-upload-dfa-action]");
    if (!button) return;
    const id = button.dataset.uploadDfaId;
    if (button.dataset.uploadDfaAction === "preview") previewUploadedDfa(id);
    if (button.dataset.uploadDfaAction === "use") useUploadedDfa(id);
    if (button.dataset.uploadDfaAction === "edit") copyUploadedDfaToEditor(id);
    if (button.dataset.uploadDfaAction === "archive") {
      try { await archiveUploadedDfa(id); }
      catch (error) { els.uploadDfaSummary.textContent = `归档失败：${error.message}`; }
    }
  });
  els.closeUploadDfaPreview.addEventListener("click", () => {
    state.uploadPreviewDfaId = null;
    els.uploadDfaPreview.hidden = true;
  });
  for (const button of document.querySelectorAll(".dfa-inspector-nav button")) {
    button.addEventListener("click", () => showMyDfaPanel(button.dataset.view));
  }
  els.myDfaModal.addEventListener("cancel", event => {
    event.preventDefault();
    closeMyDfaStudio();
  });
  document.querySelector('.dfa-inspector-nav [data-view="node"]').textContent=ui("段落设置","Section settings");
  els.myDfa.addEventListener("click", openMyDfaStudio);
  els.closeMyDfa.addEventListener("click", closeMyDfaStudio);
  els.importMyDfa.addEventListener("click", importMyDfaDomain);
  els.myDfaList.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-my-dfa-id]");
    if (!button || button.dataset.myDfaId === state.activeMyDfaId) return;
    if (state.myDfaDirty && !window.confirm(ui("切换会放弃当前未保存修改，是否继续？","Discard unsaved changes and switch DFAs?"))) return;
    selectMyDfa(button.dataset.myDfaId);
  });
  els.myDfaName.addEventListener("input", () => {
    if (!state.myDfaDraft) return;
    state.myDfaDraft.name = els.myDfaName.value;
    markMyDfaDirty();
  });
  els.addMyDfaNode.addEventListener("click", addMyDfaNode);
  els.myDfaEdgeSource.addEventListener("change", () => selectMyDfaSource(els.myDfaEdgeSource.value));
  els.myDfaNodeEditor.addEventListener("change", event => {
    if (event.target.id !== "myDfaSectionSource") return;
    const draft = state.myDfaDraft;
    const node = draft.nodes.find(item => item.id === state.myDfaSelectedNodeId);
    const source = sectionSources(draft, node.id).find(item => item.id === event.target.value);
    if (!source || !sectionLinkFor(draft, node.id)) return;
    connectSection(draft, node, source);
    markMyDfaDirty();
    renderMyDfaStudio();
  });
  els.saveMyDfa.addEventListener("click", saveMyDfaDraft);
  els.deleteMyDfa.addEventListener("click", deleteActiveMyDfa);
  els.myDfaNodeEditor.addEventListener("input", (event) => {
    const field = event.target.dataset?.myDfaNodeField;
    const node = state.myDfaDraft?.nodes?.find((item) => item.id === state.myDfaSelectedNodeId);
    if (!field || !node) return;
    if (field === "materials") {
      // Editing one requirement must not replace the other source lines with their translations.
      const shown = myDfaText.view(state.myDfaDraft).nodes.find(item => item.id === node.id);
      const original = new Map(shown.materials.map((text,i) => [text,node.materials[i]]));
      node.materials = event.target.value.split(/\r?\n/).map(item => item.trim()).filter(Boolean)
        .map(item => original.get(item) || item);
    } else node[field] = event.target.value;
    markMyDfaDirty();
    if (field === "label") {
      els.myDfaNodeEditor.querySelector("header strong").textContent=node.label || node.id;
      renderMyDfaEdges();
    }
    if (field !== "guideline") drawMyDfa();
  });
  els.myDfaNodeEditor.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-my-dfa-node-action='delete']");
    if (button) deleteMyDfaNode(state.myDfaSelectedNodeId);
  });
  els.myDfaEdgeList.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-my-dfa-edge-remove]");
    if (button) removeMyDfaEdge(button.dataset.myDfaEdgeRemove);
  });
  els.addMyDfaEdge.addEventListener("click", addMyDfaEdge);
  const englishExamples = [
    {
      prompt: "Generate a weekly analysis of gold and related precious metals for investment-research readers. Explain the market changes during the specified period and their implications for positioning and downside exposure. Let the system determine the report structure from the learned writing logic and available evidence.",
      scope: "Spot gold, COMEX gold, and the Chinese market, with silver and related non-ferrous metals"
    },
    {
      prompt: "Generate a base-metals industry tracking report for investment-research readers. Identify the main changes in the value chain and market environment during the specified period, and explain their implications for allocation decisions and downside exposure. Let the system determine the report structure from the learned writing logic and available evidence.",
      scope: "Copper and aluminum value chains, with precious, minor, and energy-transition metals"
    },
    {
      prompt: "Generate a macro research report for investment-research readers. Identify the main changes in the macro environment during the specified period and explain their implications for growth expectations, commodity allocation, and downside exposure. Let the system determine the report structure from the learned writing logic and available evidence.",
      scope: "Global macro variables and the Chinese economy, focusing on their impact on commodities"
    }
  ];
  document.querySelectorAll("[data-prompt]").forEach((button, index) => {
    button.addEventListener("click", () => {
      const localizedExample = state.language === "en" ? englishExamples[index] : null;
      els.query.value = localizedExample?.prompt || button.dataset.prompt || "";
      els.scope.value = localizedExample?.scope || button.dataset.scope || "";
      els.stateConstraints.value = button.dataset.stateConstraints || "";
      els.timeRange.value = button.dataset.timePreset
        ? resolveTimePreset(button.dataset.timePreset)
        : button.dataset.time || "";
      if (button.dataset.domain) writingLibrary.choose("system:"+button.dataset.domain);
      if (button.dataset.fallbackTopK) els.fallbackTopK.value = button.dataset.fallbackTopK;
      updateThresholdPresetUi();
      autoResizeComposer();
      els.query.focus();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (els.thresholdPresetControl.open) els.thresholdPresetControl.open = false;
    if (els.reportLengthControl.open) els.reportLengthControl.open = false;
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-language-toggle]")) return;
    if (els.thresholdPresetControl.open && !els.thresholdPresetControl.contains(event.target)) {
      els.thresholdPresetControl.open = false;
    }
    if (els.reportLengthControl.open && !els.reportLengthControl.contains(event.target)) {
      els.reportLengthControl.open = false;
    }
  });
  resultViews.bind();
}

const writingLibrary = createWritingLibrary();
initializeTimeRangeChoices();
updateThresholdPresetUi();
applyReportLengthPreset("standard");
renderComposerDfaOptions();
if (IS_GITHUB_PAGES) {
  document.querySelector(".workspace")?.classList.add("pages-demo-mode");
  const snapshots = document.createElement("div");
  snapshots.className = "hub-examples";
  snapshots.innerHTML = `<strong>${ui("全球市场快照","Market snapshots")}</strong>`;
  hubExamples.forEach(([zh,en,zhQuery,enQuery])=>{
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = ui(zh,en);
    button.onclick = ()=>{
      resetWorkspace();
      els.query.value = ui(zhQuery,enQuery);
      autoResizeComposer();
      els.query.focus();
    };
    snapshots.appendChild(button);
  });
  els.emptyState.querySelector(".example-grid").before(snapshots);
  if (els.pagesDemoBanner) els.pagesDemoBanner.hidden = false;
}
bindEvents();
writingLibrary.bind();
loadUploadedDfaLibrary();
renderHistory();
autoResizeComposer();
renderPending();
renderRevisionThread();
updateComposerMode();
servicePages.bind();
window.AutoLogicI18n.updateButtons();
window.addEventListener("autologic:language", ({detail:language}) => {
  IS_ENGLISH = language === "en";
  state.language = language;
  initializeTimeRangeChoices();
  updateThresholdPresetUi();
  applyReportLengthPreset(document.querySelector("[data-report-length].active")?.dataset.reportLength, false);
  updateComposerMode();
  writingLibrary.localize();
  renderHistory();
  stageTiming.localize();
  if (els.myDfaModal.open) {
    renderMyDfaStudio(true);
    loadMyDfaLabels();
  }
  if (els.uploadDfaModal.open && state.uploadedDfasLoaded) renderUploadedDfaLibrary();
  evidenceSources.localize();
  apiEditor.localize();
  servicePages.localize();
  resultViews.localize();
  if (state.analysis) renderRuntimeDetail();
  autoResizeComposer();
});
// A local recording link loads a saved run without creating a new task or calling a model.
const replayId=new URLSearchParams(location.search).get("run");
if(!IS_GITHUB_PAGES && ["localhost","127.0.0.1","[::1]"].includes(location.hostname) && /^[1-9]\d{0,11}$/.test(replayId||"")) {
  document.getElementById("enterStudioButton")?.addEventListener("click",async()=>{
    const token=state.playToken;
    try {
      const run=await apiGet("/runs/"+replayId);
      if(state.busy || state.playToken!==token || state.analysis) return;
      const item=state.history.find(x=>String(x.runId)===replayId) || {query:run.query || run.analysis?.query || ""};
      state.activeHistoryId=item.id || null;
      restoreHistoryRun(item,run);
      requestAnimationFrame(()=>resultViews.show("evidence",true,true));
    } catch {
      els.apiStatus.textContent=ui("当前服务未找到该历史任务","This saved run is unavailable.");
    }
  },{once:true});
}
window.addEventListener("online", checkApi);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkApi();
});
checkApi();
