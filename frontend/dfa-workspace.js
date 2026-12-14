// Keep a separate display copy. Only translate fields still equal to the
// published template, never the draft sent to the report engine.
function createMyDfaText(get, domains) {
  const templates = new Map();
  const pending = new Map();
  const library = new WeakMap();
  function pair(zh, en) {
    const nodes = new Map(), edges = new Map();
    for (const original of zh.nodes) {
      const translated = en.nodes.find(n => n.id === original.id);
      if (!translated) continue;
      const materials = new Map((original.materials || []).map((item, i) => [item, translated.materials?.[i]]));
      nodes.set(original.id, {original, translated, materials});
    }
    for (const original of zh.edges) {
      const translated = en.edges.find(e => e.id === original.id && e.source === original.source && e.target === original.target);
      if (translated) edges.set(original.id, {original, translated});
    }
    return {nodes, edges, title:zh.name, titleEn:en.nameEn};
  }
  function load(domain, source) {
    if (!Object.hasOwn(domains, domain) || templates.has(domain)) return;
    if (!pending.has(domain)) {
      const read = lang => get(`/writing-dfa?domain=${encodeURIComponent(domain)}&language=${lang}`).then(data => data.template);
      const request = Promise.all([source || read("zh"), read("en")])
        .then(([zh,en]) => templates.set(domain, pair(zh,en)))
        .finally(() => pending.delete(domain));
      pending.set(domain, request);
    }
    return pending.get(domain);
  }
  function reference(dfa) {
    if (!dfa.libraryOrigin) return dfa.origin === "uploaded-template-copy" ? null : templates.get(dfa.baseDomain);
    const source = state.libraryDfas.find(row => row.id === dfa.libraryOrigin);
    if (!source) return null;
    if (!library.has(source)) {
      const en = englishWritingPreview(source);
      const nodes = en.nodes.map((node,i) => {
        const original = source.nodes[i];
        const guideline = node.type === "root" ? en.descriptionEn : node.guideline;
        return {...node, guideline, materials:(original.materials || []).map(item => item === original.guideline ? guideline : item)};
      });
      library.set(source, pair(source, {...en,nodes}));
    }
    return library.get(source);
  }
  function name(dfa) {
    const value = dfa.name || "";
    const labels = domains[dfa.baseDomain];
    if (Array.isArray(labels) && !dfa.origin) {
      for (const prefix of labels) {
        if ([prefix+" · 我的 DFA",prefix+" · My DFA",prefix+" · 我的写作图"].includes(value)) {
          return ui(labels[0],labels[1])+" · "+ui("我的 DFA","My DFA");
        }
      }
    }
    if (IS_ENGLISH && dfa.origin === "uploaded-template-copy" && value.endsWith(" · 编辑副本")) {
      const source = reference(dfa);
      const prefix = value.slice(0, value.lastIndexOf(" · "));
      return (prefix === source?.title ? source.titleEn || prefix : prefix)+" · Editable Copy";
    }
    return value;
  }
  function view(dfa) {
    if (!dfa || !IS_ENGLISH) return dfa;
    const defaults = reference(dfa);
    const nodes = dfa.nodes.map(node => {
      const match = defaults?.nodes.get(node.id);
      let {label, guideline} = node;
      if (match && label === match.original.label) label = match.translated.label;
      if (match && guideline === match.original.guideline) {
        guideline = node.type === "root" && !dfa.libraryOrigin
          ? "Choose the first section based on the request and the available evidence."
          : match.translated.guideline || guideline;
      }
      if (label === "新段落") label = "New Section";
      if (guideline === "描述该段落的写作目标、证据要求和输出边界。") {
        guideline = "Describe the section’s purpose, the evidence it needs and the limits of its conclusions.";
      }
      return {...node, label, guideline, materials:(node.materials || []).map(item => match?.materials.get(item) || item)};
    });
    const edges = dfa.edges.map(edge => {
      const match = defaults?.edges.get(edge.id);
      let condition = edge.condition_label;
      if (match && condition === match.original.condition_label) condition = match.translated.condition_label;
      if (condition === "用户意图要求该段落") condition = "The request calls for this section";
      if (condition === "稳定直接转移") condition = "Direct transition";
      if (condition === "稳定转移") condition = "Stable transition";
      return {...edge, condition_label:condition};
    });
    return {...dfa, nodes, edges};
  }
  return {load, name, view};
}

