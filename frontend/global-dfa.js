(() => {
  "use strict";

  const domains = [
    ["precious_metals", "贵金属 / 有色", "Precious & Non-ferrous Metals"],
    ["etf", "ETF", "ETF"], ["macro", "宏观", "Macro"],
    ["cotton", "棉花", "Cotton"], ["agriculture", "农产品", "Agriculture"]
  ];
  const stages = [
    ["entry", "状态入口", "Entry"], ["material", "材料绑定", "Material bindings"],
    ["evidence", "证据校验", "Evidence checks"], ["event", "证据事件", "Evidence events"],
    ["condition", "条件判断", "Conditions"], ["generation", "段落生成", "Generation"],
    ["validation", "引用复核", "Citation review"], ["output", "输出与传递", "Output"]
  ];
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const formatNumber = (value) => value == null ? "—" : Number(value).toLocaleString();
  const percent = (value) => value == null ? "—" : `${(Number(value) * 100).toFixed(1)}%`;
  const isDirect = (edge) => edge.direct || edge.condition_mode === "direct";

  function labelLines(label) {
    const lines = [""];
    let width = 0;
    for (const char of String(label)) {
      const advance = /[^\x00-\x7f]/.test(char) ? 15 : 8;
      if (width + advance > 190) {
        if (lines.length === 2) {
          lines[1] = `${lines[1].trimEnd()}…`;
          break;
        }
        lines.push("");
        width = 0;
      }
      if (width || char !== " ") {
        lines[lines.length - 1] += char;
        width += advance;
      }
    }
    return lines;
  }

  window.createGlobalDfaViewer = ({ buttons, dialog, get, ui }) => {
    const tabs = {
      get graph() { return ui("状态图", "State graph"); }, get transitions() { return ui("转移清单", "Transitions"); }, get sequences() { return ui("训练序列", "Training sequences"); },
      get overview() { return ui("写作要求", "Writing rules"); }, get internal() { return ui("内部 DFA", "Internal DFA"); }, get links() { return ui("相邻转移", "Connected transitions"); },
      get index() { return ui("状态目录", "State index"); }
    };
    const stageName = new Map(stages.map(([key, zh, en]) => [key, ui(zh, en)]));
    const toggles = (kind, keys) => keys.map((key) => `<button type="button" data-${kind}="${key}" aria-pressed="false">${tabs[key]}</button>`).join("");
    dialog.innerHTML = `
      <div class="global-dfa-overview">
      <header class="global-dfa-header">
        <div><div class="global-dfa-title"><span aria-hidden="true">◇</span><h2 id="globalDfaTitle">${ui("全局写作 DFA", "Global Writing DFA")}</h2></div>
          <p>${ui("按领域查看写作状态、转移条件和段落内部流程。", "Explore writing states, transition rules, and the internal flow of each section.")}</p></div>
        <button type="button" class="lang-compact" data-language-toggle></button>
        <button type="button" class="global-dfa-close" data-dfa-action="close" aria-label="${ui("关闭", "Close")}" autofocus>×</button>
      </header>
      <nav class="global-dfa-domains" aria-label="${ui("报告领域", "Report domains")}">
        ${domains.map(([key, zh, en]) => `<button type="button" data-dfa-domain="${key}" aria-pressed="false">${ui(zh, en)}</button>`).join("")}
      </nav>
      <div class="global-dfa-metrics" aria-label="${ui("结构统计", "Structure metrics")}"></div>
      <div class="global-dfa-message" role="status" hidden></div>
      <div class="global-dfa-quick" hidden>
        <div class="global-dfa-quick-state" aria-live="polite"></div>
        <span>${ui("双击状态进入详情", "Double-click a state to open its details")}</span>
        <button type="button" data-dfa-action="open-state">${ui("打开状态详情", "Open state details")} →</button>
      </div>
      <nav class="global-dfa-mobile" aria-label="${ui("查看面板", "Viewer panels")}">${toggles("dfa-pane", ["index", "graph"])}</nav>
      <div class="global-dfa-workspace" data-pane="graph" hidden>
        <aside class="global-dfa-index" aria-label="${tabs.index}">
          <header><h3>${tabs.index}</h3><span class="global-dfa-index-count"></span></header>
          <input type="search" aria-label="${ui("按名称或编号搜索状态", "Search by state name or ID")}" placeholder="${ui("搜索名称或编号", "Find a name or ID")}">
          <div class="global-dfa-index-list"></div>
        </aside>
        <section class="global-dfa-main" aria-label="${tabs.graph}">
          <nav class="global-dfa-switch main-switch" aria-label="${ui("全局视图", "Global views")}">${toggles("dfa-view", ["graph", "transitions", "sequences"])}</nav>
          <div class="global-dfa-figure">
            <div class="global-dfa-viewport" tabindex="0" aria-label="${ui("可滚动的状态图", "Scrollable state graph")}"><div class="global-dfa-scene"><svg role="group" aria-label="${ui("全局状态与转移", "Global states and transitions")}"></svg></div></div>
            <div class="global-dfa-legend"><span class="conditional">${ui("条件转移", "Conditional")}</span><span class="direct">${ui("直接转移", "Direct")}</span></div>
            <div class="global-dfa-zoom" role="group" aria-label="${ui("缩放状态图", "Graph zoom")}">
              <button type="button" data-dfa-action="zoom-down" aria-label="${ui("缩小", "Zoom out")}">−</button><output></output>
              <button type="button" data-dfa-action="zoom-up" aria-label="${ui("放大", "Zoom in")}">+</button>
              <button type="button" data-dfa-action="fit">${ui("适应窗口", "Fit")}</button>
            </div>
          </div>
          <div class="global-dfa-main-list" hidden></div>
        </section>
      </div>
      <footer class="global-dfa-footer" aria-live="polite"></footer>
      </div>
      <section class="global-dfa-state-page" aria-labelledby="globalDfaStateTitle" hidden>
        <header class="global-dfa-page-nav">
          <button type="button" data-dfa-action="back">← ${ui("返回全局图", "Back to global DFA")}</button>
          <span class="global-dfa-page-domain"></span>
          <button type="button" class="lang-compact" data-language-toggle></button>
          <button type="button" class="global-dfa-close" data-dfa-action="close" aria-label="${ui("关闭", "Close")}">×</button>
        </header>
        <div class="global-dfa-state-title"></div>
        <nav class="global-dfa-switch detail-switch" aria-label="${ui("状态详情视图", "State detail views")}">${toggles("dfa-detail", ["internal", "overview", "links"])}</nav>
        <div class="global-dfa-detail-body"></div>
      </section>`;

    const find = (selector) => dialog.querySelector(selector);
    const metrics = find(".global-dfa-metrics");
    const workspace = find(".global-dfa-workspace");
    const message = find(".global-dfa-message");
    const search = find("input[type=search]");
    const index = find(".global-dfa-index-list");
    const figure = find(".global-dfa-figure");
    const graphList = find(".global-dfa-main-list");
    const viewport = find(".global-dfa-viewport");
    const svg = find("svg");
    const detail = find(".global-dfa-detail-body");
    const overview = find(".global-dfa-overview");
    const statePage = find(".global-dfa-state-page");
    const quick = find(".global-dfa-quick");
    const requests = new Map();
    const remembered = new Map();
    const graphElements = new Map();
    const edgeElements = new Map();
    let currentDomain = domains[0][0];
    let model;
    let selectedId;
    let layout;
    let mainView = "graph";
    let detailView = "internal";
    let internalView = "diagram";
    let neighborsView = "diagram";
    let openEdgeId = null;
    let diagram;
    let overviewPosition;
    let zoom = 1;
    let fit = true;

    function press(attribute, value) {
      dialog.querySelectorAll(`[data-${attribute}]`).forEach((item) => {
        item.setAttribute("aria-pressed", String(item.getAttribute(`data-${attribute}`) === value));
      });
    }

    function loadDomain(domain, language) {
      const params = new URLSearchParams({domain, language}).toString();
      if (!requests.has(params)) {
        requests.set(params, get(`/writing-dfa?${params}`).then((data) => {
          if (data.domain !== domain || !data.template?.nodes?.length) throw new Error(ui("该领域没有可显示的状态。", "No states are available for this domain."));
          return data;
        }).catch((error) => {
          requests.delete(params);
          throw error;
        }));
      }
      return requests.get(params);
    }

    async function switchDomain(domain) {
      const language = window.AutoLogicI18n.language;
      const sameDomain = model?.domain === domain;
      currentDomain = domain;
      press("dfa-domain", domain);
      if (sameDomain && model.language === language) {
        message.hidden = true;
        workspace.hidden = false;
        metrics.hidden = false;
        quick.hidden = false;
        if (fit) fitGraph();
        return;
      }
      if (!sameDomain) {
        message.textContent = ui("正在读取该领域的写作结构…", "Loading the writing structure…");
        message.hidden = false;
        workspace.hidden = metrics.hidden = quick.hidden = true;
      }
      try {
        const data = await loadDomain(domain, language);
        if (currentDomain !== domain || language !== window.AutoLogicI18n.language ||
            model?.domain === domain && model.language === language) return;
        const { nodes, edges } = data.template;
        const keep = model?.domain === domain;
        const position = [index.scrollTop, graphList.scrollTop, detail.scrollTop];
        model = { ...data, language, nodes, edges, nodeById: new Map(nodes.map((node) => [node.id, node])) };
        if (!keep || !model.nodeById.has(selectedId)) {
          selectedId = remembered.get(domain) || nodes.find((node) => node.type !== "root")?.id || nodes[0].id;
          search.value = "";
          fit = true;
        }
        workspace.hidden = false;
        metrics.hidden = false;
        quick.hidden = false;
        message.hidden = true;
        renderMetrics();
        renderGraph(keep ? layout : undefined);
        renderIndex();
        renderSelection();
        showMain(mainView);
        if (!statePage.hidden) renderDetail(keep ? diagram?.snapshot() : null);
        if (keep) [index.scrollTop, graphList.scrollTop, detail.scrollTop] = position;
      } catch (error) {
        if (currentDomain !== domain || language !== window.AutoLogicI18n.language) return;
        message.hidden = false;
        message.innerHTML = `<strong>${ui("暂时无法打开这个领域", "This domain is temporarily unavailable")}</strong><p>${escape(error.message)}</p><button type="button" data-dfa-action="retry">${ui("重新读取", "Try again")}</button>`;
      }
    }

    function renderMetrics() {
      const rows = [
        [ui("全局状态", "Global states"), model.nodes.length],
        [ui("全局转移", "Global transitions"), model.edges.length],
        [ui("内部状态", "Internal states"), model.nodes.reduce((total, node) => total + (node.internal_dfa?.states?.length || 0), 0)],
        [ui("内部转移", "Internal transitions"), model.nodes.reduce((total, node) => total + (node.internal_dfa?.transitions?.length || 0), 0)],
        [ui("历史文档", "Source documents"), model.training.documents],
        [ui("案例文件", "Case files"), model.training.case_files]
      ];
      metrics.innerHTML = rows.map(([label, value]) => `<div><span>${label}</span><strong>${formatNumber(value)}</strong></div>`).join("");
      const footer = [model.source === "demo" ? ui("在线演示结构", "Online demonstration structure") : ui("系统写作结构 · 本地缓存", "System writing structure · Local cache")];
      if (model.automaton.deterministic === true) footer.push(ui("确定性转移", "Deterministic transitions"));
      if (model.training.threshold != null) footer.push(`${ui("训练频率阈值", "Training frequency threshold")} ${percent(model.training.threshold)}`);
      find(".global-dfa-footer").textContent = footer.join("  ·  ");
    }

    const isInitial = (node) => model.automaton.initial_state === node.id || node.type === "root";
    const isFinal = (node) => (model.automaton.final_states || []).includes(node.id);
    const nodeType = (node) => isInitial(node) ? ui("入口", "Entry") : isFinal(node) ? ui("终态", "Final") : ui("段落", "Section");
    const nodeName = (id) => model.nodeById.get(id)?.label || id;

    function renderIndex() {
      const term = search.value.trim().toLowerCase();
      const visible = model.nodes.filter((node) => `${node.id} ${node.label}`.toLowerCase().includes(term));
      find(".global-dfa-index-count").textContent = `${visible.length} / ${model.nodes.length}`;
      index.innerHTML = visible.map((node) => `<button type="button" data-dfa-node="${escape(node.id)}" aria-pressed="${node.id === selectedId}">
        <code>${escape(node.id)}</code><span><strong>${escape(node.label)}</strong><small>${nodeType(node)}${node.frequency != null && !isInitial(node) ? ` · ${percent(node.frequency)}` : ""}</small></span></button>`).join("")
        || `<p class="global-dfa-muted">${ui("没有匹配的状态。", "No matching states.")}</p>`;
    }

    function measureGraph() {
      return dfaGridLayout(model.nodes,model.edges,Math.max(1,viewport.clientWidth-36),
        Math.max(1,viewport.clientHeight-55),228,72);
    }
    function renderGraph(next = measureGraph()) {
      layout = next;
      const { width, height, positions, routes, cardWidth, cardHeight } = layout;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.innerHTML = `<defs>${["direct", "conditional"].map((type) => `<marker id="gdfa-arrow-${type}" class="gdfa-arrow ${type}" viewBox="0 0 9 8" refX="8" refY="4" markerWidth="10" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L9 4L0 8Z"/></marker>`).join("")}</defs>`
        + model.edges.map((edge,i) => {
          if (!routes[i]) return "";
          const type = isDirect(edge) ? "direct" : "conditional";
          return `<g class="gdfa-edge ${type}" data-dfa-edge="${escape(edge.id)}"><title>${escape(edge.condition_label || edge.label || `${edge.source} → ${edge.target}`)}</title><path class="gdfa-line" d="${routes[i]}" marker-end="url(#gdfa-arrow-${type})"/><path class="gdfa-hit" d="${routes[i]}"/></g>`;
        }).join("")
        + model.nodes.map((node) => {
          const point = positions.get(node.id);
          const top = point.y - cardHeight / 2;
          const left = point.x - cardWidth / 2;
          const label = isInitial(node) ? ui("报告任务入口", "Report entry") : node.label;
          const lines = labelLines(label);
          return `<g class="gdfa-node${isInitial(node) ? " initial" : ""}${isFinal(node) ? " final" : ""}" data-dfa-node="${escape(node.id)}" tabindex="0" role="button" aria-label="${escape(`${node.id} ${node.label}`)}"><title>${escape(node.label)}</title>
            <rect x="${left}" y="${top}" width="${cardWidth}" height="${cardHeight}" rx="12"/>
            <text class="gdfa-node-id" x="${left + 15}" y="${top + 20}">${escape(node.id)}</text>
            <text class="gdfa-node-type" x="${left + cardWidth - 15}" y="${top + 20}" text-anchor="end">${nodeType(node)}${node.frequency != null && !isInitial(node) ? ` · ${percent(node.frequency)}` : ""}</text>
            <text class="gdfa-node-label" x="${left + 15}" y="${top + (lines.length > 1 ? 39 : 47)}">${lines.map((line, i) => `<tspan x="${left + 15}" dy="${i ? 17 : 0}">${escape(line)}</tspan>`).join("")}</text></g>`;
        }).join("");
      graphElements.clear();
      edgeElements.clear();
      svg.querySelectorAll("[data-dfa-node]").forEach((element) => graphElements.set(element.dataset.dfaNode, element));
      svg.querySelectorAll("[data-dfa-edge]").forEach((element) => edgeElements.set(element.dataset.dfaEdge, element));
    }

    function renderSelection() {
      for (const [id, element] of graphElements) {
        element.setAttribute("aria-pressed", String(id === selectedId));
        element.classList.toggle("selected", id === selectedId);
      }
      for (const edge of model.edges) {
        const element = edgeElements.get(edge.id);
        element?.classList.toggle("connected", selectedId === edge.target || selectedId === edge.source);
      }
      index.querySelectorAll("[data-dfa-node]").forEach((element) => element.setAttribute("aria-pressed", String(element.dataset.dfaNode === selectedId)));
      const node = model.nodeById.get(selectedId);
      find(".global-dfa-quick-state").innerHTML = `<code>${escape(node.id)}</code><strong>${escape(node.label)}</strong>`;
    }

    function resizeGraph(target, anchor = false) {
      if (!layout || !viewport.clientWidth || !viewport.clientHeight) return;
      const before = svg.getBoundingClientRect();
      const box = viewport.getBoundingClientRect();
      const x = (box.left + box.width / 2 - before.left) / Math.max(1, before.width);
      const y = (box.top + box.height / 2 - before.top) / Math.max(1, before.height);
      zoom = Math.max(0.2, Math.min(2, target));
      svg.setAttribute("width", Math.round(layout.width * zoom));
      svg.setAttribute("height", Math.round(layout.height * zoom));
      find("output").value = `${Math.round(zoom * 100)}%`;
      if (anchor) {
        const after = svg.getBoundingClientRect();
        viewport.scrollLeft += after.left + x * after.width - (box.left + box.width / 2);
        viewport.scrollTop += after.top + y * after.height - (box.top + box.height / 2);
      } else {
        viewport.scrollTo({ left: 0, top: 0 });
      }
    }

    function fitGraph() {
      if (!model || !layout || !viewport.clientWidth || !viewport.clientHeight) return;
      fit = true;
      const next = measureGraph();
      if (layout.cols !== next.cols) {
        renderGraph(next);
        renderSelection();
      }
      resizeGraph(Math.min(1.8, next.fit));
    }

    function transitionCard(edge, open = false) {
      const details = [
        [ui("条件表达式", "Predicate"), edge.predicate ?? (isDirect(edge) ? "TRUE" : null)],
        [ui("条件符号", "Condition symbol"), edge.condition_symbol],
        [ui("优先级", "Priority"), edge.priority],
        [ui("历史支持", "Source documents"), edge.support_documents == null ? null : formatNumber(edge.support_documents)],
        [ui("出现频率", "Frequency"), edge.frequency == null ? null : percent(edge.frequency)]
      ];
      const tags = (label, values) => Array.isArray(values) && values.length ? `<div class="global-dfa-section"><h4>${label}</h4><div class="global-dfa-tags">${values.map((value) => `<code>${escape(value)}</code>`).join("")}</div></div>` : "";
      return `<details class="gdfa-transition" ${open ? "open" : ""}><summary>
        <span class="gdfa-transition-path"><code>${escape(edge.source)} → ${escape(edge.target)}</code><strong>${escape(nodeName(edge.source))} → ${escape(nodeName(edge.target))}</strong></span>
        <span class="gdfa-kind ${isDirect(edge) ? "direct" : "conditional"}">${isDirect(edge) ? ui("直接", "Direct") : ui("条件", "Conditional")}</span>
      </summary><div class="gdfa-transition-body"><p>${escape(edge.condition_label || edge.label || ui("缓存中没有条件文字。", "No condition description in the cache."))}</p><dl>${details.filter(([, value]) => value != null && value !== "").map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>
        ${tags(ui("材料字段", "Evidence fields"), edge.evidence_schema)}${tags(ui("历史证据事件", "Observed evidence events"), edge.top_normalized_events)}
        <div class="global-dfa-jumps">${[edge.source, edge.target].filter((id) => model.nodeById.has(id)).map((id) => `<button type="button" data-dfa-node="${escape(id)}">${ui("查看", "Inspect")} ${escape(id)}</button>`).join("")}</div></div></details>`;
    }

    function sequences(patterns, total) {
      if (!patterns?.length) return `<p class="global-dfa-muted">${ui("缓存中暂无训练序列样例。", "No training sequence examples are available in the cache.")}</p>`;
      const coverage = total > patterns.length ? `<p class="global-dfa-muted">${ui(`显示缓存中的 ${patterns.length} 个代表序列，共识别 ${total} 种。`, `Showing ${patterns.length} cached examples out of ${total} observed patterns.`)}</p>` : "";
      return coverage + `<div class="global-dfa-sequences">${patterns.map((pattern) => `<article><div>${(pattern.states || []).map((name) => {
        const node = model.nodes.find((item) => item.label === name);
        return node ? `<button type="button" data-dfa-node="${escape(node.id)}">${escape(name)}</button>` : `<span>${escape(name)}</span>`;
      }).join('<b aria-hidden="true">→</b>')}</div><small>${ui("历史文档", "Source documents")} ${formatNumber(pattern.documents)} · ${percent(pattern.frequency)}</small></article>`).join("")}</div>`;
    }

    function showMain(view) {
      mainView = view;
      press("dfa-view", view);
      figure.hidden = view !== "graph";
      graphList.hidden = view === "graph";
      if (!model) return;
      if (view === "graph") {
        if (fit) requestAnimationFrame(fitGraph);
        else resizeGraph(zoom);
      } else {
        graphList.innerHTML = view === "transitions"
          ? `<h3>${tabs.transitions} <span>${model.edges.length}</span></h3>${model.edges.map((edge) => transitionCard(edge)).join("") || `<p class="global-dfa-muted">${ui("暂无转移。", "No transitions.")}</p>`}`
          : `<h3>${tabs.sequences}</h3>${sequences(model.template.induction?.top_sequences, model.training.sequence_count)}`;
        graphList.scrollTop = 0;
      }
    }

    function renderDetail(previous) {
      diagram?.destroy();
      diagram = null;
      const node = model.nodeById.get(selectedId);
      const internal = node.internal_dfa || {};
      const states = internal.states || [];
      const links = internal.transitions || [];
      const materials = node.materials || [];
      const before = model.edges.filter((edge) => edge.target === node.id);
      const after = model.edges.filter((edge) => edge.source === node.id);
      const stats = [
        [ui("出现频率", "Frequency"), percent(node.frequency)],
        [ui("历史支持", "Source documents"), formatNumber(node.support_documents)],
        [ui("内部状态 / 转移", "Internal states / transitions"), `${states.length} / ${links.length}`],
        [ui("相邻进入 / 离开", "Incoming / outgoing"), `${before.length} / ${after.length}`]
      ];
      find(".global-dfa-state-title").innerHTML = `<div class="global-dfa-state-heading"><div><code>${escape(node.id)}</code><span>${nodeType(node)}</span></div><h3 id="globalDfaStateTitle">${escape(node.label)}</h3></div><dl>${stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
      press("dfa-detail", detailView);
      detail.dataset.display = "reading";
      if (detailView === "overview") {
        detail.innerHTML = `<div class="global-dfa-reading"><section class="global-dfa-section"><h4>${tabs.overview}</h4><p>${escape(node.guideline || ui("缓存中没有独立写作规则。", "No separate writing rule in the cache."))}</p>
          ${node.source_guideline ? `<details><summary>${ui("原始写作规则", "Original writing rule")}</summary><p>${escape(node.source_guideline)}</p></details>` : ""}</section>
          <section class="global-dfa-section"><h4>${ui("材料要求", "Material requirements")} <span>${materials.length}</span></h4>
          ${materials.length ? `<div class="global-dfa-tags">${materials.map((item) => `<code>${escape(item)}</code>`).join("")}</div>` : `<p class="global-dfa-muted">${ui("无独立材料要求。", "No separate material requirements.")}</p>`}</section>
          ${internal.sequence_patterns?.length ? `<section class="global-dfa-section"><h4>${ui("关联训练序列", "Related training sequences")}</h4>${sequences(internal.sequence_patterns)}</section>` : ""}</div>`;
      } else if (detailView === "internal") {
        const options = [["diagram", ui("转移图", "Transition diagram")], ["states", `${ui("内部状态", "Internal states")} · ${states.length}`], ["links", `${ui("内部转移", "Internal transitions")} · ${links.length}`]];
        detail.innerHTML = detailSwitch("internal", internalView, tabs.internal, options);
        if (internalView === "diagram" && states.length) {
          mountDiagram({ nodes: states, links, stageName, previous });
        } else {
          const content = internalView === "states" ? stateCards(states) : internalView === "links" ? internalLinkCards(states, links) : "";
          detail.insertAdjacentHTML("beforeend", `<div class="global-dfa-reading">${content || `<p class="global-dfa-muted">${ui("缓存中暂无对应的内部明细。", "No corresponding internal records in the cache.")}</p>`}</div>`);
        }
      } else {
        const options = [["diagram", ui("相邻转移图", "Local transition diagram")], ["list", `${tabs.transitions} · ${before.length + after.length}`]];
        detail.innerHTML = detailSwitch("neighbors", neighborsView, tabs.links, options);
        if (neighborsView === "diagram") renderNeighbors(node, before, after, previous);
        else {
          const content = [[ui("进入此状态", "Incoming"), before], [ui("离开此状态", "Outgoing"), after]].map(([label, edges]) => `<section class="global-dfa-section"><h4>${label} <span>${edges.length}</span></h4>${edges.map((edge) => transitionCard(edge, edge.id === openEdgeId)).join("") || `<p class="global-dfa-muted">${ui("无转移。", "No transitions.")}</p>`}</section>`).join("");
          detail.insertAdjacentHTML("beforeend", `<div class="global-dfa-reading global-dfa-neighbor-list">${content}</div>`);
        }
      }
      detail.scrollTop = 0;
    }

    function detailSwitch(kind, selected, label, options) {
      return `<nav class="global-dfa-switch internal-switch" aria-label="${label}">${options.map(([id, title]) => `<button type="button" data-dfa-${kind}="${id}" aria-pressed="${id === selected}">${title}</button>`).join("")}</nav>`;
    }

    function stateCards(states) {
      const groups = new Map();
      for (const item of states) {
        if (!groups.has(item.stage)) groups.set(item.stage, []);
        groups.get(item.stage).push(item);
      }
      return [...groups].map(([stage, items]) => `<section class="gdfa-stage"><h4>${escape(stageName.get(stage) || stage)} <span>${items.length}</span></h4><div>${items.map((item) => `<article><header><code>${escape(item.id)}</code><strong>${escape(item.label)}</strong></header><p>${escape(item.detail)}</p>${item.support_documents != null ? `<small>${ui("历史支持", "Source documents")} ${formatNumber(item.support_documents)}</small>` : ""}</article>`).join("")}</div></section>`).join("");
    }

    function internalLinkCards(states, links) {
      if (!links.length) return "";
      const labels = new Map(states.map((item) => [item.id, item.label]));
      return `<div class="global-dfa-link-grid">${links.map((link) => `<article class="gdfa-internal-link"><code>${escape(link.source)} → ${escape(link.target)}</code><strong>${escape(labels.get(link.source) || link.source)} → ${escape(labels.get(link.target) || link.target)}</strong><p>${escape(link.condition || "—")}</p>${link.support_documents != null ? `<small>${ui("历史支持", "Source documents")} ${formatNumber(link.support_documents)}</small>` : ""}</article>`).join("")}</div>`;
    }

    function mountDiagram(options) {
      detail.dataset.display = "diagram";
      const container = document.createElement("div");
      container.className = "dfa-state-diagram";
      detail.append(container);
      diagram = window.mountDfaStateDiagram({ container, ui, ...options });
    }

    function renderNeighbors(node, before, after, previous) {
      const incoming = [...new Set(before.map((edge) => edge.source))].filter((id) => id !== node.id && model.nodeById.has(id));
      const outgoing = [...new Set(after.map((edge) => edge.target))].filter((id) => id !== node.id && model.nodeById.has(id) && !incoming.includes(id));
      const orderedLayers = [incoming, [node.id], outgoing].filter((layer) => layer.length);
      const nodes = orderedLayers.flatMap((layer) => layer.map((id) => ({ ...model.nodeById.get(id), stage: id === node.id ? "current" : incoming.includes(id) ? "before" : "after" })));
      const edges = [...new Set([...before, ...after])];
      const labels = new Map([["before", ui("进入此状态", "Incoming")], ["current", ui("当前状态", "Current state")], ["after", ui("离开此状态", "Outgoing")]]);
      mountDiagram({ nodes, previous, links: edges, initialId: node.id, initialLink: openEdgeId, orderedLayers, stageName: labels,
        onStateOpen: (id) => openStatePage(id) });
    }

    function showPane(pane) {
      workspace.dataset.pane = pane;
      press("dfa-pane", pane);
      if (pane === "graph" && fit) requestAnimationFrame(fitGraph);
    }

    function selectNode(id) {
      if (!model?.nodeById.has(id)) return;
      selectedId = id;
      remembered.set(currentDomain, id);
      renderSelection();
    }

    function openStatePage(id, { view = "internal", edge = null, trigger = null } = {}) {
      if (!model?.nodeById.has(id)) return;
      if (statePage.hidden) {
        overviewPosition = { x: viewport.scrollLeft, y: viewport.scrollTop, index: index.scrollTop,
          list: graphList.scrollTop, focus: trigger || document.activeElement };
      }
      selectNode(id);
      detailView = view;
      internalView = "diagram";
      neighborsView = "diagram";
      openEdgeId = edge;
      const [, zh, en] = domains.find(([domain]) => domain === currentDomain);
      find(".global-dfa-page-domain").textContent = ui(zh, en);
      overview.hidden = true;
      statePage.hidden = false;
      dialog.setAttribute("aria-labelledby", "globalDfaStateTitle");
      renderDetail();
      find('[data-dfa-action="back"]').focus({ preventScroll: true });
    }

    function backToOverview() {
      diagram?.destroy();
      diagram = null;
      statePage.hidden = true;
      overview.hidden = false;
      dialog.setAttribute("aria-labelledby", "globalDfaTitle");
      if (!overviewPosition || !dialog.open) return;
      const position = overviewPosition;
      const target = position.focus?.getClientRects().length ? position.focus : find('[data-dfa-action="open-state"]');
      target?.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (overview.hidden || !dialog.open) return;
        viewport.scrollTo(position.x, position.y);
        index.scrollTop = position.index;
        graphList.scrollTop = position.list;
      });
    }

    window.addEventListener("autologic:language", () => {
      for (const [key,zh,en] of stages) stageName.set(key,ui(zh,en));
      if (dialog.open) switchDomain(currentDomain);
    });
    const open = () => {
      if (!dialog.open) dialog.showModal();
      switchDomain(currentDomain);
    };
    buttons.forEach((button) => button.addEventListener("click", open));
    search.addEventListener("input", () => model && renderIndex());
    dialog.addEventListener("click", (event) => {
      const control = event.target.closest("[data-dfa-action], [data-dfa-domain], [data-dfa-pane], [data-dfa-view], [data-dfa-detail], [data-dfa-internal], [data-dfa-neighbors], [data-dfa-node], [data-dfa-edge]");
      if (!control) return;
      const { dfaAction, dfaDomain, dfaPane, dfaView, dfaDetail, dfaInternal, dfaNeighbors, dfaNode, dfaEdge } = control.dataset;
      if (dfaAction === "close") dialog.close();
      else if (dfaAction === "back") backToOverview();
      else if (dfaAction === "open-state") openStatePage(selectedId, { trigger: control });
      else if (dfaAction === "retry") switchDomain(currentDomain);
      else if (dfaAction === "fit") fitGraph();
      else if (dfaAction === "zoom-up" || dfaAction === "zoom-down") {
        fit = false;
        resizeGraph(zoom * (dfaAction === "zoom-up" ? 1.2 : 1 / 1.2), true);
      } else if (dfaDomain) switchDomain(dfaDomain);
      else if (dfaPane) showPane(dfaPane);
      else if (dfaView) showMain(dfaView);
      else if (dfaDetail) {
        detailView = dfaDetail;
        renderDetail();
      } else if (dfaInternal) {
        internalView = dfaInternal;
        renderDetail();
        find(`[data-dfa-internal="${dfaInternal}"]`)?.focus({ preventScroll: true });
      } else if (dfaNeighbors) {
        neighborsView = dfaNeighbors;
        renderDetail();
        find(`[data-dfa-neighbors="${dfaNeighbors}"]`)?.focus({ preventScroll: true });
      } else if (dfaNode) {
        if (statePage.hidden) selectNode(dfaNode);
        else openStatePage(dfaNode);
      } else if (dfaEdge) {
        const edge = model.edges.find((item) => item.id === dfaEdge);
        if (edge) openStatePage(edge.source, { view: "links", edge: edge.id, trigger: control });
      }
    });
    const nodeControl = ".gdfa-node[data-dfa-node], .global-dfa-index-list [data-dfa-node]";
    overview.addEventListener("dblclick", (event) => {
      const control = event.target.closest(nodeControl);
      if (control) openStatePage(control.dataset.dfaNode, { trigger: control });
    });
    overview.addEventListener("keydown", (event) => {
      const control = event.target.closest(nodeControl);
      if (!control) return;
      if (event.key === "Enter") {
        event.preventDefault();
        openStatePage(control.dataset.dfaNode, { trigger: control });
      } else if (event.key === " " && svg.contains(control)) {
        event.preventDefault();
        selectNode(control.dataset.dfaNode);
      }
    });
    dialog.addEventListener("cancel", (event) => {
      if (statePage.hidden) return;
      event.preventDefault();
      backToOverview();
    });
    dialog.addEventListener("close", () => {
      if (!statePage.hidden) backToOverview();
    });
    let pan;
    viewport.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0 || event.target.closest("[data-dfa-node], [data-dfa-edge]")) return;
      if (viewport.scrollHeight <= viewport.clientHeight && viewport.scrollWidth <= viewport.clientWidth) return;
      pan = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("panning");
    });
    viewport.addEventListener("pointermove", (event) => {
      if (!pan) return;
      viewport.scrollTo({ left: pan.left + pan.x - event.clientX, top: pan.top + pan.y - event.clientY });
    });
    viewport.addEventListener("lostpointercapture", () => {
      pan = null;
      viewport.classList.remove("panning");
    });
    new ResizeObserver(() => {
      if (fit && dialog.open && mainView === "graph" && !workspace.hidden) fitGraph();
    }).observe(viewport);
    showPane("graph");
  };
})();
