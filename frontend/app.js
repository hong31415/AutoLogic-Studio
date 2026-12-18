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
  get reference() { return ui("\u9002\u5408\u8bf4\u660e\u4e66、\u6307\u5357\u548c\u7814\u7a76\u767b\u8bb0。", "For labels, guidelines, and study registries."); },
  get observed() { return ui("\u9002\u5408\u5df2\u53d1\u751f\u7684\u89c2\u6d4b\u6216\u7edf\u8ba1\u6570\u636e。\u6309\u62a5\u544a\u65f6\u95f4\u8303\u56f4\u7b5b\u9009。", "For observations and statistics. Filters by the report date range."); },
  get forecast() { return ui("\u9002\u5408\u5929\u6c14\u9884\u62a5\u7b49\u9884\u6d4b\u6570\u636e。\u6309\u9884\u6d4b\u6709\u6548\u65e5\u671f\u7b5b\u9009。", "For forecasts. Filters by their valid dates."); },
  get gold_price() { return ui("\u7528\u4e8e\u8865\u5145\u6709\u65e5\u671f\u548c\u62a5\u4ef7\u5355\u4f4d\u7684\u9ec4\u91d1\u73b0\u8d27\u6216\u671f\u8d27\u4ef7\u683c。", "For dated gold spot or futures prices with a quoted unit."); }
});
const THRESHOLD_PRESETS = Object.freeze({
  core: { theta: 0.70, tau: 0.45, topK: 2, get summary() { return ui("\u6838\u5fc3 · \u53ea\u4fdd\u7559\u5173\u952e\u72b6\u6001", "Core · Key states only"); } },
  balanced: { theta: 0.50, tau: 0.20, topK: 3, get summary() { return ui("\u5747\u8861 · \u517c\u987e\u6838\u5fc3\u4e0e\u8986\u76d6", "Balanced · Core and coverage"); } },
  comprehensive: { theta: 0.30, tau: 0.10, topK: 8, get summary() { return ui("\u5168\u9762 · \u6269\u5927\u72b6\u6001\u8986\u76d6", "Comprehensive · Expanded coverage"); } }
});
const REPORT_LENGTH_PRESETS = Object.freeze({
  concise: {
    get label() { return ui("\u7cbe\u7b80", "Concise"); },
    get range() { return ui("800–1200 \u5b57", "500–800 words"); },
    get hint() { return ui("\u9002\u5408\u6458\u8981、\u5feb\u8bc4\u548c\u5feb\u901f\u9605\u8bfb。", "Best for briefs, quick takes, and fast reading."); }
  },
  standard: {
    get label() { return ui("\u6807\u51c6", "Standard"); },
    get range() { return ui("1800–2500 \u5b57", "1000–1600 words"); },
    get hint() { return ui("\u9002\u5408\u5b8c\u6574\u7814\u7a76\u62a5\u544a，\u517c\u987e\u5206\u6790\u6df1\u5ea6\u4e0e\u9605\u8bfb\u6548\u7387。", "Balances analytical depth with reading efficiency."); }
  },
  detailed: {
    get label() { return ui("\u8be6\u7ec6", "Detailed"); },
    get range() { return ui("3500–5000 \u5b57", "2200–3200 words"); },
    get hint() { return ui("\u9002\u5408\u9700\u8981\u5145\u5206\u5c55\u5f00\u8bc1\u636e、\u903b\u8f91\u548c\u98ce\u9669\u8ba8\u8bba\u7684\u6df1\u5ea6\u62a5\u544a。", "Best for deeper evidence, reasoning, and risk discussion."); }
  }
});
const GENERATION_PROVIDER_PRESETS = Object.freeze({
  deepseek: { label: "DeepSeek", model: "deepseek-flash", baseUrl: "https://api.deepseek.com" },
  gateway_claude: { label: "Claude / API" },
  gateway_gpt: { label: "GPT / API" },
  openai: { get label() { return ui("GPT / OpenAI \u76f4\u8fde", "GPT / OpenAI Direct"); }, model: "gpt-4.1-mini", baseUrl: "https://api.openai.com/v1" },
  kimi: { label: "Kimi / Moonshot", model: "moonshot-v1-32k", baseUrl: "https://api.moonshot.cn/v1" },
  doubao: { get label() { return ui("\u8c46\u5305 / \u706b\u5c71\u5f15\u64ce", "Doubao / Volcengine"); }, model: "doubao-seed-1-6-250615", baseUrl: "https://ark.cn-beijing.volces.com/api/v3" },
  custom: { get label() { return ui("\u81ea\u5b9a\u4e49\u517c\u5bb9\u63a5\u53e3", "Custom Compatible API"); }, model: "custom-model", baseUrl: "https://example.com/v1" }
});
const EMBEDDING_PROVIDER_PRESETS = Object.freeze({
  dashscope: { get label() { return ui("\u963f\u91cc\u4e91\u767e\u70bc / DashScope", "Alibaba Cloud / DashScope"); }, model: "text-embedding-v4", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  openai: { label: "OpenAI Embedding", model: "text-embedding-3-large", baseUrl: "https://api.openai.com/v1" },
  doubao: { get label() { return ui("\u8c46\u5305 Embedding", "Doubao Embedding"); }, model: "doubao-embedding-large-text-250515", baseUrl: "https://ark.cn-beijing.volces.com/api/v3" },
  zhipu: { get label() { return ui("\u667a\u8c31 Embedding", "Zhipu Embedding"); }, model: "embedding-3", baseUrl: "https://open.bigmodel.cn/api/paas/v4" },
  custom: { get label() { return ui("\u81ea\u5b9a\u4e49\u517c\u5bb9\u63a5\u53e3", "Custom Compatible API"); }, model: "embedding-model", baseUrl: "https://example.com/v1" }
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
  get entry() { return ui("\u5165\u53e3\u72b6\u6001", "Entry State"); },
  get material() { return ui("\u6750\u6599\u7ed1\u5b9a", "Material Binding"); },
  get evidence() { return ui("\u8bc1\u636e\u6c47\u5408", "Evidence Aggregation"); },
  get event() { return ui("\u8bc1\u636e\u4e8b\u4ef6", "Evidence Event"); },
  get condition() { return ui("\u6761\u4ef6\u51b3\u7b56", "Condition Decision"); },
  get generation() { return ui("\u6bb5\u843d\u751f\u6210", "Section Generation"); },
  get validation() { return ui("\u5f15\u7528\u5ba1\u67e5\u5143\u6570\u636e", "Citation Review Metadata"); },
  get output() { return ui("\u6bb5\u843d\u8f93\u51fa", "Section Output"); }
});
const DFA_SYSTEM_DOMAINS = {
  precious_metals: ["\u8d35\u91d1\u5c5e / \u6709\u8272", "Precious & Base Metals"],
  etf: ["ETF", "ETF"],
  macro: ["\u5b8f\u89c2", "Macro"],
  cotton: ["\u68c9\u82b1", "Cotton"],
  agriculture: ["\u519c\u4ea7\u54c1", "Agriculture"]
};
const DFA_DOMAIN_LABELS = Object.freeze({
  get precious_metals() { return ui(...DFA_SYSTEM_DOMAINS.precious_metals); },
  etf: "ETF",
  get macro() { return ui(...DFA_SYSTEM_DOMAINS.macro); },
  get cotton() { return ui(...DFA_SYSTEM_DOMAINS.cotton); },
  get agriculture() { return ui(...DFA_SYSTEM_DOMAINS.agriculture); },
  get general() { return ui("\u901a\u7528","General"); }, get medical() { return ui("\u533b\u7597","Health"); }, get legal() { return ui("\u6cd5\u5f8b","Law"); }, get weather() { return ui("\u6c14\u8c61","Weather"); }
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
      "complete-week": english ? "2025-06-02 to 2025-06-08" : "2025-06-02 \u81f3 2025-06-08",
      "earlier-week": "2025/11/24-2025/11/30",
      "chinese-week": english ? "Dec 1–7, 2025" : "2025\u5e7412\u67081\u65e5\u81f312\u67087\u65e5",
      "complete-data-month": english ? "January 2026" : "2026\u5e741\u6708",
      "complete-quarter": english ? "Q1 2026" : "2026\u5e74\u7b2c\u4e00\u5b63\u5ea6",
      cutoff: english ? "As of 2026-03-31" : "\u622a\u81f3 2026-03-31"
    },
    recommendations: [
      { preset: "complete-week", label: english ? "2025-06-02 to 2025-06-08" : "2025-06-02 \u81f3 2025-06-08", title: english ? "Historical week in hyphenated format" : "2025 \u5e74\u5386\u53f2\u5468\u533a\u95f4，\u6a2a\u7ebf\u65e5\u671f\u683c\u5f0f", recommended: true },
      { preset: "earlier-week", label: "2025/11/24-2025/11/30", title: english ? "Historical week in slash format" : "2025 \u5e74\u5386\u53f2\u5468\u533a\u95f4，\u659c\u6760\u65e5\u671f\u683c\u5f0f" },
      { preset: "chinese-week", label: english ? "Dec 1–7, 2025" : "2025\u5e7412\u67081\u65e5\u81f312\u67087\u65e5", title: english ? "Historical week in written-date format" : "2025 \u5e74\u5386\u53f2\u5468\u533a\u95f4，\u4e2d\u6587\u65e5\u671f\u683c\u5f0f" },
      { preset: "complete-data-month", label: english ? "January 2026" : "2026\u5e741\u6708", title: english ? "An earlier month in 2026" : "2026 \u5e74\u8f83\u65e9\u6708\u4efd" },
      { preset: "complete-quarter", label: english ? "Q1 2026" : "2026\u5e74\u7b2c\u4e00\u5b63\u5ea6", title: english ? "A complete quarter in 2026" : "2026 \u5e74\u5b8c\u6574\u5b63\u5ea6" },
      { preset: "cutoff", label: english ? "As of 2026-03-31" : "\u622a\u81f3 2026-03-31", title: english ? "Explicit historical cutoff date" : "\u660e\u786e\u5386\u53f2\u622a\u6b62\u65e5\u671f" }
    ]
  };
}

function initializeTimeRangeChoices() {
  const selected = els.timeRangePreset.value;
  const choices = buildTimeRangeChoices();
  els.timeRangePreset.innerHTML = `<option value="">${state.language === "en" ? "Select Example" : "\u9009\u62e9\u793a\u4f8b"}</option>`;
  choices.recommendations.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.preset;
    option.textContent = item.recommended ? `${state.language === "en" ? "Recommended" : "\u63a8\u8350"} · ${item.label}` : item.label;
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
    : `${ui("\u81ea\u5b9a\u4e49", "Custom")} · θ ${theta.toFixed(2)} / τ ${tau.toFixed(2)} / Top-${topK}`;
  els.thresholdPresetButtonLabel.textContent = matched ? matched[1].summary.split(" · ")[0] : ui("\u81ea\u5b9a\u4e49", "Custom");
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
  if (Number.isNaN(date.getTime())) return "\u521a\u521a";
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
    els.historyList.innerHTML = '<div class="history-empty">\u751f\u6210\u8fc7\u7684\u62a5\u544a\u4f1a\u4fdd\u7559\u5728\u8fd9\u91cc。</div>';
    return;
  }

  state.history.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `history-item ${item.id === state.activeHistoryId ? "active" : ""}`;
    const status = {
      complete: ui(`\u5df2\u7ed1\u5b9a\u8bc1\u636e · ${item.sectionCount || 0} \u6bb5`, `Evidence linked · ${item.sectionCount || 0} sections`),
      partial: ui("\u90e8\u5206\u7ed1\u5b9a", "Partially linked"),
      blocked: ui("\u8bc1\u636e\u53d7\u963b", "Missing evidence"),
      failed: ui("\u5931\u8d25", "Failed")
    }[item.status] || ui("\u8fd0\u884c\u4e2d","Running");
    button.innerHTML = `
      <span class="history-query">${escapeHtml(item.query)}</span>
      <span class="history-meta"><span data-i18n-skip>${escapeHtml(item.domain || ui("\u81ea\u52a8\u8bc6\u522b","Automatic"))}</span><span>${status} · ${formatTime(item.createdAt)}</span></span>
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
          <h2>${escapeHtml(item.domain || "AutoLogic \u62a5\u544a")}</h2>
        </div>
        <span>${sections.length} \u4e2a\u72b6\u6001\u7247\u6bb5</span>
      </header>
      <div class="history-report-query">${escapeHtml(item.query)}</div>
      ${message ? `<p class="history-report-notice">${escapeHtml(message)}</p>` : ""}
      <div class="history-report-sections">
        ${sections.length ? sections.map((section, index) => `
          <article class="report-section">
            <h4><span>S${String(index + 1).padStart(2, "0")}</span>${escapeHtml(section.order || index + 1)}. ${escapeHtml(section.label || "\u62a5\u544a\u7247\u6bb5")}</h4>
            <p>${escapeHtml(section.content || "")}</p>
            ${reviewNotes(section)}
          </article>
        `).join("") : '<div class="report-empty">\u8be5\u5386\u53f2\u4efb\u52a1\u6ca1\u6709\u4fdd\u5b58\u53ef\u6062\u590d\u7684\u62a5\u544a\u5185\u5bb9。</div>'}
      </div>
    </section>
  `;
  window.requestAnimationFrame(() => els.conversation.scrollTo({ top: 0, behavior: "auto" }));
}