// Each added section has one editable incoming link. Older copies used an
// intent predicate for every added section, even when the user meant to chain it.
function sectionLinkFor(draft, id) {
  return draft.edges.find(edge => edge.target === id && edge.origin === "user" &&
    (edge.sectionLink || edge.predicate === `query.intent == '${id}'`));
}

function sectionSources(draft, target) {
  // Keep the section's own descendants out of the parent picker.
  const excluded = new Set([target]);
  for (const id of excluded) {
    for (const node of draft.nodes) if (node.parent === id) excluded.add(node.id);
  }
  return draft.nodes.filter(node => !excluded.has(node.id));
}

function connectSection(draft, node, source) {
  const link = sectionLinkFor(draft, node.id);
  if (link?.source === source.id) return;
  const previous = draft.nodes.find(item => item.id === link?.source);
  if (previous && !draft.edges.some(e => e !== link && e.source === previous.id && e.target === node.id)) {
    previous.children = (previous.children || []).filter(id => id !== node.id);
  }
  node.parent = source.id;
  source.children = Array.from(new Set([...(source.children || []), node.id]));
  const entry = source.type === "root" || Number(source.level) === 0;
  const outgoing = draft.edges.filter(edge => edge.source === source.id);
  const edge = link || {id:`U${Date.now()}_${node.id}`, target:node.id, origin:"user", support_documents:0};
  Object.assign(edge, {
    sectionLink: true,
    source: source.id,
    priority: Math.min(9999, 1 + Math.max(0, ...outgoing.map(e => Number(e.priority) || 1))),
    condition_label: entry ? "用户意图要求该段落" : "稳定直接转移",
    predicate: entry ? `query.intent == '${node.id}'` : "TRUE"
  });
  if (!link) draft.edges.push(edge);
}

function appendMyDfaSection(draft, sourceId) {
  const source = draft.nodes.find(node => node.id === sourceId);
  if (!source) return null;
  const next = Math.max(0, ...draft.nodes.map(node => Number(/^S(\d+)$/.exec(node.id)?.[1] || 0))) + 1;
  const node = {
    id: `S${next}`, label: "新段落", type: "leaf", level: draft.nodes.length, children: [],
    guideline: "描述该段落的写作目标、证据要求和输出边界。",
    materials: [], support_documents: 0, frequency: null
  };
  draft.nodes.push(node);
  connectSection(draft, node, source);
  return node;
}

