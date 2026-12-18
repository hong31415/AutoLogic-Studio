/* Summarise saved observations and template metadata without simulating a second run. */
const subDfaReading = (() => {
  const t=(zh,en)=>ui(zh,en);
  const esc=value=>escapeHtml(value);
  const number=v=>v!=null && v!=="" && Number.isFinite(Number(v))?Number(v):null;
  const score=s=>number(s?.score ?? s?.similarity);
  const count=v=>Number(v).toLocaleString("en-US");
  const scoreText=v=>v===null?"—":v.toFixed(3);
  const signed=v=>(v>0?"+":"")+v;
  const metricLabel=key=>({
    pct_change:t("\u533a\u95f4\u6da8\u8dcc\u5e45","Period return"), period_delta_bps:t("\u6536\u76ca\u7387\u53d8\u52a8","Yield change"),
    inventory_wow_pct:t("\u4ed3\u5355\u5468\u73af\u6bd4","Weekly inventory change")
  })[key] || key || t("\u6240\u9700\u6307\u6807","required metric");
  function origin(m,fallback) {
    if(!m) return "";
    if(fallback) return t("\u515c\u5e95\u5165\u9009","Top-K fallback");
    if(m.match_reason==="explicit-label") return t("\u6307\u5b9a\u7ae0\u8282","Explicit label");
    if(m.match_reason==="template-prior") return t("\u7ed3\u6784\u52a0\u6743","Structure prior");
    if(m.match_reason==="evidence-intent") return t("\u610f\u56fe\u52a0\u6743","Intent boost");
    return m.match_reason==="semantic"?t("\u8bed\u4e49\u5339\u914d","Semantic"):t("\u5df2\u5339\u914d","Matched");
  }
  function branchTest(n,e) {
    const c=n.step?.decision?.checks?.find(row=>String(row.edge_id)===e.id);
    if(!c) return null;
    const value=number(c.value);
    const unit=c.unit==="bp"?" bp":c.unit||"";
    const subject=c.subject || c.ticker || "";
    const metric=c.absolute?t("\u533a\u95f4\u6da8\u8dcc\u5e45\u7edd\u5bf9\u503c","Absolute period return"):metricLabel(c.metric);
    const measured=value===null?"":[subject,signed(value)+unit].filter(Boolean).join(" ");
    const status={
      true:t("\u6210\u7acb","Pass"),false:t("\u4e0d\u6210\u7acb","Fail"),missing:t("\u7f3a\u5c11\u6307\u6807","Missing input"),
      unsupported:t("\u65e0\u6cd5\u8ba1\u7b97","Unsupported"),ambiguous:t("\u6807\u7684\u4e0d\u552f\u4e00","Multiple symbols"),
      conflict:t("\u6570\u503c\u51b2\u7a81","Conflicting data"),structural:t("\u6309\u7ed3\u6784","Structural"),
      default:t("\u76f4\u63a5\u8f6c\u79fb","Direct")
    }[c.status];
    const test=({">=":"≥","<=":"≤","==":"="})[c.op]||c.op;
    const label=c.weekly && c.metric==="pct_change"?t("\u5468\u6da8\u5e45","Weekly return"):metric;
    const rule=test && number(c.threshold)!==null?label+" "+test+" "+c.threshold+unit:"";
    return {c,measured,subject,metric,status,rule};
  }
  function note(n,e) {
    const test=branchTest(n,e);
    const p=number(e.priority);
    const order=p!==null?t("\u4f18\u5148\u7ea7 "+p,"Priority "+p):"";
    if(test?.c.would_repeat) return t("\u8fd4\u56de\u5df2\u8bbf\u95ee\u72b6\u6001","Would repeat a state");
    if(test && !["structural","default"].includes(test.c.status)) {
      return [test.status,test.measured || test.subject,order].filter(Boolean).join(" · ");
    }
    if(test?.c.status==="default" && n.step.decision.mode!=="structural") {
      return e.selected?t("\u9ed8\u8ba4\u5206\u652f\u5df2\u542f\u7528","Default taken"):t("\u9ed8\u8ba4\u5206\u652f\u672a\u542f\u7528","Default not used");
    }
    if(number(e.support_documents)>0) return t("\u5386\u53f2\u652f\u6301 "+count(e.support_documents)+" \u7bc7",count(e.support_documents)+" supporting docs");
    return e.selected?t("\u6309\u7ed3\u6784\u9009\u7528","By structure"):e.candidate?t("\u5019\u9009\u672a\u9009","Not selected"):t("\u6a21\u677f\u5b9a\u4e49","Template only");
  }

  function evidenceLink(n,e) {
    const test=e && branchTest(n,e);
    if(!test || !test.subject || !["true","false"].includes(test.c.status)) return "";
    if(number(test.c.value)===null) return "";
    const cards=(n.row?.cards||[]).filter(card=>test.c.evidence_ids ?
      test.c.evidence_ids.includes(card.catalogId) :
      [card.endpoint,card.instrument].some(v=>String(v||"").trim().toUpperCase()===test.subject.toUpperCase()) &&
      !card.simulated && !["reference","forecast"].includes(card.kind) &&
      number(card.metrics?.[test.c.metric])===number(test.c.value));
    if(cards.length!==1) return "";
    const hit=cards[0];
    return `<button type="button" class="sr-trace" data-bind-open="${n.row.i}" data-bind-ref="${esc(hit.ref)}">
      <b>${t("\u6838\u5bf9\u6570\u503c","Check value")} · ${esc(hit.ref)}</b>
      <span>${esc(hit.provider)}　${esc(test.measured)}</span> ↗</button>`;
  }
  function describe(graph,n,e,rule) {
    if(graph.pending) return t("\u5f53\u524d\u53ea\u663e\u793a\u5019\u9009\u7ed3\u6784，\u8f6c\u79fb\u5224\u5b9a\u4ecd\u5728\u8fdb\u884c。","Provisional structure. Evaluation is still in progress.");
    const d=n.step?.decision;
    const actual=n.out[0];
    const test=e && branchTest(n,e);
    const next=actual?.name;
    if(d?.mode==="selector" && test) {
      const check=test.c;
      if(check.status!=="true") return check.reason || "No validated support for this condition.";
      return [check.reason,check.quote && "“"+check.quote+"”",(check.evidence_ids||[]).join(", "),
        e.selected?"Selected":"A supported alternative had higher historical frequency or won the ID tie-break."].filter(Boolean).join(" · ");
    }
    if(d?.mode==="direct" && e?.selected) return "Only successor in this query graph. No selector call.";
    if(test?.c.would_repeat) return t("\u8fd9\u6761\u8fb9\u8fd4\u56de\u5df2\u8bbf\u95ee\u7684\u72b6\u6001，\u672c\u6b21\u8df3\u8fc7。","This edge would revisit a state and was skipped.");
    if(test) {
      const {c,metric,measured,subject}=test;
      if(c.absolute && ["true","false"].includes(c.status)) {
        const name=({"CL=F":"WTI","BZ=F":"Brent"})[subject] || subject;
        const refs=(c.evidence_ids || []).join(", ");
        const relation=Math.abs(c.value)>=c.threshold?"≥":"<";
        const span=name+" "+c.value+"% · |"+c.value+"%| "+relation+" "+c.threshold+"%";
        return [span,refs,e.selected?t("\u8fdb\u5165 ","Next · ")+e.name:t("\u672a\u9009\u62e9","Not selected")].filter(Boolean).join(" · ");
      }
      if(c.status==="missing") return t("\u7f3a\u5c11"+subject+metric+"，\u8fd9\u6761\u5206\u652f\u6682\u65f6\u65e0\u6cd5\u5224\u65ad。","No "+metric+" for this branch. The test is unresolved.");
      if(c.status==="conflict") return t(subject+" \u7684"+metric+"\u5b58\u5728\u51b2\u7a81，\u9700\u6838\u5bf9\u6570\u636e\u6765\u6e90。",subject+" has conflicting values. Check the sources.");
      if(c.status==="ambiguous") return t("\u540c\u65f6\u67e5\u5230 "+(c.subjects||[]).join(" \u548c ")+" \u7684\u6570\u636e，\u8bf7\u5728\u6761\u4ef6\u4e2d\u6307\u5b9a\u6807\u7684。","Specify one instrument from "+(c.subjects||[]).join(", ")+".");
      if(c.status==="unsupported") return t("\u65e0\u6cd5\u8ba1\u7b97\u8fd9\u6761\u89c4\u5219，\u8bf7\u4f7f\u7528\u53d7\u652f\u6301\u7684\u5355\u4e2a\u6bd4\u8f83\u5f0f。","This rule requires a supported single comparison.");
      if(c.status==="false") return t(measured+" \u4e0d\u6ee1\u8db3「"+test.rule+"」。",measured+" fails the test "+test.rule+".");
      if(c.status==="true") {
        if(d.mode==="overlap" && actual) {
          const passed=d.checks.filter(row=>row.status==="true");
          const same=passed.every(v=>v.subject===c.subject && v.metric===c.metric && v.value===c.value);
          const zh=same?measured+" \u540c\u65f6\u6ee1\u8db3 "+passed.length+" \u6761\u6761\u4ef6":passed.length+" \u6761\u6761\u4ef6\u5206\u522b\u6210\u7acb";
          const en=same?measured+" passes "+passed.length+" tests":passed.length+" tests passed";
          return t(zh+"，\u6309\u4f18\u5148\u7ea7\u548c\u8f6c\u79fb\u7f16\u53f7\u9009\u7528「"+next+"」。",en+". Priority and edge ID select "+next+".");
        }
        return t(measured+" \u6ee1\u8db3「"+test.rule+"」"+(e.selected?"，\u8fdb\u5165「"+e.name+"」。":"，\u4f46\u672c\u6b21\u672a\u9009\u7528。"),
          measured+" passes "+test.rule+(e.selected?". Next is "+e.name+".":", but was not taken."));
      }
      if(c.status==="default" && d.mode==="default" && e.selected) return t("\u5404\u9879\u6570\u503c\u6761\u4ef6\u5747\u4e0d\u6210\u7acb，\u56e0\u6b64\u8fdb\u5165\u9ed8\u8ba4\u5206\u652f。","All measured tests failed, so the default applies.");
    }
    if(n.stop) return n.step.stop_reason?.label || t("\u6b64\u5904\u505c\u6b62，\u672a\u53d1\u751f\u540e\u7eed\u8f6c\u79fb。","Stopped here. No next state was taken.");
    if(!e) return n.end?t("\u672c\u6b21\u5b50\u56fe\u5728\u6b64\u7ed3\u675f。","Last state in this subgraph."):
      t("\u672c\u6b21\u6ca1\u6709\u4fdd\u5b58\u540e\u7eed\u8f6c\u79fb。","No subsequent transition recorded.");
    if(!e.selected) return e.candidate?t("\u8fd9\u6761\u8f6c\u79fb\u8fdb\u5165\u4e86\u5019\u9009\u8303\u56f4，\u672c\u6b21\u6ca1\u6709\u9009\u7528。","This alternative was considered but not selected."):
      t("\u539f\u6a21\u677f\u5b9a\u4e49\u4e86\u8fd9\u4e2a\u540e\u7ee7，\u672c\u6b21\u6ca1\u6709\u5c06\u5b83\u7eb3\u5165\u5019\u9009。","This successor is defined only in the original template.");
    if(n.step?.reason && rule(e).recorded) return t("\u5224\u5b9a\u4f9d\u636e\u4e3a "+n.step.reason+"，\u8fdb\u5165「"+next+"」。","Recorded "+n.step.reason+". Next is "+next+".");
    const docs=number(e.support_documents);
    if(n.branch && docs>0) return t("\u5386\u53f2\u6837\u672c\u4e2d\u6709 "+count(docs)+" \u7bc7\u91c7\u7528\u8fd9\u6761\u8f6c\u79fb。\u5386\u53f2\u6761\u4ef6\u53ea\u8bf4\u660e\u5199\u4f5c\u7ed3\u6784。",
      count(docs)+" documents support this transition. Historical labels describe structure only.");
    if(n.branch) return t("\u5171\u6709 "+n.choices.length+" \u4e2a\u540e\u7ee7，\u672c\u6b21\u6309\u7ed3\u6784\u9009\u62e9「"+next+"」。",n.choices.length+" successors. The chosen continuation is "+next+".");
    if(rule(e).conditional) return t("\u6309\u6a21\u677f\u6761\u4ef6\u8fde\u63a5\u4e24\u4e2a\u7ae0\u8282，\u672a\u8bb0\u5f55\u5355\u72ec\u7684\u5b9e\u6d4b\u7ed3\u679c。","These sections are linked by a template rule without a separate measurement.");
    if(n.row?.cards.length) {
      const types=n.inputs.join(" / ");
      return t("「"+n.label+"」\u5339\u914d\u5230 "+n.row.cards.length+" \u4efd\u5019\u9009\u6750\u6599（"+types+"），\u968f\u540e\u6309\u7ae0\u8282\u987a\u5e8f\u8f6c\u5165「"+next+"」。",
        n.row.cards.length+" candidate items for "+n.label+" ("+types+"). The next section is "+next+".");
    }
    return t("\u5f53\u524d\u72b6\u6001\u53ea\u6709\u4e00\u4e2a\u540e\u7ee7，\u6309\u7ed3\u6784\u8fdb\u5165「"+next+"」。","One successor is defined. Continue to "+next+".");
  }

  function focusBar(graph,n,e,rule,inner) {
    const states=inner?[...inner.states.values()]:[...graph.nodes.values()];
    const branches=states.filter(v=>v.branch);
    const list=states.map(v=>`<option value="${esc(v.id)}" ${v===(inner?.active||n)?"selected":""}>${esc(v.id+" · "+v.label)}</option>`).join("");
    const target=inner?.edge?.to.label || (!inner && !n.stop && e?.name);
    const label=inner?.active.label || n.label;
    const stop=n.stop && !inner;
    const checking=!inner && e && !e.selected && !graph.pending;
    const badge=inner?t("\u5185\u90e8\u5b9a\u4e49","Definition"):graph.pending?t("\u5019\u9009","Pending"):stop?t("\u5df2\u4e2d\u6b62","Stopped"):
      checking?t("\u67e5\u770b\u5907\u9009","Inspecting"):n.end?t("\u7ec8\u70b9","End"):e?.selected?t("\u672c\u6b21\u9009\u7528","Selected"):t("\u5f53\u524d\u72b6\u6001","State");
    const explain=inner?(inner.edge?.condition || inner.active.detail || t("\u6b64\u5904\u5c55\u793a\u6a21\u677f\u5b9a\u4e49。","Template definition.")):describe(graph,n,e,rule);
    return `<div class="sr-summary">
      <div class="sr-statement" aria-live="polite">
        <div><b class="${stop?"sr-halt":checking||inner||graph.pending?"sr-other":""}">${badge}</b>
          <strong>${esc(label)}${target?" → "+esc(target):""}</strong></div>
        <p>${esc(explain)}</p></div>
      <div class="sr-nav">
        <label><span>${t("\u5b9a\u4f4d\u72b6\u6001","Find state")}</span>
          <select aria-label="${t("\u5b9a\u4f4d\u72b6\u6001","Find state")}" data-sr-select>${list}</select></label>
        ${!inner && branches.length && !graph.pending?`<button type="button" data-sd="fork">${branches.length===1?t("\u5b9a\u4f4d\u5206\u652f","Go to fork"):t("\u4e0b\u4e00\u5206\u652f","Next fork")} ↗</button>`:""}
        <button type="button" data-sd="inspect">${t("\u67e5\u770b\u8be6\u60c5","Details")} ↓</button>
      </div></div>`;
  }
  function scoreList(graph) {
    const {a,nodes}=graph;
    const chosen=new Map((a.matched||[]).map(m=>[String(m.id??m.node_id),m]));
    const ranked=new Map([...(a.ranked||[]),...(a.matched||[])].map(m=>[String(m.id??m.node_id),m]));
    if(!ranked.size || graph.pending) return "";
    const tau=number(a.tau ?? a.runtime?.tau);
    const blocked=new Set((a.routing?.unreachable||[]).map(String));
    const rows=[...ranked].sort(([,x],[,y])=>(score(y)??-Infinity)-(score(x)??-Infinity));
    const lows=rows.some(([,v])=>number(v.similarity)!==null && scoreText(number(v.similarity))!==scoreText(score(v)));
    const low=rows.some(([,v])=>score(v)<0)?-1:0;
    const pct=x=>100*(Math.min(1,Math.max(low,x))-low)/(1-low);
    const entries=rows.map(([id,m])=>{
      const hit=chosen.has(id),on=nodes.has(id),val=score(m);
      const guarded=nodes.get(id)?.incoming.some(edge=>{
        const parent=nodes.get(edge.source);
        return branchTest(parent,edge)?.c.status==="true";
      });
      const outcome=blocked.has(id)?t("\u4e0d\u53ef\u8fbe","Unreachable"):on?
        hit?t("\u5df2\u8fdb\u5165\u5b50\u56fe","In graph"):guarded?t("\u6761\u4ef6\u8f6c\u5165","By condition"):t("\u7ed3\u6784\u5f15\u5165","By structure"):
        hit?t("\u5339\u914d\u672a\u8fdb\u5165","Matched only"):t("\u672a\u5165\u9009","Not matched");
      const reason=hit||m.match_reason?origin(m,hit && a.routing?.match_mode==="fallback"):t("\u5019\u9009","Candidate");
      const tag=on?"button":"div";
      const compare=tau!==null?`<i class="sr-tau" style="left:${pct(tau)}%"></i>`:"";
      const negative=val<0;
      return `<${tag} class="sr-row ${hit?"sr-hit":""} ${on?"sr-in":""}" ${on?'type="button" data-sr-locate="'+esc(id)+'"':""}>
        <span class="sr-state"><small>${esc(id)}</small>${esc(m.label||nodes.get(id)?.label||id)}</span>
        <span class="sr-cause">${reason}${lows?`<small>${t("\u539f\u59cb\u76f8\u4f3c\u5ea6 ","Similarity ")}${scoreText(number(m.similarity))}</small>`:""}</span>
        <span class="sr-amount"><span class="sr-track" aria-hidden="true">
        ${low?'<i class="sr-origin"></i>':""}
        ${val===null?"":`<i class="sr-fill" style="left:${pct(negative?val:0)}%;width:${Math.abs(pct(val)-pct(0))}%"></i>`}
        ${compare}</span><b>${scoreText(val)}</b></span>
        <span class="sr-result">${outcome}${on?" ↗":""}</span></${tag}>`;
    });
    const hits=[...chosen.keys()].filter(id=>nodes.has(id)).length;
    const hasLinks=rows.some(([id])=>nodes.has(id));
    const indirect=rows.some(([id])=>!chosen.has(id) && nodes.has(id));
    return `<div class="sr-ranking">
      <div class="sr-top"><h4>${t("\u72b6\u6001\u5339\u914d\u5bf9\u7167","State matches")}</h4><span>${t("\u547d\u4e2d "+chosen.size+" \u4e2a，\u5176\u4e2d "+hits+" \u4e2a\u8fdb\u5165\u5b50\u56fe",chosen.size+" matched, "+hits+" in graph")}</span>
      ${tau===null?"":`<b>${t("\u5339\u914d\u9608\u503c","Threshold")} τ = ${scoreText(tau)}</b>`}</div>
      <div class="sr-columns"><span>${t("\u5019\u9009\u72b6\u6001","State")}</span><span>${t("\u5339\u914d\u4f9d\u636e","Basis")}</span><span>${t("\u5339\u914d\u5206","Match score")}</span><span>${t("\u7ed3\u679c","Result")}</span></div>
      <div class="sr-list">${entries.join("")}</div>
      <p>${t("\u4ec5\u5217\u51fa\u672c\u6b21\u4fdd\u5b58\u7684\u5019\u9009\u4e0e\u547d\u4e2d\u72b6\u6001。\u5206\u6570\u4f53\u73b0\u5339\u914d\u7a0b\u5ea6，\u4e0d\u4ee3\u8868\u6982\u7387。","Saved candidates and matches. Scores indicate relevance, not probability. ")}
      ${indirect?t("\u672a\u76f4\u63a5\u547d\u4e2d\u7684\u72b6\u6001\u4e5f\u53ef\u901a\u8fc7\u6761\u4ef6\u6216\u7ed3\u6784\u8f6c\u79fb\u8fdb\u5165\u5b50\u56fe。","Transitions can include states below the threshold. "):""}
      ${hasLinks?t("\u70b9\u51fb\u5e26\u7bad\u5934\u7684\u884c\u53ef\u5728\u56fe\u4e2d\u5b9a\u4f4d。","Select an arrow row to locate the state."):t("\u6ca1\u6709\u72b6\u6001\u53ef\u4f9b\u5b9a\u4f4d。","No matched state to locate.")}</p></div>`;
  }

  function decisionList(n,edge,rule,kind,graph,verdict) {
    const checked=n.step?.decision?.checks?.some(c=>!["structural","default"].includes(c.status));
    const support=n.choices.map(e=>number(e.support_documents));
    const showBars=!checked && !graph.pending && n.choices.length>1 && support.every(x=>x!==null) && support.some(x=>x>0);
    const maximum=showBars?Math.max(...support):1;
    return `<div class="sr-alts ${checked?"sd-checks":""}">
      ${showBars?`<small>${t("\u6761\u5f62\u957f\u5ea6\u6bd4\u8f83\u5386\u53f2\u652f\u6301\u6587\u6863\u6570","Bars compare historical document counts")}</small>`:""}
      ${n.choices.map((e,i)=>{
        const test=branchTest(n,e);
        const explain=test && !["structural","default"].includes(test.c.status)?verdict(test.c):
          checked && test?.c.status==="default"?note(n,e):"";
        const priority=checked && number(e.priority)!==null?t("\u4f18\u5148\u7ea7 ","Priority ")+e.priority:"";
        const countText=showBars?t(count(support[i])+" \u7bc7",count(support[i])+" docs"):"";
        return `<button type="button" class="sd-choice" data-edge="${esc(e.id)}" aria-pressed="${edge===e}">
          <span class="sr-choice-head"><b class="${e.selected&&!graph.pending?"on":""}">${kind(e)}</b><strong>${esc(e.name)}</strong><small>${esc(priority||countText)}</small></span>
          <span class="sr-rule">${esc(rule(e).title)}</span>
          ${explain?`<span class="sr-outcome ${test.c.status==="true"?"good":""}">${esc(explain)}</span>`:""}
          ${showBars?`<span class="sr-docs" aria-hidden="true"><i style="width:${support[i]/maximum*100}%"></i></span>`:""}
        </button>`;
      }).join("")}</div>`;
  }
  function stateDetail(graph,n) {
    if(graph.pending) return "";
    const cards=n.row?.cards||[];
    const groups=new Map();
    for(const c of cards) {
      if(!groups.has(c.type)) groups.set(c.type,[]);
      groups.get(c.type).push(c);
    }
    const heading=origin(n.match,graph.a.routing?.match_mode==="fallback");
    const list=[...groups].map(([type,items])=>{
      const providers=[...new Set(items.map(c=>c.provider).filter(Boolean))];
      return `<button type="button" data-bind-open="${n.row.i}" data-bind-type="${esc(type)}"><strong>${esc(bindingView.typeLabel(type))} · ${items.length}</strong><span>${esc(providers.join(" / "))}</span> ↗</button>`;
    });
    const required=(n.def?.materials||[]).filter(x=>typeof x==="string");
    return `<div class="sr-state-detail">
      ${heading?`<div class="sr-origin-note"><strong>${esc(n.label)}</strong><span>${heading}</span></div>`:""}
      ${list.length?`<div class="sr-sources">${list.join("")}</div>`:n.row?`<p>${t("\u5f53\u524d\u72b6\u6001\u6ca1\u6709\u7ed1\u5b9a\u7684\u8bc1\u636e。","No linked evidence for this state.")}</p>`:""}
      ${required.length?`<details><summary>${t("\u6a21\u677f\u6750\u6599\u8981\u6c42","Template requirements")} · ${required.length}</summary><ul>${required.map(s=>`<li>${esc(s)}</li>`).join("")}</ul></details>`:""}
    </div>`;
  }
  return {focusBar,scoreList,decisionList,stateDetail,note,score,evidenceLink,branchTest};
})();