function restoreHistoryRun(item, run) {
  const analysis = run?.analysis;
  if (!analysis || !Array.isArray(analysis.report_sections)) {
    renderHistoryFallback(item, "\u8be5\u4efb\u52a1\u6765\u81ea\u65e9\u671f\u7248\u672c，\u5df2\u5c55\u793a\u5f53\u65f6\u4fdd\u5b58\u7684\u62a5\u544a\u6b63\u6587。\u5b8c\u6574\u6267\u884c\u8f68\u8ff9\u4e0d\u53ef\u7528。");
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
      <div><strong>\u6b63\u5728\u6062\u590d\u5386\u53f2\u4efb\u52a1</strong><p>\u52a0\u8f7d\u5b50 DFA、\u8bc1\u636e\u548c\u5b8c\u6574\u62a5\u544a</p></div>
    </section>
  `;
  renderHistory();
  window.requestAnimationFrame(() => els.conversation.scrollTo({ top: 0, behavior: "auto" }));

  if (!item.runId) {
    if (item.analysisSnapshot) {
      restoreHistoryRun(item, { analysis: item.analysisSnapshot, model: "Local snapshot", run_id: null });
    } else {
      renderHistoryFallback(item, "\u8be5\u4efb\u52a1\u6765\u81ea\u65e9\u671f\u7248\u672c，\u672a\u4fdd\u5b58\u5b8c\u6574\u6267\u884c\u8f68\u8ff9。\u5df2\u5c55\u793a\u53ef\u7528\u7684\u62a5\u544a\u6b63\u6587。");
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
      renderHistoryFallback(item, `\u5b8c\u6574\u8fd0\u884c\u8f68\u8ff9\u52a0\u8f7d\u5931\u8d25：${error.message}`);
    }
  }
}

function createHistoryRun(query) {
  const item = {
    id: `run-${Date.now()}`,
    query,
    status: "running",
    createdAt: new Date().toISOString(),
    domain: "\u81ea\u52a8\u8bc6\u522b",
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
    if (!window.AutoLogicPagesDemo) throw new Error(ui("\u5728\u7ebf\u6f14\u793a\u5f15\u64ce\u52a0\u8f7d\u5931\u8d25，\u8bf7\u5237\u65b0\u9875\u9762", "The online demo engine failed to load. Refresh the page."));
    return window.AutoLogicPagesDemo.apiPost(path, payload);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || ui(`\u8bf7\u6c42\u5931\u8d25 (${response.status})`, `Request failed (${response.status})`));
  }
  return data;
}

async function apiGet(path) {
  if (IS_GITHUB_PAGES) {
    if (!window.AutoLogicPagesDemo) throw new Error(ui("\u5728\u7ebf\u6f14\u793a\u5f15\u64ce\u52a0\u8f7d\u5931\u8d25，\u8bf7\u5237\u65b0\u9875\u9762", "The online demo engine failed to load. Refresh the page."));
    return window.AutoLogicPagesDemo.apiGet(path);
  }
  const response = await fetch(`${API_BASE}${path}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || ui(`\u8bf7\u6c42\u5931\u8d25 (${response.status})`, `Request failed (${response.status})`));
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
    ? ui("\u6b63\u6587\u6a21\u578b API \u5df2\u914d\u7f6e", "Report model API configured")
    : configuredCount
      ? ui("\u90e8\u5206 API \u5df2\u914d\u7f6e", "Some APIs configured")
      : ui("\u5c1a\u672a\u914d\u7f6e API", "No APIs configured");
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
    input.placeholder = info?.configured ? info.masked + ui(" · \u7559\u7a7a\u4fdd\u6301\u4e0d\u53d8"," · leave blank to keep") : ui("\u53ef\u7559\u7a7a","Optional");
    document.getElementById(id+"Clear").checked = false;
  }
  els.akshareEnabled.checked = akshare.enabled !== false;
  els.akshareStatus.textContent = akshare.installed
    ? ui("AkShare \u5df2\u5b89\u88c5，\u65e0\u9700 API Key，\u53ef\u76f4\u63a5\u4f7f\u7528。", "AkShare is installed and requires no API key.")
    : ui("AkShare \u65e0\u9700 API Key，\u4f46\u5f53\u524d\u540e\u7aef\u5c1a\u672a\u5b89\u88c5\u4f9d\u8d56。", "AkShare needs no API key, but the backend package is not installed.");

  els.tushareToken.value = "";
  els.tushareToken.placeholder = tushare.configured
    ? `${ui("\u5df2\u4fdd\u5b58", "Saved")} ${tushare.masked || ""} · ${ui("\u7559\u7a7a\u4fdd\u6301\u4e0d\u53d8", "leave blank to keep")}`
    : ui("\u8f93\u5165\u81ea\u5df1\u7684 Tushare Token", "Enter your Tushare token");
  els.clearTushareToken.checked = false;
  els.ifindEnabled.checked = Boolean(ifind.enabled);
  els.ifindUsername.value = "";
  els.ifindUsername.placeholder = ifind.username_masked
    ? `${ui("\u5df2\u4fdd\u5b58", "Saved")} ${ifind.username_masked} · ${ui("\u7559\u7a7a\u4fdd\u6301\u4e0d\u53d8", "leave blank to keep")}`
    : ui("\u8f93\u5165\u81ea\u5df1\u7684 iFinD \u7528\u6237\u540d", "Enter your iFinD username");
  els.ifindPassword.value = "";
  els.ifindPassword.placeholder = ifind.password_masked
    ? `${ui("\u5df2\u4fdd\u5b58", "Saved")} ${ifind.password_masked} · ${ui("\u7559\u7a7a\u4fdd\u6301\u4e0d\u53d8", "leave blank to keep")}`
    : ui("\u8f93\u5165\u81ea\u5df1\u7684 iFinD \u5bc6\u7801", "Enter your iFinD password");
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
  els.apiSettingsMessage.textContent = ui("\u6b63\u5728\u8bfb\u53d6\u5f53\u524d\u914d\u7f6e……", "Loading current configuration…");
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
    els.apiSettingsMessage.textContent = `${ui("\u8bfb\u53d6\u5931\u8d25", "Load failed")}: ${error.message}`;
    retry.hidden = false;
  }
}

function openApiSettings(focusEvidence = false, sourceId = "") {
  if (IS_GITHUB_PAGES) {
    window.alert(ui("\u5728\u7ebf\u6f14\u793a\u7248\u4e0d\u4fdd\u5b58 API \u5bc6\u94a5，\u8bf7\u5728\u672c\u5730\u6216\u670d\u52a1\u5668\u90e8\u7f72\u7248\u4e2d\u914d\u7f6e。", "The online demo does not store API keys. Configure them in a local or server deployment."));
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
  els.apiSettingsMessage.textContent = ui("\u6b63\u5728\u4fdd\u5b58\u5e76\u5e94\u7528\u914d\u7f6e……", "Saving and applying configuration…");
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
    els.apiSettingsMessage.textContent = ui("\u5df2\u4fdd\u5b58\u5e76\u5e94\u7528\u914d\u7f6e。", "Settings saved and applied.");
    await checkApi();
  } catch (error) {
    if (!apiEditor.current(request)) return;
    els.apiSettingsMessage.className = "api-settings-message error";
    els.apiSettingsMessage.textContent = `${ui("\u4fdd\u5b58\u5931\u8d25", "Save failed")}: ${error.message}`;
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
    reader.onerror = () => reject(new Error(`\u65e0\u6cd5\u8bfb\u53d6\u6587\u4ef6：${file.name}`));
    reader.readAsDataURL(file);
  });
}

function renderUploadFileList() {
  els.uploadDfaFileList.innerHTML = state.uploadFiles.length ? state.uploadFiles.map((file, index) => `
    <article>
      <span>${escapeHtml((file.name.split(".").pop() || "file").slice(0, 5))}</span>
      <div><strong>${escapeHtml(file.name)}</strong><small>${formatBytes(file.size)} · ${escapeHtml(file.type || "\u6a21\u677f\u6587\u4ef6")}</small></div>
      <button type="button" data-upload-file-remove="${index}" title="\u79fb\u9664\u6587\u4ef6" aria-label="\u79fb\u9664 ${escapeHtml(file.name)}">×</button>
    </article>
  `).join("") : `<div class="upload-file-empty">${ui("\u5c1a\u672a\u9009\u62e9\u6a21\u677f\u6587\u4ef6", "No template files selected")}</div>`;
  els.startUploadDfaBuild.disabled = !state.uploadFiles.length || Boolean(state.uploadBuildJobId);
}

function addUploadFiles(fileList) {
  const supported = new Set(["txt", "md", "csv", "json", "html", "htm", "docx", "pptx", "xlsx", "pdf"]);
  const existing = new Set(state.uploadFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
  const errors = [];
  for (const file of Array.from(fileList || [])) {
    const suffix = (file.name.split(".").pop() || "").toLowerCase();
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!supported.has(suffix)) { errors.push(`${file.name} \u683c\u5f0f\u4e0d\u652f\u6301`); continue; }
    if (file.size > 10 * 1024 * 1024) { errors.push(`${file.name} \u8d85\u8fc7 10 MB`); continue; }
    if (!existing.has(key) && state.uploadFiles.length < 20) {
      state.uploadFiles.push(file);
      existing.add(key);
    }
  }
  if (errors.length) els.uploadDfaSummary.textContent = errors.slice(0, 3).join("；");
  else if (state.uploadFiles.length) els.uploadDfaSummary.textContent = `\u5df2\u9009\u62e9 ${state.uploadFiles.length} \u4e2a\u6587\u4ef6；\u540c\u7c7b\u6837\u672c\u8d8a\u591a，\u7a33\u5b9a\u72b6\u6001\u4e0e\u8f6c\u79fb\u8d8a\u5bb9\u6613\u88ab\u8bc6\u522b。`;
  renderUploadFileList();
}

function uploadedDfaFromItem(item) {
  const graph = cloneJson(item?.graph || item || {});
  graph.id = String(graph.id || item?.id || "");
  graph.serverId = String(item?.id || graph.serverId || graph.id);
  graph.name = String(graph.name || item?.name || "\u4e0a\u4f20\u6a21\u677f DFA");
  graph.baseDomain = String(graph.baseDomain || item?.domain || "macro");
  graph.category = String(graph.category || item?.category || "\u672a\u5206\u7c7b\u6a21\u677f");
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
    if (els.uploadDfaLibrary) els.uploadDfaLibrary.innerHTML = `<div class="upload-library-empty">${ui("\u65e0\u6cd5\u8bfb\u53d6\u6a21\u677f\u5e93", "Unable to load the template library")}: ${escapeHtml(error.message)}</div>`;
  }
}

