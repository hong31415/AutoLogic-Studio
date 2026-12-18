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
    ["ETF_HOLDINGS","\u57fa\u91d1\u6301\u4ed3","Fund holdings"],["MARKET_QUOTE","\u884c\u60c5","Prices"],
    ["SEC_FILING","\u516c\u53f8\u516c\u544a\u4e0e\u8d22\u62a5","Company filings & financials"],
    ["MACRO_SIGNAL","\u7f8e\u56fd\u7ecf\u6d4e\u4e0e\u5229\u7387","US economy & rates"],["SUPPLY_DEMAND","\u5e93\u5b58","Inventory"],
    ["FARM_BALANCE","\u519c\u4e1a\u4f9b\u9700\u9884\u6d4b","Agricultural forecasts"],["POLICY_RISK_NEWS","\u65b0\u95fb\u4e0e\u653f\u7b56","Policy & news"]
  ];
  const info = {
    holdings:["\u53d1\u884c\u4eba\u62ab\u9732 / \u90e8\u5206\u57fa\u91d1\u524d\u5217\u6301\u4ed3","Issuer disclosures / top holdings"],
    sec:["\u90e8\u5206\u7f8e\u80a1\u7684\u5b63\u62a5、\u5e74\u62a5\u4e0e\u4e34\u65f6\u516c\u544a · \u6309\u7533\u62a5\u65e5\u7b5b\u9009","Selected US issuers · 10-Q, 10-K and 8-K by filing date"],
    yahoo:["\u7f8e\u80a1、\u6e2f\u80a1、\u4e3b\u8981\u6307\u6570、ETF \u548c\u671f\u8d27","US & HK equities, indices, ETFs and futures"],
    sina_spot:["\u4f26\u6566\u73b0\u8d27\u9ec4\u91d1 · \u7f8e\u5143/\u76ce\u53f8","Spot gold · USD/oz"],
    usda:["\u4e2d\u56fd\u68c9\u82b1、\u7389\u7c73、\u8c46\u7c95\u4f9b\u9700 · \u5e02\u573a\u5e74\u5ea6\u9884\u6d4b","China cotton, corn and soymeal · annual estimates"],
    bls:["\u7f8e\u56fd\u5931\u4e1a\u7387 · \u6700\u65b0\u53ef\u89c1\u7248\u672c","US unemployment · current vintage"],
    ak_quote:["\u56fd\u5185\u671f\u8d27\u4e0e\u7533\u4e07\u6709\u8272\u6307\u6570","China futures and SW index"],
    sina:["\u56fd\u5185\u671f\u8d27\u5907\u7528\u884c\u60c5","China futures fallback"],
    treasury:["\u5341\u5e74\u671f\u7f8e\u503a\u6536\u76ca\u7387","US 10-year Treasury yield"],
    us_macro:["CPI \u540c\u6bd4\u4e0e\u6700\u65b0\u975e\u519c","CPI YoY and latest payrolls"],
    jin10:["\u975e\u519c\u4e0e\u5931\u4e1a\u7387 · \u5386\u53f2\u53d1\u5e03\u503c","Historical payroll and unemployment releases"],
    adp:["\u79c1\u8425\u90e8\u95e8\u5c31\u4e1a\u53d8\u5316","Private payrolls"],
    fomc:["\u8bae\u606f\u58f0\u660e\u4e0e\u76ee\u6807\u5229\u7387\u533a\u95f4","FOMC decisions and target range"],
    fred:["\u7f8e\u56fd\u7ecf\u6d4e\u6307\u6807\u7684\u5386\u53f2\u53d1\u5e03\u7248\u672c","Historical US data releases"],
    shfe:["\u4e0a\u671f\u6240\u6bcf\u65e5\u4ed3\u5355","SHFE daily warrants"],
    news:["\u6309\u53d1\u5e03\u65e5\u671f\u68c0\u7d22\u82f1\u6587\u62a5\u9053","English headlines by release date"],
    tavily:["\u6269\u5c55\u540c\u671f\u65b0\u95fb\u68c0\u7d22","Additional news coverage"]
  };
  const usage = {
    yahoo:["\u7528\u9996\u5c3e\u4ea4\u6613\u65e5\u7684\u6536\u76d8\u4ef7\u8ba1\u7b97\u6da8\u8dcc\u5e45。\u6bd4\u8f83 NVDA \u548c\u7eb3\u65af\u8fbe\u514b\u7efc\u5408\u6307\u6570\u65f6，\u8bf7\u5148\u6838\u5bf9\u4e24\u8005\u7684\u4ea4\u6613\u65e5\u671f。","Returns use the first and last closes. Compare NVDA with the Nasdaq Composite over matching trading dates."],
    holdings:["\u6309\u62ab\u9732\u65e5\u67e5\u770b\u57fa\u91d1\u6301\u6709\u67d0\u53ea\u80a1\u7968\u7684\u6743\u91cd。\u82e5\u6765\u6e90\u4ec5\u5217\u524d\u51e0\u5927\u6301\u4ed3，\u672a\u5217\u51fa\u67d0\u53ea\u80a1\u7968\u4e0d\u80fd\u8bc1\u660e\u6301\u4ed3\u4e3a\u96f6。","Check exposure on the disclosure date. A top-holdings list cannot rule out smaller positions."],
    sec:["10-Q \u548c 10-K \u7528\u4e8e\u6838\u5bf9\u8d22\u52a1\u671f\u95f4\u53ca\u4e1a\u7ee9。8-K \u7528\u4e8e\u67e5\u8be2\u516c\u53f8\u4e34\u65f6\u62ab\u9732，\u5177\u4f53\u4eba\u4e8b\u53d8\u52a8\u9700\u6838\u5bf9\u516c\u544a\u539f\u6587。","Use 10-Q and 10-K for financial periods and results. Check the text of an 8-K before drawing conclusions about personnel changes."],
    news:["\u6309\u4e3b\u9898\u5339\u914d\u65b0\u95fb\u6807\u9898\u5e76\u4fdd\u7559\u539f\u6587\u94fe\u63a5。\u62a5\u9053\u65e5\u671f\u4e0e\u80a1\u4ef7\u53d8\u52a8\u540c\u65e5，\u4ecd\u9700\u6838\u5bf9\u53d1\u7a3f\u65f6\u95f4\u548c\u4e8b\u4ef6\u5148\u540e。","Matches headlines and links to the source. Check publication times before relating news to same-day returns."],
    us_macro:["\u6309\u516c\u5e03\u65e5\u5339\u914d\u7f8e\u56fd CPI \u540c\u6bd4\u548c\u975e\u519c\u5c31\u4e1a\u6570\u636e。\u8bfb\u6570\u5bf9\u5e94\u7684\u7edf\u8ba1\u6708\u4efd\u901a\u5e38\u65e9\u4e8e\u516c\u5e03\u6708\u4efd。","Matches US CPI and nonfarm payrolls by publication date. The reference month usually precedes the release month."],
    fomc:["\u67e5\u770b\u7f8e\u8054\u50a8\u8bae\u606f\u58f0\u660e\u516c\u5e03\u7684\u8054\u90a6\u57fa\u91d1\u76ee\u6807\u533a\u95f4。\u6bd4\u8f83\u4e24\u6b21\u4f1a\u8bae\u65f6\u5e94\u4f7f\u7528\u76f8\u540c\u7684\u533a\u95f4\u7aef\u70b9。","Use the target range in FOMC statements. Compare the same bound between meetings."],
    ak_quote:["\u5728\u5168\u7403\u5e02\u573a\u6a21\u5f0f\u4e2d\u67e5\u8be2\u56fd\u5185\u671f\u8d27\u8fde\u7eed\u5408\u7ea6\u548c\u7533\u4e07\u6709\u8272\u6307\u6570。\u5982\u9700\u5355\u72ec\u4f7f\u7528\u56fd\u5185\u670d\u52a1，\u8bf7\u5207\u6362\u5230\u5185\u7f6e\u63a5\u53e3。","Covers Chinese continuous futures and the SW index in global mode. Use Built-in sources to select the domestic service separately."],
    sina:["\u7528\u4e8e\u8865\u5145\u56fd\u5185\u671f\u8d27\u65e5\u884c\u60c5。\u6bd4\u8f83\u4e0d\u540c\u6765\u6e90\u524d，\u8bf7\u6838\u5bf9\u5408\u7ea6\u4ee3\u7801\u548c\u4ea4\u6613\u65e5\u671f。","An alternative for domestic futures. Check contract codes and trading dates across providers."],
    sina_spot:["\u73b0\u8d27\u9ec4\u91d1\u6309\u7f8e\u5143\u6bcf\u76ce\u53f8\u62a5\u4ef7。\u4e0e\u6caa\u91d1\u8fde\u7eed\u5408\u7ea6\u5bf9\u7167\u65f6，\u9700\u7edf\u4e00\u5e01\u79cd\u548c\u91cd\u91cf\u5355\u4f4d。","Spot gold is quoted in USD per ounce. Convert currency and weight units before comparing with Shanghai futures."],
    shfe:["\u7edf\u8ba1\u4e0a\u671f\u6240\u6ce8\u518c\u4ed3\u5355。\u5468\u73af\u6bd4\u8981\u6c42\u6709\u6070\u597d\u4e03\u5929\u524d\u7684\u540c\u53e3\u5f84\u8bb0\u5f55，\u4ed3\u5355\u91cf\u4e0d\u80fd\u4ee3\u8868\u5168\u90e8\u793e\u4f1a\u5e93\u5b58。","Weekly changes require a comparable record exactly seven days earlier. SHFE warrants do not measure total inventories."],
    usda:["\u6309\u62a5\u544a\u53d1\u5e03\u671f\u67e5\u4e2d\u56fd\u5e02\u573a\u5e74\u5ea6\u7684\u4ea7\u91cf、\u8fdb\u53e3、\u6d88\u8d39\u548c\u671f\u672b\u5e93\u5b58\u9884\u6d4b。\u4e0d\u80fd\u7528\u5e74\u5ea6\u9884\u6d4b\u4ee3\u66ff\u5f53\u6708\u5b9e\u6d4b。","Shows China marketing-year projections for production, imports, use and ending stocks. Monthly actuals require separate data."],
    treasury:["\u6309\u65e5\u671f\u67e5\u770b\u7f8e\u56fd\u5341\u5e74\u671f\u56fd\u503a\u6536\u76ca\u7387，\u53d8\u5316\u91cf\u4ee5\u57fa\u70b9\u8868\u793a。\u5b83\u4e0e\u7f8e\u8054\u50a8\u7684\u653f\u7b56\u5229\u7387\u662f\u4e0d\u540c\u6307\u6807。","Tracks the US 10-year Treasury yield by date. Changes are in basis points. This series differs from the Fed policy rate."],
    fred:["\u6309\u5386\u53f2\u53d1\u5e03\u7248\u672c\u67e5\u8be2\u5229\u7387\u7b49\u6307\u6807。\u6838\u5bf9\u7edf\u8ba1\u671f\u548c\u5bf9\u5916\u53d1\u5e03\u65e5\u671f，\u907f\u514d\u5f15\u5165\u540e\u6765\u4fee\u8ba2\u7684\u6570\u503c。","Looks up historical vintages. Check reference periods and publication dates to avoid using later revisions."],
    jin10:["\u53ef\u6838\u5bf9\u975e\u519c\u5c31\u4e1a\u548c\u5931\u4e1a\u7387\u7684\u5386\u53f2\u516c\u5e03\u503c。\u82e5\u672a\u63d0\u4f9b\u7edf\u8ba1\u6708\u4efd，\u8bf7\u56de\u5230\u539f\u59cb\u53d1\u5e03\u65e5\u5386\u6838\u5b9e。","Checks historical payroll and unemployment releases. Refer to the publication calendar if a reference month is missing."],
    bls:["\u7528\u4e8e\u67e5\u770b\u7f8e\u56fd\u5931\u4e1a\u7387。\u67e5\u8be2\u65f6\u53ef\u89c1\u7684\u6570\u503c\u53ef\u80fd\u5305\u542b\u4fee\u8ba2，\u9700\u4e0e\u9996\u6b21\u516c\u5e03\u503c\u533a\u5206。","US unemployment figures available at query time can include revisions to the original release."],
    adp:["\u7edf\u8ba1\u7f8e\u56fd\u79c1\u8425\u90e8\u95e8\u7684\u5c31\u4e1a\u53d8\u5316，\u5e38\u79f0\u5c0f\u975e\u519c。\u5b83\u4e0e\u5b98\u65b9\u975e\u519c\u5c31\u4e1a\u7684\u7edf\u8ba1\u8303\u56f4\u4e0d\u540c。","ADP tracks private payrolls, which differ in scope from official nonfarm payrolls."],
    tavily:["\u8865\u5145\u68c0\u7d22\u6307\u5b9a\u65e5\u671f\u5185\u7684\u62a5\u9053\u6807\u9898\u548c\u94fe\u63a5。\u8c03\u7528\u4f1a\u6d88\u8017\u8d26\u6237\u989d\u5ea6，\u53ef\u5728\u672c\u9875\u5173\u95ed。","Adds dated headlines and links. Searches consume account credits. Turn this feed off here to skip it."]
  };
  function selectSource(value) {
    const picker = document.getElementById("taskEvidenceSource");
    picker.value = value;
    picker.dispatchEvent(new Event("change"));
  }
  // A filter only changes which connectors are visible. Disabled IDs belong to the
  // entire browser preference, including connectors outside the current page.
  const keywords = {
    yahoo:"\u7f8e\u80a1 \u6e2f\u80a1 \u82f1\u4f1f\u8fbe \u7eb3\u65af\u8fbe\u514b NVDA NASDAQ \u9ec4\u91d1 \u539f\u6cb9 WTI Brent \u94dc \u5927\u8c46",
    holdings:"ETF \u6301\u4ed3 \u6743\u91cd \u80a1\u7968 \u82f1\u4f1f\u8fbe NVDA", sec:"\u7f8e\u80a1 \u516c\u53f8\u7533\u62a5 \u8d22\u52a1 \u8425\u6536 \u82f1\u4f1f\u8fbe NVDA 10-K 10-Q 8-K",
    news:"\u65b0\u95fb \u7f8e\u56fd \u653f\u6cbb \u82f1\u4f1f\u8fbe \u9ec4\u4ec1\u52cb \u6d77\u5ce1 \u77f3\u6cb9 \u653f\u7b56", tavily:"\u65b0\u95fb \u653f\u7b56",
    us_macro:"\u5927\u975e\u519c \u901a\u80c0 CPI NFP", jin10:"\u5927\u975e\u519c \u975e\u519c NFP", adp:"\u5c0f\u975e\u519c \u79c1\u8425\u5c31\u4e1a",
    treasury:"\u7f8e\u503a 10Y DGS10", fomc:"\u8bae\u606f \u7f8e\u8054\u50a8 \u52a0\u606f \u964d\u606f FOMC", fred:"\u5229\u7387 \u7f8e\u503a",
    usda:"USDA \u519c\u4ea7\u54c1 \u7389\u7c73 \u68c9\u82b1 \u8c46\u7c95", shfe:"\u4e0a\u671f\u6240 \u5e93\u5b58 \u4ed3\u5355", bls:"\u5931\u4e1a\u7387 UNRATE",
    sina_spot:"\u9ec4\u91d1 \u4f26\u6566\u91d1 \u73b0\u8d27\u91d1 XAUUSD", ak_quote:"\u6caa\u94dc \u6caa\u91d1 \u6caa\u94f6 \u6709\u8272", sina:"\u671f\u8d27 \u5907\u7528"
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
    button.textContent=chosen?ui("✓ \u5df2\u9009\u7528\u5168\u7403\u5e02\u573a","✓ Global feeds selected"):ui("\u9009\u7528\u5168\u7403\u5e02\u573a","Use global feeds");
  }
  function listFeeds() {
    const box=bucket();
    if(!loaded || !box.querySelector("#feedRows")) return;
    const off=new Set(disabled());
    const count=rows.filter(r=>feedState(r,off)==="on").length;
    byId("feedSummary").textContent=ui(`\u5df2\u542f\u7528 ${count} / ${rows.length}`,`${count} / ${rows.length} enabled`);
    const search=byId("feedSearch").value.toLowerCase().trim().split(/\s+/);
    const kind=byId("feedType").value, status=byId("feedState").value;
    const items=rows.filter(r=>(!kind || r.evidence_types.includes(kind)) &&
      (!status || feedState(r,off)===status) && search.every(term=>r.index.includes(term)));
    const pages=Math.max(1,Math.ceil(items.length/pageSize));
    page=Math.min(Math.max(1,page),pages);
    const start=all?0:(page-1)*pageSize;
    const shown=all?items:items.slice(start,start+pageSize);
    const next=byId("feedNext"), prev=byId("feedPrev");
    byId("feedRange").textContent=items.length ? ui(`\u7b2c ${start+1}–${start+shown.length} \u6761，\u5171 ${items.length} \u6761`,`${start+1}–${start+shown.length} of ${items.length}`) : ui("0 \u6761\u7ed3\u679c","No results");
    byId("feedPager").hidden=items.length<=pageSize;
    byId("feedAll").textContent=all?ui("\u5206\u9875\u663e\u793a","Paginate"):ui("\u67e5\u770b\u5168\u90e8","Show all");
    next.hidden=prev.hidden=all;
    prev.disabled=page===1;
    next.disabled=page===pages;
    const expanded=new Set([...box.querySelectorAll("details[open]")].map(el=>el.dataset.method));
    byId("feedRows").innerHTML=shown.map(entry=>{
      const id=entry.connector_id;
      const mode=feedState(entry,off);
      const tone=mode==="blocked"&&entry.requires_api_key&&!entry.configured?"key":mode;
      const stateLabel={on:ui("\u5df2\u542f\u7528","Enabled"),off:ui("\u5df2\u505c\u7528","Disabled"),key:ui("\u5f85\u914d\u7f6e","Needs key"),blocked:ui("\u4e0d\u53ef\u7528","Unavailable")}[tone];
      const link=tone==="key" && ["tavily","fred"].includes(id);
      const control=link?`<a class="source-link" href="#/api/evidence/${id}">${ui("\u914d\u7f6e","Set up")} ↗</a>`:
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
    }).join("") || `<tr><td colspan="4" class="ev-empty">${ui("\u6ca1\u6709\u5339\u914d\u7684\u63a5\u53e3","No matching sources")} <button class="source-link" type="button" data-reset>${ui("\u6e05\u9664\u7b5b\u9009","Clear filters")}</button></td></tr>`;
  }
  function renderExamples() {
    const box=byId("sourceExamples");
    box.innerHTML=`<h2>${ui("\u79bb\u7ebf\u793a\u4f8b","Offline examples")}</h2><div>${hubExamples.map(([zh,en,qz,qe],i)=>`<button type="button" data-example="${i}" title="${escapeHtml(ui(qz,qe))}">${escapeHtml(ui(zh,en))}</button>`).join("")}</div>`;
    box.onclick=event=>{
      const button=event.target.closest("button[data-example]");
      if (!button || state.busy) return;
      if (els.query.value.trim() && !window.confirm(ui("\u8f7d\u5165\u793a\u4f8b\u4f1a\u66ff\u6362\u5f53\u524d\u8f93\u5165，\u7ee7\u7eed\u5417？","Replace the current draft with this example?"))) return;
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
      box.textContent=ui("\u6b63\u5728\u8bfb\u53d6\u5168\u7403\u5e02\u573a\u63a5\u53e3…","Loading global feeds…");
      byId("feedSummary").textContent="…";
    }
    let entries;
    try {
      entries=(await apiGet("/connectors")).connectors;
      if(!Array.isArray(entries) || !entries.length) throw Error("empty");
    } catch {
      if(req!==requestId)return;
      loaded=false;
      byId("feedSummary").textContent=ui("\u52a0\u8f7d\u5931\u8d25","Unavailable");
      box.innerHTML=`<div class="evidence-unavailable">${ui("\u672a\u80fd\u8bfb\u53d6\u5168\u7403\u5e02\u573a\u63a5\u53e3，\u8bf7\u68c0\u67e5\u540e\u7aef\u670d\u52a1。","Global feeds unavailable. Check the backend.")} <button type="button" class="source-link" data-reload>${ui("\u91cd\u8bd5","Retry")}</button></div>`;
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
      const group=matched[0]||["other","\u5176\u4ed6","Other"];
      const details=info[id]||[id,id];
      const index=[entry.display_name,id,...details,...matched.flat(),keywords[id]||""].join(" ").toLowerCase();
      return {...entry,get title(){return ui(group[1],group[2]);},group:group[0],get summary(){return ui(...details);},index};
    }).sort((a,b)=>order(a.connector_id)-order(b.connector_id));
    if(loaded){listFeeds();sync();return;}
    const searchText=ui("\u641c\u7d22\u63a5\u53e3\u6216\u6307\u6807，\u5982 CPI、\u9ec4\u91d1","Search feeds or indicators, e.g. CPI");
    const typeText=ui("\u5168\u90e8\u7c7b\u578b","All types"), stateText=ui("\u5168\u90e8\u72b6\u6001","All statuses");
    box.innerHTML=`<div class="ev-toolbar">
        <label class="ev-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input id="feedSearch" type="search" autocomplete="off" aria-label="${searchText}" placeholder="${searchText}"></label>
        <select id="feedType" aria-label="${typeText}"><option value="">${typeText}</option>${groups.map(([kind,zh,en])=>`<option value="${kind}">${ui(zh,en)}</option>`).join("")}</select>
        <select id="feedState" aria-label="${stateText}"><option value="">${stateText}</option><option value="on">${ui("\u5df2\u542f\u7528","Enabled")}</option><option value="off">${ui("\u5df2\u505c\u7528","Disabled")}</option><option value="blocked">${ui("\u5f85\u914d\u7f6e\u6216\u4e0d\u53ef\u7528","Needs key or unavailable")}</option></select>
      </div>
      <table class="ev-table"><thead><tr><th>${ui("\u63a5\u53e3\u4e0e\u8986\u76d6\u8303\u56f4","Source & coverage")}</th><th>${ui("\u8bc1\u636e\u7c7b\u578b","Type")}</th><th>${ui("\u72b6\u6001","Status")}</th><th>${ui("\u64cd\u4f5c","Action")}</th></tr></thead><tbody id="feedRows"></tbody></table>
      <div class="ev-bottom"><span id="feedRange" role="status"></span><div id="feedPager">
        <button type="button" class="source-link" id="feedAll"></button>
        <button type="button" id="feedPrev" aria-label="${ui("\u4e0a\u4e00\u9875","Previous page")}">‹</button>
        <button type="button" id="feedNext" aria-label="${ui("\u4e0b\u4e00\u9875","Next page")}">›</button>
      </div></div>
      <div class="ev-note"><span id="feedNotice" role="status">${ui("\u5f00\u5173\u4fdd\u5b58\u5728\u6b64\u6d4f\u89c8\u5668。\u505c\u7528\u540e\u5c06\u8df3\u8fc7\u8be5\u63a5\u53e3\u53ca\u5176\u5feb\u7167。","Switches are saved in this browser. Disabling a feed also skips its snapshots.")}</span>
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
        byId("feedNotice").textContent=ui("\u66f4\u6539\u672a\u4fdd\u5b58，\u8bf7\u68c0\u67e5\u6d4f\u89c8\u5668\u5b58\u50a8\u6743\u9650。","Not saved. Check browser storage access.");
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
        <table><thead><tr><th>ETF</th><th>${ui("\u6807\u7684","Stock")}</th><th>${ui("\u6301\u4ed3\u65e5\u671f","As of")}</th><th>${ui("\u57fa\u91d1\u5185\u6743\u91cd","Weight")}</th></tr></thead>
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
        const result=await apiPost("/reports/generate",payload);
        resolve(result);
        return result;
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
            els.runTitle.textContent = ui("\u6b63\u5728\u68c0\u7d22 · ","Retrieving · ")+data.state_label;
            els.runSubtitle.textContent = ui("\u6838\u5bf9\u53d1\u5e03\u65f6\u95f4\u4e0e\u6570\u636e\u8303\u56f4","Checking publication dates and coverage");
            resultViews.progress("retrieving",data);
          }
          if (event==="state_evidence_bound") {
            state.analysis.materials[data.state_id] = {label:data.state_label,ifind_bindings:data.evidence_cards};
            state.analysis.evidence_steps.push({state_id:data.state_id,feeds:data.feeds});
            resultViews.live();
            resultViews.progress("bound",data);
          }
          if(event==="state_writing" || event==="state_checking") {
            els.runTitle.textContent=(event==="state_writing"?"Writing · ":"Checking transitions · ")+data.state_label;
            els.runSubtitle.textContent=event==="state_writing"?"Current evidence and prior summary":"Current section, evidence and prior summary";
          }
          if(event==="state_writing_chunk" && state.analysis?.retrieving) {
            const step=state.analysis.evidence_steps.find(s=>s.state_id===data.state_id);
            if(step) step.generated_section_md=data.delta_text;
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
      throw new Error(ui("\u8bc1\u636e\u6d41\u610f\u5916\u7ed3\u675f，\u8bf7\u91cd\u8bd5。","The evidence stream ended early."));
    }
    const result = run().then(data=>({data,error:null}),error=>{ reject(error); return {data:null,error}; });
    return {preview,result};
  }
  return {disabled,show,sync,start,fundDisplay,localize:listFeeds};
})();
