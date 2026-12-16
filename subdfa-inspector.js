/* The nested diagrams are template definitions. Run evidence belongs to the parent state. */
const subDfaInspector = (() => {
  const t=(zh,en)=>ui(zh,en);
  const esc=value=>escapeHtml(String(value ?? ""));
  const exists=v=>v!=null && v!=="";
  const count=n=>Number(n).toLocaleString("en-US");
  const unique=xs=>[...new Set(xs)];
  const set=xs=>"{"+unique(xs).join(", ")+"}";
  const stageNames={
    entry:["\u5165\u53e3","Entry"],material:["\u6750\u6599\u8981\u6c42","Materials"],evidence:["\u8bc1\u636e\u6c47\u5408","Evidence"],
    event:["\u4e8b\u4ef6","Event"],condition:["\u8f6c\u79fb\u6761\u4ef6","Condition"],generation:["\u751f\u6210","Draft"],
    validation:["\u590d\u6838","Review"],output:["\u8f93\u51fa","Output"]
  };
  function stage(s) {return stageNames[s.stage]?t(...stageNames[s.stage]):s.stage;}
  function available(n) {return !!n?.def?.internal_dfa?.states?.length;}
  function outerEdge(graph,n,s) {
    // Only an unambiguous, direction-specific predicate can link the two layers.
    if(s.stage!=="condition" || !s.detail) return;
    const incoming=/^Entry Condition/i.test(s.label) || /^\u8fdb\u5165\u6761\u4ef6/.test(s.label), outgoing=/^Exit Condition/i.test(s.label) || /^\u79bb\u5f00\u6761\u4ef6/.test(s.label);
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
      const names=[t("\u8f93\u5165","Input"),t("\u6750\u6599\u8981\u6c42","Requirements"),t("\u8bc1\u636e\u6c47\u5408","Merge"),
        t("\u4e8b\u4ef6\u4e0e\u6761\u4ef6","Events & guards"),t("\u751f\u6210\u4e0e\u590d\u6838","Draft & review")];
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
        if(/^\u8fdb\u5165\u6761\u4ef6/.test(name)) name=name.replace(/^\u8fdb\u5165\u6761\u4ef6\s*·\s*/,t("\u5165 · ","In · ")).replace(/，\u8f6c\u5165“.+”$/,"");
        else name=name.replace(/^\u79bb\u5f00\u6761\u4ef6\s*·\s*/,t("\u51fa · ","Out · ")).replace(/，\u8f6c\u5165“(.+)”$/,"→$1");
      }
      if(IS_ENGLISH) {
        const fixed={entry:"Entry",evidence:"Merge & check",validation:"Citation review",generation:"Draft",output:"Output"};
        const material=n.stage==="material" && /\(([^()]+)\)$/.exec(n.detail)?.[1];
        if(n.stage==="condition" && n.detail && n.detail!=="historical condition") {
          const incoming=/^Entry Condition/i.test(n.label) || /^\u8fdb\u5165\u6761\u4ef6/.test(n.label);
          const guard=n.outer?.equity_guard;
          const condition=guard?("|"+({"CL=F":"WTI","BZ=F":"Brent"}[guard.ticker]||guard.ticker)+"| "+(guard.op===">="?"≥":guard.op)+" "+guard.threshold+"%"):n.detail;
          name=(incoming?"In · ":"Out · ")+condition;
          if (n.outer && !n.outer.equity_guard) name+=incoming?" ← "+n.outer.source:" → "+n.outer.target;
        } else name=fixed[n.stage] || material || (n.stage==="event"?n.detail:name);
      }
      if(big && n.stage==="evidence") name=t("\u6c47\u5408\u4e0e\u6821\u9a8c","Merge & check");
      if(big && n.stage==="output") name=t("\u8f93\u51fa\u4e0e\u4f20\u9012","Output");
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
    return exists(score)?t("\u5339\u914d\u5206 ","Match ")+Number(score).toFixed(3):"";
  }
  function evidence(n) {
    if(!n.row?.cards.length) return "";
    const info=new Map();
    for(const card of n.row.cards) info.set(card.type,(info.get(card.type)||0)+1);
    return `<div class="si-bound"><span>${t("\u6240\u5728\u72b6\u6001\u7684\u8bc1\u636e","Parent evidence")} · ${esc(n.label)}</span>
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
    const related=ext?`<button type="button" data-outer="${esc(ext.id)}">${t("\u5916\u5c42\u540c\u4e00\u6761\u4ef6","Same outer predicate")} · ${esc(ext.id)}　${esc(graph.nodes.get(ext.source).label)} → ${esc(ext.name)}　${kind(ext)} ↗</button>`:"";
    const labels={
      "required binding":["\u8981\u6c42\u7ed1\u5b9a\u8fd9\u7c7b\u6750\u6599","This material is required"],
      "binding ready":["\u6750\u6599\u7ed1\u5b9a\u5c31\u7eea\u540e\u8fdb\u5165\u6c47\u5408","Merge once the binding is ready"],
      "context ready":["\u4e0a\u4e0b\u6587\u5c31\u7eea","Context ready"],
      "evidence ready":["\u8bc1\u636e\u51c6\u5907\u5b8c\u6210","Evidence ready"],
      "branch accepted":["\u5206\u652f\u901a\u8fc7\u540e\u4ea4\u7ed9\u751f\u6210\u72b6\u6001","Pass the accepted branch to drafting"],
      "draft ready":["\u8349\u7a3f\u5b8c\u6210\u540e\u8fdb\u5165\u590d\u6838","Review the completed draft"],
      "validation passed":["\u590d\u6838\u901a\u8fc7\u540e\u8f93\u51fa","Output after a successful review"]
    };
    const link=edge=>`<button type="button" data-inner-edge="${edge.id}" aria-pressed="${edge===e}">
      <b>${esc(edge.source)} → ${esc(edge.target)}</b><span>${esc(edge.condition || "—")}</span></button>`;
    const neighbors=e?[e.from,e.to].map(v=>`<button type="button" data-inside="${esc(v.id)}"><b>${esc(v.id)}</b><span>${esc(v.label)}</span></button>`).join(""):
      [...s.ins,...s.outs].map(link).join("");
    return `<div class="sd-detail">
      <div class="si-kicker">${e?t("\u8f6c\u79fb\u903b\u8f91\u89e3\u6790","Transition details"):t("\u5185\u90e8\u72b6\u6001","Internal state")} · ${t("\u6a21\u677f\u5b9a\u4e49","Template")}</div>
      <div class="sd-line"><strong>${esc(title)}</strong></div>
      <div class="sd-reason"><b>${esc(condition||"—")}</b><span>${esc(note)}</span></div>
      ${e && Object.hasOwn(labels,condition)?`<p class="si-explain">${t(...labels[condition])}</p>`:""}
      <div class="sd-metrics">${exists(support)?`<span>${t("\u5386\u53f2\u652f\u6301\u6587\u6863","Historical support")} <b>${count(support)}</b></span>`:""}
        ${!e?`<span>${t("\u5165\u8fb9","Incoming")} <b>${s.ins.length}</b></span><span>${t("\u51fa\u8fb9","Outgoing")} <b>${s.outs.length}</b></span>`:""}
        ${matchInfo(n)?`<span>${esc(n.label)} · ${matchInfo(n)}</span>`:""}</div>
      ${related?`<div class="si-map">${related}</div>`:""}${evidence(n)}
      </div><div class="sd-adj"><div class="sd-adj-title"><strong>${e?t("\u5173\u8054\u72b6\u6001","Connected states"):t("\u76f8\u90bb\u8f6c\u79fb","Adjacent transitions")}</strong></div>
      <div class="si-adjacent">${neighbors || "—"}</div></div>`;
  }
  function outerDetail(n,edge,graph,rule) {
    if(!edge || graph.pending) return "";
    const target=graph.nodes.get(edge.target);
    const check=n.step?.decision?.checks?.find(c=>String(c.edge_id)===edge.id);
    const fields=check?.metric?[check.ticker,check.metric].filter(Boolean).join(" · "):(edge.evidence_schema||[]).join(" · ");
    const props=[
      [t("\u6761\u4ef6\u8981\u6c42\u7684\u5b57\u6bb5","Condition inputs"),fields],
      [t("\u6a21\u677f\u5e38\u89c1\u4e8b\u4ef6","Template events"),(edge.top_normalized_events||[]).join(" · ")],
      [t("\u76ee\u6807\u72b6\u6001","Destination"),target && matchInfo(target)?target.label+" · "+matchInfo(target):""],
      [t("\u672c\u6b21\u89c2\u6d4b","Recorded value"),rule(edge).recorded && n.step?.reason || ""]
    ];
    const rows=props.filter(([,v])=>v).map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("");
    return rows?`<dl class="si-context">${rows}</dl>`:"";
  }

  function history(m) {
    const items=m.def.sequence_patterns||[];
    if(!items.length) return "";
    const docs=m.def.source_documents;
    const max=Math.max(1,...items.map(v=>v.documents||0));
    return `<details class="si-panel si-history"><summary>${t("\u5386\u53f2\u5199\u4f5c\u6a21\u5f0f","Historical patterns")} <small>${items.length}</small></summary>
      <p>${t("\u5386\u53f2\u6837\u672c\u4e2d\u5305\u542b\u5f53\u524d\u72b6\u6001\u7684\u7ae0\u8282\u7ec4\u5408，\u6761\u5f62\u957f\u5ea6\u6309\u652f\u6301\u6587\u6863\u6570\u6bd4\u8f83。","Section patterns containing this state. Bars compare document counts.")}
      ${docs?t("\u6837\u672c\u6587\u6863\u5171 ","Source documents ")+count(docs):""}</p>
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
    const missing=t("\u672a\u5355\u72ec\u8bb0\u5f55","Not separately recorded");
    const explicitF=conf && Array.isArray(conf.final_states) && !graph.pending && graph.a.report_status!=="blocked" &&
      ![...graph.nodes.values()].some(n=>n.stop);
    return `<details class="si-panel si-formal"><summary>${t("\u5f62\u5f0f\u5316\u5b9a\u4e49","Formal definition")}　<small>M = (Q, Σ, δ, q₀, F)</small></summary>
      <p>${m?t("\u5185\u90e8\u6a21\u677f\u53ea\u8bb0\u5f55\u6761\u4ef6\u6807\u7b7e。\u540c\u4e00\u6807\u7b7e\u53ef\u8fde\u63a5\u591a\u4e2a\u76ee\u6807，\u4ee5\u4e0b\u6309\u8f6c\u79fb\u5173\u7cfb\u5217\u51fa。","The template records labels only. A label can connect several targets, shown as a relation."):
        graph.pending?t("\u5019\u9009\u7ed3\u6784，\u7b49\u5f85\u672c\u6b21\u5b50\u56fe\u786e\u8ba4。","Provisional structure."):
        t("\u53ea\u5217\u672c\u6b21\u5b50\u56fe\u7684\u72b6\u6001\u548c\u8f6c\u79fb。\u5907\u9009\u5206\u652f\u53ef\u5728\u8f6c\u79fb\u77e9\u9635\u4e2d\u5bf9\u7167。","Only selected states and edges. Compare alternatives in the matrix.")}</p>
      <dl>${row("Q · "+t("\u72b6\u6001\u96c6","States"),set(ids))}
        ${row("Σ · "+t("\u8f93\u5165\u7b26\u53f7","Alphabet"),encoded?set(symbols):missing)}
        ${row("q₀ · "+t("\u5165\u53e3","Initial"),entry??missing)}
        ${row("F · "+t("\u63a5\u53d7\u72b6\u6001","Accepting"),explicitF?set(end):missing)}
        ${m?row(t("\u6a21\u677f\u8f93\u51fa","Template output"),set(end)):""}
        ${row(det?"δ · "+t("\u8f6c\u79fb\u51fd\u6570","Transition function"):t("\u8f6c\u79fb\u5173\u7cfb","Transition relation"),equations.join("\n") || "∅")}</dl></details>`;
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
    return `<details class="si-panel si-matrix"><summary>${t("\u72b6\u6001\u8f6c\u79fb\u77e9\u9635","Transition matrix")} <small>${ids.length} × ${columns.length}</small></summary>
      <p>${t("\u884c\u662f\u8d77\u70b9，\u5217\u662f\u76ee\u6807。\u70b9\u51fb\u6709\u8fde\u7ebf\u7684\u683c\u5b50\u67e5\u770b\u8f6c\u79fb\u6761\u4ef6。","Rows are sources, columns are targets. Select a populated cell to inspect the guard.")}
      ${!m && !graph.pending?t("\u7eff\u8272\u4e3a\u5df2\u9009，\u7070\u8272\u4e3a\u5176\u4ed6\u5206\u652f。","Green marks selected edges. Gray marks alternatives."):""}</p>
      <div class="si-grid"><table><thead><tr><th>${t("\u8d77\u70b9 ↓　\u76ee\u6807 →","From ↓　To →")}</th>
        ${columns.map(id=>`<th title="${esc(label(id))}">${esc(id)}</th>`).join("")}</tr></thead>
        <tbody>${ids.map(id=>`<tr><th title="${esc(label(id))}">${esc(id)}　${esc(label(id))}</th>
          ${columns.map(target=>`<td>${(cells.get(JSON.stringify([id,target]))||[]).map(cell).join("")||"·"}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  }
  function panels(graph,m,rule) {
    return (m?history(m):"")+matrix(graph,m,rule)+formal(graph,m,rule);
  }
  return {available,inspect,layout,diagram,highlight,innerDetail,outerDetail,evidence,panels};
})();