function renderUploadedDfaLibrary() {
  const domain = els.uploadDfaLibraryDomain?.value || "all";
  const search = (els.uploadDfaLibrarySearch?.value || "").trim().toLowerCase();
  const items = state.uploadedDfas.filter((dfa) => (
    (domain === "all" || dfa.baseDomain === domain)
    && (!search || `${dfa.name} ${dfa.category} ${dfa.subjectName||""}`.toLowerCase().includes(search))
  ));
  els.uploadDfaLibraryCount.textContent = ui(`${state.uploadedDfas.length} \u4e2a\u5df2\u6784\u5efa DFA`, `${state.uploadedDfas.length} built DFAs`);
  if (!items.length) {
    els.uploadDfaLibrary.innerHTML = '<div class="upload-library-empty">\u6ca1\u6709\u7b26\u5408\u5f53\u524d\u7b5b\u9009\u6761\u4ef6\u7684\u6a21\u677f DFA。</div>';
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
      <header><strong>${escapeHtml(DFA_DOMAIN_LABELS[domainKey] || domainKey)} · ${escapeHtml(category)}</strong><span>${group.length} \u4e2a\u7ed3\u6784</span></header>
      ${group.map((dfa) => {
        const quality = dfa.quality || {};
        const confidence = ({high: "\u9ad8\u7f6e\u4fe1\u5ea6", medium: "\u9700\u590d\u6838", low: "\u4f4e\u7f6e\u4fe1\u5ea6"})[quality.confidence] || "\u5df2\u6784\u5efa";
        return `<article class="upload-library-card">
          <header><div><span>Uploaded Template DFA</span><strong>${escapeHtml(dfa.name)}</strong></div><em>${escapeHtml(confidence)}</em></header>
          <p>${escapeHtml((dfa.sourceFiles || dfa.files?.map((file) => file.name) || []).slice(0, 4).join(" · ") || "\u5df2\u5f52\u6863\u6a21\u677f\u6837\u672c")}</p>
          <div class="upload-card-metrics">
            <div><span>\u6837\u672c</span><strong>${Number(quality.document_count || dfa.files?.length || 0)}</strong></div>
            <div><span>\u72b6\u6001</span><strong>${Math.max(0, (dfa.nodes || []).length - 1)}</strong></div>
            <div><span>\u8f6c\u79fb</span><strong>${(dfa.edges || []).length}</strong></div>
            <div><span>θ</span><strong>${Number(quality.frequency_threshold || 0).toFixed(2)}</strong></div>
          </div>
          <div class="upload-card-actions">
            <button type="button" data-upload-dfa-action="preview" data-upload-dfa-id="${escapeHtml(dfa.id)}">\u9884\u89c8\u7ed3\u6784</button>
            <button type="button" class="primary" data-upload-dfa-action="use" data-upload-dfa-id="${escapeHtml(dfa.id)}">\u7528\u4e8e\u62a5\u544a\u751f\u6210</button>
            <button type="button" data-upload-dfa-action="edit" data-upload-dfa-id="${escapeHtml(dfa.id)}">\u590d\u5236\u540e\u7f16\u8f91</button>
            <button type="button" class="danger" data-upload-dfa-action="archive" data-upload-dfa-id="${escapeHtml(dfa.id)}">\u5f52\u6863</button>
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
  els.addMyDfaNode.textContent = ui(`＋ \u5728 ${id} \u540e\u6dfb\u52a0\u6bb5\u843d`, `+ Add Section after ${id}`);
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
    ["\u6e90\u6587\u4ef6", `${quality.document_count || dfa.files?.length || 0} \u4e2a`],
    ["\u5199\u4f5c\u72b6\u6001", `${Math.max(0, (dfa.nodes || []).length - 1)} \u4e2a`],
    ["\u7a33\u5b9a\u8f6c\u79fb", `${(dfa.edges || []).length} \u6761`],
    ["\u8d28\u91cf\u63d0\u793a", ({high: "\u9ad8\u7f6e\u4fe1\u5ea6", medium: "\u5efa\u8bae\u4eba\u5de5\u590d\u6838", low: "\u5efa\u8bae\u8865\u5145\u6837\u672c"})[quality.confidence] || "\u5df2\u901a\u8fc7\u7ed3\u6784\u68c0\u67e5"]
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
  copy.name = `${source.name} · \u7f16\u8f91\u526f\u672c`;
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
    queued: ui("\u7b49\u5f85\u5904\u7406", "Queued"),
    validating: ui("\u68c0\u67e5\u6587\u4ef6", "Validating files"),
    extracting: ui("\u89e3\u6790\u6587\u4ef6", "Extracting content"),
    classifying: ui("\u8bc6\u522b\u9886\u57df", "Classifying domain"),
    aligning: ui("\u5bf9\u9f50\u72b6\u6001", "Aligning states"),
    inducing: ui("\u5f52\u7eb3\u8f6c\u79fb", "Inducing transitions"),
    validating_graph: ui("\u68c0\u67e5\u7ed3\u6784", "Validating DFA"),
    saving: ui("\u5206\u7c7b\u4fdd\u5b58", "Saving by category"),
    complete: ui("\u6784\u5efa\u5b8c\u6210", "DFA constructed"),
    error: ui("\u6784\u5efa\u5931\u8d25", "Build failed")
  };
  els.uploadDfaProgress.hidden = false;
  els.uploadDfaProgressStage.textContent = stageLabels[job.stage] || job.stage || ui("\u6b63\u5728\u6784\u5efa", "Building DFA");
  stageTiming.show(job.timing, document.getElementById("uploadTiming"));
  els.uploadDfaProgressPercent.textContent = `${progress}%`;
  els.uploadDfaProgressMessage.textContent = job.error || job.message || ui("\u6b63\u5728\u5904\u7406\u4e0a\u4f20\u6a21\u677f。", "Processing uploaded templates.");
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
      els.startUploadDfaBuild.textContent = ui("\u5f00\u59cb\u6784\u5efa\u4e0b\u4e00\u4e2a DFA", "Build another DFA");
      const skipped = job.quality?.file_errors?.length || 0;
      els.uploadDfaSummary.textContent = ui(
        `\u6784\u5efa\u5b8c\u6210：${job.quality?.state_count || 0} \u4e2a\u72b6\u6001、${job.quality?.transition_count || 0} \u6761\u8f6c\u79fb，\u5df2\u6309\u5206\u7c7b\u4fdd\u5b58${skipped ? `；${skipped} \u4e2a\u6587\u4ef6\u89e3\u6790\u5931\u8d25，\u53ef\u5728\u6784\u5efa\u65e5\u5fd7\u4e2d\u67e5\u770b\u539f\u56e0` : ""}。`,
        `DFA constructed with ${job.quality?.state_count || 0} states and ${job.quality?.transition_count || 0} transitions and saved by category${skipped ? `; ${skipped} file(s) could not be parsed—see the build log` : ""}.`
      );
      await loadUploadedDfaLibrary();
      if (job.result_dfa_id) previewUploadedDfa(job.result_dfa_id);
      return;
    }
    if (job.status === "error") {
      state.uploadBuildJobId = null;
      els.startUploadDfaBuild.disabled = false;
      els.startUploadDfaBuild.textContent = ui("\u4fee\u6b63\u540e\u91cd\u65b0\u6784\u5efa", "Fix and rebuild");
      return;
    }
    state.uploadBuildPollTimer = window.setTimeout(pollUploadDfaBuild, 650);
  } catch (error) {
    els.uploadDfaProgressMessage.textContent = ui(`\u8fdb\u5ea6\u8bfb\u53d6\u6682\u65f6\u5931\u8d25：${error.message}`, `Unable to read progress: ${error.message}`);
    state.uploadBuildPollTimer = window.setTimeout(pollUploadDfaBuild, 1400);
  }
}

async function startUploadDfaBuild() {
  if (!state.uploadFiles.length || state.uploadBuildJobId) return;
  const subjectKind = document.getElementById("uploadDfaKind").value;
  const subjectName = document.getElementById("uploadDfaOwner").value.trim();
  if (subjectKind !== "domain" && !subjectName) {
    document.getElementById("uploadDfaOwner").focus();
    els.uploadDfaSummary.textContent = ui("\u8bf7\u586b\u5199\u8fd9\u6279\u6837\u672c\u6240\u5c5e\u7684\u4f5c\u8005\u6216\u673a\u6784。","Enter the author or institution for this batch.");
    return;
  }
  const totalSize = state.uploadFiles.reduce((sum, file) => sum + file.size, 0);
  if (totalSize > 40 * 1024 * 1024) {
    els.uploadDfaSummary.textContent = ui("\u672c\u6b21\u6587\u4ef6\u603b\u5927\u5c0f\u8d85\u8fc7 40 MB，\u8bf7\u5206\u6279\u6784\u5efa。", "The selected files exceed 40 MB; build them in smaller batches.");
    return;
  }
  els.startUploadDfaBuild.disabled = true;
  els.startUploadDfaBuild.textContent = ui("\u6b63\u5728\u51c6\u5907\u4e0a\u4f20…", "Preparing upload…");
  els.uploadDfaProgress.hidden = false;
  updateUploadBuildProgress({status: "queued", stage: "queued", progress: 1, message: ui("\u6b63\u5728\u8bfb\u53d6\u672c\u5730\u6587\u4ef6\u5e76\u521b\u5efa\u6784\u5efa\u4efb\u52a1。", "Reading local files and creating the DFA build job."), logs: []});
  try {
    const files = [];
    for (let index = 0; index < state.uploadFiles.length; index += 1) {
      const file = state.uploadFiles[index];
      els.uploadDfaProgressMessage.textContent = ui(`\u6b63\u5728\u8bfb\u53d6 ${index + 1} / ${state.uploadFiles.length}：${file.name}`, `Reading ${index + 1} / ${state.uploadFiles.length}: ${file.name}`);
      files.push({name: file.name, type: file.type, size: file.size, content_base64: await fileToBase64(file)});
    }
    const job = await apiPost("/template-dfa-jobs", {
      subject_kind: subjectKind, subject_name: subjectName,
      name: els.uploadDfaName.value.trim() || `${subjectName || DFA_DOMAIN_LABELS[els.uploadDfaDomain.value] || "\u81ea\u52a8\u8bc6\u522b"} · \u4e0a\u4f20\u6a21\u677f DFA`,
      category: els.uploadDfaCategory.value.trim() || "\u672a\u5206\u7c7b\u6a21\u677f",
      domain: els.uploadDfaDomain.value,
      language: state.language,
      frequency_threshold: Number(els.uploadDfaTheta.value || 0.3),
      files
    });
    state.uploadBuildJobId = job.job_id;
    els.startUploadDfaBuild.textContent = ui("\u6784\u5efa\u8fdb\u884c\u4e2d…", "Building DFA…");
    updateUploadBuildProgress(job);
    pollUploadDfaBuild();
  } catch (error) {
    state.uploadBuildJobId = null;
    els.startUploadDfaBuild.disabled = false;
    els.startUploadDfaBuild.textContent = ui("\u91cd\u65b0\u5f00\u59cb\u6784\u5efa", "Restart build");
    updateUploadBuildProgress({status: "error", stage: "error", progress: 0, error: error.message, logs: [{time: new Date().toLocaleTimeString(), message: error.message}]});
  }
}

async function archiveUploadedDfa(id) {
  const dfa = state.uploadedDfas.find((item) => item.id === id);
  const storageNote = IS_GITHUB_PAGES
    ? "\u6d3e\u751f DFA \u4e0e\u6587\u4ef6\u5143\u6570\u636e\u5c06\u4ece\u5f53\u524d\u5217\u8868\u4e2d\u5f52\u6863。"
    : "\u5df2\u4e0a\u4f20\u7684\u6e90\u6587\u4ef6\u4ecd\u4fdd\u7559\u5728\u672c\u673a\u6570\u636e\u76ee\u5f55\u4e2d。";
  if (!dfa || !window.confirm(`\u786e\u5b9a\u5f52\u6863“${dfa.name}”\u5417？${storageNote}`)) return;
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
    els.uploadDfaSummary.textContent = "\u6784\u5efa\u4efb\u52a1\u6b63\u5728\u540e\u53f0\u8fd0\u884c。\u53ef\u4ee5\u5173\u95ed\u7a97\u53e3，\u7a0d\u540e\u91cd\u65b0\u6253\u5f00\u67e5\u770b\u8fdb\u5ea6\u4e0e\u7ed3\u679c。";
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
    els.runtimeStatus.textContent = ui("\u5728\u7ebf\u6f14\u793a\u5df2\u5c31\u7eea", "Online Demo Ready");
    if (!state.analysis) els.dfaRuntime.textContent = ui("\u7b49\u5f85\u4efb\u52a1", "Waiting for Task");
    els.evidenceRuntime.textContent = ui("\u5185\u7f6e\u6f14\u793a\u8bc1\u636e", "Built-in Demo Evidence");
    els.modelRuntime.textContent = "Browser Demo";
    els.apiStatus.textContent = ui("\u5728\u7ebf\u6f14\u793a\u5f15\u64ce · \u6d4f\u89c8\u5668\u6570\u636e\u5e93", "Online Demo · Browser Database");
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
      ? ui("Tushare（\u7f3a\u5c11\u4f9d\u8d56）", "Tushare (package missing)") : ui("Tushare（\u9700\u914d\u7f6e Token）", "Tushare (token required)");
    ifindOption.disabled = !ifindReady;
    ifindOption.textContent = ifindReady ? "iFinD" : data.ifind?.enabled
      ? ui("iFinD（\u672a\u914d\u7f6e）", "iFinD (not configured)") : ui("iFinD（\u5df2\u505c\u7528）", "iFinD (disabled)");
    demoOption.disabled = false;
    if (els.dataSource.selectedOptions[0]?.disabled) els.dataSource.value = "auto";
    if (demoMode && !akshareReady && els.dataSource.value === "auto") els.dataSource.value = "demo";
    els.runtimeDot.className = "runtime-dot ready";
    els.runtimeStatus.textContent = "\u670d\u52a1\u5df2\u8fde\u63a5";
    if (!state.analysis) els.dfaRuntime.textContent = "\u7b49\u5f85\u4efb\u52a1";
    const liveModel = modelDisplayName(data.model);
    els.modelRuntime.textContent = modelDisplayName(state.response?.model)
      || (data.has_api_key ? liveModel : ui("\u672c\u5730\u56de\u9000", "Local fallback"));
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
    els.runtimeStatus.textContent = ui("\u540e\u7aef\u672a\u8fde\u63a5", "Backend Disconnected");
    if (!state.analysis) els.dfaRuntime.textContent = ui("\u7b49\u5f85\u8fde\u63a5", "Waiting for Connection");
    els.modelRuntime.textContent = "-";
    els.apiStatus.textContent = ui("API \u79bb\u7ebf", "API Offline");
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
    scope ? `${state.language === "en" ? "Research scope" : "\u9700\u6c42\u8303\u56f4"}：${scope}` : "",
    timeRange ? `${state.language === "en" ? "Time range" : "\u65f6\u95f4\u8303\u56f4"}：${timeRange}` : "",
    stateConstraints
      ? `${state.language === "en" ? "Optional writing-state constraints" : "\u53ef\u9009\u5199\u4f5c\u72b6\u6001\u7ea6\u675f"}：${stateConstraints}`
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
    ? ui("\u7ee7\u7eed\u8c03\u6574\u62a5\u544a，\u4f8b\u5982：\u7f29\u77ed\u7ed3\u8bba，\u5e76\u52a0\u5f3a\u98ce\u9669\u63d0\u793a", "Refine the report, e.g. shorten the conclusion and strengthen risk factors")
    : ui("\u8f93\u5165\u62a5\u544a\u4e3b\u9898、\u76ee\u6807\u8bfb\u8005\u548c\u5173\u6ce8\u91cd\u70b9", "Enter the report topic, target audience, and key focus");
  els.modeButton.innerHTML = revisionMode
    ? `<span></span> ${ui("\u7ee7\u7eed\u8c03\u6574\u62a5\u544a", "Refine Report")}`
    : `<span></span> ${ui("\u8bc1\u636e\u9a71\u52a8", "Evidence Driven")}`;
  els.composerRun.title = revisionMode
    ? ui("\u53d1\u9001\u4fee\u6539\u8981\u6c42", "Send Revision Request")
    : ui("\u53d1\u9001\u5e76\u751f\u6210\u62a5\u544a", "Send and Generate Report");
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
      ? ui("\u6b63\u5728\u8c03\u6574\u62a5\u544a", "Revising Report")
      : failed
        ? ui("\u8c03\u6574\u5931\u8d25", "Revision Failed")
        : ui("\u62a5\u544a\u5df2\u66f4\u65b0", "Report Updated");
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
        "\u6b63\u5728\u6839\u636e\u4f60\u7684\u8981\u6c42\u91cd\u5199\u62a5\u544a，\u5e76\u4fdd\u7559\u5f53\u524d\u8bc1\u636e\u4e0e\u65f6\u95f4\u8fb9\u754c。",
        "The report is being revised while preserving the current evidence and time boundaries."
      )
      : failed
        ? localizedRevisionMessage
        : localizedRevisionMessage || ui(
          "\u5df2\u6309\u8981\u6c42\u751f\u6210\u5b8c\u6574\u7684\u65b0\u7248\u672c，\u4e0a\u4e00\u7248\u672c\u7ee7\u7eed\u4fdd\u7559。",
          "A complete revised version has been generated; the previous version is preserved."
        );
    const trace=hasReport && links ? evidenceTrace.build(links,revision.version) : null;
    const reportContent = hasReport ? `
      <header class="revision-report-header">
        <div><span>Revised Report · V${Number(revision.version || 2)}</span><h3>${ui("\u5b8c\u6574\u4fee\u8ba2\u62a5\u544a", "Complete Revised Report")}</h3></div>
        <div class="revision-report-tools">
          <small>${escapeHtml(revisionModel || "AutoLogic")}</small>
          <button type="button" class="icon-button" data-revision-action="copy" data-revision-id="${escapeHtml(revision.id)}" title="${ui(`\u590d\u5236 V${Number(revision.version || 2)} \u62a5\u544a`, `Copy V${Number(revision.version || 2)} Report`)}" aria-label="${ui(`\u590d\u5236 V${Number(revision.version || 2)} \u62a5\u544a`, `Copy V${Number(revision.version || 2)} Report`)}">⧉</button>
          <button type="button" class="icon-button" data-revision-action="download" data-revision-id="${escapeHtml(revision.id)}" title="${ui(`\u4e0b\u8f7d V${Number(revision.version || 2)} Markdown \u62a5\u544a`, `Download V${Number(revision.version || 2)} Markdown Report`)}" aria-label="${ui(`\u4e0b\u8f7d V${Number(revision.version || 2)} Markdown \u62a5\u544a`, `Download V${Number(revision.version || 2)} Markdown Report`)}">⇩</button>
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
          <div class="user-bubble"><span>${ui("\u4f60\u7684\u8c03\u6574", "Your Revision")}</span><p>${escapeHtml(revision.instruction)}</p></div>
          <div class="user-avatar" aria-hidden="true">${ui("\u4f60", "You")}</div>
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
    customDfa ? [`\u8f7d\u5165\u5199\u4f5c DFA · ${customDfa.name || "\u81ea\u5b9a\u4e49\u7ed3\u6784"}`, `Loading writing DFA · ${customDfa.name || "Custom structure"}`]
      : ["\u8f7d\u5165\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA", "Loading the global writing DFA"],
    ["\u89e3\u6790\u5bf9\u8bdd\u5e76\u5339\u914d\u8bed\u4e49\u72b6\u6001", "Matching the request to writing states"],
    ["\u6784\u5efa\u672c\u6b21 Query-Specific Sub-DFA", "Building the Sub-DFA for this request"],
    ["\u7b49\u5f85\u6a21\u578b\u8fd4\u56de\u72b6\u6001\u7247\u6bb5", "Waiting for report sections"]
  ];
  let phaseIndex = 0;
  const update = () => {
    const seconds = Math.max(1, Math.round((Date.now() - state.pendingStartedAt) / 1000));
    const [zh,en] = phases[phaseIndex % phases.length];
    els.runSubtitle.textContent = ui(`${zh} · ${seconds}s`, `${en} · ${seconds}s`);
    els.apiStatus.textContent = ui(`AutoLogic \u8fd0\u884c\u4e2d · ${seconds}s`,`AutoLogic running · ${seconds}s`);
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
    els.runTitle.textContent = ui("\u6b63\u5728\u8c03\u7528\u6a21\u578b\u751f\u6210\u62a5\u544a", "Generating the report with the model");
    els.runSubtitle.textContent = ui(`\u62a5\u544a\u751f\u6210\u4e2d · \u5df2\u7b49\u5f85 ${seconds}s`, `Generating report · elapsed ${seconds}s`);
    els.runBadge.textContent = ui("\u751f\u6210\u4e2d", "Generating");
    els.runBadge.className = "run-badge running";
    els.apiStatus.textContent = ui(`\u6b63\u5728\u8c03\u7528\u6a21\u578b\u751f\u6210\u62a5\u544a · ${seconds}s`, `Calling the model to generate the report · ${seconds}s`);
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
  els.runTitle.textContent = ui("\u6b63\u5728\u542f\u52a8 AutoLogic", "Starting AutoLogic");
  const customDfa = selectedComposerDfa();
  els.runSubtitle.textContent = customDfa
    ? ui(`\u8f7d\u5165\u5199\u4f5c DFA · ${customDfa.name || "\u81ea\u5b9a\u4e49\u7ed3\u6784"}`, `Loading writing DFA · ${customDfa.name || "Custom Structure"}`)
    : ui("\u8f7d\u5165\u7cfb\u7edf\u5168\u5c40\u5199\u4f5c DFA", "Loading the system Global Writing DFA");
  els.runBadge.textContent = ui("\u8fd0\u884c\u4e2d", "Running");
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
  "\u65e5\u671f", "\u6708\u4efd", "\u5b63\u5ea6", "\u62a5\u544a\u671f", "\u7edf\u8ba1\u65f6\u95f4"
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
    month: ui("\u6708\u4efd", "Month"), mean_temperature_c: ui("\u6708\u5e73\u5747\u6c14\u6e29", "Monthly mean temperature"),
    minimum_temperature_c: ui("\u6708\u6700\u4f4e\u6c14\u6e29", "Monthly minimum"), maximum_temperature_c: ui("\u6708\u6700\u9ad8\u6c14\u6e29", "Monthly maximum"),
    precipitation_mm: ui("\u6708\u7d2f\u8ba1\u964d\u6c34", "Monthly precipitation"), snowfall_cm: ui("\u6708\u7d2f\u8ba1\u964d\u96ea", "Monthly snowfall"),
    wettest_day_mm: ui("\u6700\u6e7f\u65e5\u964d\u6c34", "Wettest day precipitation"),
    close: ui("\u6536\u76d8", "Close"), open: ui("\u5f00\u76d8", "Open"), high: ui("\u6700\u9ad8", "High"), low: ui("\u6700\u4f4e", "Low"), volume: ui("\u6210\u4ea4\u91cf", "Volume"), vol: ui("\u6210\u4ea4\u91cf", "Volume"),
    pct_chg: ui("\u6da8\u8dcc\u5e45", "Change"), change: ui("\u53d8\u52a8", "Change"), oi: ui("\u6301\u4ed3\u91cf", "Open interest"), gdp_yoy: ui("GDP\u540c\u6bd4", "GDP YoY"), cpi_yoy: ui("CPI\u540c\u6bd4", "CPI YoY"),
    ppi_yoy: ui("PPI\u540c\u6bd4", "PPI YoY"), PMI010000: ui("\u5236\u9020\u4e1aPMI", "Manufacturing PMI"), "\u5236\u9020\u4e1a-\u6307\u6570": ui("\u5236\u9020\u4e1aPMI", "Manufacturing PMI"),
    "\u975e\u5236\u9020\u4e1a-\u6307\u6570": ui("\u975e\u5236\u9020\u4e1aPMI", "Non-manufacturing PMI"), "\u5168\u56fd-\u540c\u6bd4\u589e\u957f": ui("CPI\u540c\u6bd4", "CPI YoY"), "\u5168\u56fd-\u73af\u6bd4\u589e\u957f": ui("CPI\u73af\u6bd4", "CPI MoM"),
    "\u5f53\u6708\u540c\u6bd4\u589e\u957f": ui("PPI\u540c\u6bd4", "PPI YoY"), "\u56fd\u5185\u751f\u4ea7\u603b\u503c-\u540c\u6bd4\u589e\u957f": ui("GDP\u540c\u6bd4", "GDP YoY"),
    dxy: "DXY", usd_cny: "USD/CNY", real_yield: ui("\u5b9e\u9645\u5229\u7387", "Real yield"), inventory: ui("\u5e93\u5b58", "Inventory"), holdings: ui("\u6301\u4ed3", "Holdings")
  };
  return Object.hasOwn(labels, key) ? labels[key] : key;
}

function formatSignalValue(key, value) {
  if (typeof value !== "number") return String(value);
  const formatted = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value);
  if (/_temperature_c$/.test(key)) return `${formatted} °C`;
  if (/_mm$/.test(key)) return `${formatted} mm`;
  if (/_cm$/.test(key)) return `${formatted} cm`;
  return /(yoy|mom|pct|chg|\u540c\u6bd4|\u73af\u6bd4|\u6da8\u8dcc|\u589e\u957f)/i.test(key) ? `${formatted}%` : formatted;
}

function bindingSignals(binding) {
  if (binding.fact) return binding.fact;
  const record = latestEvidenceRecord(binding.records);
  if (!record) return ui("\u672a\u4fdd\u7559\u8bb0\u5f55\u660e\u7ec6，\u8bf7\u6838\u5bf9\u6765\u6e90。", "No records retained. Check the original source.");
  const preferred = [
    "mean_temperature_c", "precipitation_mm", "minimum_temperature_c", "snowfall_cm",
    "\u5168\u56fd-\u540c\u6bd4\u589e\u957f", "\u5168\u56fd-\u73af\u6bd4\u589e\u957f", "\u5f53\u6708\u540c\u6bd4\u589e\u957f", "\u5236\u9020\u4e1a-\u6307\u6570",
    "\u975e\u5236\u9020\u4e1a-\u6307\u6570", "\u56fd\u5185\u751f\u4ea7\u603b\u503c-\u540c\u6bd4\u589e\u957f", "gdp_yoy", "cpi_yoy", "ppi_yoy",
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
  return usable.slice(0, 2).map(([key, value]) => `${signalLabel(key)} ${formatSignalValue(key, value)}`).join(" · ") || ui("\u63d0\u4f9b\u65b9\u8bb0\u5f55\u53ef\u7528", "Provider record available");
}

function evidenceSourceLabel(analysis = state.analysis) {
  const runtime = analysis?.runtime?.evidence || analysis?.runtime?.ifind || {};
  if (runtime.mode === "global-evidence") return ui("\u5168\u7403\u5e02\u573a\u4e0e\u65b0\u95fb","Global markets & news") + " · " + evidenceInventory(analysis).length;
  if (runtime.mode === "public-reference") return runtime.providers_used?.join(" + ") || ui("\u516c\u5f00\u6587\u732e","Public references");
  if (runtime.mode === "historical-weather") return runtime.status === "found"
    ? ui("Open-Meteo ERA5 · \u5386\u53f2\u5929\u6c14\u7f51\u683c\u6570\u636e", "Open-Meteo ERA5 · Historical gridded weather")
    : runtime.status === "partial" ? ui("Open-Meteo ERA5 · \u90e8\u5206\u57ce\u5e02\u6570\u636e\u53ef\u7528", "Open-Meteo ERA5 · Partial city coverage")
    : ui("\u5386\u53f2\u5929\u6c14\u6570\u636e\u672a\u53d6\u5f97", "Historical weather unavailable");
  if (runtime.mode === "demo-snapshot") return ui("\u5185\u7f6e\u6f14\u793a\u8bc1\u636e", "Built-in Historical Demo Evidence");
  const providers = Array.isArray(runtime.providers_used) ? runtime.providers_used : [];
  if (runtime.status === "found" && Number(runtime.summary?.found || 0) > 0) {
    return `${providers.join(" + ") || analysis?.evidence_summary?.provider || "\u5e02\u573a\u6570\u636e"} · \u63d0\u4f9b\u65b9\u8bc1\u636e\u53ef\u7528`;
  }
  if (runtime.status === "error") return "\u5e02\u573a\u6570\u636e\u63a5\u53e3\u5f02\u5e38";
  if (runtime.status === "unresolved") return "\u6307\u6807\u672a\u6620\u5c04";
  if (runtime.status === "no_data") return "\u5e02\u573a\u6570\u636e\u65e0\u8bb0\u5f55";
  if (runtime.status === "not_configured") return "\u6570\u636e\u6e90\u672a\u914d\u7f6e";
  if (runtime.status === "disabled") return "\u771f\u5b9e\u8bc1\u636e\u672a\u542f\u7528";
  return runtime.enabled ? "\u5e02\u573a\u6570\u636e\u5f85\u7ed1\u5b9a" : "\u65e0\u771f\u5b9e\u8bc1\u636e";
}

function evidenceBindingStatusLabel(analysis = state.analysis) {
  if (analysis?.report_status === "blocked") return ui("\u8bc1\u636e\u53d7\u963b","Evidence blocked");
  if (analysis?.runtime?.evidence?.mode === "demo-snapshot") return ui("\u79bb\u7ebf\u793a\u4f8b","Demo snapshot");
  if (analysis?.generation_summary?.interrupted) return ui("\u4ec5\u663e\u793a\u9884\u89c8","Preview only");
  if (analysis?.generation_summary?.failed) return ui("\u6a21\u578b\u8bf7\u6c42\u5931\u8d25 · \u672c\u5730\u6458\u8981","Model request failed · Local summary");
  if (analysis?.generation_summary?.skip_reason==="missing_key") return ui("\u672a\u914d\u7f6e\u6a21\u578b\u5bc6\u94a5 · \u672c\u5730\u6458\u8981","Model key missing · Local summary");
  if (analysis?.generation_summary?.attempted && analysis.generation_summary.local_sections) return ui("\u4f7f\u7528\u672c\u5730\u6458\u8981","Local summaries used");
  if (analysis?.evidence_summary?.gaps?.length) return ui("\u6709\u8bc1\u636e\u5f85\u8865\u5145", "Evidence gaps");
  if (analysis?.report_status === "complete") return ui("\u5df2\u7ed1\u5b9a\u8bc1\u636e","Evidence linked");
  if (analysis?.report_status === "partial") return "\u90e8\u5206\u7ed1\u5b9a";
  if (analysis?.report_status === "ready") return ui("\u8bc1\u636e\u5df2\u5c31\u7eea","Evidence ready");
  return "\u7b49\u5f85\u8bc1\u636e\u7ed1\u5b9a";
}

function evidenceProblem(analysis = state.analysis) {
  if (analysis?.routing?.stop) return analysis.routing.stop.label;
  if (analysis?.run_status === "STOPPED_UNSUPPORTED_CONDITION") return analysis.evidence_summary.gaps.at(-1)?.label || ui("\u7f3a\u5c11\u6709\u6548\u8bc1\u636e","Insufficient evidence");
  const runtime = analysis?.runtime?.evidence || analysis?.runtime?.ifind || {};
  const error = String(runtime.error || analysis?.evidence_summary?.error || "");
  if (runtime.mode === "historical-weather") return error || ui("\u6240\u9009\u57ce\u5e02\u548c\u65e5\u671f\u672a\u53d6\u5f97\u5b8c\u6574\u5386\u53f2\u5929\u6c14\u6570\u636e。", "No complete historical weather data for the selected cities and dates.");
  if (error.includes("code -9")) return "iFinD \u767b\u5f55\u5931\u8d25（\u9519\u8bef\u7801 -9），\u5f53\u524d\u8d26\u53f7\u51ed\u636e\u6216\u6570\u636e\u6743\u9650\u4e0d\u53ef\u7528。";
  if (error.includes("TUSHARE_TOKEN")) return "\u5c1a\u672a\u914d\u7f6e Tushare Token，\u8bf7\u5207\u6362\u4e3a AkShare \u6216\u5728\u540e\u7aef\u73af\u5883\u53d8\u91cf\u4e2d\u914d\u7f6e Token。";
  if (error.includes("No futures CODES resolved")) return "\u5f53\u524d\u9886\u57df\u7684\u72b6\u6001\u6750\u6599\u5c1a\u672a\u6620\u5c04\u5230\u53ef\u67e5\u8be2\u7684 iFinD \u4ee3\u7801\u4e0e\u6307\u6807。";
  if (error) return `\u5e02\u573a\u6570\u636e\u63a5\u53e3\u8fd4\u56de\u9519\u8bef：${error}`;
  if (runtime.status === "disabled") return "\u672c\u6b21\u8fd0\u884c\u6ca1\u6709\u542f\u7528\u771f\u5b9e\u6570\u636e\u6e90，\u62a5\u544a\u751f\u6210\u5668\u6ca1\u6709\u53ef\u5f15\u7528\u7684\u5e02\u573a\u8bc1\u636e。";
  if (runtime.status === "not_configured") return "\u6240\u9009\u6570\u636e\u6e90\u5c1a\u672a\u914d\u7f6e\u8bbf\u95ee\u51ed\u636e。";
  if (runtime.status === "no_data") return "\u6570\u636e\u6e90\u5df2\u6267\u884c\u68c0\u7d22，\u4f46\u76ee\u6807\u65e5\u671f\u548c\u6307\u6807\u6ca1\u6709\u8fd4\u56de\u53ef\u7528\u8bb0\u5f55。";
  return "\u6240\u9009\u5199\u4f5c\u72b6\u6001\u5747\u672a\u53d6\u5f97\u53ef\u7528\u7684\u63d0\u4f9b\u65b9\u8bc1\u636e。";
}

function blockedLabel(a) {
  if(a.routing?.stop?.code==="unsupported_transition") return ui("\u8f6c\u79fb\u4e2d\u6b62","Transition stopped");
  if(a.routing?.stop?.code==="out_of_scope" || a.routing?.stop?.code==="weather_scope") return ui("\u8d85\u51fa\u6570\u636e\u8303\u56f4","Outside data coverage");
  if(a.run_status==="STOPPED_ROUTING") return ui("\u672a\u5339\u914d\u53ef\u7528\u7ed3\u6784","No usable structure");
  return ui("\u8bc1\u636e\u53d7\u963b","Evidence missing");
}

function renderCompletedRun() {
  const a = state.analysis;
  stageTiming.show(a.timing);
  const blocked = a.report_status === "blocked";
  els.runTitle.textContent = blocked ? ui("\u62a5\u544a\u672a\u751f\u6210","Report unavailable") : ui("\u62a5\u544a\u5df2\u751f\u6210","Report ready");
  els.runSubtitle.textContent = blocked ? evidenceProblem(a)
    : [a.runtime?.user_dfa?.name || a.domain, a.constraints?.time_range?.replace(" to "," — ") || a.date].filter(Boolean).join("  ·  ");
  els.runBadge.textContent = blocked ? blockedLabel(a) : evidenceBindingStatusLabel(a);
  els.runBadge.className = "run-badge " + (blocked ? "error" : a.report_status === "partial" ? "running" : "complete");
  resultViews.sync(true);
  renderRuntimeDetail();
  if (IS_GITHUB_PAGES) {
    const sample = studioExamples.match(state.activeQuery || "");
    studioExamples.update(sample);
    if (a.replay) els.runBadge.textContent = "Public rerun";
  }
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
    <section class="report-internal-dfa" aria-label="${escapeHtml(ui(`${node.label || node.id}\u6bb5\u843d\u6267\u884c\u8f68\u8ff9`, `${node.label || node.id} section execution trace`))}">
      <header>
        <div><span>Section Trace</span><strong>${escapeHtml(node.label || node.id)} · ${ui("\u6bb5\u843d\u6267\u884c\u8f68\u8ff9", "Section Execution Trace")}</strong></div>
        <small>${ui(`${states.length} \u4e2a\u72b6\u6001 · ${transitions.length} \u6761\u8f6c\u79fb`, `${states.length} states · ${transitions.length} transitions`)}${internalDfa.source_case_files ? ` · ${Number(internalDfa.source_case_files).toLocaleString()} ${ui("\u4e2a Case", "Cases")}` : ""}</small>
      </header>
      <div class="report-dfa-flow" aria-label="${ui("\u6bb5\u843d\u6267\u884c\u9636\u6bb5\u987a\u5e8f", "Section execution stage order")}">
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
                <div><span>${escapeHtml(item.id)}</span>${item.support_documents ? `<small>${ui(`${Number(item.support_documents).toLocaleString()} \u7bc7\u652f\u6301`, `${Number(item.support_documents).toLocaleString()} supporting documents`)}</small>` : ""}</div>
                <strong>${escapeHtml(item.label || item.id)}</strong>
                <p>${escapeHtml(item.detail || "")}</p>
              </article>
            `).join("")}</div>
          </section>
        `).join("")}
      </div>
      <details class="report-dfa-transitions">
        <summary>${ui(`\u67e5\u770b\u5168\u90e8 ${transitions.length} \u6761\u5185\u90e8\u8f6c\u79fb`, `View all ${transitions.length} internal transitions`)}</summary>
        <div>${transitions.map((item) => `
          <article><strong>${escapeHtml(item.source)} → ${escapeHtml(item.target)}</strong><span>${escapeHtml(item.condition || "TRUE")}</span>${item.support_documents ? `<small>${ui(`${Number(item.support_documents).toLocaleString()} \u7bc7\u5173\u8054\u652f\u6301`, `${Number(item.support_documents).toLocaleString()} linked supporting documents`)}</small>` : ""}</article>
        `).join("")}</div>
      </details>
      ${patterns.length ? `
        <details class="report-dfa-patterns">
          <summary>${ui(`\u67e5\u770b ${patterns.length} \u79cd\u5173\u8054\u8bad\u7ec3\u5e8f\u5217`, `View ${patterns.length} associated training sequences`)}</summary>
          <div>${patterns.map((pattern, index) => `
            <article><span>P${String(index + 1).padStart(2, "0")}</span><strong>${(pattern.states || []).map((item) => escapeHtml(item)).join(" → ")}</strong><small>${Number(pattern.documents || 0).toLocaleString()} ${ui("\u7bc7", "documents")} · ${(Number(pattern.frequency || 0) * 100).toFixed(2)}%</small></article>
          `).join("")}</div>
        </details>
      ` : ""}
    </section>
  `;
}

function modelEvidenceLabel(stats) {
  if (!stats) return "";
  const msg = [ui(`\u6a21\u578b\u5df2\u63a5\u6536 ${stats.cards} \u4efd\u8bc1\u636e`, `${stats.cards} evidence items sent to the model`)];
  if (stats.news) msg.push(ui(`\u533a\u95f4\u65b0\u95fb ${stats.news} \u6761`, `${stats.news} in-period news items`));
  if (stats.prior_news) msg.push(ui(`\u671f\u524d\u65b0\u95fb ${stats.prior_news} \u6761`, `${stats.prior_news} earlier news items`));
  if (stats.reading_batches) msg.push(ui(`\u5206 ${stats.reading_batches} \u6279\u9605\u8bfb\u540e\u6c47\u603b`, `${stats.reading_batches} batches synthesized`));
  return msg.join(" · ");
}

function reviewNotes(section) {
  const flags = section.validation?.warnings || [];
  if (!flags.length) return "";
  const labels = {
    unsupported_number: ui("\u6570\u503c\u6216\u5355\u4f4d\u9700\u6838\u5bf9","Check figure or unit"),
    unknown_date: ui("\u65e5\u671f\u9700\u6838\u5bf9","Check date"),
    unknown_month: ui("\u6708\u4efd\u9700\u6838\u5bf9","Check month"),
    direction_conflict: ui("\u6da8\u8dcc\u65b9\u5411\u9700\u6838\u5bf9","Check direction"),
    unverified_personnel: ui("\u4eba\u4e8b\u53d8\u52a8\u53ef\u5bf9\u7167\u516c\u53f8\u516c\u544a","Check personnel changes against issuer announcements"),
    unsupported_causality: ui("\u8bf7\u533a\u5206\u65f6\u95f4\u5148\u540e\u4e0e\u56e0\u679c\u5173\u7cfb","Check the causal interpretation"),
    unverified_absence: ui("\u8bf7\u6838\u5bf9\u6301\u4ed3\u62ab\u9732\u8303\u56f4","Check holdings coverage"),
    unsupported_supply_trend: ui("\u4f9b\u9700\u53d8\u5316\u9700\u6838\u5bf9\u57fa\u671f","Check the comparison period"),
    missing_evidence: ui("\u672c\u8282\u6ca1\u6709\u76f4\u63a5\u7ed1\u5b9a\u7684\u8bc1\u636e","No evidence bound directly to this section"),
    review_unavailable: ui("\u81ea\u52a8\u6838\u5bf9\u672a\u5b8c\u6210","Automated review unavailable")
  };
  return `<details class="source-review"><summary>${ui(`${flags.length} \u5904\u5f85\u590d\u6838 · \u539f\u6587\u5df2\u4fdd\u7559`, `${flags.length} review notes · Original text retained`)}</summary>
    <ol>${flags.map(flag => `<li><b>${escapeHtml(labels[flag.reason] || ui("\u8bf7\u6838\u5bf9\u539f\u59cb\u8bc1\u636e","Check source"))}</b>
    ${flag.text ? `<span>${escapeHtml(flag.text)}</span>` : ""}</li>`).join("")}</ol></details>`;
}

function validationLabel(section) {
  const reason = section.validation?.fallback_reason;
  if (reason==="revision_missing") return ui("\u6a21\u578b\u672a\u8fd4\u56de\u672c\u8282\u4fee\u8ba2，\u4fdd\u7559\u4e0a\u4e00\u7248\u6b63\u6587","No revised text returned. Previous version retained.");
  if (reason==="revision_rejected") return ui("\u4fee\u8ba2\u672a\u901a\u8fc7\u6838\u9a8c，\u4fdd\u7559\u4e0a\u4e00\u7248\u6b63\u6587","Revision failed validation. Previous text retained.");
  const labels = {
    missing_section:ui("\u6a21\u578b\u672a\u8fd4\u56de\u8be5\u8282","Section missing from model output"),
    missing_evidence:ui("\u7f3a\u5c11\u672c\u8282\u8bc1\u636e","Missing section evidence"),
    no_valid_sentences:ui("\u6b63\u6587\u672a\u901a\u8fc7\u8bc1\u636e\u6838\u9a8c","No usable sentences after validation"),
    invalid_content:ui("\u6a21\u578b\u672a\u8fd4\u56de\u53ef\u7528\u6b63\u6587","Unusable model output")
  };
  if (reason) return ui("\u672c\u8282\u4f7f\u7528\u672c\u5730\u8bc1\u636e\u6458\u8981","Local evidence summary")+" · "+(labels[reason] || labels.invalid_content);
  const count = section.validation?.rejected?.length;
  return count ? ui(`\u5df2\u6ee4\u9664 ${count} \u53e5\u7f3a\u5c11\u4f9d\u636e\u7684\u5185\u5bb9`, `Unsupported sentences removed · ${count}`) : "";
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
          ${escapeHtml(section.order || index + 1)}. ${escapeHtml(section.label || ui("\u62a5\u544a\u7247\u6bb5", "Report Section"))}
          ${hasInternalDfa ? `<small class="report-dfa-hint">◇ ${ui(expanded ? "\u6536\u8d77\u6bb5\u843d\u6267\u884c\u8f68\u8ff9" : "\u67e5\u770b\u6bb5\u843d\u6267\u884c\u8f68\u8ff9", expanded ? "Collapse Section Trace" : "View Section Trace")}</small>` : ""}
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
  els.primaryKicker.textContent = hasCompleteRevision ? ui("\u539f\u59cb\u7248\u672c · V1","Original · V1") : ui("\u7814\u7a76\u62a5\u544a","Research report");
  els.primaryTitle.textContent = analysis.domain || ui("\u62a5\u544a\u6b63\u6587","Report");
  const blocked = analysis.report_status==="blocked";
  els.copyReport.hidden = els.downloadReport.hidden = blocked;
  document.getElementById("reportOutline").innerHTML = blocked ? "" : sections.map((s,i)=>
    `<button type="button" data-paragraph="${i}"><b>${String(i+1).padStart(2,"0")}</b>${escapeHtml(s.label)}</button>`).join("");
  els.reportMeta.innerHTML = [
    analysis.constraints?.time_range?.replace(" to "," — ") || analysis.date,
    ui(`${sections.length} \u4e2a\u7ae0\u8282`,`${sections.length} sections`),
    analysis.constraints?.report_length && !analysis.query_context?.offline && analysis.runtime?.data_source !== "demo"
      ? `${analysis.constraints.report_length.label} · ${analysis.constraints.report_length.min}–${analysis.constraints.report_length.max} ${analysis.constraints.report_length.unit === "words" ? "words" : "\u5b57"}`
      : "",
    analysis.generation_summary?.attempted ? ui(`\u6a21\u578b\u6b63\u6587 ${analysis.generation_summary.model_sections}/${sections.length} \u8282`,`Model text ${analysis.generation_summary.model_sections}/${sections.length}`)
      : analysis.query_context && analysis.query_context.offline ? ui("\u79bb\u7ebf\u6f14\u793a · \u672c\u5730\u6458\u8981","Offline demo · Local summary") : ""
  ].filter(Boolean).map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  els.reportProgress.textContent = analysis.report_status==="partial" || analysis.generation_summary?.failed
    ? evidenceBindingStatusLabel(analysis) : gaps.length ? ui("\u8bc1\u636e\u5f85\u8865\u5145","Evidence needed")
    : analysis.query_context && !analysis.generation_summary?.model_sections ? ui("\u672c\u5730\u8bc1\u636e\u6458\u8981","Local evidence summary") : ui("\u5b8c\u6574\u62a5\u544a","Complete report");

  if (analysis.replay) {
    els.primaryTitle.textContent = "NVIDIA vs. Nasdaq";
    els.reportProgress.textContent = "Public rerun";
    els.primaryKicker.textContent = "Macro DFA · Edited example";
  }
  const links = bindingView.model(analysis);
  if (analysis.report_status === "blocked" && analysis.runtime?.execution_mode==="online") {
    const halt=analysis.routing?.stop || analysis.evidence_steps?.at(-1)?.stop_reason;
    const trace=evidenceTrace.build(links);
    els.reportProgress.textContent = sections.length ? "Partial draft · stopped" : "Stopped";
    els.reportPreview.className = "report-preview";
    els.reportPreview.innerHTML='<aside class="record-note" role="alert"><b>'+escapeHtml(halt?.label||"Stopped")+
      '</b> · '+escapeHtml(halt?.detail||"No supported continuation.")+'</aside>'+
      sections.map((section,index)=>reportSectionHtml(section,index,"v1",links,trace)).join("");
    return;
  }
  if (analysis.report_status === "blocked") {
    const labels = sections.map((section) => section.label).filter(Boolean);
    els.reportProgress.textContent = "\u672a\u751f\u6210";
    els.reportPreview.className = "report-preview";
    els.reportPreview.innerHTML = `
      <section class="report-blocked" role="alert">
        <span class="report-blocked-code">${escapeHtml(blockedLabel(analysis))}</span>
        <h4>\u62a5\u544a\u6b63\u6587\u672a\u751f\u6210</h4>
        <p>${escapeHtml(evidenceProblem(analysis))}</p>
        ${analysis.routing?.stop?.detail?`<p>${escapeHtml(analysis.routing.stop.detail)}</p>`:""}
        <dl>
          <div><dt>\u63d0\u4f9b\u65b9\u8bc1\u636e\u53ef\u7528</dt><dd>${links.cards.length} \u6761</dd></div>
          <div><dt>\u8ba1\u5212\u7ae0\u8282</dt><dd>${sections.length} \u4e2a</dd></div>
        </dl>
        <div class="report-blocked-sections">${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join("")}</div>
      </section>`;
    els.reportPreview.insertAdjacentHTML("beforeend",bindingView.sectionButton(links,sections[0]?.node_id));
    return;
  }

  els.reportPreview.className = "report-preview";
  const failure = analysis.generation_summary?.failure_code;
  const modelNotice = failure ? `<aside class="model-request-notice" role="status">
    <span>${ui("\u6b63\u6587\u6a21\u578b\u8bf7\u6c42\u5931\u8d25，\u4ee5\u4e0b\u4e3a\u672c\u5730\u8bc1\u636e\u6458\u8981。","Model request failed. Showing local evidence summaries.")}
    ${/^\d{3}$/.test(failure) ? "HTTP "+failure : ""}</span>
    <button class="trace-chip" type="button" data-switch-writer>${ui("\u68c0\u67e5\u6b63\u6587\u6a21\u578b","Check writing model")}</button>
  </aside>` : "";
  const trace=evidenceTrace.build(links);
  const replayNote = analysis.replay
    ? '<aside class="record-note"><b>Updated example</b> · Edited text with public sources. The saved run tested a ' + Number(analysis.replay.threshold) + '% cutoff against the absolute WTI return. Use Sub-DFA to inspect both outcomes. The <a href="https://www.youtube.com/watch?v=7jqls7QMEUM&amp;t=94s" target="_blank" rel="noopener noreferrer">original video</a> shows an earlier structural route.</aside>'
    : "";
  els.reportPreview.innerHTML = replayNote + modelNotice + evidenceTrace.reportBanner(trace) +
    sections.map((section, index) => reportSectionHtml(section, index, "v1", links,trace)).join("");
}

function markdownForSections(sections, { title, version = "", instruction = "" } = {}) {
  if (!Array.isArray(sections) || !sections.length) return "";
  const versionLabel = version ? ` · V${version}` : "";
  const lines = [
    `# ${title || `${state.analysis?.domain || "AutoLogic"}\u7814\u7a76\u62a5\u544a`}${versionLabel}`,
    "",
    `- \u751f\u6210\u65e5\u671f：${state.analysis?.date || new Date().toISOString().slice(0, 10)}`,
    `- \u62a5\u544a\u9700\u6c42：${state.analysis?.query || state.activeQuery}`
  ];
  if (instruction) lines.push(`- \u8c03\u6574\u8981\u6c42：${instruction}`);
  const gaps = state.analysis?.evidence_summary?.gaps || [];
  if (gaps.length) {
    lines.push("", "## \u5f85\u8865\u5145\u8bc1\u636e", "", ...gaps.map((gap) => `- ${gap.label}。${gap.detail}`));
  }
  lines.push("", "---", "");
  const trace=evidenceTrace.build(bindingView.model(state.analysis),version || 1);
  const byNode=new Map(trace.rows.map(item=>[item.row.id,item]));
  sections.forEach((section, index) => {
    lines.push(`## ${section.order || index + 1}. ${section.label || "\u62a5\u544a\u7ae0\u8282"}`, "", section.content || "", "");
    const item=byNode.get(String(section.node_id));
    if(item?.cited.length) lines.push(ui("\u6b63\u6587\u5f15\u7528","Cited sources")+"　"+item.cited.map(c=>c.ref).join(" · "),"");
    if(item?.matched.length) lines.push(ui("\u6587\u672c\u5339\u914d（\u65e0\u539f\u59cb\u5f15\u7528\u8bb0\u5f55）","Text matches (no original citation log)")+"　"+item.matched.map(c=>c.ref).join(" · "),"");
  });
  const sources=trace.sources;
  if (sources.length) lines.push("## " + ui("\u8bc1\u636e\u6765\u6e90","Sources"),"");
  // Keep one entry per catalog ID. Per-section pointers never duplicate the source list.
  for(const [group,heading] of [[trace.cited,ui("\u6b63\u6587\u5f15\u7528","Cited sources")],[trace.matched,ui("\u6587\u672c\u5339\u914d","Text matches")],[trace.rest,evidenceTrace.restLabel(trace)]]) {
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
  if (earlier.length) lines.push("", "## "+ui("\u671f\u524d\u65b0\u95fb（\u80cc\u666f）","Earlier news (context)"),"",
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
  showReportFeedback(ui("\u5df2\u4e0b\u8f7d","Downloaded"));
}

function revisionMarkdown(revision) {
  return markdownForSections(revision.sections, {
    title: `${state.analysis?.domain || "AutoLogic"}\u4fee\u8ba2\u62a5\u544a`,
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
  els.apiStatus.textContent = ui("\u6b63\u5728\u6309\u8981\u6c42\u8c03\u6574\u62a5\u544a", "Revising Report as Requested");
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
      throw new Error("\u6a21\u578b\u672a\u8fd4\u56de\u5b8c\u6574\u62a5\u544a，\u8bf7\u91cd\u65b0\u53d1\u9001\u8c03\u6574\u8981\u6c42");
    }
    state.response = { ...state.response, ai_used: data.ai_used, model: data.model };
    revision.status = "complete";
    revision.sections = data.report_sections;
    revision.model = data.model;
    const displayModel = modelDisplayName(data.model) || ui("\u5f53\u524d\u6a21\u578b", "The current model");
    els.modelRuntime.textContent = displayModel;
    revision.message = data.ai_used
      ? ui(
        `\u5df2\u4f7f\u7528 ${displayModel} \u751f\u6210\u5b8c\u6574 V${revision.version}，V${revision.version - 1} \u7ee7\u7eed\u4fdd\u7559。`,
        `${displayModel} generated V${revision.version}. V${revision.version - 1} is preserved.`
      )
      : ui(
        `\u672c\u6b21\u672a\u91c7\u7528\u6a21\u578b\u4fee\u8ba2\u6587\u5b57，\u4fdd\u7559 V${revision.version - 1} \u7684\u539f\u6587。`,
        `No new model text was accepted. The prose from V${revision.version - 1} was retained.`
      );
    if (data.ai_used && data.report_sections[0]?.model_input) {
      revision.message += " " + modelEvidenceLabel(data.report_sections[0].model_input);
    }
    renderRevisionThread();
    renderReport();
    resultViews.live();
    els.reportProgress.textContent = ui("\u539f\u59cb\u7248\u672c · \u5df2\u4fdd\u7559", "Original Version · Preserved");
    els.apiStatus.textContent = data.ai_used
      ? ui(`\u8c03\u6574\u5b8c\u6210 · ${displayModel}`, `Revision Complete · ${displayModel}`)
      : ui("\u6a21\u578b\u672a\u8fd4\u56de\u4fee\u8ba2 · \u4fdd\u7559\u539f\u6587", "No revision returned · Previous text retained");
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
    els.reportProgress.textContent = ui(`\u91cd\u5199\u5931\u8d25：${error.message}`, `Revision failed: ${error.message}`);
    els.apiStatus.textContent = ui("\u8c03\u6574\u5931\u8d25", "Revision Failed");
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
      condition_label: String(edge.condition_label || edge.label || "\u7a33\u5b9a\u8f6c\u79fb"),
      predicate: String(edge.predicate || (edge.direct ? "TRUE" : "user.condition")),
      support_documents: Number(edge.support_documents || 0),
      origin: "system"
    }))
  };
}

