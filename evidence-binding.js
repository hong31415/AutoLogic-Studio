/* Evidence is attached to a writing state. A link is not a sentence-level citation. */
const bindingView = (() => {
  const t = (zh,en) => ui(zh,en);
  const esc = value => escapeHtml(value);
  const pad = n => String(n).padStart(2,"0");
  const unique = xs => [...new Set(xs)];
  const types = {
    MARKET_QUOTE:["行情","Prices","teal"], SEC_FILING:["公司申报","Filings","blue"],
    MACRO_SIGNAL:["宏观指标","Macro","indigo"], ETF_HOLDINGS:["基金持仓","Holdings","blue"],
    POLICY_RISK_NEWS:["新闻","News","amber"], SUPPLY_DEMAND:["仓单","Warrants","teal"],
    FARM_BALANCE:["农业供需","Crops","green"], weather:["历史气象","Weather","blue"],
    gold_price:["黄金价格","Gold","teal"], observed:["历史观测","Observations","teal"],
    forecast:["预测","Forecast","indigo"], reference:["参考资料","Reference","slate"],
    other:["其他资料","Other","slate"]
  };
  const label = key => t(...(types[key]||types.other));
  const color = key => (types[key]||types.other)[2];
  const icon = (key) => {
    const paths = {
      link:'M10 13a4 4 0 0 0 6 0l4-4a4.3 4.3 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-4 4a4.3 4.3 0 0 0 6 6l2-2',
      arrow:'M5 12h14m-6-6 6 6-6 6', back:'M19 12H5m6 6-6-6 6-6',
      search:'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0m-2 5 6 6',
      external:'M14 4h6v6M20 4l-10 10M10 5H4v15h15v-6',
      list:'M4 5h16M4 12h16M4 19h16',close:'M6 6l12 12M6 18 18 6',
      docs:'M6 3h9l4 4v14H6z M14 3v6h5M9 13h7M9 17h5',
      info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.6'
    };
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  };
  function category(c) {
    if (Object.hasOwn(types,c.kind)) return c.kind;
    if (/open-meteo/i.test(c.provider)) return "weather";
    if (/macro|^cn_|cpi|ppi|pmi|gdp/i.test(c.endpoint)) return "MACRO_SIGNAL";
    if (c.records.some(r=>r.close!=null || r.收盘!=null)) return "MARKET_QUOTE";
    return "other";
  }
  function origin(c) {
    if (c.origin==="live") return t("在线检索","Online");
    if (c.origin==="cache") return t("本地缓存","Cache");
    if (c.origin==="seed") return t("演示快照","Snapshot");
    if (c.origin==="mixed") return t("在线与本地","Online & local");
    if (c.simulated) return t("模拟数据","Simulated");
    if (c.provider==="自定义接口") return t("补充接口","Supplement");
    return t("接口记录","Provider data");
  }
  function cardTitle(c) {
    if (c.type==="POLICY_RISK_NEWS") {
      const title = c.records.at(-1)?.title || c.fact;
      const suffix = " - "+c.instrument;
      return title.endsWith(suffix) ? title.slice(0,-suffix.length) : title;
    }
    if (c.type==="SEC_FILING") return c.instrument+"  "+c.metrics.form+"  "+(c.fact.split(" · ").at(3)||"");
    const names = {
      NFP:["美国非农就业增量","US nonfarm payrolls"], CPI:["美国 CPI 同比","US CPI YoY"],
      UNRATE:["美国失业率","US unemployment rate"],ADP:["美国私营部门就业增量","US private payrolls"],
      FOMC:["联邦基金目标区间","Fed funds target"],DGS10:["美国十年期国债收益率","US 10Y Treasury yield"],
      CF0:["棉花","Cotton"],C0:["玉米","Corn"],M0:["豆粕","Soymeal"],CU0:["沪铜","SHFE copper"],AL0:["沪铝","SHFE aluminium"],
      "CL=F":["WTI 原油期货","WTI crude futures"],"^IXIC":["纳斯达克综合指数","Nasdaq Composite"],"^NDX":["纳斯达克 100","Nasdaq 100"],
      "^GSPC":["标普 500","S&P 500"],"0700.HK":["腾讯控股","Tencent"],XAUUSD:["伦敦现货黄金","Spot gold"]
    };
    return Object.hasOwn(names,c.endpoint) ? t(...names[c.endpoint])+"  "+c.instrument : c.instrument;
  }
  function describeGap(gap) {
    if(gap.code!=="news_topics" || !gap.detail?.endsWith(" 缺少独立的同期报道。")) return gap;
    const topics=gap.detail.replace(/ 缺少独立的同期报道。$/,"").split(" / ");
    const names=new Map([
      ["AI chips semiconductor data center demand",t("AI 芯片与数据中心需求","AI chips and data center demand")],
      ["NVIDIA Congress hearing",t("英伟达相关的美国国会听证会","US congressional hearings on NVIDIA")]
    ]);
    const list=topics.map(topic=>names.get(topic)||topic).join(" / ");
    return {...gap,label:t("新闻覆盖不全","News coverage"),
      detail:t(`本次检索未单独匹配到关于${list}的同期报道。`,`No separate articles were found for ${list} during this period.`)};
  }
  function model(analysis,visibleIds) {
    const nodes = analysis.template?.nodes||[];
    const sections = analysis.report_sections||[];
    const order = visibleIds ?? (analysis.execution_order?.length ? analysis.execution_order : sections.map(s=>s.node_id));
    const rows = unique(order.map(String)).filter(id=>!nodes.some(n=>String(n.id)===id && n.type==="root")).map((id,i)=>{
      const node = nodes.find(n=>String(n.id)===id);
      const section = sections.find(s=>String(s.node_id)===id);
      const step = analysis.evidence_steps?.find(s=>String(s.state_id)===id);
      return {id,i,name:section?.label || analysis.materials?.[id]?.label || node?.label || id,role:node?.evidence_role,
        section,step,feeds:step?.feeds || node?.feeds || []};
    });
    const cards = evidenceInventory(analysis).map(item=>{
      const c={...item,type:category(item),metrics:item.metrics||{}};
      c.title=cardTitle(c);
      return c;
    });
    cards.forEach((c,i)=>{c.i=i;c.ref="E"+pad(c.catalogId?.slice(1) || i+1);});
    const ranking=evidenceRanking.connect(analysis,rows,cards);
    const gaps=(analysis.evidence_summary?.gaps||[]).filter(g=>
      !["no_match","unreachable","empty_route"].includes(g.code)
      && (g.code!=="unsupported_transition" || analysis.routing?.stop?.action==="evidence")).map(describeGap);
    gaps.push(...evidenceRanking.missing(rows));
    return {rows,cards,gaps,analysis,...ranking,
      bound:rows.filter(r=>r.cards.length).length,
      kinds:unique(cards.map(c=>c.type)),providers:unique(cards.map(c=>c.provider))};
  }
  function tag(key) {
    return `<span class="bv-tag bv-${color(key)}">${label(key)}</span>`;
  }
  function renderNavigation(modal,trace) {
    const {m,rows,hasCitations,hasMatches}=trace;
    const known=hasCitations || hasMatches;
    const title=hasCitations?t("各段正文引用","Cited by section"):hasMatches?t("各段文本匹配","Text matches"):t("段落候选材料","Section candidates");
    const covered=known?rows.filter(item=>hasCitations?item.cited.length:item.matched.length).length:m.bound;
    const heading=modal.querySelector(".bv-nav h2");
    heading.textContent=m.analysis.retrieving?t("候选材料","Candidates"):title;
    const nav=modal.querySelector(".bv-scopes");
    nav.innerHTML=`<button type="button" data-bv-row="all">${icon("docs")} <strong>${t("全部证据","All evidence")}</strong><b>${m.cards.length}</b></button>
      ${rows.map(item=>{
        const r=item.row;
        const count=!known?r.cards.length:item.tracked?item.cited.length:item.matched.length||"—";
        const tip=known?evidenceTrace.counts(trace,item):t("候选材料","Candidates");
        return `<button type="button" data-bv-row="${r.i}" title="${esc(tip)}"><span>${esc(r.id)}</span><strong>${esc(r.name)}</strong>${r.plan?.needs_direct?`<em class="er-missing">${t("缺直接证据","No direct data")}</em>`:""}<b>${count}</b></button>`;
      }).join("")}
      ${known?`<button type="button" data-bv-row="rest" ${trace.rest.length?"":"disabled"}><strong>${evidenceTrace.restLabel(trace)}</strong><b>${trace.rest.length}</b></button>`:""}`;
    const coverage=hasCitations?t("含引用的段落","Sections citing sources"):hasMatches?t("匹配到原文的段落","With text matches"):t("有材料的段落","Sections with data");
    modal.querySelector(".bv-nav footer").innerHTML=`<p>${coverage} <b>${covered} / ${rows.length}</b></p>
      <div><i style="width:${rows.length?100*covered/rows.length:0}%"></i></div>
      <p>${known?evidenceTrace.counts(trace)+" · ":""}${t(`去重总数 ${m.cards.length}`,`${m.cards.length} unique items`)}</p>
      <small>${t("跨段引用同一份材料，全篇只计一次。","Repeated citations count once across sections.")}</small>`;
    modal.querySelector("[data-er-summary]").innerHTML=evidenceRanking.metrics(m,trace);
  }
  function sectionButton(m,id,item,version=1) {
    const row=m.rows.find(r=>r.id===String(id));
    if(!row) return "";
    const sources=item?.sources||row.cards;
    const kinds=unique(sources.map(c=>c.type));
    const label=item?.tracked?t(`正文引用 ${item.cited.length} 份`,`${item.cited.length} cited`):
      item?.matched.length?t(`文本匹配 ${item.matched.length} 份`,`${item.matched.length} text matches`):t("查看候选材料","View candidates");
    return `<button type="button" class="bv-section-link" data-bind-open="${row.i}" data-version="${version}">
      ${icon("link")}<b>${label}</b>
      <span class="et-text-count">${t(`本段材料 ${sources.length} 份`,`${sources.length} section items`)}</span>
      ${kinds.slice(0,3).map(tag).join("")}${kinds.length>3?`<small>+${kinds.length-3}</small>`:""}${icon("arrow")}</button>`;
  }
  function matrix(m,id,trace) {
    if (!m.rows.length) return "";
    return `<div class="bv-map"><strong>${t("段落与证据类型","Section coverage")}</strong>
      <div class="bv-map-scroll"><table><thead><tr><th>${t("报告段落","Section")}</th>${m.kinds.map(k=>`<th>${label(k)}</th>`).join("")}</tr></thead>
      <tbody>${m.rows.map(r=>`<tr class="${r.id===id?"bv-now":""}"><th><button type="button" data-bind-open="${r.i}">${esc(r.id)}　${esc(r.name)}</button></th>${m.kinds.map(k=>{
        const n=trace.rows[r.i].sources.filter(c=>c.type===k).length;
        return `<td>${n?`<button type="button" class="bv-${color(k)}" data-bind-open="${r.i}" data-bind-type="${k}" aria-label="${esc(r.name)} ${label(k)} ${n}">${n}</button>`:"–"}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  }
  function publicUrl(raw) {
    if (!raw) return "";
    try {
      const url=new URL(raw);
      if(url.protocol!=="https:"||url.username||url.password||[...url.searchParams.keys()].some(k=>/key|token|secret|pass|credential|sign/i.test(k))) return "";
      return url.href;
    } catch { return ""; }
  }
  function safeLink(raw,text) {
    const href=publicUrl(raw);
    return href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${icon("external")}</a>`:"";
  }
  function usage(c,row) {
    if (c.simulated) return t("教学演示使用模拟记录，仅用于展示段落与资料的关系。","Simulated training data illustrates the binding process only.");
    if (c.provider==="自定义接口") return t("补充接口的记录会附到各执行段落，请逐段核实相关性。","Supplemental records are shared across executed sections. Check relevance for each.");
    switch(c.type) {
      case "MARKET_QUOTE":
        if (row?.role==="conclusion") return t("本段用首尾收盘价判断方向。仅凭收盘变化无法确认涨跌原因。","This section compares closing prices. A change alone cannot identify its cause.");
        return t("用于核对价格、波动区间和可用的成交量。单日变化需与前一交易日收盘比较。","Checks prices, the trading range and available volume. A daily change requires the prior close.");
      case "MACRO_SIGNAL":return t("提供经济背景。核对统计期和公布日，避免把后来修订的数据当作当时的已知值。","Provides economic context. Check reference periods, publication dates and revisions.");
      case "SEC_FILING":return t("核对公司披露的事项和财务期间。临时公告的项目代码不足以确认具体人员的任免。","Check the disclosed event and fiscal period. An item code alone does not establish a personnel change.");
      case "POLICY_RISK_NEWS":return t("提供同期事件线索。标题按 UTC 日期对照行情，不能单独证明消息先后或价格变动原因。","Headlines provide context. UTC-date alignment alone does not establish event order or causation.");
      case "ETF_HOLDINGS":return t("仅反映披露时点的持仓权重。前列持仓中未列出的股票仍可能被持有。","Weight as disclosed. Absence from a partial holdings list does not imply zero exposure.");
      case "FARM_BALANCE":return t("反映中国市场年度供需预测。供给看产量、进口和库存，需求看消费，不能推断当月实测值。","China marketing-year projections distinguish supply from use. They do not measure monthly actuals.");
      case "SUPPLY_DEMAND":return t("用于比较上期所注册仓单。只有基准日相隔整七天才计算周环比。","Compares SHFE warrants. Weekly changes require an exact seven-day baseline.");
      case "weather":return t("ERA5 网格再分析用于复盘历史天气，与单个气象站的观测可能不同。","ERA5 is gridded historical reanalysis and may differ from station observations.");
      default:return t("核对记录的日期、对象和单位，再判断是否适用于本段。","Check the date, subject and units before interpreting this item.");
    }
  }
  function scopeNote(row) {
    const notes={
      price:["对照区间高低点、收盘变化和成交量。","Check extrema, closing prices and volume."],
      review:["比较同一市场口径下的首尾收盘价。","Compare closing prices over the same window."],
      facts:["核对披露日期和报道时间，区分公告与新闻。","Check dates and distinguish filings from headlines."],
      risk:["用已知事件说明风险，保留不确定性。","Identify risks while preserving uncertainty."],
      conclusion:["综合已有资料，检查判断的依据。","Review the combined evidence for this conclusion."],
      background:["交代观察范围和同期市场背景。","Establish the time window and market context."],
      farm_supply:["核对市场年度产量、进口和期末库存。","Review production, imports and ending stocks."],
      farm_demand:["核对国内消费和已披露的用途分项。","Check domestic use and available breakdowns."],
      fund:["核实基金持有的标的、权重和披露时间。","Verify holdings, weights and disclosure dates."],
      macro:["区分统计月份与对外公布日期。","Distinguish reference months from release dates."],
      supply:["核对仓单数量和可比的基准日期。","Check warrants and comparable baseline dates."]
    };
    if(!row || !Object.hasOwn(notes,row.role)) return "";
    return `<p class="bv-purpose">${t(...notes[row.role])}</p>`;
  }
  function chart(c) {
    if(c.type!=="MARKET_QUOTE") return "";
    const points=c.records.map(r=>({d:recordPeriod(r),v:r.close??r.收盘}))
       .filter(r=>r.d && r.v!=null && r.v!=="" && Number.isFinite(Number(r.v))).sort((a,b)=>periodSortKey(a.d).localeCompare(periodSortKey(b.d)));
    if(points.length<2) return "";
    const vals=points.map(r=>Number(r.v)),min=Math.min(...vals),max=Math.max(...vals);
    const y=v=>max===min?49:89-80*(v-min)/(max-min);
    const path=vals.map((v,i)=>`${i?"L":"M"}${5+i*390/(vals.length-1)},${y(v)}`).join(" ");
    const text=t("收盘价","Close")+"  "+(c.metrics.unit||"")+"    "+points.length+t(" 个交易日"," sessions");
    return `<div class="bv-chart"><div><strong>${esc(text)}</strong><span>${t("仅按留存记录绘制","Retained records only")}</span></div>
      <svg viewBox="0 0 400 98" role="img" aria-label="${esc(text)}" preserveAspectRatio="none">
      <defs><linearGradient id="bvFill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#16a394" stop-opacity=".22"/><stop offset="1" stop-color="#16a394" stop-opacity=".02"/></linearGradient></defs>
      <path stroke="#d6e5e2" d="M5 9H395 M5 49H395 M5 89H395" stroke-dasharray="3 4"/>
      <path d="${path} V96 H5 Z" fill="url(#bvFill)"/>
      <path d="${path}" stroke="#00796d" stroke-width="2.3" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      <circle cx="5" cy="${y(vals[0])}" r="3.5" fill="#00796d"/><circle cx="395" cy="${y(vals.at(-1))}" r="3.5" fill="#00796d"/></svg>
      <div><span>${esc(points[0].d)}</span><span>${esc(points.at(-1).d)}</span></div></div>`;
  }
  function yieldWindow(c) {
    if(c.type!=="MACRO_SIGNAL" || c.endpoint!=="DGS10" || c.records.length<2) return {};
    const first=c.records[0],last=c.records.at(-1),base=c.metrics.comparison_date;
    if(!first.date || !last.date || first.date>=last.date || !Number.isFinite(first.value) || !Number.isFinite(last.value)) return {};
    const prior=c.contextRecords.find(r=>r.date===base && Number.isFinite(r.value));
    const bp=n=>(n>0?"+":"")+Number(n.toFixed(2))+" bp";
    const line=(label,start,delta)=>`<div><b>${label}</b><strong>${bp(delta)}</strong>
      <span>${esc(start.date)} · ${start.value.toFixed(2)}%　→　${esc(last.date)} · ${last.value.toFixed(2)}%</span></div>`;
    const compared=!!prior && base<first.date && c.metrics.published===last.date && Number.isFinite(c.metrics.period_delta_bps);
    const html=`<div class="et-window">${line(t("区间首日到末日","First to last observation"),first,(last.value-first.value)*100)}
      ${compared?line(t("期前基线到末日","Prior baseline to last observation"),prior,c.metrics.period_delta_bps):""}</div>`;
    return {html,compared};
  }
  function metrics(c,windowShown) {
    const v=c.metrics,fields=[];
    const add=(zh,en,value,unit="")=>{if(value!=null && value!=="")fields.push([t(zh,en),String(value)+(unit?" "+unit:"")]);};
    const pct=n=>n==null?null:`${Number(n)>0?"+":""}${Number(n).toFixed(2)}%`;
    if(c.type==="MARKET_QUOTE") {
      add("期初收盘","First close",v.open_close,v.unit);
      add("期末收盘","Last close",v.end_close,v.unit);
      add("区间涨跌幅","Return",pct(v.pct_change));
      add("近七日成交量环比","7-day volume change",pct(v.volume_wow_pct));
      add("区间最高","Period high",v.period_high,v.high_date);
      add("区间最低","Period low",v.period_low,v.low_date);
      add("前收盘日","Prior session",v.previous_close_date);
      add("当日涨跌","Daily change",pct(v.same_date_change_pct));
      add("相对 "+v.comparison_symbol,"Relative to "+v.comparison_symbol,v.relative_return_pp,t("个百分点","pp"));
    } else if(c.type==="SEC_FILING"){
      add("申报日","Filing date",c.queryDate);add("文件类型","Form",v.form);
      if (v.period_start) add("财务期间","Fiscal period",v.period_start+" — "+v.period_end);
      add("公告项目","Items",v.items);
      for (const [zh,en,val] of [["营收","Revenue",v.revenue_usd],["净利润","Net income",v.net_income_usd]]) {
        if(val!=null)add(zh,en,Number(val).toLocaleString("en-US"),"USD");
      }
    } else if(c.type==="POLICY_RISK_NEWS") {
      add("发布方","Publisher",c.instrument);
      add("上次收盘日","Prior session",v.previous_close_date);
      add("对照标的","Compared with",v.comparison_symbol);
      add("同日涨跌","Same-day change",pct(v.same_date_change_pct));
    } else if(c.type==="ETF_HOLDINGS") {
      add("基金","Fund",c.endpoint);add("持仓标的","Holding",v.ticker);
      add("披露权重","Weight",v.weight_pct==null?null:Number(v.weight_pct).toFixed(4)+"%");
      add("持仓日期","As of",c.queryDate);
    } else if(c.type==="MACRO_SIGNAL") {
      const jobs=t("千人","thousand jobs");
      const unit=v.delta_unit==="k"?jobs:"%";
      const movement=v.delta_unit==="pp"?t("个百分点","pp"):v.delta_unit==="k"?jobs:v.delta_unit;
      add("统计期","Period",v.period);add("公布日","Published",v.published);
      add("所见版本","Vintage",v.vintage);
      add("本期数值","Latest",v.lower==null?v.latest_value:v.lower+"% – "+v.latest_value,unit);
      add(v.lower==null?"上一期":"上期上限",v.lower==null?"Previous":"Previous upper bound",v.prev_value,unit);
      add(v.lower==null?"较上期变化":"上限变化",v.lower==null?"Change vs previous":"Upper bound change",v.delta_bps_or_pct,movement);
      if(!windowShown) {
        add("比较基准日","Comparison date",v.comparison_date);
        add("相对基准日变化","Change vs baseline",v.period_delta_bps,"bp");
      }
    } else if(c.type==="FARM_BALANCE") {
      add("市场年度预测","Marketing year forecast",v.season);
      add("产量","Production",v.production,v.unit);
      add("进口","Imports",v.imports,v.unit);
      add("期末库存","Ending stocks",v.ending_stocks,v.unit);
      add("国内消费","Domestic use",v.domestic_use,v.unit);
      add("其中饲料用量","Of which feed",v.feed,v.unit);
    } else if(c.type==="SUPPLY_DEMAND") {
      const unit=["AU0","AG0"].includes(c.endpoint)?"kg":"t";
      add("注册仓单","Warrants",v.latest_inventory,unit);
      add("较上周增减","Weekly change",v.inventory_change,unit);
      add("周环比","Week on week",pct(v.inventory_wow_pct));
      add("其他比较日期","Alternative date",v.alternate_base_date);
      add("该日仓单","Warrants on that date",v.alternate_base_inventory,unit);
      add("与该日差值","Difference vs that date",v.alternate_change,unit);
    }
    return fields.length?`<dl class="bv-numbers">${fields.map(([k,val])=>`<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join("")}</dl>`:"";
  }
  function recordTable(c,baseline) {
    const entries=baseline?c.contextRecords:c.records;
    if(!entries.length)return `<p class="bv-muted">${t("当前任务未保留这类明细。","No details retained for this view.")}</p>`;
    const rows=entries.map(r=>r.record && typeof r.record==="object"?{...r.record,weight:r.weight}:r);
    const columns=unique(rows.flatMap(r=>Object.keys(r))).filter(k=> !/secret|token|passw|authorization|api.?key|^(url|link|source_url)$/i.test(k));
    const priority=["date","trade_date","month","weight","close","high","low","volume","value","ticker","weight_pct","period"];
    const keys=[...priority.filter(k=>columns.includes(k)),...columns.filter(k=>!priority.includes(k))];
    const localized={date:t("日期","Date"),weight:t("权重","Weight"),currency:t("币种","Currency"),value:t("数值","Value"),
      period:t("统计期","Period"),ticker:t("标的","Ticker"),weight_pct:t("持仓权重 (%)","Weight (%)"),title:t("标题","Title"),publisher:t("发布方","Publisher"),
      season:t("市场年度","Marketing year"),unit:t("单位","Unit"),product:t("产品","Product"),production:t("产量","Production"),
      imports:t("进口","Imports"),ending_stocks:t("期末库存","Ending stocks"),domestic_use:t("国内消费","Domestic use"),feed:t("饲料用量","Feed"),
      revenue_usd:t("营收（美元）","Revenue (USD)"),net_income_usd:t("净利润（美元）","Net income (USD)"),
      form:t("申报类型","Form"),release_date:t("公布日","Released"),period_end:t("期末","Period end"),period_start:t("期初","Period start")};
    const txt=k=>Object.hasOwn(localized,k)?localized[k]:signalLabel(k);
    const render=r=>keys.map(k=>{
      const v=r[k];
      const text=typeof v==="number" && Number.isFinite(v)
        ? v.toLocaleString("en-US",{maximumFractionDigits:Math.abs(v)<0.001?9:4})
        : v==null?"—":typeof v==="object"?JSON.stringify(v):v;
      return `<td${typeof v==="number"?` title="${esc(v)}"`:""}>${esc(text)}</td>`;
    }).join("");
    const note=baseline?t("基线仅用于比较。权重按当前接口返回值展示。","For comparison only. Weights are supplied by this retrieval path."):
      t(`留存 ${rows.length} 条记录`,`${rows.length} retained record${rows.length===1?"":"s"}`)+(c.count>rows.length?t(`，原始统计共 ${c.count} 条`,` out of ${c.count}`):"");
    if(rows.length===1) return `<p class="bv-muted">${note}</p><dl class="bv-fields">${keys.map(k=>`<div><dt>${esc(txt(k))}</dt><dd>${esc(rows[0][k]??"—")}</dd></div>`).join("")}</dl>`;
    return `<p class="bv-muted">${note}${c.metrics.unit?`　${esc(c.metrics.unit)}`:""}</p><div class="bv-scroll" tabindex="0"><table><thead><tr>${keys.map(k=>`<th>${esc(txt(k))}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r=>`<tr>${render(r)}</tr>`).join("")}</tbody></table></div>`;
  }
  function relatedSections(trace,card,row) {
    const cited=trace.citedBy.get(card)||[], matched=trace.matchedBy.get(card)||[];
    const others=card.usedBy.filter(r=>!cited.includes(r)&&!matched.includes(r));
    const links=(title,items)=>!items.length?"":`<div class="bv-related"><strong>${title}</strong>
      <div>${items.map(r=>`<button type="button" data-bv-related="${r.i}" aria-pressed="${r===row}">${esc(r.id)}　${esc(r.name)}</button>`).join("")}</div></div>`;
    return links(t("引用段落","Cited in"),cited)+links(t("文本匹配","Text matches"),matched)+
      links(t("候选段落","Candidates for"),others);
  }
  function usageCount(trace,c,row) {
    const count=trace.citedBy.get(c)?.length || 0;
    if(count) {
      if(row && !trace.citedBy.get(c).includes(row)) return t(`其他 ${count} 段引用`,`Cited in ${count} other sections`);
      return t(`全篇 ${count} 段引用`,`Cited in ${count} sections`);
    }
    const matches=trace.matchedBy.get(c)?.length || 0;
    if(matches) return t(`全篇 ${matches} 段匹配`,`Matched in ${matches} sections`);
    if(trace.hasCitations) return t("无引用标注","No citation");
    return t("候选材料","Candidate");
  }
  function renderList(results,row,trace,scope) {
    const group=trace.rows[row?.i] || trace;
    const split=results.findIndex(c=>!group.mentioned.has(c));
    const remaining=row && group.tracked?t("本段未引用","Not cited here"):evidenceTrace.restLabel(trace,group);
    return results.map((c,i)=>{
      const divider=scope==="all" && i===split && split>0?
        `<div class="et-separator">${remaining}${results.length===group.sources.length?" · "+(results.length-split):""}</div>`:"";
      return divider+`<button type="button" data-bv-card="${c.i}">
        <span class="bv-line">${tag(c.type)}<span class="bv-id">${c.ref}</span>${evidenceTrace.badge(trace,row,c)}${evidenceRanking.label(c,row)}<time>${esc(c.queryDate)}</time></span>
        <strong>${esc(c.title)}</strong>
        <span class="bv-line"><span>${esc(c.type==="POLICY_RISK_NEWS"?c.instrument:c.provider)}</span><small>${usageCount(trace,c,row)}</small></span>
        </button>`;
    }).join("");
  }
  function detail(c,row,tab,trace,quoteIndex) {
    if(!c)return `<div class="bv-empty">${icon("docs")}${t("选择一条证据查看详情","Select an item to inspect")}</div>`;
    const tabs=[t("摘要","Summary"),t(`记录 ${c.records.length}`,`Records ${c.records.length}`),t(`基线 ${c.contextRecords.length}`,`Baseline ${c.contextRecords.length}`)];
    const text=c.fact || bindingSignals(c);
    const rates=yieldWindow(c);
    const urls=[safeLink(c.sourceUrl,t("查看原文","Source")),safeLink(c.metrics.alternate_source_url,t("比较日来源","Baseline source")),
        safeLink(c.metrics.period_source_url,t("发布日历","Calendar")),safeLink(c.priceSource,t("行情来源","Price source"))].join("");
    const current=row||trace.citedBy.get(c)?.[0]||trace.matchedBy.get(c)?.[0]||c.usedBy[0];
    return `<div class="bv-detail-top"><span class="bv-id">${c.ref}</span>${tag(c.type)}<span>${origin(c)}</span></div>
      <h2>${esc(c.title)}</h2>
      <div class="bv-provenance"><span>${esc(c.provider)}　${esc(c.queryDate)}</span>${urls}</div>
      ${evidenceRanking.detail(c,row)}
      ${relatedSections(trace,c,row)}
      ${evidenceTrace.excerpts(trace,row,c,quoteIndex)}
      <div class="bv-tabs">${tabs.map((name,i)=>`<button type="button" data-bv-tab="${i}" aria-pressed="${tab===i}" ${i===1&&!c.records.length||i===2&&!c.contextRecords.length?"disabled":""}>${name}</button>`).join("")}</div>
      ${tab===0?`${rates.html || ""}<p class="bv-fact">${esc(text)}</p>${metrics(c,rates.compared)}${chart(c)}
        <div class="bv-why"><b>${icon("info")}${t("这条证据能说明什么","How to interpret this evidence")}</b><p>${esc(usage(c,current))}</p></div>`:recordTable(c,tab===2)}
      <p class="bv-muted">${t("绑定表示该段可使用这条资料，不能据此认定每句话均有来源支持。","Linked items were available to this section. Individual sentences may require further verification.")}</p>`;
  }

  function audit(m,trace) {
    const runtime=m.analysis.runtime?.evidence || m.analysis.runtime?.ifind || {};
    const providers=runtime.providers||{};
    // Holding requests share one connector log. The cards retain the individual publisher.
    const shared="State Street / Stock Analysis";
    const loggedAs=c=>c.type==="ETF_HOLDINGS" && providers[shared] &&
      ["State Street","Stock Analysis"].includes(c.provider) ? shared : c.provider;
    const names=unique([...m.cards.map(loggedAs),...Object.keys(providers)]);
    return `<section class="bv-audit">
      <h2>${t("证据缺口","Evidence gaps")}　${m.gaps.length}</h2>
      ${m.gaps.map(g=>`<div class="bv-warning">${g.sectionIndex!=null?`<button type="button" data-bind-open="${g.sectionIndex}">${esc(g.label)} ↗</button>`:`<b>${esc(g.label)}</b>`}<p>${esc(g.detail)}</p></div>`).join("")||`<p>${t("本次检索没有返回缺口提示。仍需按原始资料核对重要结论。","No gaps reported. Check important conclusions against the originals.")}</p>`}
      ${!IS_GITHUB_PAGES && m.gaps.length?`<button type="button" data-bv-supply>${t("选择或补充证据源","Configure sources")} ${icon("arrow")}</button>`:""}
      ${evidenceTrace.journal(trace)}
      <h2>${t("来源与取数记录","Sources & retrieval log")}</h2>
      <div class="bv-scroll"><table><thead><tr><th>${t("来源","Source")}</th><th>${t("材料份数","Items")}</th><th>${t("请求数","Requests")}</th><th>${t("异常数","Errors")}</th></tr></thead>
      <tbody>${names.map(name=>{
        const p=providers[name]||{};
          return `<tr><td>${esc(name)}</td><td>${m.cards.filter(c=>loggedAs(c)===name).length}</td><td>${esc(p.calls??"—")}</td><td>${esc(p.errors?.length??"—")}</td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="bv-muted">${t("请求数按接口日志统计，可能命中缓存。未返回日志时显示横线。","Request counts may include cache hits. A dash means no log was returned.")}</p>
      ${matrix(m,null,trace)}
    </section>`;
  }
  // Render in the Evidence tab. Keep the current filter and selection when a
  // streaming snapshot is replaced by the completed analysis.
  function mount(host,m,previous={}) {
    let trace=evidenceTrace.build(m,previous.version);
    let scope=previous.scope || "all", quoteIndex=previous.quoteIndex ?? -1;
    let row=m.rows.find(r=>r.id===previous.row) || null;
    // If a user was looking at the preview, show the first citation once the report arrives.
    const justPublished=trace.published && previous.published===false;
    let chosen=justPublished?null:(m.cards.find(c=>previous.chosenId && c.catalogId===previous.chosenId) || m.cards.find(c=>c.key===previous.chosen) || null);
    let tab=previous.tab||0,showAudit=previous.audit??!m.cards.length,results=[];
    const modal=document.createElement("div");
    modal.className="bv-dialog embedded-browser";
    host.replaceChildren(modal);
    const range=m.analysis.constraints?.time_range?.replace(" to "," — ")||m.analysis.date||"";
    const receipt=modelEvidenceLabel(m.analysis.generation_summary?.model_input);
    if(m.ranked) modal.classList.add("er-ranked");
    modal.innerHTML=`<header class="bv-header">
      <h3 id="bvTitle">${m.analysis.retrieving?t("检索中的候选资料","Retrieval in progress"):t("证据绑定","Evidence links")}</h3>
      ${trace.versions.length>1?`<select class="et-version" aria-label="${t("报告版本","Report version")}">${trace.versions.map(v=>`<option value="${Number(v.version)}">V${Number(v.version)}</option>`).join("")}</select>`:""}<span class="bv-range">${esc(range)}　·　${t(`${m.providers.length} 个来源`,`${m.providers.length} sources`)}</span>
      <button type="button" data-bv-audit class="${m.gaps.length?"bv-has-gaps":""}">${icon("list")} <span data-audit-label>${t("检索记录","Retrieval log")}</span>${m.gaps.length?`<b>${m.gaps.length} ${t("项缺口","gaps")}</b>`:""}</button>
      <button type="button" data-er-lang data-language-toggle>${t("English","中文")}</button>
      <button type="button" data-er-wide aria-pressed="${els.currentTurn.classList.contains("er-expanded")}"><span>${t("展开","Expand")} ⛶</span><span>${t("收起","Close")} ×</span></button>
    </header>
      <div data-er-summary></div>
      ${receipt?'<div class="bv-receipt">'+esc(receipt)+'</div>':""}
      <div class="et-flow"></div>
      <div class="bv-body">
        <nav class="bv-nav" aria-label="${t("报告段落","Report sections")}">
          <h2></h2><div class="bv-scopes"></div><footer></footer>
        </nav>
        <section class="bv-master">
          <header><div class="bv-context"></div><div class="et-filters"></div>
            <label>${icon("search")}<input type="search" placeholder="${t("搜索标的、标题或来源","Search symbol, title or source")}" aria-label="${t("搜索证据","Search evidence")}"></label>
            <div class="bv-filters"><select aria-label="${t("证据类型","Evidence type")}"></select><select aria-label="${t("资料来源","Provider")}"></select></div>
          </header>
          <div class="bv-list"></div><details class="bv-snippet" hidden></details>
        </section>
        <section class="bv-reader"><button type="button" data-bv-list>${icon("back")} ${t("返回列表","Back to list")}</button><div class="bv-content"></div></section>
        <section class="bv-log" hidden></section>
      </div>`;
    renderNavigation(modal,trace);
    const $=s=>modal.querySelector(s);
    const search=$("input"),[kind,provider]=modal.querySelectorAll(".bv-filters select");
    const list=$(".bv-list"),reader=$(".bv-reader"),log=$(".bv-log");
    const group=()=>trace.rows[row?.i] || trace;
    function populate(type="") {
      const scoped=group().sources;
      const fill=(el,title,values,caption)=>{ el.replaceChildren(new Option(title,""), ...values.map(v=>new Option(caption(v),v))); };
      fill(kind,t("全部类型","All types"),unique(scoped.map(c=>c.type)),label);
      fill(provider,t("全部来源","All sources"),unique(scoped.map(c=>c.provider)),s=>s);
      if(type && [...kind.options].some(o=>o.value===type)) kind.value=type;
      search.value="";
    }
    function paintDetail() {
      list.querySelectorAll("[data-bv-card]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.bvCard)===chosen?.i)));
      $(".bv-content").innerHTML=detail(chosen,row,tab,trace,quoteIndex);
      reader.scrollTop=0;
    }
    function paint() {
      modal.classList.toggle("bv-auditing",showAudit);
      log.hidden=!showAudit;
      $("[data-bv-audit]").setAttribute("aria-pressed",String(showAudit));
      if(scope!=="all" && !group()[scope]) scope="all";
      const navKey=row?String(row.i):scope==="rest"?"rest":"all";
      modal.querySelectorAll("[data-bv-row]").forEach(b=>b.setAttribute("aria-pressed",String(!showAudit&&b.dataset.bvRow===navKey)));
      $("[data-audit-label]").textContent=showAudit?t("返回证据","Back to evidence"):t("检索记录","Retrieval log");
      $(".et-flow").hidden=showAudit;
      $(".et-flow").innerHTML=evidenceTrace.flow(trace,row,scope);
      if(showAudit) {log.innerHTML=audit(m,trace);log.scrollTop=0;return;}
      const query=search.value.trim().toLowerCase();
      const scoped=scope==="all"?group().sources:group()[scope];
      $(".et-filters").innerHTML=evidenceTrace.filters(trace,row,scope);
      results=scoped.filter(c=>(!kind.value||kind.value===c.type)&&(!provider.value||provider.value===c.provider)
        && (!query||[c.ref,c.title,c.endpoint,c.fact,c.provider,c.queryDate,label(c.type)].join(" ").toLowerCase().includes(query)));
      if(!results.includes(chosen)) chosen=results[0]||null;
      const missing=(row?.plan?[]:(row?.feeds||[])).filter(k=>types[k]&&!group().sources.some(c=>c.type===k));
      const route=row?.step?.reason;
      $(".bv-context").innerHTML=`<h2>${esc(row?.name||(scope==="rest"?evidenceTrace.restLabel(trace):t("全部证据","All evidence")))}<span aria-live="polite">${results.length} / ${scoped.length}</span></h2>
        ${row?.plan?evidenceRanking.context(row):scopeNote(row)}
        ${missing.length?`<button type="button" data-bv-audit>${t("未绑定 ","Missing ")}${esc(missing.map(label).join(" / "))}</button>`:""}
        ${route?`<small>${t("转移依据","Transition")}　${esc(route)}</small>`:""}`;
      const snippet=$(".bv-snippet");
      const reportText=trace.rows[row?.i]?.section?.content;
      snippet.hidden=!reportText||m.analysis.report_status==="blocked";
      snippet.innerHTML=snippet.hidden?"":`<summary>${t("段落原文","Section text")}</summary><p>${esc(reportText)}</p>`;
      list.innerHTML=renderList(results,row,trace,scope) || `<div class="bv-empty">${icon("search")}${scoped.length?t("没有符合条件的证据","No matches"):t("本段暂未绑定证据","No evidence linked")}
          <button type="button" ${scoped.length?"data-bv-reset":"data-bv-audit"}>${scoped.length?t("清除筛选","Clear filters"):t("查看检索记录","View retrieval log")}</button></div>`;
      list.scrollTop=0;
      paintDetail();
      const active=list.querySelector('[aria-pressed="true"]');
      if(active) {
        const delta=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(delta+active.offsetHeight>list.clientHeight) list.scrollTop=Math.max(0,delta-12);
      }
    }
    function filter() {quoteIndex=-1;tab=0;modal.classList.remove("bv-reading");paint();}
    search.addEventListener("input",filter);
    kind.addEventListener("change",filter);
    provider.addEventListener("change",filter);
    const chooseVersion=value=>{
      if(trace.version===Number(value)) return;
      trace=evidenceTrace.build(m,value);
      renderNavigation(modal,trace);
      if($(".et-version")) $(".et-version").value=String(trace.version);
    };
    if($(".et-version")) {
      $(".et-version").value=String(trace.version);
      $(".et-version").addEventListener("change",e=>{
        chooseVersion(e.target.value);
        switchRow(row);
      });
    }
    const switchRow=(r,c=null,k="",quote=-1,filterKey="all")=>{
      scope=filterKey;quoteIndex=quote;
      showAudit=false;row=r;chosen=c;tab=0;
      modal.classList.toggle("bv-reading",!!c);
      populate(k);paint();
      const current=$(".bv-scopes [aria-pressed=true]");
      if (current) {
        const menu=current.parentNode, box=menu.getBoundingClientRect(), item=current.getBoundingClientRect();
        if(item.left<box.left || item.right>box.right) menu.scrollLeft+=item.left-box.left;
        if(item.top<box.top || item.bottom>box.bottom) menu.scrollTop+=item.top-box.top;
      }

    };
    modal.addEventListener("click",e=>{
      const btn=e.target.closest("button");
      if(!btn)return;
      const d=btn.dataset;
      if("etFilter" in d) {
        scope=d.etFilter;
        populate();chosen=null;filter();
      }
      else if("erCard" in d) switchRow(null,m.cards[Number(d.erCard)]);
      else if("etPeer" in d) {
        const card=m.cards.find(c=>c.ref===d.etPeer);
        if(!card) return;
        if(!row) {switchRow(m.rows[Number(d.row)],card,"",Number(d.quote));return;}
        if(!results.includes(card)) {
          scope="cited";populate();
        }
        chosen=card;quoteIndex=Number(d.quote);tab=0;
        modal.classList.add("bv-reading");paint();
      }
      else if("bvSupply" in d){resultViews.collapse();servicePages.navigate("evidence");}
      else if("bvAudit" in d){showAudit=!showAudit;modal.classList.remove("bv-reading");paint();}
      else if(d.bvRow==="rest")switchRow(null,null,"",-1,"rest");
      else if("bvRow" in d)switchRow(m.rows[Number(d.bvRow)]||null);
      else if("bvRelated" in d)switchRow(m.rows[Number(d.bvRelated)],chosen);
      else if("bindOpen" in d)switchRow(m.rows[Number(d.bindOpen)],null,d.bindType);
      else if("bvReset" in d)switchRow(row);
      else if("bvCard" in d){
        quoteIndex=-1;chosen=m.cards[Number(d.bvCard)];tab=0;modal.classList.add("bv-reading");paintDetail();
        if($("[data-bv-list]").offsetWidth)$("[data-bv-list]").focus();
      }
      else if("bvList" in d){modal.classList.remove("bv-reading");list.querySelector("[aria-pressed=true]")?.focus();}
      else if("bvTab" in d){tab=Number(d.bvTab);paintDetail();$(`[data-bv-tab="${tab}"]`)?.focus({preventScroll:true});}
    });
    populate(previous.kind);
    search.value=previous.search||"";
    if(previous.provider && [...provider.options].some(o=>o.value===previous.provider)) provider.value=previous.provider;
    modal.classList.toggle("bv-reading",!!previous.reading && !!chosen && !showAudit);
    paint();
    if(!justPublished) {
      list.scrollTop=previous.listTop||0;
      reader.scrollTop=previous.readerTop||0;
    }
    $(".bv-scopes").scrollLeft=previous.scopesLeft||0;
    $(".bv-scopes").scrollTop=previous.scopesTop||0;
    $(".bv-snippet").open=!!previous.snippetOpen;
    log.scrollTop=previous.logTop||0;
    if(previous.focus) {
      const control={search,kind,provider}[previous.focus];
      control?.focus({preventScroll:true});
      if(control===search) search.setSelectionRange(previous.cursor,previous.cursor);
    }
    return {
      scope(trigger) {
        chooseVersion(trigger.dataset.version || trace.version);
        const section=m.rows[Number(trigger.dataset.bindOpen)]||null;
        const card=trigger.dataset.bindRef && trace.rows[section?.i]?.sources.find(c=>c.ref===trigger.dataset.bindRef);
        switchRow(section,card||null,trigger.dataset.bindType,Number(trigger.dataset.quote??-1));
      },
      snapshot() {
        const focus=Object.keys({search,kind,provider}).find(key=>({search,kind,provider})[key]===document.activeElement);
        return {published:trace.published,row:row?.id,chosen:chosen?.key,chosenId:chosen?.catalogId,tab,audit:m.cards.length ? showAudit : undefined,version:trace.version,scope,quoteIndex,focus,cursor:search.selectionStart,
          kind:kind.value,provider:provider.value,search:search.value,reading:modal.classList.contains("bv-reading"),
          listTop:list.scrollTop,readerTop:reader.scrollTop,logTop:log.scrollTop,snippetOpen:$(".bv-snippet").open,
          scopesLeft:$(".bv-scopes").scrollLeft,scopesTop:$(".bv-scopes").scrollTop};
      }
    };
  }

  function earlier(m) {
    const rows=m.cards.filter(c=>c.type==="POLICY_RISK_NEWS").flatMap(c=>c.contextRecords);
    if(!rows.length) return "";
    return `<details class="earlier-news"><summary>${t("期前新闻","Earlier news")} · ${rows.length}</summary>
      ${rows.map(r=>`<article><time>${esc(r.date)}</time><div>${esc(r.title)}　${safeLink(r.url,r.publisher)}</div></article>`).join("")}</details>`;
  }
  return {model,sectionButton,mount,earlier,typeLabel:label,publicUrl};
})();
