(() => {
  "use strict";

  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const CARD_WIDTH = 146;
  const CARD_HEIGHT = 57;
  const COLUMN_GAP = 29;
  const ROW_GAP = 18;
  const MARGIN = 30;

  function transitionLayers(nodes, links) {
    const remaining = new Map(nodes.map((node) => [node.id, new Set()]));
    for (const { source, target } of links) {
      if (source !== target && remaining.has(source)) remaining.get(target)?.add(source);
    }
    const layers = [];
    while (remaining.size) {
      const ready = [...remaining].filter(([, incoming]) => !incoming.size).map(([id]) => id);
      if (!ready.length) {
        layers.push([...remaining.keys()]);
        break;
      }
      layers.push(ready);
      ready.forEach((id) => remaining.delete(id));
      for (const incoming of remaining.values()) ready.forEach((id) => incoming.delete(id));
    }
    return layers;
  }

  function diagramLayout(nodes, links, maxColumns, orderedLayers) {
    const layers = orderedLayers || transitionLayers(nodes, links);
    const columns = Math.max(1, Math.min(maxColumns, Math.max(...layers.map((ids) => ids.length), 1)));
    const width = MARGIN * 2 + columns * CARD_WIDTH + (columns - 1) * COLUMN_GAP;
    const positions = new Map();
    const bands = [];
    let top = 14;
    layers.forEach((ids, level) => {
      const rows = Math.ceil(ids.length / columns);
      const height = 37 + rows * CARD_HEIGHT + (rows - 1) * ROW_GAP;
      bands.push({ ids, top, height });
      ids.forEach((id, index) => {
        const row = Math.floor(index / columns);
        const rowSize = rows > 1 ? columns : ids.length;
        const widthOfRow = rowSize * CARD_WIDTH + (rowSize - 1) * COLUMN_GAP;
        const left = (width - widthOfRow) / 2 + (index % columns) * (CARD_WIDTH + COLUMN_GAP);
        positions.set(id, { left, x: left + CARD_WIDTH / 2, y: top + 27 + row * (CARD_HEIGHT + ROW_GAP), level, row, rows });
      });
      top += height + 25;
    });
    const routes = links.map(({ source, target }, index) => {
      const from = positions.get(source);
      const to = positions.get(target);
      if (!from || !to) return "";
      if (to.level === from.level + 1) {
        const cross = bands[to.level].top - 10;
        const y1 = from.y + CARD_HEIGHT;
        const x1 = from.row === from.rows - 1 ? from.x : from.left + CARD_WIDTH + COLUMN_GAP / 3;
        const x2 = to.row === 0 ? to.x : to.left + CARD_WIDTH + COLUMN_GAP * 2 / 3;
        // Each path represents one actual transition. Fan-in and fan-out paths share a gutter.
        return `M ${from.x} ${y1} v 7 H ${x1} V ${cross} H ${x2} V ${to.y - 6} H ${to.x} V ${to.y}`;
      }
      const y1 = from.y + CARD_HEIGHT * 0.68;
      const y2 = to.y + CARD_HEIGHT * 0.28;
      const lane = width - 7 - (index % 3) * 5;
      return `M ${from.left + CARD_WIDTH} ${y1} H ${lane} V ${y2} H ${to.left + CARD_WIDTH}`;
    });
    return { width, height: top - 11, bands, positions, routes };
  }

  function shortLabel(label) {
    const lines = [""];
    let width = 0;
    for (const char of String(label)) {
      const advance = /[^\x00-\x7f]/.test(char) ? 12 : 6.5;
      if (width + advance > 118) {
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

  window.mountDfaStateDiagram = ({ container, nodes, links, ui, stageName, initialId, initialLink, orderedLayers, onStateOpen, previous }) => {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const validLinks = links.filter(({ source, target }) => nodeById.has(source) && nodeById.has(target));
    const id = (element) => element.dataset.diagramNode;
    const condition = (link) => link.condition_label || link.condition || link.label || link.predicate || ui("\u6682\u65e0\u6761\u4ef6\u63cf\u8ff0", "No condition description");

    container.innerHTML = `
      <div class="dfa-diagram-toolbar"><span>${ui("\u6cbf\u7bad\u5934\u67e5\u770b\u6d41\u5411，\u70b9\u9009\u72b6\u6001\u6216\u8fde\u7ebf\u67e5\u770b\u6761\u4ef6。", "Follow the arrows and select a state or line to inspect it.")}</span>
        <div role="group" aria-label="${ui("\u56fe\u5f62\u7f29\u653e", "Diagram zoom")}">
          <button type="button" data-diagram-action="out" aria-label="${ui("\u7f29\u5c0f", "Zoom out")}">−</button><output></output>
          <button type="button" data-diagram-action="in" aria-label="${ui("\u653e\u5927", "Zoom in")}">+</button>
          <button type="button" data-diagram-action="width">${ui("\u9002\u5e94\u5bbd\u5ea6", "Fit width")}</button>
          <button type="button" data-diagram-action="all">${ui("\u9002\u5e94\u5168\u56fe", "Fit all")}</button>
        </div>
      </div>
      <div class="dfa-diagram-viewport" tabindex="0" aria-label="${ui("\u53ef\u6eda\u52a8\u7684\u72b6\u6001\u8f6c\u79fb\u56fe", "Scrollable state transition diagram")}">
        <div class="dfa-diagram-scene"><svg role="group" aria-label="${ui("\u72b6\u6001\u53ca\u5176\u8f6c\u79fb", "States and their transitions")}"></svg></div>
      </div>
      <section class="dfa-diagram-inspector" aria-label="${ui("\u5f53\u524d\u56fe\u4e2d\u9009\u4e2d\u9879", "Current diagram selection")}"></section>`;
    const canvas = container.querySelector(".dfa-diagram-viewport");
    const svg = container.querySelector("svg");
    const dock = container.querySelector(".dfa-diagram-inspector");
    const zoomLabel = container.querySelector("output");
    let layout;
    let columns;
    let zoom = previous?.zoom ?? 1;
    let zoomMode = previous?.zoomMode ?? "width";
    let selectedState = nodeById.has(initialId) ? initialId : nodes[0]?.id;
    let selectedEdge = initialLink == null ? -1 : validLinks.findIndex((link) => link.id === initialLink);

    if (previous && nodeById.has(previous.selectedState)) {
      selectedState = previous.selectedState;
      selectedEdge = validLinks[previous.selectedEdge] ? previous.selectedEdge : -1;
    }

    function draw() {
      layout = diagramLayout(nodes, validLinks, columns, orderedLayers);
      svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
      svg.innerHTML = `<defs><marker id="dfa-detail-arrow" viewBox="0 0 9 8" refX="8" refY="4" markerWidth="8" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L9 4L0 8Z" fill="#665483"/></marker></defs>`
        + layout.bands.map(({ ids, top, height }) => {
          const stages = [...new Set(ids.map((id) => stageName.get(nodeById.get(id)?.stage)).filter(Boolean))];
          return `<g class="dfa-diagram-band"><rect x="8" y="${top}" width="${layout.width - 16}" height="${height}" rx="10"/><text x="20" y="${top + 17}">${escape(stages.join(" / "))}</text></g>`;
        }).join("")
        + validLinks.map((link, index) => `<g class="dfa-diagram-edge" data-diagram-edge="${index}"><title>${escape(`${link.source} → ${link.target} · ${condition(link)}`)}</title><path class="dfa-diagram-line" d="${layout.routes[index]}" marker-end="url(#dfa-detail-arrow)"/><path class="dfa-diagram-hit" d="${layout.routes[index]}"/></g>`).join("")
        + nodes.map((node) => {
          const { left, y } = layout.positions.get(node.id);
          const lines = shortLabel(node.label || node.id);
          return `<g class="dfa-diagram-node" data-diagram-node="${escape(node.id)}" data-stage="${escape(node.stage)}" role="button" tabindex="0" aria-label="${escape(`${node.id} ${node.label}`)}"><title>${escape(node.label)}</title>
            <rect x="${left}" y="${y}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="8"/>
            <text class="dfa-diagram-node-id" x="${left + 10}" y="${y + 15}">${escape(node.id)}</text>
            <text class="dfa-diagram-node-label" x="${left + 10}" y="${y + 33}">${lines.map((line, index) => `<tspan x="${left + 10}" dy="${index ? 14 : 0}">${escape(line)}</tspan>`).join("")}</text>
          </g>`;
        }).join("");
      highlight();
    }

    function resize(value, keepCenter = false) {
      const rect = svg.getBoundingClientRect();
      const view = canvas.getBoundingClientRect();
      const pointX = (view.left + view.width * 0.5 - rect.left) / Math.max(1, rect.width);
      const pointY = (view.top + view.height * 0.5 - rect.top) / Math.max(1, rect.height);
      zoom = Math.max(0.16, Math.min(2.4, value));
      svg.setAttribute("width", Math.round(layout.width * zoom));
      svg.setAttribute("height", Math.round(layout.height * zoom));
      zoomLabel.value = `${Math.round(zoom * 100)}%`;
      if (keepCenter) {
        const after = svg.getBoundingClientRect();
        canvas.scrollLeft += after.left + pointX * after.width - (view.left + view.width * 0.5);
        canvas.scrollTop += after.top + pointY * after.height - (view.top + view.height * 0.5);
      }
    }

    function adapt() {
      if (!canvas.clientWidth) return;
      const nextColumns = canvas.clientWidth < 470 ? 2 : canvas.clientWidth < 750 ? 4 : 6;
      if (columns !== nextColumns) {
        columns = nextColumns;
        draw();
      }
      const fitWidth = Math.min(1.06, (canvas.clientWidth - 20) / layout.width);
      if (zoomMode === "width") resize(fitWidth);
      else if (zoomMode === "all") resize(Math.min(fitWidth, (canvas.clientHeight - 20) / layout.height));
      else resize(zoom);
    }

    function highlight() {
      const link = validLinks[selectedEdge];
      svg.querySelectorAll("[data-diagram-node]").forEach((element) => {
        const selected = link ? [link.source, link.target].includes(id(element)) : id(element) === selectedState;
        element.classList.toggle("selected", selected);
        element.setAttribute("aria-pressed", String(selected));
      });
      svg.querySelectorAll("[data-diagram-edge]").forEach((element, index) => {
        const item = validLinks[index];
        element.classList.toggle("selected", index === selectedEdge);
        element.classList.toggle("connected", !link && [item.source, item.target].includes(selectedState));
      });
    }

    function renderInspector() {
      const node = nodeById.get(selectedState);
      const link = validLinks[selectedEdge];
      const heading = (key) => `${escape(key)} ${escape(nodeById.get(key)?.label)}`;
      const sourceCount = (count) => count == null ? "" : `<small>${ui("\u5386\u53f2\u652f\u6301", "Source documents")} ${Number(count).toLocaleString()}</small>`;
      if (link) {
        dock.innerHTML = `<header><strong>${heading(link.source)} → ${heading(link.target)}</strong>${sourceCount(link.support_documents)}</header>
          <p>${escape(condition(link))}${link.predicate && link.predicate !== condition(link) ? ` <code>${escape(link.predicate)}</code>` : ""}</p>`;
      } else if (node) {
        const related = validLinks.map((item, index) => ({ item, index })).filter(({ item }) => [item.source, item.target].includes(node.id));
        dock.innerHTML = `<header><strong>${heading(node.id)}</strong>${sourceCount(node.support_documents)}
          ${onStateOpen ? `<button type="button" data-diagram-action="open">${ui("\u6253\u5f00\u8be5\u72b6\u6001", "Open this state")} →</button>` : ""}</header>
          ${node.detail ? `<p>${escape(node.detail)}</p>` : ""}
          ${related.length ? `<div class="dfa-diagram-related">${related.map(({ item, index }) => `<button type="button" data-diagram-edge="${index}">${escape(item.source)} → ${escape(item.target)}</button>`).join("")}</div>` : ""}`;
      }
    }

    function click(event) {
      const control = event.target.closest("[data-diagram-action], [data-diagram-edge], [data-diagram-node]");
      if (!control) return;
      const { diagramAction, diagramEdge, diagramNode } = control.dataset;
      if (diagramAction === "open") {
        onStateOpen(selectedState);
        return;
      }
      if (diagramAction) {
        zoomMode = diagramAction === "in" || diagramAction === "out" ? "manual" : diagramAction;
        if (zoomMode === "manual") resize(zoom * (diagramAction === "in" ? 1.2 : 1 / 1.2), true);
        else {
          adapt();
          canvas.scrollTo({ left: 0, top: 0 });
        }
      } else {
        const fromInspector = dock.contains(control);
        if (diagramNode) {
          selectedState = diagramNode;
          selectedEdge = -1;
        } else {
          selectedEdge = Number(diagramEdge);
        }
        highlight();
        renderInspector();
        if (fromInspector) {
          const heading = dock.querySelector("strong");
          heading?.setAttribute("tabindex", "-1");
          heading?.focus({ preventScroll: true });
        }
      }
    }

    function keydown(event) {
      if (!["Enter", " "].includes(event.key) || !id(event.target)) return;
      event.preventDefault();
      click(event);
    }

    const observer = new ResizeObserver(adapt);
    container.addEventListener("click", click);
    svg.addEventListener("keydown", keydown);
    renderInspector();
    adapt();
    observer.observe(canvas);
    if (previous) canvas.scrollTo(previous.left, previous.top);
    return {
      snapshot: () => ({selectedState, selectedEdge, zoom, zoomMode, left:canvas.scrollLeft, top:canvas.scrollTop}),
      destroy() {
        observer.disconnect();
        container.removeEventListener("click", click);
        svg.removeEventListener("keydown", keydown);
      }
    };
  };
})();
