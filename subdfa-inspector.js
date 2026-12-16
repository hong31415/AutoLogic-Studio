/* The nested diagrams are template definitions. Run evidence belongs to the parent state. */
const subDfaInspector = (() => {
  const t=(zh,en)=>ui(zh,en);
  const esc=value=>escapeHtml(String(value ?? ""));
  const exists=v=>v!=null && v!=="";
  const count=n=>Number(n).toLocaleString("en-US");
  const unique=xs=>[...new Set(xs)];
  const set=xs=>"{"+unique(xs).join(", ")+"}";
  const stageNames={
    entry:["入口","Entry"],material:["材料要求","Materials"],evidence:["证据汇合","Evidence"],
    event:["事件","Event"],condition:["转移条件","Condition"],generation:["生成","Draft"],
    validation:["复核","Review"],output:["输出","Output"]
  };
  function stage(s) {return stageNames[s.stage]?t(...stageNames[s.stage]):s.stage;}
  function available(n) {return !!n?.def?.internal_dfa?.states?.length;}
  function outerEdge(graph,n,s) {
    // Only an unambiguous, direction-specific predicate can link the two layers.
    if(s.stage!=="condition" || !s.detail) return;
    const incoming=/^进入条件/.test(s.label), outgoing=/^离开条件/.test(s.label);
    if(!incoming && !outgoing) return;
    const matches=[...graph.edges.values()].filter(e=>e.predicate===s.detail &&
      (incoming?e.target===n.id:e.source===n.id) && graph.nodes.has(e.source));
    if(matches.length===1) return matches[0];
  }
  function inspect(graph,n,edgeKey,previous) {
    if(!available(n)) return null;
    const def=n.def.internal_dfa;
    const states=new Map(def.states.map(s=>[String(s.id),{...s,id:String(s.id),outer:outerEdge(graph,n,s),ins:[],outs:[]}]));
    const links=[], unresolved=[];
    for(const [i,item] of (def.transitions||[]).entries()) {
      const source=String(item.source),target=String(item.target);
      const from=states.get(source),to=states.get(target);
      const edge={...item,id:String(i),source,target,from,to};
      if(!from || !to) {unresolved.push(edge);continue;}
      links.push(edge);
      from.outs.push(edge);
      to.ins.push(edge);
    }
    const list=[...states.values()];
    const initial=list.find(s=>s.outer?.id===edgeKey) || list.find(s=>s.stage==="evidence") || list[0];
    const active=states.get(previous?.active?.id) || initial;
    const edge=previous?.edge && links.find(e=>e.source===previous.edge.source && e.target===previous.edge.target && e.condition===previous.edge.condition);
    return {parent:n,states,links,unresolved,def,active,edge};
  }

  // The two parallel banks have distinct left and right ports. Event and condition
  // nodes share a bank because neither is a prerequisite for the other.
  function layout(m,width) {
    const compact=width<690;
    const groups=[[],[],[],[],[]];
    for(const n of m.states.values()) {
      const i=({entry:0,material:1,evidence:2,event:3,condition:3})[n.stage]??4;
      groups[i].push(n);
    }
    const boxes=[],pos=new Map(),headers=[];
    function add(n,x,y,w,h) {
      const box={n,x,y,w,h,cx:x+w/2,cy:y+h/2};
      boxes.push(box);
      pos.set(n.id,box);
    }
    let w,h;
    if(compact) {
      w=346;
      let y=16;
      groups.forEach((group,i)=>{
        const bank=i===1||i===3;
        for(const n of group) {
          add(n,bank?42:56,y,bank?262:234,38);
          y+=bank?48:70;
        }
        if(bank && group.length) y+=22;
      });
      h=y-16;
    } else {
      const pitch=44;
      h=72+Math.max(7,groups[1].length,groups[3].length,groups[4].length*2)*pitch;
      const narrow=width<875;
      const sizes=narrow?[92,128,100,225,120]:[112,156,126,274,156];
      const names=[t("输入","Input"),t("材料要求","Requirements"),t("证据汇合","Merge"),
        t("事件与条件","Events & guards"),t("生成与复核","Draft & review")];
      const gap=Math.max(narrow?35:48,Math.min(84,(width-42-sizes.reduce((a,b)=>a+b,0))/4));
      let x=20;
      groups.forEach((group,i)=>{
        const bank=i===1||i===3;
        const step=bank?pitch:i===4?105:88;
        const bh=bank?35:62;
        const half=(group.length-1)*step/2;
        const cy=i===4?Math.max(96,(h+26)/2-half):(h+26)/2-half;
        headers.push({x:x+sizes[i]/2,label:names[i]+(bank?"  ·  "+group.length:"")});
        group.forEach((n,k)=>add(n,x,cy+step*k-bh/2,sizes[i],bh));
        x+=sizes[i]+gap;
      });
      w=x-gap+20;
    }
    function port(b,edges,e) {
      return b.cy+((edges.indexOf(e)+.5)/edges.length-.5)*(b.h-8);
    }
    const lines=m.links.map(e=>{
      const p=pos.get(e.source),q=pos.get(e.target);
      if(compact && (e.from.outs.length>1 || e.to.ins.length>1)) {
        const right=e.to.ins.length>1;
        const x=right?w-19:19, end=right?q.x+q.w+3:q.x-3;
        const d=`M${right?p.x+p.w:p.x} ${p.cy}H${x}V${q.cy}H${end}`;
        return {e,d,x:right?p.x+p.w+12:q.x-12,y:right?p.cy:q.cy};
      }
      if(p.cx===q.cx || compact) {
        return {e,d:`M${p.cx} ${p.y+p.h}V${q.y-3}`,x:p.cx,y:(p.y+p.h+q.y)/2};
      }
      // The short horizontal segment keeps each hit target clear of nearby curves.
      const left=p.x+p.w,right=q.x-3,branch=e.from.outs.length>1,merge=e.to.ins.length>1;
      const a=left+(merge?18:0),b=right-(branch?20:0);
      const k=(a+b)/2,sy=port(p,e.from.outs,e),ty=port(q,e.to.ins,e);
      const d=`M${left} ${sy}H${a}C${k} ${sy} ${k} ${ty} ${b} ${ty}H${right}`;
      return {e,d,x:branch?right-12:merge?left+9:k,y:branch?ty:merge?sy:(sy+ty)/2};
    });
    return {w,h,boxes,lines,headers};
  }
  function diagram(m,grid,shorten) {
    const heads=grid.headers.map(v=>`<text class="si-heading" x="${v.x}" y="26" text-anchor="middle">${esc(v.label)}</text>`).join("");
    const nodes=grid.boxes.map(({n,x,y,w,h})=>{
      const full=n.id+" · "+stage(n)+" · "+n.label+(n.detail?"\n"+n.detail:"");
      const big=h>45;
      let name=n.label;
      if(n.stage==="condition") {
        if(/^进入条件/.test(name)) name=name.replace(/^进入条件\s*·\s*/,t("入 · ","In · ")).replace(/，转入“.+”$/,"");
        else name=name.replace(/^离开条件\s*·\s*/,t("出 · ","Out · ")).replace(/，转入“(.+)”$/,"→$1");
      }
      if(IS_ENGLISH) {
        const fixed={entry:"Entry",evidence:"Merge & check",validation:"Citation review",generation:"Draft",output:"Output"};
        const material=n.stage==="material" && /\(([^()]+)\)$/.exec(n.detail)?.[1];
        if(n.stage==="condition" && n.detail && n.detail!=="historical condition") {
          name=(/^进入条件/.test(n.label)?"In · ":"Out · ")+n.detail+(n.outer?" → "+n.outer.target:"");
        } else name=fixed[n.stage] || material || (n.stage==="event"?n.detail:name);
      }
      if(big && n.stage==="evidence") name=t("汇合与校验","Merge & check");
      if(big && n.stage==="output") name=t("输出与传递","Output");
      const label=shorten(name,(w-(big?15:54))/13);
      return `<g class="si-node si-${esc(n.stage)}" transform="translate(${x},${y})" role="button" tabindex="0" data-inside="${esc(n.id)}" aria-label="${esc(full)}">
        <title>${esc(full)}</title><rect width="${w}" height="${h}" rx="8"/>
        <text class="si-id" x="${big?w/2:10}" y="${big?22:h/2+4}" text-anchor="${big?"middle":"start"}">${esc(n.id)}</text>
        <text x="${big?w/2:45}" y="${big?45:h/2+4.5}" text-anchor="${big?"middle":"start"}">${esc(label)}</text>
      </g>`;
    }).join("");
    const edges=grid.lines.map(({e,d,x,y})=>{
      const hint=e.source+" → "+e.target+" · "+(e.condition||"");
      return `<g class="si-link" data-inner-edge="${e.id}" role="button" tabindex="0" aria-label="${esc(hint)}"><title>${esc(hint)}</title>
        <path d="${d}" class="si-hit"/><path d="${d}" class="si-wire"/>
        <circle cx="${x}" cy="${y}" r="8" fill="transparent"/><circle class="si-dot" cx="${x}" cy="${y}" r="3"/>
      </g>`;
    }).join("");
    const markers=[["quiet","#aebfc9"],["active","#5950ac"],["next","#138674"]].map(([k,color])=>
      `<marker id="si-${k}" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 1L9 5L0 9Z" fill="${color}"/></marker>`).join("");
    return `<defs>${markers}</defs>${heads}${edges}${nodes}`;
  }
  function highlight(svg,m) {
    const selected=m.edge,active=m.active;
    const from=new Set(),to=new Set();
    const byId=new Map(m.links.map(e=>[e.id,e]));
    for(const el of svg.querySelectorAll("[data-inner-edge]")) {
      const e=byId.get(el.dataset.innerEdge);
      const inbound=selected?selected===e:e.target===active.id;
      const outbound=!selected && e.source===active.id;
      if(inbound) from.add(e.source);
      if(outbound || selected===e) to.add(e.target);
      el.classList.toggle("si-in",inbound);
      el.classList.toggle("si-out",outbound);
      el.setAttribute("aria-pressed",String(e===selected));
    }
    for(const el of svg.querySelectorAll("[data-inside]")) {
      const id=el.dataset.inside;
      const picked=selected?selected.source===id:active.id===id;
      el.classList.toggle("si-primary",picked);
      el.classList.toggle("si-prior",from.has(id) && !picked);
      el.classList.toggle("si-next",to.has(id));
      el.setAttribute("aria-pressed",String(picked));
    }
  }
  function matchInfo(n) {
    const score=n.match?.score ?? n.match?.similarity;
    return exists(score)?t("匹配分 ","Match ")+Number(score).toFixed(3):"";
  }
  function evidence(n) {
    if(!n.row?.cards.length) return "";
    const info=new Map();
    for(const card of n.row.cards) info.set(card.type,(info.get(card.type)||0)+1);
    return `<div class="si-bound"><span>${t("所在状态的证据","Parent evidence")} · ${esc(n.label)}</span>
      ${[...info].map(([type,num])=>`<button type="button" data-bind-open="${n.row.i}" data-bind-type="${esc(type)}">${esc(bindingView.typeLabel(type))} ${num} ↗</button>`).join("")}</div>`;
  }
  function innerDetail(m,graph,kind) {
    const e=m.edge,n=m.parent,s=m.active;
    const subject=e?[e.from,e.to].find(v=>v.stage==="condition") || e.to:s;
    const ext=subject.outer;
    const title=e?e.source+" → "+e.target:s.id+" · "+s.label;
    const condition=e?e.condition:stage(s);
    const note=e?e.from.label+" → "+e.to.label:s.detail;
    const support=(e||s).support_documents;
    const related=ext?`<button type="button" data-outer="${esc(ext.id)}">${t("外层同一条件","Same outer predicate")} · ${esc(ext.id)}　${esc(graph.nodes.get(ext.source).label)} → ${esc(ext.name)}　${kind(ext)} ↗</button>`:"";
    const labels={
      "required binding":["要求绑定这类材料","This material is required"],
      "binding ready":["材料绑定就绪后进入汇合","Merge once the binding is ready"],
      "context ready":["上下文就绪","Context ready"],
      "evidence ready":["证据准备完成","Evidence ready"],
      "branch accepted":["分支通过后交给生成状态","Pass the accepted branch to drafting"],
      "draft ready":["草稿完成后进入复核","Review the completed draft"],
      "validation passed":["复核通过后输出","Output after a successful review"]
    };
    const link=edge=>`<button type="button" data-inner-edge="${edge.id}" aria-pressed="${edge===e}">
      <b>${esc(edge.source)} → ${esc(edge.target)}</b><span>${esc(edge.condition || "—")}</span></button>`;
    const neighbors=e?[e.from,e.to].map(v=>`<button type="button" data-inside="${esc(v.id)}"><b>${esc(v.id)}</b><span>${esc(v.label)}</span></button>`).join(""):
      [...s.ins,...s.outs].map(link).join("");
    return `<div class="sd-detail">
      <div class="si-kicker">${e?t("转移逻辑解析","Transition details"):t("内部状态","Internal state")} · ${t("模板定义","Template")}</div>
      <div class="sd-line"><strong>${esc(title)}</strong></div>
      <div class="sd-reason"><b>${esc(condition||"—")}</b><span>${esc(note)}</span></div>
      ${e && Object.hasOwn(labels,condition)?`<p class="si-explain">${t(...labels[condition])}</p>`:""}
      <div class="sd-metrics">${exists(support)?`<span>${t("历史支持文档","Historical support")} <b>${count(support)}</b></span>`:""}
        ${!e?`<span>${t("入边","Incoming")} <b>${s.ins.length}</b></span><span>${t("出边","Outgoing")} <b>${s.outs.length}</b></span>`:""}
        ${matchInfo(n)?`<span>${esc(n.label)} · ${matchInfo(n)}</span>`:""}</div>
      ${related?`<div class="si-map">${related}</div>`:""}${evidence(n)}
      </div><div class="sd-adj"><div class="sd-adj-title"><strong>${e?t("关联状态","Connected states"):t("相邻转移","Adjacent transitions")}</strong></div>
      <div class="si-adjacent">${neighbors || "—"}</div></div>`;
  }
  function outerDetail(n,edge,graph,rule) {
    if(!edge || graph.pending) return "";
    const target=graph.nodes.get(edge.target);
    const check=n.step?.decision?.checks?.find(c=>String(c.edge_id)===edge.id);
    const fields=check?.metric?[check.ticker,check.metric].filter(Boolean).join(" · "):(edge.evidence_schema||[]).join(" · ");
    const props=[
      [t("条件要求的字段","Condition inputs"),fields],
      [t("模板常见事件","Template events"),(edge.top_normalized_events||[]).join(" · ")],
      [t("目标状态","Destination"),target && matchInfo(target)?target.label+" · "+matchInfo(target):""],
      [t("本次观测","Recorded value"),rule(edge).recorded && n.step?.reason || ""]
    ];
    const rows=props.filter(([,v])=>v).map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("");
    return rows?`<dl class="si-context">${rows}</dl>`:"";
  }

  function history(m) {
    const items=m.def.sequence_patterns||[];
    if(!items.length) return "";
    const docs=m.def.source_documents;
    const max=Math.max(1,...items.map(v=>v.documents||0));
    return `<details class="si-panel si-history"><summary>${t("历史写作模式","Historical patterns")} <small>${items.length}</small></summary>
      <p>${t("历史样本中包含当前状态的章节组合，条形长度按支持文档数比较。","Section patterns containing this state. Bars compare document counts.")}
      ${docs?t("样本文档共 ","Source documents ")+count(docs):""}</p>
      <ol>${items.map(item=>{
        const freq=exists(item.frequency)?(Number(item.frequency)*100).toFixed(2)+"%":"";
        return `<li><div>${(item.states||[]).map(v=>v===m.parent.label?`<mark>${esc(v)}</mark>`:esc(v)).join(" <i>→</i> ")}</div>
          <span><i style="width:${100*(item.documents||0)/max}%"></i></span>
          <b>${exists(item.documents)?count(item.documents):"—"}　${freq}</b></li>`;
      }).join("")}</ol></details>`;
  }

  function formal(graph,m,rule) {
    const raw=graph.a.raw_subtree?.dfa;
    const outer=!m;
    const ids=m?[...m.states.keys()]:graph.order;
    const links=m?m.links:graph.links;
    const conf=outer && raw && Array.isArray(raw.states) && raw.states.length===ids.length &&
      raw.states.every(id=>graph.nodes.has(String(id))) ? raw:null;
    const entry=m?[...m.states.values()].find(s=>s.stage==="entry")?.id:
      conf?.initial_state??ids.find(id=>graph.nodes.get(id).start);
    const end=m?[...m.states.values()].filter(s=>s.stage==="output").map(s=>s.id):
      (conf?.final_states || []).filter(id=>graph.nodes.has(String(id)) && !graph.nodes.get(String(id)).stop);
    const symbols=unique(links.map(e=>e.condition_symbol).filter(Boolean));
    const encoded=outer && links.length>0 && links.every(e=>e.condition_symbol);
    const key=e=>m?e.condition:e.condition_symbol||rule(e).title;
    // Labels can describe several parallel edges. A relation preserves all targets.
    const groups=new Map();
    for(const e of links) {
      const label=key(e)||"—";
      const k=JSON.stringify([e.source,label]);
      if(!groups.has(k)) groups.set(k,{id:e.source,label,targets:[]});
      groups.get(k).targets.push(e.target);
    }
    const det=encoded && [...groups.values()].every(v=>unique(v.targets).length===1);
    const equations=[...groups.values()].map(g=>det?`δ(${g.id}, ${g.label}) = ${g.targets[0]}`:
      `(${g.id}, ${g.label}) → ${set(g.targets)}`);
    const row=(a,b)=>`<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`;
    const missing=t("未单独记录","Not separately recorded");
    const explicitF=conf && Array.isArray(conf.final_states) && !graph.pending && graph.a.report_status!=="blocked" &&
      ![...graph.nodes.values()].some(n=>n.stop);
    return `<details class="si-panel si-formal"><summary>${t("形式化定义","Formal definition")}　<small>M = (Q, Σ, δ, q₀, F)</small></summary>
      <p>${m?t("内部模板只记录条件标签。同一标签可连接多个目标，以下按转移关系列出。","The template records labels only. A label can connect several targets, shown as a relation."):
        graph.pending?t("候选结构，等待本次子图确认。","Provisional structure."):
        t("只列本次子图的状态和转移。备选分支可在转移矩阵中对照。","Only selected states and edges. Compare alternatives in the matrix.")}</p>
      <dl>${row("Q · "+t("状态集","States"),set(ids))}
        ${row("Σ · "+t("输入符号","Alphabet"),encoded?set(symbols):missing)}
        ${row("q₀ · "+t("入口","Initial"),entry??missing)}
        ${row("F · "+t("接受状态","Accepting"),explicitF?set(end):missing)}
        ${m?row(t("模板输出","Template output"),set(end)):""}
        ${row(det?"δ · "+t("转移函数","Transition function"):t("转移关系","Transition relation"),equations.join("\n") || "∅")}</dl></details>`;
  }

  function matrix(graph,m,rule) {
    const ids=m?[...m.states.keys()]:graph.order;
    const links=m?m.links:ids.flatMap(id=>graph.nodes.get(id).choices);
    if(!links.length) return "";
    const columns=unique([...ids,...links.map(e=>e.target)]);
    const names=new Map(links.map(e=>[e.target,e.name]));
    const cells=new Map();
    const label=id=>m?m.states.get(id).label:graph.nodes.get(id)?.label || names.get(id);
    for(const e of links) {
      const k=JSON.stringify([e.source,e.target]);
      if(!cells.has(k)) cells.set(k,[]);
      cells.get(k).push(e);
    }
    const cell=e=>{
      const title=label(e.source)+" → "+label(e.target)+" · "+(m?e.condition:rule(e).title);
      const text=m?"↗":e.id;
      return `<button type="button" data-${m?"inner-edge":"edge"}="${esc(e.id)}" title="${esc(title)}" aria-label="${esc(title)}"
        class="${m?"si-struct":e.selected&&!graph.pending?"si-picked":"si-alt"}">${esc(text)}</button>`;
    };
    return `<details class="si-panel si-matrix"><summary>${t("状态转移矩阵","Transition matrix")} <small>${ids.length} × ${columns.length}</small></summary>
      <p>${t("行是起点，列是目标。点击有连线的格子查看转移条件。","Rows are sources, columns are targets. Select a populated cell to inspect the guard.")}
      ${!m && !graph.pending?t("绿色为已选，灰色为其他分支。","Green marks selected edges. Gray marks alternatives."):""}</p>
      <div class="si-grid"><table><thead><tr><th>${t("起点 ↓　目标 →","From ↓　To →")}</th>
        ${columns.map(id=>`<th title="${esc(label(id))}">${esc(id)}</th>`).join("")}</tr></thead>
        <tbody>${ids.map(id=>`<tr><th title="${esc(label(id))}">${esc(id)}　${esc(label(id))}</th>
          ${columns.map(target=>`<td>${(cells.get(JSON.stringify([id,target]))||[]).map(cell).join("")||"·"}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  }
  function panels(graph,m,rule) {
    return (m?history(m):"")+matrix(graph,m,rule)+formal(graph,m,rule);
  }
  return {available,inspect,layout,diagram,highlight,innerDetail,outerDetail,evidence,panels};
})();
