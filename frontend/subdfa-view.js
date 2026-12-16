/* Read the stored graph, never infer transitions from report paragraph order. */
const subDfaView = (() => {
  const host = document.getElementById("subDfaView");
  const $ = selector => host.querySelector(selector);
  const t = (zh,en) => ui(zh,en);
  const esc = value => escapeHtml(value);
  const ids = list => [...new Set((list || []).map(String))];
  const by = (list,key) => new Map((list || []).map(item => [String(key(item)),item]));
  const fmt = value => Number(value).toFixed(3);
  const exists = value => value!=null && value!=="";
  const inspector=subDfaInspector;
  const reading=subDfaReading;
  let scoresOpen=false;
  let graph, focus, edgeKey, local, zoom, fit, layout, width, touched;
  let inner, overviewState, lastClick, inspectingEdge;

  function readGraph(a,catalog,pending) {
    const base=a.template || {};
    const steps=by(a.evidence_steps,s=>s.state_id);
    const matched=by(a.matched,m=>m.id ?? m.node_id);
    const rows=by(catalog?.rows,r=>r.id);
    const definitions=by(base.nodes,n=>n.id);
    const edges=(base.edges || []).map((e,i)=>({...e,id:String(e.id ?? i),source:String(e.source),target:String(e.target)}));
    const selected=new Set(ids(pending ? edges.map(e=>e.id) : a.subdfa?.edge_ids));
    const raw=new Set(ids(a.raw_subdfa?.edge_ids));
    const order=ids(pending ? [...definitions.keys()] : a.subdfa?.node_ids ?? [...steps.keys()]);
    const nodes=new Map();
    for(const id of order) {
      const def=definitions.get(id), row=rows.get(id), step=steps.get(id);
      const inputs=ids(row?.cards.map(c=>c.type)).map(bindingView.typeLabel);
      nodes.set(id,{id,inputs,label:def?.label || step?.state_label || row?.name || id,def,row,step,match:matched.get(id),
        out:[],incoming:[],options:[],stop:step?.selected_condition==="STOP"});
    }
    const links=[],missing=new Set(selected);
    for(const edge of edges) {
      const src=nodes.get(edge.source), dst=nodes.get(edge.target);
      if (!src) continue;
      edge.selected=selected.has(edge.id);
      edge.candidate=raw.has(edge.id);
      edge.name=dst?.label || definitions.get(edge.target)?.label || edge.target;
      if (edge.selected && dst) {
        missing.delete(edge.id);
        links.push(edge);
        src.out.push(edge);
        dst.incoming.push(edge);
      } else if (!pending && !edge.selected) {
        // A template successor may have been excluded before the candidate set was built.
        src.options.push(edge);
      }
    }
    const first=String(a.subtree_root ?? "");
    const start=nodes.has(first)?first:order.find(id=>nodes.get(id).def?.type==="root") ?? order[0];
    for(const n of nodes.values()) {
      n.start=n.id===start;
      n.end=!pending && !n.stop && (n.step?.selected_condition==="END" ||
        (!n.step && n.out.length===0 && a.report_status!=="blocked" && !missing.size));
      n.choices=[...n.out,...n.options];
      n.branch=n.choices.length>1;
    }
    const initial=order.find(id=>nodes.get(id).stop) ??
      order.find(id=>["overlap","default"].includes(nodes.get(id).step?.decision?.mode)) ??
      order.find(id=>nodes.get(id).step?.reason) ??
      order.find(id=>nodes.get(id).branch && nodes.get(id).options.some(e=>e.candidate)) ??
      order.find(id=>nodes.get(id).branch) ??
      [...nodes.values()].filter(n=>n.match && !n.start).sort((a,b)=>reading.score(b.match)-reading.score(a.match))[0]?.id ?? start;
    return {a,pending,nodes,links,order,initial,missing,edges:by(edges,e=>e.id)};
  }

  // Labels from learned templates describe the rule. Only recorded observations
  // can be shown as measurements from the current report.
  function rule(e) {
    const src=graph.nodes.get(e.source);
    const saved=src?.step;
    const recorded=!graph.pending && e.selected && String(saved?.next_state_id)===e.target &&
      (src.out.filter(other=>other.target===e.target).length===1 ||
        [e.condition_label,e.condition_symbol,e.label].includes(saved?.selected_condition)) && saved?.selected_condition;
    const raw=String(recorded || e.condition_label || e.label || "").trim();
    const identity=raw.replace(/\s/g,"").replace("->","→") === (e.source+"→"+e.target).replace(/\s/g,"");
    const predicate=String(e.predicate || "").trim();
    const simple=identity || !raw || /^(?:NEXT|TRUE|DIRECT)$/i.test(raw);
    // A runtime threshold can replace an otherwise direct template edge.
    const direct=!/[<>≥≤]/.test(raw) && (e.direct || /^TRUE$/i.test(predicate) || /^NEXT$/i.test(raw));
    const conditional=!direct && (!simple || !!predicate);
    const title=conditional ? (!simple ? raw : predicate) : direct ? t("\u76f4\u63a5\u8f6c\u79fb","Direct") :
      src?.choices.length===1 ? t("\u987a\u5e8f\u8f6c\u79fb","Next") : t("\u672a\u6807\u6ce8\u6761\u4ef6","No guard");
    const brief=title.replace(/[，,]\s*(\u8f6c\u5165|\u8f6c\u5411|\u8fdb\u5165|transition to).*$/i,"")
      .replace(/^\u7528\u6237\u610f\u56fe\u8981\u6c42.+/,"\u67e5\u8be2\u610f\u56fe\u5339\u914d").replace(/^User intent requests.+/i,"Query intent");
    return {title,brief,conditional,predicate,recorded};
  }

  function caption(n) {
    if (n.stop) return t("\u4e2d\u6b62","Stopped");
    if (n.start && n.end) return t("\u8d77\u6b62","Start / end");
    if (n.start) return t("\u8d77\u70b9","Start");
    if (n.end) return t("\u7ec8\u70b9","End");
    if (n.branch) return t("\u5206\u652f","Branch");
    if (n.def?.type==="root") return t("\u6839\u72b6\u6001","Root");
    return n.row || n.def?.type==="leaf" ? t("\u5199\u4f5c\u72b6\u6001","Writing") : t("\u8fde\u63a5\u72b6\u6001","Connector");
  }
  function secondary(n) {
    if (n.stop) return t("\u8f6c\u79fb\u5df2\u4e2d\u6b62","Transition halted");
    if (graph.pending) return t("\u5f85\u786e\u8ba4","Pending");
    if (n.branch && n.step?.reason) return String(n.step.reason);
    if (n.branch) return t(`${n.choices.length} \u4e2a\u540e\u7ee7\u9009\u9879`,`${n.choices.length} successors`);
    if(n.inputs.length) {
      const names=n.inputs.length>2 ? t(n.inputs.length+" \u7c7b\u8bc1\u636e",n.inputs.length+" source types") : n.inputs.join(" / ");
      return names+" · "+t("\u5019\u9009 "+n.row.cards.length,n.row.cards.length+" candidates");
    }
    const score=n.match?.score ?? n.match?.similarity;
    const facts=[];
    if(exists(score)) facts.push(t("\u5339\u914d ","Match ")+fmt(score));
    if(n.row) facts.push(t(`${n.row.cards.length} \u4efd\u5019\u9009\u6750\u6599`,`${n.row.cards.length} candidates`));
    if (!facts.length) facts.push(n.start ? t("\u5b50 DFA \u5165\u53e3","Sub-DFA entry") : t("\u7ed3\u6784\u72b6\u6001","Structural state"));
    return facts.join("  ·  ");
  }

  function icon(name) {
    const paths={
      minus:"M5 12h14",plus:"M5 12h14M12 5v14",
      fit:"M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M8 9h8v6H8z",
      expand:"M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6M4 4l6 6M20 4l-6 6M4 20l6-6M20 20l-6-6",
      close:"M5 5l14 14M5 19L19 5",
      scores:"M3 3v18h18M7 15h6M7 10h13M7 5h9",all:"M2 4h6v6H2zM16 4h6v6h-6zM16 15h6v6h-6zM2 15h6v6H2zM8 7h8M19 10v5M8 18h8",
      local:"M2 9h6v6H2zM16 2h6v6h-6zM16 16h6v6h-6zM8 12h4V5h4M12 12v7h4",
      arrow:"M3 12h17m-6-6 6 6-6 6",table:"M3 4h18v16H3zM3 10h18M3 15h18M10 4v16"
    };
    return `<svg class="sd-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  }
  function tool(name,label,text="") {
    return `<button type="button" data-sd="${name}" title="${label}" aria-label="${label}">${icon(name)}${text}</button>`;
  }
  function diagnostics(a) {
    const route=a.routing;
    if(!route) return "";
    const items=[route.stop,...(route.issues||[])].filter(Boolean);
    if(!items.length) return "";
    const first=items[0], stopped=!!route.stop;
    const detail=v=>{
      if(v.code!=="uncovered") return v.detail;
      const skipped=new Set(route.uncovered || []);
      const decisions=(a.evidence_steps || []).map(s=>s.decision).filter(d=>d?.mode==="measured");
      const checks=decisions.flatMap(d=>d.checks || []).filter(c=>skipped.has(c.target));
      if(checks.length && checks.every(c=>c.status==="false") && new Set(checks.map(c=>c.target)).size===skipped.size){
        return checks.map(c=>t(`\u672a\u8fdb\u5165 ${c.target}。\u6761\u4ef6 ${c.label} \u672a\u6ee1\u8db3，\u672c\u6b21\u53d6\u503c\u4e3a ${c.value}${c.unit || ""}。`,
          `Skipped ${c.target}. The condition ${c.label} did not hold. The observed value was ${c.value}${c.unit || ""}.`)).join(" ");
      }
      return t(v.detail,"Compare the alternatives at each fork to see why some matches were omitted.");
    };
    const title=v=>IS_ENGLISH && ({
      no_match:"No writing state matched",unreachable:"Unreachable writing states",empty_route:"No reachable section",
      fallback:"Top-K fallback applied",general:"General research template",override:"Manual domain selection",
      weather:"Historical weather data",out_of_scope:"Outside source coverage",weather_scope:"Unsupported weather request",
      branching:"Multiple successors",uncovered:"Some matches were not selected",overlap:"Multiple conditions passed",
      default:"Default branch used",illustration:"Example only",undecided:"Unresolved alternatives",
      unsupported_transition:"Transition stopped",no_evidence:"No usable evidence"
    })[v.code] || v.label;
    const actions=new Set(items.map(v=>v.action).filter(Boolean));
    if(stopped) actions.add("query");
    const fresh=stopped?"":t("\u65b0\u5efa\u4efb\u52a1\u5e76","New task · ");
    const names={
      threshold:fresh+t("\u8c03\u6574\u9608\u503c","Adjust matching"),edit:t("\u7f16\u8f91 DFA","Edit DFA"),
      template:fresh+t("\u5207\u6362\u6a21\u677f","Change template"),evidence:t("\u914d\u7f6e\u8bc1\u636e\u6e90","Configure sources"),
      query:t("\u4fee\u6539\u539f\u95ee\u9898","Edit request")
    };
    const extra=(a.ranked||[]).slice(0,5);
    const chips=extra.map(s=>`<span>${esc(s.label)} <b>${fmt(s.score)}</b></span>`).join("");
    const showScores=!!graph.order.length && route.match_mode==="fallback";
    const controls=[...actions].filter(key=>names[key] && (!IS_GITHUB_PAGES || ["query","threshold"].includes(key)))
      .map(key=>`<button type="button" data-route-action="${key}">${names[key]} ↗</button>`).join("");
    return `<details class="sd-routing ${stopped?"halted":""}" ${stopped?"open":""}>
      <summary><strong>${esc(title(first))}</strong><small>${stopped?t("\u5904\u7406\u5efa\u8bae","Next steps"):t("\u5339\u914d\u8bf4\u660e","Matching details")}${items.length>1?" · "+items.length:""}</small></summary>
      <div class="sd-guidance">
        ${items.map((v,i)=>`<p>${i?`<b>${esc(title(v))}</b>　`:""}${esc(detail(v))}</p>`).join("")}
        ${showScores && chips?`<div class="sd-ranked">${t("\u5019\u9009\u5206\u6570","Candidate scores")} · τ ${esc(a.tau)}　${chips}</div>`:""}
        <div class="sd-fixes">${controls}</div><span class="sd-feedback" role="status"></span>
      </div></details>`;
  }
  function explain() {
    close();
    if(inner) back();
    const panel=$(".sd-routing");
    if(panel) {
      panel.open=true;
      toTop();
      panel.querySelector("summary").focus({preventScroll:true});
    }
  }
  function fix(action) {
    close();
    if(state.busy && action!=="evidence") {
      $(".sd-feedback").textContent=t("\u8bf7\u7b49\u5f53\u524d\u4efb\u52a1\u5b8c\u6210\u540e\u518d\u8c03\u6574。","Wait for the current task to finish.");
      return;
    }
    if(action==="edit") {
      const saved=graph.a.runtime?.user_dfa?.id;
      if(!state.myDfaDirty && saved && state.myDfas.some(d=>d.id===saved)) selectMyDfa(saved);
      openMyDfaStudio();
    }
    if(action==="evidence") evidenceSources.open();
    if(action==="threshold" || action==="template") {
      if(canRefineCurrentReport()) {
        if(els.query.value.trim()) {
          $(".sd-feedback").textContent=t("\u8f93\u5165\u6846\u4e2d\u6709\u672a\u53d1\u9001\u7684\u4fee\u8ba2\u8981\u6c42，\u8bf7\u5148\u5904\u7406\u540e\u518d\u65b0\u5efa\u4efb\u52a1。","Finish your unsent revision first.");
          return;
        }
        const query=graph.a.query || state.activeQuery;
        resetWorkspace();
        els.query.value=query;
        autoResizeComposer();
      }
      els.thresholdPresetControl.open=action==="threshold";
      if(action==="template") writingLibrary.open();
      else els.thresholdPresetControl.querySelector("summary").focus({preventScroll:true});
    }
    if(action==="query" && !state.busy) {
      if(!els.query.value.trim()) els.query.value=graph.a.query||state.activeQuery||"";
      autoResizeComposer();
      els.query.focus();
    }
  }
  function branchCheck(n,e) {
    return e && n.step?.decision?.checks?.find(row=>String(row.edge_id)===e.id);
  }
  function verdict(check) {
    if(!check) return "";
    const labels={true:t("\u6761\u4ef6\u6210\u7acb","Passed"),false:t("\u6761\u4ef6\u4e0d\u6210\u7acb","Failed"),missing:t("\u7f3a\u5c11\u6307\u6807","Missing"),
      ambiguous:t("\u6807\u7684\u4e0d\u552f\u4e00","Ambiguous"),conflict:t("\u6765\u6e90\u51b2\u7a81","Conflicting"),unsupported:t("\u65e0\u6cd5\u8ba1\u7b97","Unsupported"),
      default:t("\u76f4\u63a5\u8f6c\u79fb","Direct"),structural:t("\u7ed3\u6784\u6761\u4ef6","Structural")};
    const value=exists(check.value)?[check.subject,check.value,check.unit].join(" "):"";
    if (check.absolute && exists(check.value)) {
      const refs=(check.evidence_ids||[]).join(", ");
      const comparison="|"+check.value+"%| "+(Math.abs(check.value)>=check.threshold?"≥":"<")+" "+check.threshold+"%";
      return [labels[check.status],check.subject,comparison,refs,check.start+" → "+check.end,
        t("\u4e2a\u80a1\u5206\u6790\u89c4\u5219","Equity rule")].filter(Boolean).join(" · ");
    }
    const others=(check.subjects || check.values || []).join(" / ");
    return [value||others,labels[check.status],check.would_repeat?t("\u56de\u8fb9","Back edge"):""].filter(Boolean).join(" · ");
  }
  function frame() {
    host.innerHTML=`<div class="sd-routing-slot"></div><div class="sd-head">
      <div class="sd-title"><button type="button" data-sd="back" hidden>← ${t("\u5b50 DFA","Sub-DFA")}</button><h3>${t("\u72b6\u6001\u8f6c\u79fb\u56fe","State transitions")}</h3><span id="sdStats"></span></div>
      <div class="sd-actions">
        <div class="sd-modes" role="group" aria-label="${t("\u56fe\u5f62\u8303\u56f4","Graph scope")}">
          ${tool("all",t("\u67e5\u770b\u672c\u6b21\u5b50 DFA","Show the entire Sub-DFA"),t("\u5b8c\u6574\u5b50\u56fe","Overview"))}
          ${tool("local",t("\u67e5\u770b\u5f53\u524d\u72b6\u6001\u7684\u6240\u6709\u540e\u7ee7","Compare outgoing transitions"),t("\u5206\u652f\u5bf9\u7167","Branches"))}
          ${tool("scores",t("\u6bd4\u8f83\u5339\u914d\u5206\u6570\u4e0e\u5165\u9009\u60c5\u51b5","Compare scores and matches"),t("\u5339\u914d\u5206\u6790","Matches"))}
        </div>
        <div class="sd-zoom">
          <button type="button" class="lang-compact" data-language-toggle></button>
          ${tool("minus",t("\u7f29\u5c0f","Zoom out"))}<output id="sdScale"></output>${tool("plus",t("\u653e\u5927","Zoom in"))}
          ${tool("fit",t("\u9002\u5e94\u753b\u5e03","Fit diagram"))}${tool("expand",t("\u653e\u5927\u67e5\u770b","Expand"))}
        </div>
      </div>
    </div>
    <div class="sd-inside-bar" hidden></div>
    <div class="sr-scores" hidden></div>
    <div class="sd-paper">
      <div class="sr-focus"></div>
      <div id="graphShell" tabindex="0" aria-label="${t("\u72b6\u6001\u56fe，\u53ef\u62d6\u52a8\u753b\u5e03","State diagram. Drag to pan.")}">
        <svg id="dfaSvg" role="group" aria-label="${t("\u5b50 DFA \u72b6\u6001\u53ca\u8f6c\u79fb","Sub-DFA states and transitions")}"></svg>
      </div>
      <div class="sd-key"></div>
    </div>
    <div class="sd-info" aria-live="polite" tabindex="-1"></div>
    <div class="sd-extra"></div>
    <details class="sd-matrix"><summary>${icon("table")}${t("\u72b6\u6001\u8f6c\u79fb\u8868","Transition table")}</summary><div></div></details>`;
  }

  const NW=202, NH=100, PAD=24;
  // Route consecutive edges across each row. A non-linear graph uses side
  // lanes so that a skip, back edge or self-loop never runs through a state.
  function overview(space) {
    const order=graph.order, positions=new Map(), lines=[];
    const index=new Map(order.map((id,i)=>[id,i]));
    const direct=new Set();
    const special=graph.links.filter(e=>{
      if(index.get(e.target)!==index.get(e.source)+1 || direct.has(e.source)) return true;
      direct.add(e.source);
      return false;
    });
    if (space<490 && !special.length) return compactDiagram(order);
    const capacity=space>=1040 ? 4 : space>=720 ? 3 : space>=490 ? 2 : 1;
    const cols=special.length?1:Math.ceil(order.length/Math.ceil(order.length/capacity));
    const gx=Math.max(124,Math.min(172,(space-2*PAD-cols*NW)/Math.max(1,cols-1)));
    const gy=cols===1 ? 67 : 84;
    const rows=Math.ceil(order.length/cols);
    const w=2*PAD+cols*NW+(cols-1)*gx+(special.length?176+special.length*24:0);
    const h=2*PAD+rows*NH+(rows-1)*gy;
    for(const [i,id] of order.entries()) {
      const r=Math.floor(i/cols);
      const c=r%2 ? cols-1-i%cols : i%cols;
      positions.set(id,{x:PAD+c*(NW+gx),y:PAD+r*(NH+gy)});
    }
    for(const e of graph.links) {
      const p=positions.get(e.source),q=positions.get(e.target);
      const lane=special.indexOf(e);
      if(lane>=0) {
        const x=p.x+NW, y=p.y+NH*.32, end=q.y+NH*.7, side=x+160+lane*24;
        lines.push({e,d:`M${x} ${y}H${side}V${end}H${x+3}`,x:x+76,y:y-12,label:e.id});
      } else if(p.x===q.x) {
        const x=p.x+NW/2, y=p.y+NH;
        const right=cols===1 || x<w/2;
        lines.push({e,d:`M${x} ${y}V${q.y-3}`,x:x+(right?1:-1)*(cols===1?51:84),y:y+gy/2,max:cols===1?78:144});
      } else {
        const dir=q.x>p.x?1:-1, x=p.x+(dir>0?NW:0), y=p.y+NH/2;
        lines.push({e,d:`M${x} ${y}h${dir*(gx-3)}`,x:x+dir*gx/2,y:y-19,max:gx-10});
      }
    }
    return {w,h,lines,boxes:order.map(id=>({n:graph.nodes.get(id),...positions.get(id)}))};
  }

  function compactDiagram(order) {
    const w=324, step=88;
    const boxes=order.map((id,i)=>({n:graph.nodes.get(id),x:16,y:12+i*step,compact:true}));
    const lines=graph.links.map(e=>{
      const y=boxes[order.indexOf(e.source)].y+50;
      return {e,d:"M62 "+y+"v35",x:166,y:y+19,max:184};
    });
    return {w,h:step*order.length-14,boxes,lines};
  }

  function neighborhood(space) {
    const n=graph.nodes.get(focus);
    const choices=n.choices;
    if(space<585) {
      const boxes=[{n,x:66,y:15}], lines=[];
      choices.forEach((e,i)=>{
        const y=165+i*145;
        boxes.push({n:graph.nodes.get(e.target)||{id:e.target,label:e.name},x:86,y,option:e});
        lines.push({e,d:"M66 65H28V"+(y+NH/2)+"H83",x:175,y:y-22,max:240});
      });
      return {w:312,h:135+145*choices.length,boxes,lines};
    }
    const gap=Math.max(238,Math.min(450,space-2*NW-2*PAD));
    const h=2*PAD+Math.max(1,choices.length)*(NH+26)-26;
    const w=2*PAD+2*NW+gap;
    const y=(h-NH)/2;
    const boxes=[{n,x:PAD,y}], lines=[];
    choices.forEach((e,i)=>{
      const next=graph.nodes.get(e.target);
      const row=PAD+i*(NH+26), x=PAD+NW;
      const dy=row+NH/2, sy=y+NH/2;
      const bend=x+gap*.16;
      boxes.push({x:x+gap,y:row,n:next||{id:e.target,label:e.name},option:e});
      lines.push({e,d:`M${x} ${sy}H${bend}V${dy}H${x+gap-3}`,x:bend+gap*.4,y:dy-20,max:gap*.75});
    });
    return {w,h,lines,boxes};
  }

  function shorten(str,max) {
    let len=0,out="";
    const display=IS_ENGLISH && window.AutoLogicI18n ? window.AutoLogicI18n.translateText(String(str)):String(str);
    for(const ch of display) {
      len+=ch.charCodeAt(0)>255 ? 1 : .58;
      if(len>max) return out+"…";
      out+=ch;
    }
    return out;
  }
  function nodeSvg({n,x,y,option,compact}) {
    const other=option && !option.selected;
    const marked=n.id===focus && !option;
    const chosen=graph.edges.get(edgeKey);
    const target=chosen && n.id===chosen.target && (!option || chosen.id===option.id);
    const name=other ? (option.candidate?t("\u5907\u9009","Candidate"):t("\u6a21\u677f","Template")) : caption(n);
    const src=option && graph.nodes.get(option.source);
    const test=src && branchCheck(src,option);
    const evaluated=test && !["default","structural"].includes(test.status);
    const mark=option && !graph.pending && (option.selected?t("\u5df2\u9009\u7528","Selected"):option.candidate?t("\u672a\u9009\u7528","Not selected"):t("\u4ec5\u6a21\u677f","Template"));
    const meta=other ? (evaluated ? verdict(test) : t("\u6b64\u8f6c\u79fb\u672a\u9009\u7528","Edge not selected")) : secondary(n);
    const classes=["sd-node",marked?"is-focus":"",target?"is-target":"",other?"is-other":"",n.stop?"is-stop":"",n.end?"is-end":""].join(" ");
    const action=other ? `data-edge="${esc(option.id)}"` : `data-node="${esc(n.id)}"`;
    const inside=!other && inspector.available(n);
    const title=n.id+" · "+n.label+" · "+name+" · "+meta+(inside?" · "+t("\u53cc\u51fb\u8fdb\u5165\u5185\u90e8 DFA","Double-click to inspect"):"");
    const badge=n.stop?"#af5024":n.end?"#0c7763":n.start?"#5046a5":"#698484";
    const depth=inside?`<g class="sd-depth" data-depth="${esc(n.id)}" transform="translate(${compact?230:139},${compact?14:66})">
        <title>${t("\u8fdb\u5165\u5185\u90e8 DFA","Inspect inside")}</title>
        <rect width="48" height="22" rx="6"/><path d="M8 8h5v6H8zM13 11h5m0-4v8m0-8h4m-4 8h4"/>
        <text x="36" y="15" text-anchor="middle">${n.def.internal_dfa.states.length}</text>
      </g>`:"";
    const score=reading.score(n.match);
    const count=n.row?.cards.length;
    const stats=[];
    if(score!==null && !other) stats.push(t("\u5339\u914d ","Match ")+fmt(score));
    if(count!=null && !other) stats.push(t("\u5019\u9009 ","Inputs ")+count);
    const facts=stats.join("  ")||meta;
    const compare=option && layout.w>400 && !graph.pending;
    const showStats=!other && (score!==null || count!=null);
    const branchHint=option && evaluated?
      t(test.status==="true"?"\u6761\u4ef6\u6210\u7acb":test.status==="false"?"\u6761\u4ef6\u672a\u6ee1\u8db3":verdict(test),
        test.status==="true"?"Condition met":test.status==="false"?"Condition failed":verdict(test)):
      option?.candidate?t("\u5019\u9009\u8f6c\u79fb","Candidate"):t("\u6a21\u677f\u540e\u7ee7","Template only");
    const narrowCheck=option && !compare && evaluated;
    const footer=narrowCheck?[branchHint,exists(option.priority)?t("\u4f18\u5148\u7ea7 ","P")+option.priority:""].filter(Boolean).join(" · "):
      showStats ? facts:compare?branchHint:meta;
    const footerWidth=inside?116:169;
    const estimate=[...footer].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:6.6),0);
    const fitText=estimate>footerWidth && (showStats||narrowCheck)?` textLength="${footerWidth}" lengthAdjust="spacingAndGlyphs"`:"";
    if(compact) {
      const role=n.start||n.end||n.stop||n.branch?name:"";
      return `<g class="${classes} sd-compact" transform="translate(${x},${y})" role="button" tabindex="0" ${action} aria-label="${esc(title)}" aria-pressed="${marked}">
        <title>${esc(title)}</title><rect class="sd-frame" width="292" height="50" rx="10"/>
        ${n.end?'<rect class="sd-end" x="4" y="4" width="284" height="42" rx="7"/>':""}
        <text x="12" y="${role?21:29}" class="sd-id">${esc(shorten(n.id,5.2))}</text>
        <text x="74" y="${showStats?21:30}" class="sd-name">${esc(shorten(n.label,inside?10:13))}</text>
        ${showStats?`<text x="74" y="39" class="sd-note">${esc(facts)}</text>`:""}
        <text x="12" y="37" class="sd-role">${esc(role)}</text>${depth}
      </g>`;
    }
    return `<g transform="translate(${x},${y})" class="${classes}" role="button" tabindex="0" ${action}
      aria-label="${esc(title)}" aria-pressed="${!!(marked || (other && target))}">
      <title>${esc(title)}</title>
      <rect class="sd-frame" width="${NW}" height="${NH}" rx="12"/>
      ${n.end && !other ? `<rect class="sd-end" x="5" y="5" width="${NW-10}" height="${NH-10}" rx="8"/>`:""}
      <circle cx="19" cy="21" r="4" fill="${other?"#97a1af":badge}"/>
      <text x="30" y="25" class="sd-id">${esc(shorten(n.id,10))}</text>
      <text x="${NW-16}" y="25" text-anchor="end" class="sd-role">${esc(mark || (n.branch&&!n.stop?t("\u5206\u652f × "+n.choices.length,n.choices.length+" options"):name))}</text>
      <text x="16" y="55" class="sd-name">${esc(shorten(n.label,10))}</text>
      <text x="16" y="82" class="sd-note"${fitText}>${esc(showStats||narrowCheck?footer:shorten(footer,inside?10:14))}</text>
      ${depth}
    </g>`;
  }
  function edgeSvg({e,d,x,y,max=132,label}) {
    const r=rule(e), chosen=edgeKey===e.id;
    const color=graph.pending || !e.selected?"muted":r.conditional?"guard":"normal";
    const source=graph.nodes.get(e.source);
    const test=reading.branchTest(source,e);
    const readable=local && test?.rule?[test.c.ticker,test.rule].filter(Boolean).join(" "):r.brief;
    const name=label || (IS_ENGLISH && window.AutoLogicI18n?window.AutoLogicI18n.translateText(readable):readable);
    const measure=str=>[...str].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:7),0);
    const text=measure(name)<=max ? name : shorten(name,(max-24)/12);
    const compare=local && !graph.pending && layout.w>400;
    const outcome=compare ? reading.note(source,e).replace("Priority ","P"):"";
    const hint=source.label+" → "+e.name+" · "+r.title+(outcome?" · "+outcome:"");
    const len=Math.min(max,Math.max(46,measure(text)+16));
    const sizing=measure(text)>len-14 ? 'textLength="'+(len-14)+'" lengthAdjust="spacingAndGlyphs"' : "";
    return `<g class="sd-link sd-${color} ${chosen?"is-current":""}" data-edge="${esc(e.id)}" role="button" tabindex="0" aria-label="${esc(hint)}" aria-pressed="${chosen}">
      <title>${esc(hint)}</title>
      <path d="${d}" stroke="transparent" stroke-width="20" fill="none"/>
      <path class="sd-wire" d="${d}" marker-end="url(#sd-${color})"/>
      <rect x="${x-len/2}" y="${y-12}" width="${len}" height="24" rx="6"/>
      <text text-anchor="middle" ${sizing} x="${x}" y="${y+4}">${esc(text)}</text>
      ${outcome?`<text class="sr-wire-info ${test?.c.status==="true"?"sr-ok":test && !["default","structural"].includes(test.c.status)?"sr-warn":""}" text-anchor="middle" x="${x}" y="${y+42}">${esc(shorten(outcome,(max-6)/12))}</text>`:""}
    </g>`;
  }
  function scale() {
    if(!layout) return;
    const shell=$("#graphShell"),svg=$("#dfaSvg");
    if(fit) zoom=Math.max(.01,Math.min((shell.clientWidth-2)/layout.w,(shell.clientHeight-2)/layout.h,1.35));
    svg.style.width=Math.ceil(layout.w*zoom)+"px";
    svg.style.height=Math.ceil(layout.h*zoom)+"px";
    $("#sdScale").textContent=Math.round(zoom*100)+"%";
    $('[data-sd="minus"]').disabled=zoom<=.23;
    $('[data-sd="plus"]').disabled=zoom>=2.4;
  }
  function draw() {
    if(!graph?.order.length || !host.clientWidth || scoresOpen) return;
    const n=graph.nodes.get(focus);
    const shell=$("#graphShell");
    width=shell.offsetWidth;
    if(!n.choices.length) local=false;
    layout=inner?inspector.layout(inner,width):local?neighborhood(width):overview(width);
    const svg=$("#dfaSvg");
    const markers=[["normal","#158173"],["guard","#6455b8"],["muted","#8999a6"]].map(([key,color])=>
      `<marker id="sd-${key}" markerUnits="userSpaceOnUse" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto"><path d="M1 1L11 6L1 11Z" fill="${color}"/></marker>`).join("");
    svg.setAttribute("viewBox",`0 0 ${layout.w} ${layout.h}`);
    svg.innerHTML=inner?inspector.diagram(inner,layout,shorten):`<defs>${markers}</defs>`+[...layout.lines].sort((a,b)=>Number(a.e.selected)-Number(b.e.selected)).map(edgeSvg).join("")+layout.boxes.map(nodeSvg).join("");
    if(inner) inspector.highlight(svg,inner);
    const maxHeight=host.classList.contains("sd-expanded") ? innerHeight*.62 : Math.min(innerHeight*(width<590 ? .52 : .55),600);
    const byWidth=(width-14)/layout.w;
    const auto=inner ? Math.min(1.12,byWidth,width<690?1.04:Math.max(.76,(maxHeight-12)/layout.h)) :
      Math.min(1.12,Math.max(.81,Math.min(byWidth,(maxHeight-12)/layout.h)));
    if(!fit && !zoom) zoom=auto;
    shell.style.setProperty("--diagram-h",Math.ceil(layout.h*auto+12)+"px");
    scale();
    $('[data-sd="local"]').disabled=!n.choices.length;
    for(const key of ["local","all"]) $('[data-sd="'+key+'"]').setAttribute("aria-pressed",String(key==="local"?local:!local));
    if(inner) {
      $(".sd-key").innerHTML=`<span><i class="guard"></i>${t("\u9009\u4e2d\u8f6c\u79fb\u6216\u5165\u8fb9","Selected / incoming")}</span>
        <span><i></i>${t("\u51fa\u8fb9","Outgoing")}</span><span><i class="si-other"></i>${t("\u5176\u4ed6\u8f6c\u79fb","Other")}</span>
        <small>${t("\u70b9\u51fb\u8282\u70b9\u6216\u8fde\u7ebf\u67e5\u770b\u5b9a\u4e49","Select a state or edge for its definition")}</small>`;
      return;
    }
    $(".sd-key").innerHTML=`${!graph.pending?`<span><i></i>${t("\u987a\u5e8f\u6216\u76f4\u63a5\u8f6c\u79fb","Direct / sequential")}</span>
      <span><i class="guard"></i>${t("\u5e26\u6761\u4ef6\u8f6c\u79fb","Labeled condition")}</span>`:""}
      ${local || graph.pending?`<span><i class="muted"></i>${graph.pending?t("\u6761\u4ef6\u5f85\u786e\u8ba4","Pending"):t("\u672c\u6b21\u672a\u9009","Alternative")}</span>`:""}
      <small>${[...graph.nodes.values()].some(inspector.available)?t("\u53cc\u51fb\u72b6\u6001\u8fdb\u5165\u5185\u90e8 DFA，\u70b9\u51fb\u7bad\u5934\u89e3\u6790\u8f6c\u79fb","Double-click a state to enter it. Select an arrow for details."):t("\u70b9\u51fb\u72b6\u6001\u6216\u7bad\u5934\u67e5\u770b\u4f9d\u636e","Select a state or arrow to inspect it")}</small>`;
  }

  function kind(e) {
    if(graph.pending) return t("\u5f85\u786e\u8ba4","Pending");
    if(e.selected) return t("\u5df2\u9009","Selected");
    return e.candidate?t("\u5907\u9009","Candidate"):t("\u6a21\u677f\u5206\u652f","Template");
  }
  function transitionDetail(n,e) {
    if(graph.pending) return t("\u56fe\u4e2d\u4e3a\u5019\u9009\u72b6\u6001，\u5f85\u672c\u6b21\u68c0\u7d22\u5b8c\u6210\u540e\u786e\u8ba4\u8f6c\u79fb。","Showing candidates until retrieval completes.");
    const decision=n.step?.decision;
    const check=branchCheck(n,e);
    if(check && !["structural","default"].includes(check.status)) {
      const extra=check.would_repeat?t("\u8fd9\u6761\u8f6c\u79fb\u4f1a\u91cd\u590d\u5df2\u7ecf\u8bbf\u95ee\u7684\u72b6\u6001。","This transition would repeat a state."):
        check.status==="true" && !e.selected && decision.mode==="overlap" && decision.edge_id?t("\u53e6\u4e00\u6761\u6210\u7acb\u7684\u5206\u652f\u4f18\u5148\u7ea7\u66f4\u9ad8\u6216\u540c\u7ea7\u6392\u5e8f\u66f4\u9760\u524d。","Another matching edge ranked ahead."):
        decision.mode==="cycle"?t("\u518d\u6b21\u8fdb\u5165\u8be5\u72b6\u6001\u4f1a\u5f62\u6210\u5faa\u73af。","Following this edge would repeat a state."):"";
      return [verdict(check),extra].filter(Boolean).join("　");
    }
    if(n.stop) {
      const gap=n.step?.stop_reason || graph.a.evidence_summary?.gaps?.find(g=>["no_evidence","unsupported_transition"].includes(g.code));
      return gap ? [gap.label,gap.detail].filter(Boolean).join("  ") : t("\u8bb0\u5f55\u6807\u8bb0\u4e3a STOP，\u672c\u6b21\u5728\u8fd9\u91cc\u4e2d\u6b62。","The recorded STOP indicates an interrupted transition.");
    }
    if(!e) return n.end?t("\u672c\u6b21\u5b50 DFA \u5728\u6b64\u7ed3\u675f。","The selected Sub-DFA ends here."):t("\u6ca1\u6709\u53ef\u6838\u5bf9\u7684\u540e\u7ee7\u8bb0\u5f55。","No recorded successor.");
    const r=rule(e);
    const reason=n.step?.reason;
    const measurement=/^DGS10\s*([+-]?\d+(?:\.\d+)?)\s*bp$/i.exec(reason || "");
    const gate=/^10Y\s*(≥|>=|<)\s*\+?([\d.]+)\s*bp$/i.exec(r.title);
    if(measurement && gate) {
      const delta=Number(measurement[1]), threshold=Number(gate[2]);
      const meets=gate[1]==="<" ? delta<threshold : delta>=threshold;
      const display=measurement[1]+" bp";
      return t("\u7f8e\u56fd 10 \u5e74\u671f\u56fd\u503a\u6536\u76ca\u7387\u53d8\u52a8 "+display+"，"+(meets?"\u6ee1\u8db3":"\u4e0d\u6ee1\u8db3")+"\u8be5\u6761\u4ef6。",
        "US 10-year Treasury yield change "+display+(meets?" meets":" does not meet")+" this condition.");
    }
    if(!e.selected) return e.candidate ?
      t("\u8fd9\u6761\u8fb9\u51fa\u73b0\u5728\u5019\u9009\u5b50\u56fe\u4e2d，\u672c\u6b21\u672a\u9009\u7528。","This edge belongs to the candidate set and was not selected.") :
      t("\u6765\u81ea\u539f\u6a21\u677f\u7684\u5176\u4ed6\u540e\u7ee7，\u672c\u6b21\u5b50\u56fe\u672a\u9009\u7528。","Another template successor, outside the selected subgraph.");
    if(decision?.mode==="default" && e.selected)
      return t("\u6570\u503c\u6761\u4ef6\u5747\u4e0d\u6210\u7acb，\u4f7f\u7528\u660e\u786e\u8bbe\u7f6e\u7684\u76f4\u63a5\u8f6c\u79fb。","All numerical tests failed. The explicit default applies.");
    if(decision?.mode==="structural" && e.selected && r.conditional)
      return t("\u672c\u6b21\u6309\u5199\u4f5c\u7ed3\u6784\u9009\u62e9\u8fd9\u6761\u8fb9，\u672a\u5bf9\u8be5\u6587\u672c\u6761\u4ef6\u505a\u5355\u72ec\u7684\u6570\u503c\u9a8c\u8bc1。","Selected by structure. The text condition was not independently evaluated.");
    if(r.recorded && reason) return t("\u672c\u6b21\u5224\u5b9a\u8bb0\u5f55","Recorded observation")+" · "+reason;
    if (r.conditional && graph.a.raw_subtree?.query_processing_metadata?.method==="condition-constrained-path-subdfa" && !graph.a.evidence_steps?.length)
      return t("\u7cfb\u7edf\u6839\u636e\u547d\u4e2d\u72b6\u6001\u7684\u8986\u76d6\u60c5\u51b5、\u76f8\u4f3c\u5ea6\u548c\u5386\u53f2\u8f6c\u79fb\u9891\u7387\u9009\u53d6\u8be5\u8fb9。\u56fe\u4e2d\u6761\u4ef6\u6765\u81ea\u6a21\u677f。",
        "The edge was selected using matched-state coverage, similarity and historical transition frequency. Its condition comes from the template.");
    if(r.conditional) return r.recorded ?
      t("\u672c\u6b21\u8bb0\u5f55\u4e86\u8fd9\u6761\u8f6c\u79fb，\u672a\u5355\u72ec\u8bb0\u5f55\u6761\u4ef6\u89c2\u6d4b\u503c。","The transition is recorded without a separate observation.") :
      t("\u6a21\u677f\u7ed9\u51fa\u4e86\u8f6c\u79fb\u6761\u4ef6，\u672c\u6b21\u6ca1\u6709\u72ec\u7acb\u7684\u6761\u4ef6\u9a8c\u8bc1\u8bb0\u5f55。","Template rule. No separate evaluation was recorded.");
    return n.choices.length===1 ? t("\u5f53\u524d\u72b6\u6001\u53ea\u6709\u4e00\u4e2a\u540e\u7ee7，\u6309\u7ed3\u6784\u987a\u5e8f\u8f6c\u79fb。","Only one successor is defined for this state.") :
      t("\u672c\u6b21\u91c7\u7528\u8be5\u540e\u7ee7，\u672a\u8bb0\u5f55\u989d\u5916\u7684\u5224\u65ad\u6761\u4ef6。","Selected successor. No further test was recorded.");
  }
  function detail() {
    const n=graph.nodes.get(focus);
    const edge=graph.edges.get(edgeKey);
    $(".sr-focus").innerHTML=reading.focusBar(graph,n,edge,rule,inner);
    if(inner) {
      $(".sd-info").innerHTML=inspector.innerDetail(inner,graph,kind);
      return;
    }
    const score=n.match?.score ?? n.match?.similarity;
    const fields=[];
    const add=(a,b)=>{if(exists(b)) fields.push(`<span>${a} <b>${esc(b)}</b></span>`);};
    if(exists(score)) add(t("\u5339\u914d\u5206","Match"),fmt(score));
    if(exists(n.match?.similarity) && n.match.similarity!==score) add(t("\u8bed\u4e49\u76f8\u4f3c\u5ea6","Similarity"),fmt(n.match.similarity));
    if(n.match && exists(graph.a.tau)) add("τ",graph.a.tau);

    if(edge) {
      if(!inspectingEdge) add(t("\u8f6c\u79fb\u7f16\u53f7","Edge ID"),edge.id);
      add(t("\u4f18\u5148\u7ea7","Priority"),edge.priority);
      add(t("\u5386\u53f2\u652f\u6301\u6587\u6863","Support docs"),exists(edge.support_documents)?Number(edge.support_documents).toLocaleString("en-US"):null);
      add(t("\u9891\u7387\u539f\u503c","Raw frequency"),edge.frequency);
    }
    if(n.step?.reason && !inspectingEdge && (!edge || rule(edge).recorded)) add(t("\u5224\u5b9a\u8bb0\u5f55","Observation"),n.step.reason);

    const mainEdge=edge && rule(edge);
    if (edge && !edge.condition_symbol) add(t("\u72b6\u6001\u7f16\u53f7","State IDs"),n.id+" → "+edge.target);
    const linked=n.row && n.row.cards.length ? `<button type="button" class="sd-action" data-bind-open="${n.row.i}">${t(`\u5019\u9009\u6750\u6599 · ${n.row.cards.length}`,`Candidates · ${n.row.cards.length}`)} ↗</button>`:"";
    const def=n.def?.internal_dfa;
    const enter=inspector.available(n)?`<button type="button" class="sd-drill" data-sd="enter">${icon("local")}${t("\u8fdb\u5165\u5185\u90e8 DFA","Inspect inside")} · ${def.states.length} ↗</button>`:
      `<small>${graph.pending?t("\u7b49\u5f85\u5185\u90e8\u5b9a\u4e49","Awaiting definition"):t("\u6b64\u72b6\u6001\u672a\u4fdd\u5b58\u5185\u90e8\u7ed3\u6784","No internal definition saved")}</small>`;
    const title=edge ? `${esc(n.label)} ${icon("arrow")} ${esc(edge.name)}` : esc(n.label);
    const list=n.choices.length?reading.decisionList(n,edge,rule,kind,graph,verdict):"";
    const val=mainEdge ? mainEdge.title : caption(n);
    const formula=edge?.condition_symbol ? `δ(${n.id}, ${edge.condition_symbol}) = ${edge.target}` : "";
    $(".sd-info").innerHTML=`<div class="sd-detail">
      ${edge && (inspectingEdge || (!edge.selected && !graph.pending))?`<div class="si-kicker">${t("\u8f6c\u79fb\u903b\u8f91\u89e3\u6790","Transition details")} · ${kind(edge)} · ${esc(edge.id)}</div>`:""}
      <div class="sd-line"><strong>${title}</strong><div class="sd-links">${enter}${linked}</div></div>
      <div class="sd-reason"><b>${esc(val)}</b><span>${esc(transitionDetail(n,edge))}</span></div>
      ${formula || mainEdge?.predicate?`<div class="sd-code">${[formula,mainEdge?.predicate].filter(Boolean).map(x=>`<code>${esc(x)}</code>`).join("")}</div>`:""}
      <div class="sd-metrics">${fields.join("")}</div>
      ${reading.evidenceLink(n,edge)}
      ${reading.stateDetail(graph,n)}
      </div>
      <div class="sd-adj"><div class="sd-adj-title"><strong>${t("\u540e\u7ee7\u72b6\u6001","Successors")} · ${n.choices.length}</strong>
      ${n.choices.length>1 && !local ? `<button type="button" data-sd="compare">${t("\u5c55\u5f00\u5bf9\u7167","Compare")} ↗</button>`:""}</div>
      ${list || `<p>${n.stop?t("\u672a\u53d1\u751f\u540e\u7eed\u8f6c\u79fb","No subsequent transition"):t("\u65e0\u540e\u7ee7\u72b6\u6001","No successor")}</p>`}
      ${inspector.outerDetail(n,edge,graph,rule)}
      ${n.incoming.length?`<div class="sd-prev">${t("\u524d\u9a71","Predecessor")}${n.incoming.map(e=>`<button type="button" data-edge="${esc(e.id)}">← ${esc(graph.nodes.get(e.source).label)}</button>`).join("")}</div>`:""}</div>`;
  }

  function matrix() {
    if(inner) {
      $(".sd-matrix").hidden=!inner.links.length;
      $(".sd-matrix div").innerHTML=`<table><thead><tr>${(IS_ENGLISH?["Source","Guard","Target","Support docs"]:["\u8d77\u70b9","\u6a21\u677f\u6761\u4ef6","\u76ee\u6807","\u5386\u53f2\u652f\u6301\u6587\u6863"]).map(v=>`<th>${v}</th>`).join("")}</tr></thead>
      <tbody>${inner.links.map(e=>`<tr><td>${esc(e.source)} · ${esc(e.from.label)}</td>
        <td><button type="button" data-inner-edge="${e.id}">${esc(e.condition||"—")}</button></td>
        <td>${esc(e.target)} · ${esc(e.to.label)}</td><td>${esc(e.support_documents??"—")}</td></tr>`).join("")}</tbody></table>`;
      return;
    }
    const rows=graph.order.flatMap(id=>{
      const n=graph.nodes.get(id);
      return n.choices.map(e=>{
        const r=rule(e);
        return `<tr><td><button type="button" data-edge="${esc(e.id)}">${esc(e.id)}</button></td>
          <td>${esc(n.label)}<small>${esc(id)}</small></td><td>${esc(r.title)}
          ${r.predicate?`<code>${esc(r.predicate)}</code>`:""}</td>
          <td>${esc(e.name)}<small>${esc(e.target)}</small></td>
          <td>${esc(verdict(branchCheck(n,e)) || r.recorded && n.step?.reason || "—")}</td><td><b class="${e.selected?"on":""}">${kind(e)}</b></td></tr>`;
      });
    });
    $(".sd-matrix").hidden=!rows.length;
    $(".sd-matrix div").innerHTML=`<table><thead><tr>${(IS_ENGLISH?["ID","Source","Condition","Target","Observation","Status"]:
      ["\u8f6c\u79fb\u7f16\u53f7","\u5f53\u524d\u72b6\u6001","\u8f6c\u79fb\u6761\u4ef6","\u76ee\u6807\u72b6\u6001","\u5224\u5b9a\u8bb0\u5f55","\u72b6\u6001"]).map(v=>`<th>${v}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
  }
  function syncMode() {
    host.classList.toggle("sr-comparing",scoresOpen);
    $(".sr-scores").hidden=!scoresOpen;
    $('[data-sd="scores"]').setAttribute("aria-pressed",String(scoresOpen));
    if(scoresOpen) {
      for(const key of ["local","all"]) $('[data-sd="'+key+'"]').setAttribute("aria-pressed","false");
    }
  }
  function locate(id,branchMode=false) {
    if(!graph.nodes.has(id)) return;
    touched=true;
    scoresOpen=false;
    syncMode();
    inspectingEdge=false;
    select(id,null,branchMode);
    toTop();
    const node=$("#dfaSvg .is-focus");
    if(node) {
      node.scrollIntoView({block:"nearest",inline:"nearest"});
      node.focus({preventScroll:true});
    }
  }
  function scope() {
    const count=graph.order.length, links=graph.links.length;
    const totals=[...graph.nodes.values()].reduce((total,n)=>total+(n.def?.internal_dfa?.states?.length || 0),0);
    const stats=graph.pending?t("\u5019\u9009\u7ed3\u6784","Provisional"):t(`${count} \u4e2a\u72b6\u6001 · ${links} \u6761\u8f6c\u79fb`,`${count} states · ${links} transitions`);
    const forks=[...graph.nodes.values()].filter(n=>n.branch).length;
    const info=forks?t(` · ${forks} \u4e2a\u5206\u652f\u70b9`,` · ${forks} ${forks===1?"fork":"forks"}`):totals?t(` · \u5185\u90e8\u72b6\u6001\u5171 ${totals} \u4e2a`,` · ${totals} inner states`):"";
    const errors=graph.missing.size?t(` · ${graph.missing.size} \u6761\u8f6c\u79fb\u7f3a\u5c11\u5b9a\u4e49`,` · ${graph.missing.size} unresolved edges`):"";
    host.classList.toggle("sd-nested",!!inner);
    $(".sd-routing-slot").hidden=!!inner;
    $(".sr-scores").innerHTML=inner?"":reading.scoreList(graph);
    $('[data-sd="scores"]').hidden=!$(".sr-ranking");
    if(!$(".sr-ranking")) scoresOpen=false;
    syncMode();
    $(".sd-modes").hidden=!!inner;
    $('[data-sd="back"]').hidden=!inner;
    $(".sd-inside-bar").hidden=!inner;
    $(".sd-title h3").textContent=inner?t("\u72b6\u6001\u5185\u90e8 DFA","State DFA"):t("\u72b6\u6001\u8f6c\u79fb\u56fe","State transitions");
    $("#dfaSvg").setAttribute("aria-label",inner?t("\u5185\u90e8\u72b6\u6001\u53ca\u8f6c\u79fb","Internal states and transitions"):t("\u5b50 DFA \u72b6\u6001\u53ca\u8f6c\u79fb","Sub-DFA states and transitions"));
    if(inner) {
      const n=inner.parent;
      $("#sdStats").textContent=t(`${inner.states.size} \u4e2a\u72b6\u6001 · ${inner.links.length} \u6761\u8f6c\u79fb`,`${inner.states.size} states · ${inner.links.length} transitions`);
      const options=[...graph.nodes.values()].filter(inspector.available).map(p=>`<option value="${esc(p.id)}" ${p===n?"selected":""}>${esc(p.id)} · ${esc(p.label)}</option>`).join("");
      const unresolved=inner.unresolved.length;
      $(".sd-inside-bar").innerHTML=`<select aria-label="${t("\u5207\u6362\u5916\u5c42\u72b6\u6001","Switch parent state")}">${options}</select>
        <span>${t("\u6a21\u677f\u5b9a\u4e49","Template")} · ${t("\u672c\u6b21\u672a\u8bb0\u5f55\u5185\u90e8\u5404\u6761\u8f6c\u79fb\u7684\u89e6\u53d1\u60c5\u51b5","No per-edge execution record inside this state")}
        ${unresolved?t(` · ${unresolved} \u6761\u8f6c\u79fb\u7f3a\u5c11\u7aef\u70b9`,` · ${unresolved} unresolved edges`):""}</span>
        ${n.row?.cards.length?`<button type="button" class="sd-action" data-bind-open="${n.row.i}">${t("\u672c\u72b6\u6001\u5019\u9009\u6750\u6599","Parent candidates")} · ${n.row.cards.length} ↗</button>`:""}`;
    } else {
      $("#sdStats").textContent=stats+info+errors;
      $(".sd-inside-bar").replaceChildren();
    }
    const open=[...host.querySelectorAll(".sd-extra details[open]")].map(el=>el.classList[1]);
    $(".sd-extra").innerHTML=inspector.panels(graph,inner,rule);
    for(const name of open) $(".sd-extra ."+name)?.setAttribute("open","");
    matrix();
  }
  function toTop() {
    if(host.classList.contains("sd-expanded")) host.scrollTop=0;
    else host.scrollIntoView({block:"start",behavior:"instant"});
  }
  function reveal() {
    const panel=$(".sd-info");
    const expanded=host.classList.contains("sd-expanded");
    const scroll=expanded?host:els.conversation;
    const top=(expanded||inner?$(".sd-head"):els.stageRail).getBoundingClientRect().bottom+8;
    const bottom=scroll.getBoundingClientRect().bottom-12;
    const bounds=panel.getBoundingClientRect();
    const aim=Math.min(bounds.bottom,bounds.top+Math.max(155,bottom-top-105));
    if(bounds.top<top) scroll.scrollTop+=bounds.top-top;
    else if(aim>bottom) scroll.scrollTop+=aim-bottom;
  }
  function enter(id) {
    const n=graph.nodes.get(id);
    if(!inspector.available(n)) return;
    lastClick=null;
    const shell=$("#graphShell");
    if(!inner) overviewState={id:focus,zoom,fit,x:shell.scrollLeft,y:shell.scrollTop,inspect:inspectingEdge};
    if(focus!==id) {
      focus=id;
      edgeKey=n.out[0]?.id??null;
    }
    inner=inspector.inspect(graph,n,edgeKey);
    zoom=0;fit=false;
    scope();show();detail();
    shell.scrollTo(0,0);
    toTop();
    $('[data-sd="back"]').focus({preventScroll:true});
  }
  function back(edge) {
    if(!inner) return;
    const same=!edge && overviewState?.id===focus;
    inner=null;
    inspectingEdge=!!edge || (same && overviewState.inspect);
    const source=edge?.source??focus;
    zoom=same?overviewState.zoom:0;
    fit=same && overviewState.fit;
    scope();
    select(source,edge||graph.edges.get(edgeKey),edge?!edge.selected:local);
    if(same) $("#graphShell").scrollTo(overviewState.x,overviewState.y);
    else $("#graphShell").scrollTo(0,0);
    toTop();
    if(!same) $("#dfaSvg .is-focus")?.scrollIntoView({block:"nearest",inline:"nearest"});
    ($("#dfaSvg .is-focus")||$("#graphShell")).focus({preventScroll:true});
    overviewState=null;
    if(edge) reveal();
  }
  function selectInside(d,fromTable,fromMenu=false) {
    if(!inner) return;
    const edge=inner.links.find(e=>e.id===d.innerEdge);
    const active=edge?.from||inner.states.get(d.inside);
    if(!active) return;
    inner.active=active;
    inner.edge=edge;
    inspector.highlight($("#dfaSvg"),inner);
    detail();
    if(fromTable || fromMenu) toTop();
    const el=$("#dfaSvg "+(edge?".si-link[aria-pressed=true]":".si-primary"));
    if(fromTable || fromMenu || !el?.matches(":hover")) el?.scrollIntoView({block:"nearest",inline:"nearest"});
    if(!fromMenu) reveal();
  }
  function select(id,edge,mode) {
    const n=graph.nodes.get(id);
    if(!n) return;
    focus=id;
    const checked=n.step?.decision?.checks?.find(v=>!["structural","default"].includes(v.status));
    edgeKey=edge?.id ?? n.out[0]?.id ?? checked?.edge_id ?? null;
    const nextMode=Boolean(mode && n.choices.length);
    if(nextMode!==local) {zoom=0;fit=false;}
    local=nextMode;
    draw();
    detail();
  }
  function show() {
    if(!graph?.order.length || !host.clientWidth) return;
    draw();
  }
  function update(a,catalog,pending=false,languageOnly=false) {
    const prev=graph;
    graph=readGraph(a,catalog,pending);
    if(!graph.order.length) {
      close();
      inner=overviewState=lastClick=null;
      const gap=a.evidence_summary?.gaps?.[0];
      scoresOpen=false;
      host.classList.remove("sr-comparing","sd-nested");
      if(a.routing?.stop) {
        host.innerHTML=diagnostics(a)+reading.scoreList(graph);
        return 0;
      }
      host.innerHTML=`<div class="view-wait"><strong>${t("\u672c\u6b21\u6ca1\u6709\u53ef\u5c55\u793a\u7684\u5b50 DFA","No Sub-DFA for this run")}</strong>
        <p>${esc(gap?.detail || gap?.label || t("\u672a\u4fdd\u5b58\u72b6\u6001\u6216\u8f6c\u79fb\u6570\u636e。","No state data was recorded."))}</p></div>`;
      return 0;
    }
    if(!$("#graphShell")) { frame(); window.AutoLogicI18n.updateButtons(); }
    const wasOpen=$(".sd-routing")?.open;
    $(".sd-routing-slot").innerHTML=diagnostics(a);
    if(wasOpen && $(".sd-routing")) $(".sd-routing").open=true;
    const count=graph.order.length;
    const preserve=prev && (languageOnly || !prev.pending || touched) && graph.nodes.has(focus);
    const id=preserve?focus:graph.initial;
    if(!preserve) {scoresOpen=false;inner=overviewState=null;inspectingEdge=false;zoom=0;fit=false;}
    if(inner) inner=inspector.inspect(graph,graph.nodes.get(id),edgeKey,inner);
    scope();
    const review=["overlap","default","missing","conflict","false","ambiguous","unsupported","cycle"].includes(graph.nodes.get(id).step?.decision?.mode);
    select(id,preserve && graph.nodes.get(id).choices.find(e=>e.id===edgeKey),preserve?local:review);
    return count;
  }
  function expand(on) {
    host.classList.toggle("sd-expanded",on);
    const button=$('[data-sd="expand"]');
    if(!button) return;
    button.title=on?t("\u9000\u51fa\u653e\u5927","Exit expanded view"):t("\u653e\u5927\u67e5\u770b","Expand");
    button.setAttribute("aria-label",button.title);
    button.innerHTML=icon(on?"close":"expand");
    host.scrollTop=0;
    zoom=0;fit=false;
    show();
  }
  function close() { if(host.classList.contains("sd-expanded")) expand(false); }
  function message(text) {
    host.innerHTML=`<div class="view-wait"><strong>${text}</strong></div>`;
  }
  function reset() {
    close();
    inner=overviewState=lastClick=null;
    inspectingEdge=false;
    scoresOpen=false;
    host.classList.remove("sd-nested","sr-comparing");
    graph=layout=focus=edgeKey=null;
    width=zoom=0;
    touched=fit=local=false;
    message(t("\u7b49\u5f85\u6784\u5efa\u5b50 DFA","Waiting for the Sub-DFA"));
  }
  function failed() {
    if(!graph || graph.pending) {
      reset();
      message(t("\u672c\u6b21\u672a\u53d6\u5f97\u5b8c\u6574\u7684\u5b50 DFA","Sub-DFA unavailable"));
    }
  }
  function moveZoom(delta) {
    const shell=$("#graphShell"),before=zoom;
    fit=false;
    zoom=Math.max(.2,Math.min(2.4,zoom+delta));
    const x=shell.scrollLeft+shell.clientWidth/2,y=shell.scrollTop+shell.clientHeight/2;
    scale();
    shell.scrollLeft=x*zoom/before-shell.clientWidth/2;
    shell.scrollTop=y*zoom/before-shell.clientHeight/2;
  }

  function bind() {
    let drag=null;
    new ResizeObserver(()=>{
      const next=$("#graphShell")?.offsetWidth;
      if(next && next!==width) { if(!fit) zoom=0; show(); }
    }).observe(host);
    document.addEventListener("keydown",e=>{
      if(e.key!=="Escape" || !host.clientWidth || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if(scoresOpen) {
        scoresOpen=false;
        syncMode();
        show();
        $('[data-sd="scores"]').focus({preventScroll:true});
      }
      else if(host.classList.contains("sd-expanded")) close();
      else if(inner && !e.target.matches("select")) back();
    });
    host.addEventListener("change",e=>{
      if(e.target.matches("[data-sr-select]")) {
        if(!inner) return locate(e.target.value,local);
        selectInside({inside:e.target.value},false,true);
        $("[data-sr-select]")?.focus({preventScroll:true});
        return;
      }
      if(e.target.matches(".sd-inside-bar select")) {
        enter(e.target.value);
        $(".sd-inside-bar select").focus({preventScroll:true});
      }
    });
    host.addEventListener("dblclick",e=>{
      const node=e.target.closest("[data-node]");
      if(node && !inner) enter(node.dataset.node);
    });
    host.addEventListener("click",e=>{
      const jump=e.target.closest("[data-sr-locate]");
      if(jump) return locate(jump.dataset.srLocate);
      const action=e.target.closest("[data-route-action]");
      if(action) {
        e.stopPropagation();
        fix(action.dataset.routeAction);
        return;
      }
      // The first click can redraw or reposition a branch before native dblclick.
      const last=lastClick;
      lastClick=null;
      if(last && e.detail && e.timeStamp-last.time<450 &&
        Math.hypot(e.clientX-last.x,e.clientY-last.y)<9 && inspector.available(graph?.nodes.get(last.id))) {
        enter(last.id);
        return;
      }
      const badge=e.target.closest("[data-depth]");
      if(badge) {touched=true;enter(badge.dataset.depth);return;}
      const item=e.target.closest("[data-node],[data-edge],[data-sd],[data-inner-edge],[data-inside],[data-outer]");
      if(!item || !graph) return;
      touched=true;
      const d=item.dataset;
      const table=item.closest(".sd-matrix,.si-matrix");
      if(d.sd==="scores") {
        scoresOpen=true;
        syncMode();
        return;
      }
      if(d.sd==="inspect") {
        $(".sd-info").focus({preventScroll:true});
        reveal();
        return;
      }
      if(d.sd==="fork") {
        const ids=graph.order.filter(id=>graph.nodes.get(id).branch);
        if(ids.length) locate(ids[(ids.indexOf(focus)+1)%ids.length],true);
        return;
      }
      if(d.sd==="back") return back();
      if(d.sd==="enter") return enter(focus);
      if(d.outer!=null) return back(graph.edges.get(d.outer));
      if(d.inside!=null || d.innerEdge!=null) {
        selectInside(d,table);
        if(e.detail===0 && !item.isConnected) $(".sd-info").focus({preventScroll:true});
        return;
      }
      if(d.node!=null && e.detail) lastClick={id:d.node,time:e.timeStamp,x:e.clientX,y:e.clientY};
      const onGraph=!!item.closest("#dfaSvg");
      const keyboard=e.detail===0 && onGraph;
      const isChoice=item.classList.contains("sd-choice");
      const fromTable=!!table;
      if(d.node!=null || d.edge!=null) inspectingEdge=d.edge!=null;
      const edge=graph.edges.get(d.edge);
      if(d.node!=null) select(d.node,null,local);
      if(edge) select(edge.source,edge,local || !edge.selected);
      if(d.sd==="all" || d.sd==="local" || d.sd==="compare") {
        scoresOpen=false;
        syncMode();
        const selected=graph.edges.get(edgeKey);
        const resetEdge=d.sd==="all" && !selected?.selected;
        if(resetEdge) inspectingEdge=false;
        select(focus,resetEdge?null:selected,d.sd!=="all");
      }
      if(d.sd==="expand") expand(!host.classList.contains("sd-expanded"));
      if(d.sd==="fit") {fit=true;scale();}
      if(d.sd==="plus" || d.sd==="minus") moveZoom(d.sd==="plus" ? .15 : -.15);
      if(keyboard) {
        const key=d.node!=null?"node":"edge";
        const next=[...host.querySelectorAll("#dfaSvg [data-"+key+"]")].find(el=>el.dataset[key]===d[key]);
        (next || $("#graphShell")).focus({preventScroll:true});
      }
      if(isChoice && e.detail===0) $(".sd-choice[aria-pressed=true]")?.focus({preventScroll:true});
      if(fromTable || d.sd==="compare" || (isChoice && !edge?.selected)) {
        toTop();
        const hit=$("#dfaSvg .is-focus");
        if(hit) hit.scrollIntoView({block:"nearest",inline:"nearest"});
      }
      if(edge && !onGraph && !isChoice) reveal();
    });
    host.addEventListener("keydown",e=>{
      const button=e.target.closest("#dfaSvg [role=button]");
      if(button?.dataset.node && e.key==="Enter" && e.shiftKey) {
        e.preventDefault();enter(button.dataset.node);return;
      }
      if(button && (e.key==="Enter" || e.key===" ")) {
        e.preventDefault();
        button.dispatchEvent(new MouseEvent("click",{bubbles:true}));
      }
    });
    host.addEventListener("pointerdown",e=>{
      const shell=e.target.closest("#graphShell");
      if(!shell || e.pointerType==="touch" || e.button!==0 || e.target.closest("[role=button]")) return;
      drag={x:e.clientX+shell.scrollLeft,y:e.clientY+shell.scrollTop,shell};
      shell.setPointerCapture(e.pointerId);
    });
    host.addEventListener("pointermove",e=>{
      if(drag && e.buttons===1) drag.shell.scrollTo(drag.x-e.clientX,drag.y-e.clientY);
    });
    host.addEventListener("lostpointercapture",()=>{drag=null;});
  }
  function localize(catalog) {
    if (!graph) return;
    const shell = $("#graphShell");
    const left=shell?.scrollLeft, top=shell?.scrollTop;
    update(graph.a,graph.pending ? null : catalog,graph.pending,true);
    if (shell) shell.scrollTo(left,top);
  }
  function revealState(id) {
    if (!graph?.nodes.has(id)) return;
    if (inner) back();
    locate(id);
  }
  return {bind,reset,show,update,close,failed,explain,localize,revealState};
})();
