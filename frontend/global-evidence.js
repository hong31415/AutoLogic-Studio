/* Global feed controls and the streaming client share the current studio task. */
const globalEvidence = (() => {
  const storage = "autologic-disabled-feeds";
  function disabled() {
    try {
      const list = JSON.parse(localStorage.getItem(storage) || "[]");
      return Array.isArray(list) ? list : [];
    } catch { return []; }
  }
  const groups = [
    ["ETF_HOLDINGS","基金持仓","Fund holdings"],["MARKET_QUOTE","行情","Prices"],
    ["SEC_FILING","公司公告与财报","Company filings & financials"],
    ["MACRO_SIGNAL","美国经济与利率","US economy & rates"],["SUPPLY_DEMAND","库存","Inventory"],
    ["FARM_BALANCE","农业供需预测","Agricultural forecasts"],["POLICY_RISK_NEWS","新闻与政策","Policy & news"]
  ];
  const info = {
    holdings:["发行人披露 / 部分基金前列持仓","Issuer disclosures / top holdings"],
    sec:["部分美股的季报、年报与临时公告 · 按申报日筛选","Selected US issuers · 10-Q, 10-K and 8-K by filing date"],
    yahoo:["美股、港股、主要指数、ETF 和期货","US & HK equities, indices, ETFs and futures"],
    sina_spot:["伦敦现货黄金 · 美元/盎司","Spot gold · USD/oz"],
    usda:["中国棉花、玉米、豆粕供需 · 市场年度预测","China cotton, corn and soymeal · annual estimates"],
    bls:["美国失业率 · 最新可见版本","US unemployment · current vintage"],
    ak_quote:["国内期货与申万有色指数","China futures and SW index"],
    sina:["国内期货备用行情","China futures fallback"],
    treasury:["十年期美债收益率","US 10-year Treasury yield"],
    us_macro:["CPI 同比与最新非农","CPI YoY and latest payrolls"],
    jin10:["非农与失业率 · 历史发布值","Historical payroll and unemployment releases"],
    adp:["私营部门就业变化","Private payrolls"],
    fomc:["议息声明与目标利率区间","FOMC decisions and target range"],
    fred:["美国经济指标的历史发布版本","Historical US data releases"],
    shfe:["上期所每日仓单","SHFE daily warrants"],
    news:["按发布日期检索英文报道","English headlines by release date"],
    tavily:["扩展同期新闻检索","Additional news coverage"]
  };
  const usage = {
    yahoo:["用首尾交易日的收盘价计算涨跌幅。比较 NVDA 和纳斯达克综合指数时，请先核对两者的交易日期。","Returns use the first and last closes. Compare NVDA with the Nasdaq Composite over matching trading dates."],
    holdings:["按披露日查看基金持有某只股票的权重。若来源仅列前几大持仓，未列出某只股票不能证明持仓为零。","Check exposure on the disclosure date. A top-holdings list cannot rule out smaller positions."],
    sec:["10-Q 和 10-K 用于核对财务期间及业绩。8-K 用于查询公司临时披露，具体人事变动需核对公告原文。","Use 10-Q and 10-K for financial periods and results. Check the text of an 8-K before drawing conclusions about personnel changes."],
    news:["按主题匹配新闻标题并保留原文链接。报道日期与股价变动同日，仍需核对发稿时间和事件先后。","Matches headlines and links to the source. Check publication times before relating news to same-day returns."],
    us_macro:["按公布日匹配美国 CPI 同比和非农就业数据。读数对应的统计月份通常早于公布月份。","Matches US CPI and nonfarm payrolls by publication date. The reference month usually precedes the release month."],
    fomc:["查看美联储议息声明公布的联邦基金目标区间。比较两次会议时应使用相同的区间端点。","Use the target range in FOMC statements. Compare the same bound between meetings."],
    ak_quote:["在全球市场模式中查询国内期货连续合约和申万有色指数。如需单独使用国内服务，请切换到内置接口。","Covers Chinese continuous futures and the SW index in global mode. Use Built-in sources to select the domestic service separately."],
    sina:["用于补充国内期货日行情。比较不同来源前，请核对合约代码和交易日期。","An alternative for domestic futures. Check contract codes and trading dates across providers."],
    sina_spot:["现货黄金按美元每盎司报价。与沪金连续合约对照时，需统一币种和重量单位。","Spot gold is quoted in USD per ounce. Convert currency and weight units before comparing with Shanghai futures."],
    shfe:["统计上期所注册仓单。周环比要求有恰好七天前的同口径记录，仓单量不能代表全部社会库存。","Weekly changes require a comparable record exactly seven days earlier. SHFE warrants do not measure total inventories."],
    usda:["按报告发布期查中国市场年度的产量、进口、消费和期末库存预测。不能用年度预测代替当月实测。","Shows China marketing-year projections for production, imports, use and ending stocks. Monthly actuals require separate data."],
    treasury:["按日期查看美国十年期国债收益率，变化量以基点表示。它与美联储的政策利率是不同指标。","Tracks the US 10-year Treasury yield by date. Changes are in basis points. This series differs from the Fed policy rate."],
    fred:["按历史发布版本查询利率等指标。核对统计期和对外发布日期，避免引入后来修订的数值。","Looks up historical vintages. Check reference periods and publication dates to avoid using later revisions."],
    jin10:["可核对非农就业和失业率的历史公布值。若未提供统计月份，请回到原始发布日历核实。","Checks historical payroll and unemployment releases. Refer to the publication calendar if a reference month is missing."],
    bls:["用于查看美国失业率。查询时可见的数值可能包含修订，需与首次公布值区分。","US unemployment figures available at query time can include revisions to the original release."],
    adp:["统计美国私营部门的就业变化，常称小非农。它与官方非农就业的统计范围不同。","ADP tracks private payrolls, which differ in scope from official nonfarm payrolls."],
    tavily:["补充检索指定日期内的报道标题和链接。调用会消耗账户额度，可在本页关闭。","Adds dated headlines and links. Searches consume account credits. Turn this feed off here to skip it."]
  };
  function selectSource(value) {
    const picker = document.getElementById("taskEvidenceSource");
    picker.value = value;
    picker.dispatchEvent(new Event("change"));
  }
  // A filter only changes which connectors are visible. Disabled IDs belong to the
  // entire browser preference, including connectors outside the current page.
  const keywords = {
    yahoo:"美股 港股 英伟达 纳斯达克 NVDA NASDAQ 黄金 原油 WTI Brent 铜 大豆",
    holdings:"ETF 持仓 权重 股票 英伟达 NVDA", sec:"美股 公司申报 财务 营收 英伟达 NVDA 10-K 10-Q 8-K",
    news:"新闻 美国 政治 英伟达 黄仁勋 海峡 石油 政策", tavily:"新闻 政策",
    us_macro:"大非农 通胀 CPI NFP", jin10:"大非农 非农 NFP", adp:"小非农 私营就业",
    treasury:"美债 10Y DGS10", fomc:"议息 美联储 加息 降息 FOMC", fred:"利率 美债",
    usda:"USDA 农产品 玉米 棉花 豆粕", shfe:"上期所 库存 仓单", bls:"失业率 UNRATE",
    sina_spot:"黄金 伦敦金 现货金 XAUUSD", ak_quote:"沪铜 沪金 沪银 有色", sina:"期货 备用"
  };
  let requestId=0;
  let loaded=false;
  let rows=[];
  let page=1;
  let all=false;
  const pageSize=6;
  const bucket=()=>document.getElementById("globalSources");
  const byId=id=>document.getElementById(id);
  const feedState=(entry,off)=>!entry.enabled?"blocked":off.has(entry.connector_id)?"off":"on";
  function sync() {
    const button=bucket().querySelector("[data-global]");
    if(!button) return;
    const chosen=els.dataSource.value==="global";
    button.setAttribute("aria-pressed",String(chosen));
    button.textContent=chosen?ui("✓ 已选用全球市场","✓ Global feeds selected"):ui("选用全球市场","Use global feeds");
  }
  function listFeeds() {
    const box=bucket();
    if(!loaded || !box.querySelector("#feedRows")) return;
    const off=new Set(disabled());
    const count=rows.filter(r=>feedState(r,off)==="on").length;
    byId("feedSummary").textContent=ui(`已启用 ${count} / ${rows.length}`,`${count} / ${rows.length} enabled`);
    const search=byId("feedSearch").value.toLowerCase().trim().split(/\s+/);
    const kind=byId("feedType").value, status=byId("feedState").value;
    const items=rows.filter(r=>(!kind || r.evidence_types.includes(kind)) &&
      (!status || feedState(r,off)===status) && search.every(term=>r.index.includes(term)));
    const pages=Math.max(1,Math.ceil(items.length/pageSize));
    page=Math.min(Math.max(1,page),pages);
    const start=all?0:(page-1)*pageSize;
    const shown=all?items:items.slice(start,start+pageSize);
    const next=byId("feedNext"), prev=byId("feedPrev");
    byId("feedRange").textContent=items.length ? ui(`第 ${start+1}–${start+shown.length} 条，共 ${items.length} 条`,`${start+1}–${start+shown.length} of ${items.length}`) : ui("0 条结果","No results");
    byId("feedPager").hidden=items.length<=pageSize;
    byId("feedAll").textContent=all?ui("分页显示","Paginate"):ui("查看全部","Show all");
    next.hidden=prev.hidden=all;
    prev.disabled=page===1;
    next.disabled=page===pages;
    const expanded=new Set([...box.querySelectorAll("details[open]")].map(el=>el.dataset.method));
    byId("feedRows").innerHTML=shown.map(entry=>{
      const id=entry.connector_id;
      const mode=feedState(entry,off);
      const tone=mode==="blocked"&&entry.requires_api_key&&!entry.configured?"key":mode;
      const stateLabel={on:ui("已启用","Enabled"),off:ui("已停用","Disabled"),key:ui("待配置","Needs key"),blocked:ui("不可用","Unavailable")}[tone];
      const link=tone==="key" && ["tavily","fred"].includes(id);
      const control=link?`<a class="source-link" href="#/api/evidence/${id}">${ui("配置","Set up")} ↗</a>`:
        `<input type="checkbox" class="ev-switch" role="switch" data-feed="${escapeHtml(id)}" aria-label="${escapeHtml(entry.display_name)}" ${mode==="on"?"checked":""} ${mode==="blocked"?"disabled":""}>`;
      const title=`<strong>${escapeHtml(entry.display_name)}</strong><small>${escapeHtml(entry.summary)}</small>`;
      const description=Object.hasOwn(usage,id)?`<details data-method="${escapeHtml(id)}" ${expanded.has(id)?"open":""}>
        <summary>${title}</summary><p>${escapeHtml(ui(...usage[id]))}</p></details>`:title;
      return `<tr>
        <th scope="row">${description}</th>
        <td><span class="ev-type" data-kind="${escapeHtml(entry.group)}">${escapeHtml(entry.title)}</span></td>
        <td><span class="ev-status" data-state="${tone}">${stateLabel}</span></td>
        <td>${control}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="4" class="ev-empty">${ui("没有匹配的接口","No matching sources")} <button class="source-link" type="button" data-reset>${ui("清除筛选","Clear filters")}</button></td></tr>`;
  }
  function renderExamples() {
    const box=byId("sourceExamples");
    box.innerHTML=`<h2>${ui("离线示例","Offline examples")}</h2><div>${hubExamples.map(([zh,en,qz,qe],i)=>`<button type="button" data-example="${i}" title="${escapeHtml(ui(qz,qe))}">${escapeHtml(ui(zh,en))}</button>`).join("")}</div>`;
    box.onclick=event=>{
      const button=event.target.closest("button[data-example]");
      if (!button || state.busy) return;
      if (els.query.value.trim() && !window.confirm(ui("载入示例会替换当前输入，继续吗？","Replace the current draft with this example?"))) return;
      const item = hubExamples[Number(button.dataset.example)];
      selectSource("demo");
      servicePages.close();
      resetWorkspace();
      els.query.value = ui(item[2],item[3]);
      els.query.dispatchEvent(new Event("input"));
      els.query.focus();
    };
  }
  async function show() {
    if(IS_GITHUB_PAGES)return;
    const box=bucket(), req=++requestId;
    renderExamples();
    if(!loaded) {
      box.textContent=ui("正在读取全球市场接口…","Loading global feeds…");
      byId("feedSummary").textContent="…";
    }
    let entries;
    try {
      entries=(await apiGet("/connectors")).connectors;
      if(!Array.isArray(entries) || !entries.length) throw Error("empty");
    } catch {
      if(req!==requestId)return;
      loaded=false;
      byId("feedSummary").textContent=ui("加载失败","Unavailable");
      box.innerHTML=`<div class="evidence-unavailable">${ui("未能读取全球市场接口，请检查后端服务。","Global feeds unavailable. Check the backend.")} <button type="button" class="source-link" data-reload>${ui("重试","Retry")}</button></div>`;
      box.querySelector("[data-reload]").onclick=show;
      return;
    }
    if(req!==requestId)return;
    // Keep one row per connector, even for sources offering several evidence types.
    const first=["yahoo","holdings","sec","news","us_macro","fomc"];
    const order=id=>first.includes(id)?first.indexOf(id):first.length;
    rows=entries.map(entry=>{
      const id=entry.connector_id;
      const matched=groups.filter(([key])=>entry.evidence_types.includes(key));
      const group=matched[0]||["other","其他","Other"];
      const details=info[id]||[id,id];
      const index=[entry.display_name,id,...details,...matched.flat(),keywords[id]||""].join(" ").toLowerCase();
      return {...entry,get title(){return ui(group[1],group[2]);},group:group[0],get summary(){return ui(...details);},index};
    }).sort((a,b)=>order(a.connector_id)-order(b.connector_id));
    if(loaded){listFeeds();sync();return;}
    const searchText=ui("搜索接口或指标，如 CPI、黄金","Search feeds or indicators, e.g. CPI");
    const typeText=ui("全部类型","All types"), stateText=ui("全部状态","All statuses");
    box.innerHTML=`<div class="ev-toolbar">
        <label class="ev-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input id="feedSearch" type="search" autocomplete="off" aria-label="${searchText}" placeholder="${searchText}"></label>
        <select id="feedType" aria-label="${typeText}"><option value="">${typeText}</option>${groups.map(([kind,zh,en])=>`<option value="${kind}">${ui(zh,en)}</option>`).join("")}</select>
        <select id="feedState" aria-label="${stateText}"><option value="">${stateText}</option><option value="on">${ui("已启用","Enabled")}</option><option value="off">${ui("已停用","Disabled")}</option><option value="blocked">${ui("待配置或不可用","Needs key or unavailable")}</option></select>
      </div>
      <table class="ev-table"><thead><tr><th>${ui("接口与覆盖范围","Source & coverage")}</th><th>${ui("证据类型","Type")}</th><th>${ui("状态","Status")}</th><th>${ui("操作","Action")}</th></tr></thead><tbody id="feedRows"></tbody></table>
      <div class="ev-bottom"><span id="feedRange" role="status"></span><div id="feedPager">
        <button type="button" class="source-link" id="feedAll"></button>
        <button type="button" id="feedPrev" aria-label="${ui("上一页","Previous page")}">‹</button>
        <button type="button" id="feedNext" aria-label="${ui("下一页","Next page")}">›</button>
      </div></div>
      <div class="ev-note"><span id="feedNotice" role="status">${ui("开关保存在此浏览器。停用后将跳过该接口及其快照。","Switches are saved in this browser. Disabling a feed also skips its snapshots.")}</span>
        <button class="source-link" type="button" data-global></button></div>`;
    loaded=true;
    listFeeds();
    sync();
    const filter=()=>{ page=1;listFeeds(); };
    byId("feedSearch").oninput=filter;
    byId("feedType").onchange=filter;
    byId("feedState").onchange=filter;
    box.onchange=event=>{
      const field=event.target;
      if(!field.matches("[data-feed]"))return;
      const id=field.dataset.feed;
      const off=new Set(disabled());
      if(field.checked)off.delete(id);else off.add(id);
      try {localStorage.setItem(storage,JSON.stringify([...off]));}
      catch {
        byId("feedNotice").textContent=ui("更改未保存，请检查浏览器存储权限。","Not saved. Check browser storage access.");
      }
      listFeeds();
      const target=[...box.querySelectorAll("[data-feed]")].find(el=>el.dataset.feed===id);
      (target||byId("feedState")).focus({preventScroll:true});
    };
    box.onclick=event=>{
      const b=event.target.closest("button");
      if(!b)return;
      if(b.hasAttribute("data-global")) { selectSource("global");return; }
      if(b.hasAttribute("data-reset")) {
        for(const id of ["feedSearch","feedType","feedState"])byId(id).value="";
        filter();byId("feedSearch").focus();return;
      }
      if(b.id==="feedPrev")page--;
      else if(b.id==="feedNext")page++;
      else if(b.id==="feedAll"){all=!all;page=1;}
      else return;
      listFeeds();
      if(box.getBoundingClientRect().top<0)box.scrollIntoView({block:"start"});
    };
  }
  window.addEventListener("storage",event=>{
    if(loaded && (event.key===storage || event.key===null))listFeeds();
  });
  function fundDisplay(section) {
    const material = state.analysis?.materials?.[section.node_id];
    const cards = (material?.evidence_bindings || material?.ifind_bindings || []).filter(c=>c.evidence_kind==="ETF_HOLDINGS" && c.key_metrics?.weight_pct!=null);
    const text = section.content || "";
    if (!cards.length || cards.some(c=>!/^https:\/\//i.test(c.source_url))) return {text,table:""};
    const rows = new Set(cards.map(c=>`${c.endpoint} · ${c.key_metrics.ticker} · ${Number(c.key_metrics.weight_pct).toFixed(4)}% · ${c.date}`));
    const local = !section.generation_quality || ["local","safe_fallback"].includes(section.generation_quality);
    const prose = local ? text.split("\n\n").filter(line=>!rows.has(line)).join("\n\n") : text;
    const max = Math.max(...cards.map(c=>Number(c.key_metrics.weight_pct)),0.001);
    const table = `<div class="fund-comparison">
        <table><thead><tr><th>ETF</th><th>${ui("标的","Stock")}</th><th>${ui("持仓日期","As of")}</th><th>${ui("基金内权重","Weight")}</th></tr></thead>
         <tbody>${cards.map(c=>{
           const weight = Number(c.key_metrics.weight_pct);
           return `<tr><td><a target="_blank" rel="noopener noreferrer" href="${escapeHtml(c.source_url)}" title="${escapeHtml(c.provider)}">${escapeHtml(c.endpoint)} ↗</a></td>
             <td>${escapeHtml(c.key_metrics.ticker)}</td><td>${escapeHtml(c.date)}</td>
             <td><strong>${weight.toFixed(4)}%</strong><span style="width:${Math.max(0,weight/max*100)}%"></span></td></tr>`;
         }).join("")}</tbody>
        </table>
      </div>`;
    return {text:prose,table};
  }
  function start(payload,token) {
    let resolve, reject;
    const preview = new Promise((ok,fail)=>{resolve=ok; reject=fail;});
    async function run() {
      const response = await fetch(API_BASE+"/runs/stream",{method:"POST",headers:{"Content-Type":"application/json","Accept":"text/event-stream"},body:JSON.stringify(payload)});
      if ([404,405].includes(response.status)) {
        resolve(await apiPost("/pipeline/preview",{...payload,use_ai:false}));
        return apiPost("/reports/generate",payload);
      }
      if (!response.ok) throw new Error((await response.json()).error || "HTTP "+response.status);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const route = [];
      let buffer = "";
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value,{stream:true});
        const events = buffer.split("\n\n");
        buffer = events.pop();
        for (const block of events) {
          const [name,raw] = block.split("\n");
          const event = name.slice(7);
          const data = JSON.parse(raw.slice(6));
          if (event==="analysis_ready") resolve(data);
          if (event==="run_error") throw new Error(data.error);
          if (["run_completed","run_stopped_unsupported"].includes(event)) return data;
          if (token!==state.playToken) continue;
          if (event==="sub_dfa_activated") {
            state.analysis = {retrieving:true,template:data,execution_order:route,materials:{},runtime:{},report_sections:[],evidence_steps:[]};
            resultViews.previewGraph(data);
          }
          if (event==="state_retrieving") {
            if (!route.includes(data.state_id)) route.push(data.state_id);
            stopPendingClock();
            els.runTitle.textContent = ui("正在检索 · ","Retrieving · ")+data.state_label;
            els.runSubtitle.textContent = ui("核对发布时间与数据范围","Checking publication dates and coverage");
            resultViews.progress("retrieving",data);
          }
          if (event==="state_evidence_bound") {
            state.analysis.materials[data.state_id] = {label:data.state_label,ifind_bindings:data.evidence_cards};
            state.analysis.evidence_steps.push({state_id:data.state_id,feeds:data.feeds});
            resultViews.live();
            resultViews.progress("bound",data);
          }
          if(event==="state_transition_checked") {
            const step=state.analysis?.evidence_steps?.find(s=>s.state_id===data.from_state);
            if(step) Object.assign(step,{next_state_id:data.to_state,selected_condition:data.condition,
              reason:data.reason,decision:data.decision,latency_ms:data.latency_ms});
            if (step) resultViews.live();
            resultViews.progress("transition",data);
          }
        }
      }
      throw new Error(ui("证据流意外结束，请重试。","The evidence stream ended early."));
    }
    const result = run().then(data=>({data,error:null}),error=>{ reject(error); return {data:null,error}; });
    return {preview,result};
  }
  return {disabled,show,sync,start,fundDisplay,localize:listFeeds};
})();