function defaultMyDfaName(domain) {
  return (DFA_DOMAIN_LABELS[domain] || domain) + " · " + ui("\u6211\u7684 DFA","My DFA");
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
  els.saveMyDfa.textContent = ui("\u4fdd\u5b58\u7ed3\u6784 · \u672a\u4fdd\u5b58","Save structure · Unsaved");
  els.myDfaSummary.textContent = ui("\u6b63\u5728\u7f16\u8f91\u7528\u6237\u526f\u672c；\u4fee\u6539\u5c1a\u672a\u4fdd\u5b58\u5230\u672c\u673a。","You have unsaved changes to your copy.");
}

function renderMyDfaLibrary() {
  els.myDfaCount.textContent = String(state.myDfas.length);
  els.myDfaList.innerHTML = state.myDfas.length ? state.myDfas.map((dfa) => `
    <button type="button" data-my-dfa-id="${escapeHtml(dfa.id)}" class="${dfa.id === state.activeMyDfaId ? "active" : ""}">
      <strong>${escapeHtml(myDfaText.name(dfa) || ui("\u672a\u547d\u540d DFA","Untitled DFA"))}</strong>
      <span>${escapeHtml(DFA_DOMAIN_LABELS[dfa.baseDomain] || dfa.baseDomain || ui("\u81ea\u5b9a\u4e49","Custom"))} · ${ui("\u5df2\u4fdd\u5b58","Saved")} · ${(dfa.nodes || []).length} ${ui("\u72b6\u6001","states")} · ${(dfa.edges || []).length} ${ui("\u8f6c\u79fb","transitions")}</span>
    </button>
  `).join("") : '<div class="my-dfa-list-empty">\u5c1a\u672a\u5bfc\u5165\u5782\u7c7b\u7ed3\u6784</div>';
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
    els.myDfaNodeEditor.innerHTML = '<div class="my-dfa-inspector-empty">\u70b9\u51fb\u7ed3\u6784\u56fe\u4e2d\u7684\u8282\u70b9\u5f00\u59cb\u7f16\u8f91</div>';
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
    <header><div><span>${escapeHtml(node.id)}</span><strong>${escapeHtml(node.label || node.id)}</strong></div><small>${root ? "\u5165\u53e3\u8282\u70b9" : "\u6bb5\u843d\u8282\u70b9"}</small></header>
    <label><span>\u8282\u70b9\u540d\u79f0</span><input data-my-dfa-node-field="label" type="text" maxlength="60" value="${escapeHtml(node.label || "")}" /></label>
    ${link ? `<label class="my-dfa-section-source"><span>${ui("\u8fde\u63a5\u8d77\u70b9","Connect from")}</span><select id="myDfaSectionSource" data-i18n-skip>${sourceOptions}</select></label>` : ""}
    <label><span>\u5199\u4f5c\u89c4\u5219</span><textarea data-my-dfa-node-field="guideline" rows="5" placeholder="\u63cf\u8ff0\u8be5\u6bb5\u843d\u5e94\u8be5\u5982\u4f55\u751f\u6210">${escapeHtml(node.guideline || "")}</textarea></label>
    <label><span>\u6750\u6599\u8981\u6c42 <small>\u6bcf\u884c\u4e00\u9879</small></span><textarea data-my-dfa-node-field="materials" rows="6" placeholder="\u4ef7\u683c\u8d70\u52bf (market.price)">${escapeHtml((node.materials || []).join("\n"))}</textarea></label>
    <button data-my-dfa-node-action="delete" type="button" ${root ? "disabled" : ""}>\u5220\u9664\u8be5\u6bb5\u843d\u8282\u70b9</button>
  `;
}

function renderMyDfaEdges(draft = myDfaText.view(state.myDfaDraft)) {
  if (!draft) return;
  const labelById = Object.fromEntries(draft.nodes.map((node) => [node.id, node.label || node.id]));
  els.myDfaEdgeCount.textContent = ui(`${draft.edges.length} \u6761`, `${draft.edges.length} ${draft.edges.length === 1 ? "transition" : "transitions"}`);
  els.myDfaEdgeList.innerHTML = draft.edges.length ? draft.edges.map((edge,index) => `
    <article>
      <div><strong>${escapeHtml(edge.source)} → ${escapeHtml(edge.target)}</strong><span>${escapeHtml(labelById[edge.source] || edge.source)} → ${escapeHtml(labelById[edge.target] || edge.target)}</span></div>
      <p>${escapeHtml(edge.condition_label || ui("\u7a33\u5b9a\u8f6c\u79fb","Stable transition"))}</p>
      <label class="dfa-priority">${ui("\u4f18\u5148\u7ea7","Priority")} <input type="number" min="1" max="9999" step="1" data-edge-priority="${index}" value="${Number(edge.priority)||index+1}"></label>
      <button type="button" data-my-dfa-edge-remove="${escapeHtml(edge.id)}" title="${ui("\u5220\u9664\u8fd9\u6761\u8f6c\u79fb","Remove transition")}" aria-label="${ui("\u5220\u9664\u8f6c\u79fb","Remove transition")} ${escapeHtml(edge.source)} → ${escapeHtml(edge.target)}">×</button>
    </article>
  `).join("") : '<div class="my-dfa-edge-empty">\u6682\u65e0\u72b6\u6001\u8f6c\u79fb</div>';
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
  els.myDfaSvg.setAttribute("aria-label", ui("\u7528\u6237 DFA","My DFA graph"));
  els.myDfaEmpty.hidden = Boolean(draft);
  els.myDfaEditor.hidden = !draft;
  if (!draft) {
    els.myDfaSummary.textContent = "\u4ece\u7cfb\u7edf\u5782\u7c7b\u5bfc\u5165\u526f\u672c，\u81ea\u4e3b\u8c03\u6574\u6bb5\u843d\u72b6\u6001\u4e0e\u8f6c\u79fb\u7ed3\u6784。";
    return;
  }
  if (!draft.nodes.some(node => node.id===state.myDfaSelectedNodeId)) state.myDfaSelectedNodeId=draft.nodes[0]?.id;
  const name = myDfaText.name(draft);
  if (els.myDfaName.value !== name) els.myDfaName.value = name;
  els.saveMyDfa.textContent = state.myDfaDirty ? ui("\u4fdd\u5b58\u7ed3\u6784 · \u672a\u4fdd\u5b58","Save structure · Unsaved") : ui("\u4fdd\u5b58\u7ed3\u6784","Save Structure");
  const counts = ui(`\u7528\u6237\u526f\u672c · ${draft.nodes.length} \u4e2a\u72b6\u6001 · ${draft.edges.length} \u6761\u8f6c\u79fb`,
    `User Copy · ${draft.nodes.length} states · ${draft.edges.length} transitions`);
  els.myDfaSummary.textContent = [DFA_DOMAIN_LABELS[draft.baseDomain] || draft.baseDomain, counts,
    state.myDfaDirty && ui("\u6709\u672a\u4fdd\u5b58\u4fee\u6539","Unsaved changes")].filter(Boolean).join(" · ");
  renderMyDfaMetrics(draft);
  drawMyDfa(draft);
  renderMyDfaNodeEditor(draft, relabel);
  renderMyDfaEdges(draft);
}

function renderMyDfaMetrics(draft) {
  const count = draft.nodes.filter(node => node.type !== "root").length;
  const materials = draft.nodes.reduce((sum, node) => sum + (node.materials || []).length, 0);
  els.myDfaMetrics.innerHTML = [
    [ui("\u57fa\u7840\u5782\u7c7b","Base domain"), DFA_DOMAIN_LABELS[draft.baseDomain] || draft.baseDomain],
    [ui("\u6bb5\u843d\u72b6\u6001","Sections"), ui(`${count} \u4e2a`, String(count))],
    [ui("\u72b6\u6001\u8f6c\u79fb","Transitions"), ui(`${draft.edges.length} \u6761`, String(draft.edges.length))],
    [ui("\u6750\u6599\u89c4\u5219","Material rules"), ui(`${materials} \u9879`, String(materials))]
  ].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("");
}

async function importMyDfaDomain() {
  if (state.myDfaDirty && !window.confirm(ui("\u5bfc\u5165\u4f1a\u653e\u5f03\u5f53\u524d\u672a\u4fdd\u5b58\u7684\u4fee\u6539，\u662f\u5426\u7ee7\u7eed？","Importing will discard unsaved changes. Continue?"))) return;
  const domain = els.myDfaDomain.value;
  els.importMyDfa.disabled = true;
  els.importMyDfa.textContent = ui("\u6b63\u5728\u5bfc\u5165…","Importing…");
  const title = DFA_DOMAIN_LABELS[domain] || domain;
  els.myDfaSummary.textContent = ui(`\u6b63\u5728\u8bfb\u53d6${title}\u7cfb\u7edf\u6a21\u677f。`, `Loading the ${title} template…`);
  try {
    const preview = await apiPost("/pipeline/preview", {
      query: "\u7528\u6237 DFA \u5de5\u4f5c\u533a\u5782\u7c7b\u6a21\u677f\u5bfc\u5165",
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
    els.myDfaSummary.textContent = ui("\u5bfc\u5165\u5931\u8d25：","Import failed: ") + error.message;
  } finally {
    els.importMyDfa.disabled = false;
    els.importMyDfa.textContent = "\u5bfc\u5165\u4e3a\u6211\u7684 DFA";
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
    els.myDfaSummary.textContent = ui("\u8f6c\u79fb\u8d77\u70b9\u548c\u7ec8\u70b9\u5fc5\u987b\u662f\u4e24\u4e2a\u4e0d\u540c\u8282\u70b9。","Choose different source and target nodes.");
    return;
  }
  const condition = els.myDfaEdgeCondition.value.trim() || "\u7a33\u5b9a\u76f4\u63a5\u8f6c\u79fb";
  draft.edges.push({
    id: `U${Date.now()}`,
    priority:draft.edges.length+1,
    source,
    target,
    condition_label: condition,
    predicate: condition === "\u7a33\u5b9a\u76f4\u63a5\u8f6c\u79fb" ? "TRUE" : "user.condition",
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
  if (!draft || !window.confirm(ui(`\u786e\u5b9a\u5220\u9664“${draft.name}”\u5417？\u7cfb\u7edf\u539f\u59cb\u6a21\u677f\u4e0d\u4f1a\u53d7\u5f71\u54cd。`, `Delete “${myDfaText.name(draft)}”? The system template will be kept.`))) return;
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
  if (state.myDfaDirty && !window.confirm(ui("\u5f53\u524d DFA \u6709\u672a\u4fdd\u5b58\u4fee\u6539，\u786e\u5b9a\u653e\u5f03\u5e76\u5173\u95ed\u5417？","Discard unsaved changes and close My DFA?"))) return;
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
  els.dfaRuntime.textContent = runtime.library?.name || (runtime.dfa_source === "user" ? ui("\u6211\u7684 DFA", "My DFA") : (runtime.rebuilt ? ui("\u672c\u6b21\u91cd\u5efa", "Rebuilt for this run") : ui("\u590d\u7528\u7f13\u5b58", "Cache reused")));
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
    els.runTitle.textContent = "\u62a5\u544a\u672a\u751f\u6210";
    els.runSubtitle.textContent = evidenceProblem(state.analysis);
    els.runBadge.textContent = blockedLabel(state.analysis);
    els.runBadge.className = "run-badge error";
    els.apiStatus.textContent = blockedLabel(state.analysis)+" · "+ui("\u67e5\u770b\u5904\u7406\u5efa\u8bae","Review guidance");
    els.apiStatus.classList.add("error");
  } else {
    const demoEvidence = (state.analysis.runtime?.evidence || state.analysis.runtime?.ifind)?.mode === "demo-snapshot";
    els.runBadge.textContent = evidenceBindingStatusLabel(state.analysis);
    els.runBadge.className = `run-badge ${partial ? "running" : "complete"}`;
    const generation = state.analysis.generation_summary;
    els.apiStatus.textContent = generation?.interrupted ? ui("\u751f\u6210\u8fde\u63a5\u4e2d\u65ad · \u4ec5\u663e\u793a\u9884\u89c8","Stream interrupted · preview only")
      : generation?.failed || generation?.skip_reason==="missing_key" ? evidenceBindingStatusLabel(state.analysis)
      : generation?.attempted && generation.local_sections ? ui(`\u6a21\u578b\u6b63\u6587 ${generation.model_sections} \u8282 · \u672c\u5730\u6458\u8981 ${generation.local_sections} \u8282`,`Model text ${generation.model_sections} · Local summaries ${generation.local_sections}`)
      : state.analysis?.query_context && !state.response?.ai_used
      ? ui("\u672c\u5730\u8bc1\u636e\u6458\u8981","Local evidence summary") + (partial ? ui(" · \u90e8\u5206\u8bc1\u636e\u7f3a\u5931"," · Evidence gaps") : "")
      : partial
      ? "\u62a5\u544a\u5df2\u751f\u6210 · \u6709\u8bc1\u636e\u5f85\u8865\u5145"
      : state.response?.ai_used
      ? `${ui("\u751f\u6210\u5b8c\u6210","Generation complete")} · ${modelDisplayName(state.response.model)}`
      : state.analysis?.query_context ? ui("\u751f\u6210\u5b8c\u6210 · \u4f9d\u636e\u68c0\u7d22\u7ed3\u679c\u6574\u7406","Complete · Based on retrieved evidence") : demoEvidence ? "\u751f\u6210\u5b8c\u6210 · \u79bb\u7ebf\u6f14\u793a\u8bc1\u636e" : "\u751f\u6210\u5b8c\u6210 · \u672c\u5730\u56de\u9000";
    els.apiStatus.classList.remove("error");
  }
  if (IS_GITHUB_PAGES && state.analysis.replay) {
    els.apiStatus.textContent = "Public rerun";
    els.runBadge.textContent = "Public rerun";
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

async function generateReport(savedQuery = "", sample = false) {
  if (state.busy || (!sample && !writingLibrary.ready())) return;
  const query = savedQuery || composeQuery();
  if (!query) {
    els.query.focus();
    els.apiStatus.textContent = "\u8bf7\u5148\u8f93\u5165\u62a5\u544a\u9700\u6c42";
    return;
  }

  beginRun(query);
  const token = state.playToken;
  const payload = sample && IS_GITHUB_PAGES
    ? {query, language:"en", data_source:"demo", use_ai:false}
    : requestPayload(query);
  try {
    const stream = !IS_GITHUB_PAGES && window.ReadableStream ? globalEvidence.start(payload,token) : null;
    const oneShot=!IS_GITHUB_PAGES && !stream ? apiPost("/reports/generate",payload) : null;
    const preview = await (stream ? stream.preview : oneShot || apiPost("/pipeline/preview", { ...payload, use_ai: false, use_ifind: false }));
    if (token !== state.playToken) return;
    stopPendingClock();
    state.analysis = preview.analysis;
    state.response = { ...preview, ai_used: false };
    renderRuntimeDetail();
    resultViews.sync(false);

    const reportPromise = stream ? stream.result : (oneShot || apiPost("/reports/generate", payload)).then(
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
      ai_error: reportResult.error?.message || "\u62a5\u544a\u6a21\u578b\u6682\u4e0d\u53ef\u7528"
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
    els.runTitle.textContent = "\u751f\u6210\u5931\u8d25";
    els.runSubtitle.textContent = error.message;
    els.runBadge.textContent = "\u5931\u8d25";
    els.runBadge.className = "run-badge error";
    els.reportPreview.className = "report-preview";
    els.reportPreview.innerHTML = `<div class="report-empty">${escapeHtml(error.message)}</div>`;
    resultViews.failed(error.message);
    els.apiStatus.textContent = "\u8fd0\u884c\u5931\u8d25";
    els.apiStatus.classList.add("error");
    updateHistoryRun({ status: "failed", error: error.message });
  }
}

function resetWorkspace() {
  if (state.busy) return;
  if (IS_GITHUB_PAGES) studioExamples.reset();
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
  field("DateLabel").textContent = isSeries ? ui("\u65e5\u671f\u5b57\u6bb5（\u5fc5\u586b）", "Date field (required)") : ui("\u65e5\u671f\u5b57\u6bb5（\u53ef\u9009）", "Date field (optional)");
  field("Date").required = useEndpoint && isSeries;
  field("PriceRow").hidden = !isGold;
  field("Price").required = useEndpoint && isGold;
  field("Instrument").required = useEndpoint && isGold;
  field("KeyParamRow").hidden = !keyByQuery;
  field("KeyParam").required = useEndpoint && keyByQuery && Boolean(field("Key").value.trim());
  const builtIn = els.externalEvidenceKind.querySelector(`option[value="${mode}"]`).textContent.trim();
  field("TypeHint").textContent = (name ? ui(`\u6309「${builtIn}」\u5904\u7406。`, `Processed as ${builtIn}. `) : "") + EVIDENCE_TYPE_HINTS[mode];
  evidenceSources.showExample(mode);
  updateEvidenceRetry();
}

function bindCustomEvidenceTypes() {
  const group = document.getElementById("externalEvidenceCustomTypes");
  group.label = ui("\u6211\u7684\u7c7b\u578b", "My types");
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
      message.textContent = ui("\u6b64\u6d4f\u89c8\u5668\u53ea\u8bb0\u4f4f\u7c7b\u578b\u540d\u79f0\u548c\u5904\u7406\u65b9\u5f0f。", "Only the type name and handling mode are saved in this browser.");
      nameInput.focus();
    }
  }

  function saveType() {
    const name = nameInput.value.trim();
    let error = "";
    if (!name || /[\u0000-\u001f\u007f]/.test(name)) error = ui("\u8bf7\u8f93\u5165\u7c7b\u578b\u540d\u79f0。", "Enter a type name.");
    else if ([...els.externalEvidenceKind.options].some((option) => normalise(option.textContent) === normalise(name))) {
      error = ui("\u5df2\u6709\u540c\u540d\u7c7b\u578b，\u8bf7\u76f4\u63a5\u9009\u7528\u6216\u6362\u4e00\u4e2a\u540d\u79f0。", "That name already exists. Select it or choose another name.");
    } else if (types.length >= 50) error = ui("\u6700\u591a\u53ef\u81ea\u5b9a\u4e49 50 \u79cd\u7c7b\u578b。", "You can add up to 50 types.");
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
    if (!saved) document.getElementById("externalEvidenceTypeHint").textContent += ui(" \u5f53\u524d\u6d4f\u89c8\u5668\u65e0\u6cd5\u4fdd\u5b58，\u672c\u6b21\u4ecd\u53ef\u4f7f\u7528。", " Browser storage is unavailable. This type is usable on this page.");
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
    showReportFeedback(ui("\u5df2\u590d\u5236","Copied"));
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
        .map((section, index) => `${section.order || index + 1}. ${section.label || "\u62a5\u544a\u7ae0\u8282"}\n${section.content || ""}`)
        .join("\n\n");
      await navigator.clipboard.writeText(text);
      const previousText = button.textContent;
      button.textContent = "✓";
      button.title = `V${Number(revision.version || 2)} \u5df2\u590d\u5236`;
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = previousText;
        button.title = `\u590d\u5236 V${Number(revision.version || 2)} \u62a5\u544a`;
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
      domain:[ui("\u9886\u57df\u540d\u79f0（\u53ef\u9009）","Field (optional)"),ui("\u534a\u5bfc\u4f53\u884c\u4e1a\u7814\u7a76","Semiconductors")],
      author:[ui("\u4f5c\u8005\u59d3\u540d","Author"),ui("\u9c8d\u5a01\u5c14","Jerome Powell")],
      institution:[ui("\u673a\u6784\u540d\u79f0","Institution"),ui("\u6b27\u6d32\u592e\u884c","European Central Bank")]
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
      catch (error) { els.uploadDfaSummary.textContent = `\u5f52\u6863\u5931\u8d25：${error.message}`; }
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
  document.querySelector('.dfa-inspector-nav [data-view="node"]').textContent=ui("\u6bb5\u843d\u8bbe\u7f6e","Section settings");
  els.myDfa.addEventListener("click", openMyDfaStudio);
  els.closeMyDfa.addEventListener("click", closeMyDfaStudio);
  els.importMyDfa.addEventListener("click", importMyDfaDomain);
  els.myDfaList.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-my-dfa-id]");
    if (!button || button.dataset.myDfaId === state.activeMyDfaId) return;
    if (state.myDfaDirty && !window.confirm(ui("\u5207\u6362\u4f1a\u653e\u5f03\u5f53\u524d\u672a\u4fdd\u5b58\u4fee\u6539，\u662f\u5426\u7ee7\u7eed？","Discard unsaved changes and switch DFAs?"))) return;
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
if (IS_GITHUB_PAGES) studioExamples.init();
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
      els.apiStatus.textContent=ui("\u5f53\u524d\u670d\u52a1\u672a\u627e\u5230\u8be5\u5386\u53f2\u4efb\u52a1","This saved run is unavailable.");
    }
  },{once:true});
}
window.addEventListener("online", checkApi);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkApi();
});
checkApi();