// A shared grid keeps the global viewer, personal editor and upload preview readable at any width.
function dfaGridLayout(nodes, edges, w, h, cardW=216, cardH=86) {
  // Select the number of columns that gives the largest readable cards without clipping.
  const pitchX = cardW+76, pitchY = cardH+66;
  function measure(n) {
    let best = null;
    for (let cols=1; cols<=n; cols++) {
      const rows = Math.ceil(n/cols);
      const width=cols*pitchX, height=rows*pitchY;
      const fit=Math.min(w/width,h/height);
      if (!best || fit>best.fit) best={cols,rows,width,height,fit};
    }
    return best;
  }
  const layout = measure(nodes.length);
  function point(i) {
    const r=Math.floor(i/layout.cols), j=i%layout.cols;
    const c=r%2 ? layout.cols-1-j : j;
    return {x:(c+.5)*pitchX,y:(r+.5)*pitchY,r,c};
  }
  // Route longer jumps through the gaps around the nodes.
  function connection(a,b,i) {
    const dx=Math.sign(b.x-a.x), dy=Math.sign(b.y-a.y);
    const lane=(i%5-2)*5;
    const hw=cardW/2+2, hh=cardH/2+2;
    if (a === b) return `M${a.x-24} ${a.y-hh} v-18 h48 v18`;
    if (a.r===b.r) {
      if(Math.abs(a.c-b.c)===1) return `M${a.x+dx*hw} ${a.y} H${b.x-dx*hw}`;
      const side=dx<0 ? 1 : -1;
      return `M${a.x+22} ${a.y+side*hh} V${a.y+side*(hh+17)+lane} H${b.x-22} V${b.y+side*hh}`;
    }
    if(a.c===b.c && Math.abs(a.r-b.r)===1) return `M${a.x} ${a.y+dy*hh} V${b.y-dy*hh}`;
    const side=dx || (a.c===0 ? -1 : 1);
    const bend=a.x+side*(hw+19)+lane;
    if(Math.abs(a.c-b.c)<=1) return `M${a.x+side*hw} ${a.y+lane} H${bend} V${b.y+lane} H${b.x+(dx?-side:side)*hw}`;
    return `M${a.x+side*hw} ${a.y+lane} H${bend} V${b.y-dy*(hh+18)+lane} H${b.x+lane} V${b.y-dy*hh}`;
  }
  const positions=new Map(nodes.map((node,i)=>[node.id,point(i)]));
  const routes=edges.map((edge,i)=>{
    const a=positions.get(edge.source), b=positions.get(edge.target);
    return a && b ? connection(a,b,i) : null;
  });
  return {...layout,positions,routes,cardWidth:cardW,cardHeight:cardH};
}

