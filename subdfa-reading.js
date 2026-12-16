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
    pct_change:t("区间涨跌幅","Period return"), period_delta_bps:t("收益率变动","Yield change"),
    inventory_wow_pct:t("仓单周环比","Weekly inventory change")
  })[key] || key || t("所需指标","required metric");
  function origin(m,fallback) {
    if(!m) return "";
    if(fallback) return t("兜底入选","Top-K fallback");
    if(m.match_reason==="explicit-label") return t("指定章节","Explicit label");
    if(m.match_reason==="template-prior") return t("结构加权","Structure prior");
    if(m.match_reason==="evidence-intent") return t("意图加权","Intent boost");
    return m.match_reason==="semantic"?t("语义匹配","Semantic"):t("已匹配","Matched");
  }
  function branchTest(n,e) {
    const c=n.step?.decision?.checks?.find(row=>String(row.edge_id)===e.id);
    if(!c) return null;
    const value=number(c.value);
    const unit=c.unit==="bp"?" bp":c.unit||"";
    const subject=c.subject || c.ticker || "";
    const metric=metricLabel(c.metric);
    const measured=value===null?"":[subject,signed(value)+unit].filter(Boolean).join(" ");
    const status={
      true:t("成立","Pass"),false:t("不成立","Fail"),missing:t("缺少指标","Missing input"),
      unsupported:t("无法计算","Unsupported"),ambiguous:t("标的不唯一","Multiple symbols"),
      conflict:t("数值冲突","Conflicting data"),structural:t("按结构","Structural"),
      default:t("直接转移","Direct")
    }[c.status];
    const test=({">=":"≥","<=":"≤","==":"="})[c.op]||c.op;
    const label=c.weekly && c.metric==="pct_change"?t("周涨幅","Weekly return"):metric;
    const rule=test && number(c.threshold)!==null?label+" "+test+" "+c.threshold+unit:"";
    return {c,measured,subject,metric,status,rule};
  }
  function note(n,e) {
    const test=branchTest(n,e);
    const p=number(e.priority);
    const order=p!==null?t("优先级 "+p,"Priority "+p):"";
    if(test?.c.would_repeat) return t("返回已访问状态","Would repeat a state");
    if(test && !["structural","default"].includes(test.c.status)) {
      return [test.status,test.measured || test.subject,order].filter(Boolean).join(" · ");
    }
    if(test?.c.status==="default" && n.step.decision.mode!=="structural") {
      return e.selected?t("默认分支已启用","Default taken"):t("默认分支未启用","Default not used");
    }
    if(number(e.support_documents)>0) return t("历史支持 "+count(e.support_documents)+" 篇",count(e.support_documents)+" supporting docs");
    return e.selected?t("按结构选用","By structure"):e.candidate?t("候选未选","Not selected"):t("模板定义","Template only");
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
      <b>${t("核对数值","Check value")} · ${esc(hit.ref)}</b>
      <span>${esc(hit.provider)}　${esc(test.measured)}</span> ↗</button>`;
  }
  function describe(graph,n,e,rule) {
    if(graph.pending) return t("当前只显示候选结构，转移判定仍在进行。","Provisional structure. Evaluation is still in progress.");
    const d=n.step?.decision;
    const actual=n.out[0];
    const test=e && branchTest(n,e);
    const next=actual?.name;
    if(test?.c.would_repeat) return t("这条边返回已访问的状态，本次跳过。","This edge would revisit a state and was skipped.");
    if(test) {
      const {c,metric,measured,subject}=test;
      if(c.status==="missing") return t("缺少"+subject+metric+"，这条分支暂时无法判断。","No "+metric+" for this branch. The test is unresolved.");
      if(c.status==="conflict") return t(subject+" 的"+metric+"存在冲突，需核对数据来源。",subject+" has conflicting values. Check the sources.");
      if(c.status==="ambiguous") return t("同时查到 "+(c.subjects||[]).join(" 和 ")+" 的数据，请在条件中指定标的。","Specify one instrument from "+(c.subjects||[]).join(", ")+".");
      if(c.status==="unsupported") return t("无法计算这条规则，请使用受支持的单个比较式。","This rule requires a supported single comparison.");
      if(c.status==="false") return t(measured+" 不满足「"+test.rule+"」。",measured+" fails the test "+test.rule+".");
      if(c.status==="true") {
        if(d.mode==="overlap" && actual) {
          const passed=d.checks.filter(row=>row.status==="true");
          const same=passed.every(v=>v.subject===c.subject && v.metric===c.metric && v.value===c.value);
          const zh=same?measured+" 同时满足 "+passed.length+" 条条件":passed.length+" 条条件分别成立";
          const en=same?measured+" passes "+passed.length+" tests":passed.length+" tests passed";
          return t(zh+"，按优先级和转移编号选用「"+next+"」。",en+". Priority and edge ID select "+next+".");
        }
        return t(measured+" 满足「"+test.rule+"」"+(e.selected?"，进入「"+e.name+"」。":"，但本次未选用。"),
          measured+" passes "+test.rule+(e.selected?". Next is "+e.name+".":", but was not taken."));
      }
      if(c.status==="default" && d.mode==="default" && e.selected) return t("各项数值条件均不成立，因此进入默认分支。","All measured tests failed, so the default applies.");
    }
    if(n.stop) return n.step.stop_reason?.label || t("此处停止，未发生后续转移。","Stopped here. No next state was taken.");
    if(!e) return n.end?t("本次子图在此结束。","Last state in this subgraph."):
      t("本次没有保存后续转移。","No subsequent transition recorded.");
    if(!e.selected) return e.candidate?t("这条转移进入了候选范围，本次没有选用。","This alternative was considered but not selected."):
      t("原模板定义了这个后继，本次没有将它纳入候选。","This successor is defined only in the original template.");
    if(n.step?.reason && rule(e).recorded) return t("判定依据为 "+n.step.reason+"，进入「"+next+"」。","Recorded "+n.step.reason+". Next is "+next+".");
    const docs=number(e.support_documents);
    if(n.branch && docs>0) return t("历史样本中有 "+count(docs)+" 篇采用这条转移。历史条件只说明写作结构。",
      count(docs)+" documents support this transition. Historical labels describe structure only.");
    if(n.branch) return t("共有 "+n.choices.length+" 个后继，本次按结构选择「"+next+"」。",n.choices.length+" successors. The chosen continuation is "+next+".");
    if(rule(e).conditional) return t("按模板条件连接两个章节，未记录单独的实测结果。","These sections are linked by a template rule without a separate measurement.");
    if(n.row?.cards.length) {
      const types=n.inputs.join(" / ");
      return t("「"+n.label+"」匹配到 "+n.row.cards.length+" 份候选材料（"+types+"），随后按章节顺序转入「"+next+"」。",
        n.row.cards.length+" candidate items for "+n.label+" ("+types+"). The next section is "+next+".");
    }
    return t("当前状态只有一个后继，按结构进入「"+next+"」。","One successor is defined. Continue to "+next+".");
  }

  function focusBar(graph,n,e,rule,inner) {
    const states=inner?[...inner.states.values()]:[...graph.nodes.values()];
    const branches=states.filter(v=>v.branch);
    const list=states.map(v=>`<option value="${esc(v.id)}" ${v===(inner?.active||n)?"selected":""}>${esc(v.id+" · "+v.label)}</option>`).join("");
    const target=inner?.edge?.to.label || (!inner && !n.stop && e?.name);
    const label=inner?.active.label || n.label;
    const stop=n.stop && !inner;
    const checking=!inner && e && !e.selected && !graph.pending;
    const badge=inner?t("内部定义","Definition"):graph.pending?t("候选","Pending"):stop?t("已中止","Stopped"):
      checking?t("查看备选","Inspecting"):n.end?t("终点","End"):e?.selected?t("本次选用","Selected"):t("当前状态","State");
    const explain=inner?(inner.edge?.condition || inner.active.detail || t("此处展示模板定义。","Template definition.")):describe(graph,n,e,rule);
    return `<div class="sr-summary">
      <div class="sr-statement" aria-live="polite">
        <div><b class="${stop?"sr-halt":checking||inner||graph.pending?"sr-other":""}">${badge}</b>
          <strong>${esc(label)}${target?" → "+esc(target):""}</strong></div>
        <p>${esc(explain)}</p></div>
      <div class="sr-nav">
        <label><span>${t("定位状态","Find state")}</span>
          <select aria-label="${t("定位状态","Find state")}" data-sr-select>${list}</select></label>
        ${!inner && branches.length && !graph.pending?`<button type="button" data-sd="fork">${branches.length===1?t("定位分支","Go to fork"):t("下一分支","Next fork")} ↗</button>`:""}
        <button type="button" data-sd="inspect">${t("查看详情","Details")} ↓</button>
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
      const outcome=blocked.has(id)?t("不可达","Unreachable"):on?
        hit?t("已进入子图","In graph"):guarded?t("条件转入","By condition"):t("结构引入","By structure"):
        hit?t("匹配未进入","Matched only"):t("未入选","Not matched");
      const reason=hit||m.match_reason?origin(m,hit && a.routing?.match_mode==="fallback"):t("候选","Candidate");
      const tag=on?"button":"div";
      const compare=tau!==null?`<i class="sr-tau" style="left:${pct(tau)}%"></i>`:"";
      const negative=val<0;
      return `<${tag} class="sr-row ${hit?"sr-hit":""} ${on?"sr-in":""}" ${on?'type="button" data-sr-locate="'+esc(id)+'"':""}>
        <span class="sr-state"><small>${esc(id)}</small>${esc(m.label||nodes.get(id)?.label||id)}</span>
        <span class="sr-cause">${reason}${lows?`<small>${t("原始相似度 ","Similarity ")}${scoreText(number(m.similarity))}</small>`:""}</span>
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
      <div class="sr-top"><h4>${t("状态匹配对照","State matches")}</h4><span>${t("命中 "+chosen.size+" 个，其中 "+hits+" 个进入子图",chosen.size+" matched, "+hits+" in graph")}</span>
      ${tau===null?"":`<b>${t("匹配阈值","Threshold")} τ = ${scoreText(tau)}</b>`}</div>
      <div class="sr-columns"><span>${t("候选状态","State")}</span><span>${t("匹配依据","Basis")}</span><span>${t("匹配分","Match score")}</span><span>${t("结果","Result")}</span></div>
      <div class="sr-list">${entries.join("")}</div>
      <p>${t("仅列出本次保存的候选与命中状态。分数体现匹配程度，不代表概率。","Saved candidates and matches. Scores indicate relevance, not probability. ")}
      ${indirect?t("未直接命中的状态也可通过条件或结构转移进入子图。","Transitions can include states below the threshold. "):""}
      ${hasLinks?t("点击带箭头的行可在图中定位。","Select an arrow row to locate the state."):t("没有状态可供定位。","No matched state to locate.")}</p></div>`;
  }

  function decisionList(n,edge,rule,kind,graph,verdict) {
    const checked=n.step?.decision?.checks?.some(c=>!["structural","default"].includes(c.status));
    const support=n.choices.map(e=>number(e.support_documents));
    const showBars=!checked && !graph.pending && n.choices.length>1 && support.every(x=>x!==null) && support.some(x=>x>0);
    const maximum=showBars?Math.max(...support):1;
    return `<div class="sr-alts ${checked?"sd-checks":""}">
      ${showBars?`<small>${t("条形长度比较历史支持文档数","Bars compare historical document counts")}</small>`:""}
      ${n.choices.map((e,i)=>{
        const test=branchTest(n,e);
        const explain=test && !["structural","default"].includes(test.c.status)?verdict(test.c):
          checked && test?.c.status==="default"?note(n,e):"";
        const priority=checked && number(e.priority)!==null?t("优先级 ","Priority ")+e.priority:"";
        const countText=showBars?t(count(support[i])+" 篇",count(support[i])+" docs"):"";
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
      ${list.length?`<div class="sr-sources">${list.join("")}</div>`:n.row?`<p>${t("当前状态没有绑定的证据。","No linked evidence for this state.")}</p>`:""}
      ${required.length?`<details><summary>${t("模板材料要求","Template requirements")} · ${required.length}</summary><ul>${required.map(s=>`<li>${esc(s)}</li>`).join("")}</ul></details>`:""}
    </div>`;
  }
  return {focusBar,scoreList,decisionList,stateDetail,note,score,evidenceLink,branchTest};
})();