// Resize the drawing, never the stored DFA. The editor and upload preview share this viewport.
function createDfaBoard(svg, onSelect, onEdge) {
  const view = svg.parentElement;
  const board = view.closest(".dfa-board");
  const dialog = board.closest("dialog");
  const controls = document.createElement("div");
  controls.className = "dfa-board-controls";
  controls.innerHTML = `<strong>${ui("写作结构图","Writing DFA")}</strong>
    <button data-zoom="out" type="button" aria-label="${ui("缩小","Zoom out")}">−</button>
    <output></output>
    <button data-zoom="in" type="button" aria-label="${ui("放大","Zoom in")}">+</button>
    <button data-fit type="button">${ui("适应窗口","Fit")}</button>
    <button type="button" class="lang-compact" data-language-toggle></button>
    <button data-expand type="button" aria-pressed="false">${ui("放大画布","Expand graph")}</button>`;
  const help = document.createElement("div");
  help.className = "dfa-board-help";
  if (onSelect) help.setAttribute("data-i18n-skip", "");
  board.prepend(controls);
  board.append(help);
  const expand = controls.querySelector("[data-expand]");
  const output = controls.querySelector("output");
  let graph, selected, zoom = 1, auto = true, expanded = false, layout, pending = 0;
  const inactive = [];
  function toggle(value) {
    if (value === expanded) return;
    expanded = value;
    board.classList.toggle("is-expanded", value);
    expand.setAttribute("aria-pressed", String(value));
    expand.textContent = value ? ui("返回工作区","Back to workspace") : ui("放大画布","Expand graph");
    if (value) {
      for (let el=board; el!==dialog; el=el.parentElement) {
        for (const peer of el.parentElement.children) {
          if (peer !== el && !peer.inert) { peer.inert = true; inactive.push(peer); }
        }
      }
    } else {
      for (const peer of inactive.splice(0)) peer.inert = false;
    }
    auto = true;
    schedule();
  }
  dialog.addEventListener("cancel", ev=>{
    if (!expanded) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    toggle(false);
  },true);
  dialog.addEventListener("close",()=>toggle(false));

  const measure = document.createElement("canvas").getContext("2d");
  function lines(text) {
    // Use the rendered font so English words stay together and CJK can wrap per character.
    const chunks = [""];
    for (const token of text.match(/[a-zA-Z0-9-]+|./gu) || []) {
      const i = chunks.length - 1;
      const line = chunks[i] + token;
      if (measure.measureText(line).width <= 184) {
        chunks[i] = line;
      } else if (i === 0 && chunks[i] && measure.measureText(token).width <= 184) {
        chunks.push(token.trimStart());
      } else {
        // Long user-defined identifiers still have a full tooltip.
        for (const c of token) {
          const j = chunks.length - 1;
          if (measure.measureText(chunks[j] + c).width <= 184) chunks[j] += c;
          else if (!j) chunks.push(c);
          else {
            while (chunks[j] && measure.measureText(chunks[j] + "…").width > 184) chunks[j] = chunks[j].slice(0,-1);
            chunks[j] = chunks[j].trimEnd() + "…";
            return chunks;
          }
        }
      }
    }
    return chunks;
  }
  function scale(target,keepCenter=false) {
    const old=svg.getBoundingClientRect(), rect=view.getBoundingClientRect();
    const x=(rect.left+view.clientWidth/2-old.left)/Math.max(1,old.width);
    const y=(rect.top+view.clientHeight/2-old.top)/Math.max(1,old.height);
    zoom=target;
    svg.style.width=Math.floor(layout.width*zoom)+"px";
    svg.style.height=Math.floor(layout.height*zoom)+"px";
    output.value=Math.round(zoom*100)+"%";
    controls.querySelector('[data-zoom="in"]').disabled=zoom>=3;
    controls.querySelector('[data-zoom="out"]').disabled=zoom<=.15;
    view.scrollLeft=keepCenter ? x*svg.clientWidth-view.clientWidth/2 : 0;
    view.scrollTop=keepCenter ? y*svg.clientHeight-view.clientHeight/2 : 0;
  }
  function draw() {
    const nodes=graph?.nodes;
    if (!nodes?.length || !view.clientWidth || !view.clientHeight) return;
    const previous=layout;
    layout=dfaGridLayout(nodes,graph.edges||[],view.clientWidth-4,view.clientHeight-4);
    const {positions:coords, cardWidth:cardW, cardHeight:cardH}=layout;
    measure.font = "700 16px " + getComputedStyle(svg).fontFamily;
    const marker=svg.id+"Tip";
    const esc=escapeHtml;
    svg.setAttribute("viewBox",`0 0 ${layout.width} ${layout.height}`);
    svg.innerHTML=[false,true].map(active=>`<defs><marker id="${marker}${+active}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${active?"#087d74":"#789b92"}"/></marker></defs>`).join("")
      +(graph.edges||[]).map((edge,i)=>{
        if(!layout.routes[i]) return "";
        const active=selected===edge.source || selected===edge.target;
        const title=`${edge.source} → ${edge.target} · ${edge.condition_label || edge.label || ui("直接转移","Direct")}`;
        return `<g data-link="${i}"><title>${esc(title)}</title>
          <path class="dfa-connector${active?" active":""}" d="${layout.routes[i]}" marker-end="url(#${marker}${+active})"/>
          <path class="dfa-hit-area" d="${layout.routes[i]}"/></g>`;
      }).join("")
      +nodes.map((node,i)=>{
        const p=coords.get(node.id);
        const title=String(node.label||node.id), words=lines(title);
        const root=node.type==="root";
        const count = node.materials?.length || 0;
        const meta=root ? ui("入口状态","Entry") : ui(`${count} 项材料规则`,`${count} ${count===1?"requirement":"requirements"}`);
        return `<g transform="translate(${p.x-cardW/2} ${p.y-cardH/2})" class="${onSelect?"my-dfa-node":"upload-preview-node"}${root?" root":""}${selected===node.id?" active":""}"
          data-card="${i}" ${onSelect?`role="button" tabindex="0" aria-pressed="${selected===node.id}" aria-label="${esc(node.id+" "+title)}"`:""}>
          <title>${esc(node.id+" · "+title)}</title><rect width="${cardW}" height="${cardH}" rx="10"/>
          <text x="15" y="23" class="my-dfa-node-id id">${esc(node.id)}</text>
          <text x="201" y="23" text-anchor="end" class="my-dfa-node-meta">${esc(meta)}</text>
          <text class="my-dfa-node-label label" x="15" y="${words.length>1?49:58}">${words.map((w,j)=>`<tspan x="15" dy="${j?21:0}">${esc(w)}</tspan>`).join("")}</text></g>`;
      }).join("");
    if (auto) scale(Math.min(1.65,layout.fit));
    else if(!previous || previous.cols!==layout.cols || previous.rows!==layout.rows) {
      scale(zoom);
      const p=coords.get(selected);
      if(p) view.scrollTo(p.x*zoom-view.clientWidth/2,p.y*zoom-view.clientHeight/2);
    }
    showHint();
  }
  function showHint(el) {
    const link=el?.closest("[data-link],[data-card]");
    help.textContent=link?.querySelector("title")?.textContent ||
      (onSelect?ui("选中节点后点击「添加段落」，从该节点接出新分支。点击连线查看转移条件。","Select a node, then click Add Section to branch from it. Select a link to inspect its condition."):
       ui("将鼠标移到状态或连线上查看完整内容。","Hover over a state or link for details."));
  }
  function schedule(){
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(draw);
  }
  controls.addEventListener("click",ev=>{
    const btn=ev.target.closest("button");
    if(!btn || !layout || btn.hasAttribute("data-language-toggle")) return;
    if(btn.hasAttribute("data-expand")) { toggle(!expanded); return; }
    if(btn.hasAttribute("data-fit")) { auto=true; schedule(); return; }
    auto=false;
    scale(Math.min(3,Math.max(.15,zoom*(btn.dataset.zoom==="in"?1.25:.8))),true);
  });
  svg.addEventListener("pointerover",ev=>showHint(ev.target));
  svg.addEventListener("pointerleave",()=>showHint());
  svg.addEventListener("focusin",ev=>showHint(ev.target));
  function activate(ev) {
    if(!onSelect) return;
    const el=ev.target.closest("[data-card],[data-link]");
    if(!el) return;
    if (expanded) toggle(false);
    if(el.hasAttribute("data-link")) onEdge(Number(el.dataset.link));
    else onSelect(graph.nodes[Number(el.dataset.card)].id);
  }
  svg.addEventListener("click",activate);
  svg.addEventListener("keydown",ev=>{
    if(ev.key==="Enter" || ev.key===" ") { ev.preventDefault(); activate(ev); }
  });
  let pan;
  view.addEventListener("pointerdown", ev=>{
    if (ev.button!==0 || ev.pointerType!=="mouse" || ev.target.closest("[data-card],[data-link]")) return;
    if (view.scrollWidth<=view.clientWidth && view.scrollHeight<=view.clientHeight) return;
    pan={x:ev.clientX,y:ev.clientY,left:view.scrollLeft,top:view.scrollTop};
    view.setPointerCapture(ev.pointerId);
    view.classList.add("is-panning");
  });
  view.addEventListener("pointermove", ev=>{
    if (pan) view.scrollTo(pan.left+pan.x-ev.clientX,pan.top+pan.y-ev.clientY);
  });
  view.addEventListener("lostpointercapture", ()=>{
    pan=null;
    view.classList.remove("is-panning");
  });
  new ResizeObserver(schedule).observe(view);
  return (next,selection)=>{
    if (graph?.id!==next?.id || layout?.positions.size!==next?.nodes?.length) auto=true;
    graph=next;
    selected=selection;
    if(!graph?.nodes?.length) {svg.replaceChildren(); return;}
    schedule();
  };
}
