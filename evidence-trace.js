/* A paragraph can access many cards. Only explicit links can claim a role in a sentence or guard. */
const evidenceTrace = (() => {
  const t=(zh,en)=>ui(zh,en);
  const esc=s=>escapeHtml(s);
  const unique=items=>[...new Set(items)];
  const modes={
    calculation:["\u8ba1\u7b97\u4f9d\u636e","Calculation"],
    record:["\u8bb0\u5f55\u6458\u53d6","Source record"],
    verbatim:["\u539f\u6587\u5339\u914d","Exact text"],
    model:["\u6a21\u578b\u6807\u6ce8","Model citation"]
  };
  // Older reports did not store quote IDs. A literal or a pair of distinctive
  // values can help a reader find a record, but cannot recover the original citation.
  function textMatches(cards, content) {
    if(!content.trim()) return [];
    const hits=new Map();
    function add(card,quote) {
      if(!quote) return;
      if(!hits.has(quote)) hits.set(quote,new Set());
      hits.get(quote).add(card);
    }
    const sentences=content.split(/[。！？\n；]|[.!?](?=\s|$)/u).map(s=>s.trim()).filter(Boolean);
    const num=n=>Number.isFinite(n)?n.toFixed(2):"";
    for(const c of cards) {
      const literal=[c.fact,c.type==="POLICY_RISK_NEWS"?c.title:""].find(s=>s?.length>=16 && content.includes(s));
      if(literal) {add(c,literal);continue;}
      const k=c.metrics||{};
      let pairs=[],subject;
      if(c.type==="MARKET_QUOTE") {
        pairs=[[k.open_close,k.end_close],[k.period_high,k.period_low]];
        subject=({__proto__:null,NVDA:/\u82f1\u4f1f\u8fbe|NVIDIA|\bNVDA\b/i,"^IXIC":/\u7eb3\u6307|\u7eb3\u65af\u8fbe\u514b|Nasdaq/i,"CL=F":/WTI|\u539f\u6cb9/i})[c.endpoint];
      } else if(c.type==="MACRO_SIGNAL" && c.endpoint==="DGS10") {
        pairs=[[c.records[0]?.value,c.records.at(-1)?.value]];
        subject=/\u5341\u5e74\u671f|10\s*\u5e74\u671f|10[ -]?(?:year|yr|y)\b/i;
      } else if(c.type==="SEC_FILING" && k.revenue_usd && k.net_income_usd) {
        pairs=[[k.revenue_usd/1e8,k.net_income_usd/1e8]];
        subject=/(?:\u8425\u6536|\u6536\u5165).*\u51c0\u5229/;
      } else continue;
      for(const [a,b] of pairs) {
        if(!num(a)||!num(b)||num(a)===num(b)) continue;
        const quote=sentences.find(s=>{
          if(subject?!subject.test(s):!c.endpoint || !s.toLowerCase().includes(c.endpoint.toLowerCase())) return false;
          const ns=s.replace(/,/g,"").match(/\d+\.\d+/g)||[];
          return ns.includes(num(a)) && ns.includes(num(b));
        });
        if(quote) {add(c,quote);break;}
      }
      if(c.type==="MARKET_QUOTE" && subject) {
        const prices=new Set(c.records.flatMap(r=>[r.high,r.low,r.open,r.close]).map(num).filter(Boolean));
        const priceSentence=sentences.find(s=>{
          if(!subject.test(s)) return false;
          const values=[...s.replace(/,/g,"").matchAll(/(\d+\.\d+)\s*(?:\u7f8e\u5143|\u5143|\u70b9|USD|pts\b)/ig)].map(m=>m[1]);
          return new Set(values.filter(n=>prices.has(n))).size>=2;
        });
        if(priceSentence) add(c,priceSentence);
      }
    }
    // More than one archive item can contain the same text. Suppress ambiguous matches.
    return [...hits].filter(([,items])=>items.size===1).map(([quote,items])=>({quote,card:[...items][0],start:content.indexOf(quote)}))
      .sort((a,b)=>a.start-b.start);
  }

  // Cards are canonical objects from the ID-indexed inventory. A section can
  // reuse a card freely; its membership in the global catalog never changes.
  function ordered(pool,cited,matches) {
    const first=new Set(cited);
    const matched=unique(matches.map(hit=>hit.card)).filter(c=>!first.has(c));
    const mentioned=new Set([...cited,...matched]);
    const rest=unique(pool).filter(c=>!mentioned.has(c));
    return {cited,matched,mentioned,rest,sources:[...mentioned,...rest]};
  }
  function build(m, version=1) {
    const published=state.reportReady && m.analysis.report_status!=="blocked";
    const versions=[{version:1,sections:m.analysis.report_sections || []},
      ...state.revisions.filter(v=>v.status==="complete" && v.sections?.length)];
    const current=versions.find(v=>v.version===Number(version)) || versions[0];
    const byId=new Map(m.cards.filter(c=>c.catalogId).map(c=>[c.catalogId,c]));
    const resolve=ids=>unique((Array.isArray(ids)?ids:[]).map(id=>byId.get(id)).filter(Boolean));
    const rows=m.rows.map(row=>{
      const section=published && current.sections.find(s=>String(s.node_id)===row.id);
      const content=section?.content || "";
      const quotes=[];
      for (const entry of Array.isArray(section?.citations)?section.citations:[]) {
        const quote=entry?.quote;
        if(typeof quote!=="string" || !quote || !Object.hasOwn(modes,entry.method)) continue;
        const start=content.indexOf(quote), cards=resolve(entry.evidence_ids);
        if(start<0 || start!==content.lastIndexOf(quote) || !cards.length) continue;
        quotes.push({quote, start, end:start+quote.length, cards, method:entry.method, i:quotes.length});
      }
      quotes.sort((a,b)=>a.start-b.start || a.end-b.end);
      const decision=row.step?.decision;
      const test=decision?.checks?.find(c=>c.edge_id===decision.edge_id && c.status==="true");
      const checked=resolve(test?.evidence_ids);
      const cited=unique(quotes.flatMap(q=>q.cards));
      const tracked=Array.isArray(section?.citations);
      const matches=section && !tracked?textMatches(m.cards,content):[];
      const pool=ordered([...row.cards,...checked],cited,matches);
      return {row,section,quotes,test,checked,tracked,matches,...pool,...evidenceRanking.breakdown(row,pool.sources)};
    });
    const bySection=new Map(rows.map(r=>[r.row.id,r]));
    const inOrder=current.sections.map(s=>bySection.get(String(s.node_id))).filter(Boolean);
    const cited=unique(inOrder.flatMap(r=>r.cited));
    const pool=ordered(m.cards,cited,inOrder.flatMap(r=>r.matches));
    const citedBy=new Map(),matchedBy=new Map();
    for(const item of inOrder) {
      for(const [index,cards] of [[citedBy,item.cited],[matchedBy,item.matched]]) {
        for(const c of cards) {
          if(!index.has(c)) index.set(c,[]);
          index.get(c).push(item.row);
        }
      }
    }
    const hasCitations=published && rows.some(item=>item.tracked);
    const tests=new Set(rows.flatMap(item=>item.checked));
    return {m,rows,versions,version:current.version,published,indexed:byId.size>0,...pool,citedBy,matchedBy,hasCitations,
      hasMatches:rows.some(item=>item.matched.length),
      related:pool.sources.filter(c=>c.peers?.length>1 && !c.duplicateOf),duplicates:pool.sources.filter(c=>c.duplicateOf),
      checked:pool.sources.filter(c=>tests.has(c))};
  }
  function counts(trace,group=trace) {
    if(!trace.published) return t("\u5019\u9009\u6750\u6599","Candidates");
    if(group===trace?trace.hasCitations:group.tracked) return t(`\u6b63\u6587\u5f15\u7528 ${group.cited.length}`,`Cited ${group.cited.length}`);
    if(group.matched.length) return t(`\u6587\u672c\u5339\u914d ${group.matched.length}`,`Text matches ${group.matched.length}`);
    return t("\u65e0\u5f15\u7528\u8bb0\u5f55","No citation log");
  }
  function restLabel(trace,group=trace) {
    return (group===trace?trace.hasCitations && !trace.hasMatches:group.tracked)?
      t("\u672a\u5f15\u7528","Uncited"):t("\u5176\u4f59\u6750\u6599","Other items");
  }
  function refButton(card,item,entry,version) {
    const title=t(...modes[entry.method])+" · "+card.ref+" · "+card.title;
    return `<button type="button" class="et-ref" data-method="${entry.method}" data-bind-open="${item.row.i}" data-bind-ref="${card.ref}" data-quote="${entry.i}" data-length="${entry.quote.length}" data-version="${version}" aria-label="${esc(title)}" title="${esc(title)}"></button>`;
  }
  function prose(item,text,version) {
    if(!item?.quotes.length || !text) return esc(text);
    const byEnd=new Map();
    for(const q of item.quotes) {
      const index=text.indexOf(q.quote);
      if(index<0 || index!==text.lastIndexOf(q.quote)) continue;
      const end=index+q.quote.length;
      if(!byEnd.has(end)) byEnd.set(end,[]);
      byEnd.get(end).push(q);
    }
    let result="",offset=0;
    for(const [end,entries] of [...byEnd].sort((a,b)=>a[0]-b[0])) {
      result+=esc(text.slice(offset,end));
      for(const q of entries) result+=q.cards.map(c=>refButton(c,item,q,version)).join("");
      offset=end;
    }
    return result+esc(text.slice(offset));
  }
  // Highlight the exact quote without inserting spans into the report or changing copied text.
  function mark(ref) {
    if (!window.CSS?.highlights || typeof Highlight==="undefined") return;
    CSS.highlights.delete("et-quote");
    if (!ref) return;
    let remaining=Number(ref.dataset.length);
    const range=document.createRange();
    range.setEndBefore(ref);
    for(let node=ref.previousSibling;node;node=node.previousSibling) {
      if(node.nodeType!==Node.TEXT_NODE) continue;
      if(node.length>=remaining) {
        range.setStart(node,node.length-remaining);
        CSS.highlights.set("et-quote",new Highlight(range));
        break;
      }
      remaining-=node.length;
    }
  }
  function observation(test) {
    const unit=test.unit || "";
    const signed=test.value+unit;
    const value=test.absolute?"|"+signed+"|":signed;
    const symbol=test.absolute?({"CL=F":"WTI","BZ=F":"Brent"})[test.subject] || test.subject:test.subject;
    return [symbol,value,test.op===">="?"≥":test.op,test.threshold+unit].join(" ");
  }
  function reportBanner(trace) {
    const {m,version,cited,checked,rows}=trace;
    if(!m.cards.length || !rows.length) return "";
    const first=rows.find(r=>r.cited.length) || rows.find(r=>r.matched.length) || rows.find(r=>r.test) || rows[0];
    const methods=unique(rows.flatMap(r=>r.quotes.map(q=>q.method)));
    const summary=methods.includes("model") ?
      t("\u70b9\u51fb\u53e5\u540e\u7f16\u53f7\u6838\u5bf9\u6a21\u578b\u6807\u6ce8\u7684\u51fa\u5904。\u6807\u6ce8\u4e0d\u4ee3\u8868\u7ed3\u8bba\u5df2\u6838\u5b9e。","Select an ID to inspect a model citation. Check the claim against the source.") :
      cited.length ? t("\u70b9\u51fb\u53e5\u540e\u7f16\u53f7\u67e5\u770b\u5bf9\u5e94\u7684\u539f\u59cb\u8d44\u6599。","Select an ID after a claim to inspect its sources.") :
      trace.hasMatches?t("\u672a\u7559\u5b58\u5f15\u7528\u8bb0\u5f55，\u53ef\u67e5\u770b\u4e0e\u6b63\u6587\u76f8\u7b26\u7684\u6587\u672c\u548c\u6570\u636e。","No original citations. Review text and value matches.") : t("\u672a\u627e\u5230\u9010\u53e5\u5f15\u7528，\u53ef\u6309\u6bb5\u843d\u67e5\u770b\u5019\u9009\u6750\u6599。","No sentence references. Browse candidates by section.");
    return `<div class="et-summary"><div><strong>${t("\u8bc1\u636e\u7ed1\u5b9a","Evidence links")}</strong>
      <span>${t("\u8bc1\u636e\u5e93","Library")} <b>${m.cards.length}</b></span><span>${t("\u5173\u8054\u6b63\u6587","In text")} <b>${trace.hasCitations?cited.length:"—"}</b></span>
      <span>${t("\u5206\u652f\u5224\u5b9a","Branch inputs")} <b>${trace.indexed?checked.length:"—"}</b></span></div>
      <small>${summary}</small><button type="button" data-bind-open="${first.row.i}" data-version="${version}">${t("\u67e5\u770b\u7ed1\u5b9a\u8fc7\u7a0b","Trace evidence")} →</button></div>`;
  }
  const button=(kind,title,text,attrs,tip="")=>`<button type="button" class="et-step et-${kind}" ${attrs} title="${esc(tip||text)}">
    <span>${title}</span><strong>${esc(text)}</strong></button>`;
  function flow(trace,row,scope) {
    const item=trace.rows[row?.i];
    const group=item || trace;
    const route=item || trace.rows.find(r=>r.test) || trace.rows.find(r=>r.row.step?.next_state_id);
    const {m,published,version}=trace;
    const next=route?.row.step?.next_state_id;
    const src=route?.row.id;
    const test=route?.test;
    const stop=route?.row.step?.selected_condition==="STOP";
    const actual=test ? observation(test) : "";
    const condition=actual ? actual+" → "+next :
      stop ? t("\u8f6c\u79fb\u4e2d\u6b62","Stopped") : next ? (route.row.step?.decision?.mode==="default"?t("\u9ed8\u8ba4\u5206\u652f","Default"):t("\u6309\u7ed3\u6784","By structure"))+" → "+next :
      route?.row.step?.selected_condition==="END" ? t("\u672c\u6bb5\u4e3a\u7ec8\u70b9","End of path") : t("\u67e5\u770b\u5b50 DFA","Inspect Sub-DFA");
    const bound=group.sources.length;
    const binding=published && (trace.hasCitations||trace.hasMatches) ? (row?row.id+" · ":"")+counts(trace,group) :
      t(`${bound} \u4efd\u5019\u9009\u6750\u6599`,`${bound} candidates`);
    const sourceCount=unique(group.sources.map(c=>c.provider)).length;
    const selected=scope==="all"?'aria-pressed="true"':'aria-pressed="false"';
    const target=item || trace.rows.find(r=>r.cited.length) || trace.rows.find(r=>r.matched.length) || trace.rows.find(r=>r.section);
    const output=!published ? state.reportReady?t("\u6b63\u6587\u672a\u751f\u6210","Unavailable"):t("\u7b49\u5f85\u6b63\u6587","Awaiting text") :
      !target?.section?t("\u672c\u7248\u672a\u4fdd\u7559\u6b64\u6bb5","Section removed"):
      group.cited.length?t(`${group.cited.length} \u6761\u51fa\u5904 · \u5b9a\u4f4d\u6b63\u6587`,`${group.cited.length} sources · Show text`):t("\u65e0\u9010\u53e5\u6807\u6ce8 · \u770b\u6b63\u6587","No citations · Show text");
    const name=row ? row.id+" · "+row.name : t("\u5168\u90e8\u6bb5\u843d","All sections");
    return `<div class="et-chain" aria-label="${t("\u8bc1\u636e\u7ed1\u5b9a\u8fc7\u7a0b","Evidence flow")}">
      ${button("source",t("01　\u68c0\u7d22\u6765\u6e90","01　Sources"),t(`${sourceCount} \u4e2a\u6765\u6e90 · \u68c0\u7d22\u8bb0\u5f55`,`${sourceCount} providers · Log`),"data-bv-audit")}
      ${button("bind",m.analysis.retrieving?t("02　\u5019\u9009\u8d44\u6599","02　Candidates"):t("02　\u6bb5\u843d\u7ed1\u5b9a","02　Section links"),binding,"data-et-filter=all "+selected,name)}
      ${button("branch",t("03　\u8f6c\u79fb\u5224\u5b9a","03　Transition"),condition,`data-et-node="${esc(src || "")}"`,test?test.label+" · "+condition:condition)}
      ${button("text",t("04　\u6b63\u6587\u6eaf\u6e90","04　Report"),output,target?.section?`data-et-text="${target.row.i}" data-version="${version}"`:"disabled")}
    </div>`;
  }
  function filters(trace,row,scope) {
    const group=trace.rows[row?.i] || trace;
    const filters=[["all",t("\u5168\u90e8","All"),group.sources.length]];
    if(trace.published) {
      if(row?group.tracked:trace.hasCitations) filters.push(["cited",t("\u5df2\u5f15\u7528","Cited"),group.cited.length]);
      if(group.matched.length) filters.push(["matched",t("\u6587\u672c\u5339\u914d","Matched"),group.matched.length]);
      if(row?group.tracked||group.matched.length:trace.hasCitations||trace.hasMatches) filters.push(["rest",restLabel(trace,group),group.rest.length]);
    }
    return [...filters,...evidenceRanking.filters(trace,row,group),
      ["checked",t("\u5224\u5b9a","Branch"),group.checked.length]].map(([key,title,count])=>
      `<button type="button" data-et-filter="${key}" aria-pressed="${scope===key}" ${!count && scope!==key?"disabled":""}>${title} <b>${key==="cited"&&!trace.hasCitations || key==="checked"&&!trace.indexed?"—":count}</b></button>`).join("");
  }
  function badge(trace,row,card) {
    const group=trace.rows[row?.i] || trace;
    const marks=[];
    if(group.cited.includes(card)) marks.push(t("\u5df2\u5f15\u7528","Cited"));
    else if(group.matched.includes(card)) marks.push(t("\u6587\u672c\u5339\u914d","Text match"));
    if(group.checked.includes(card)) marks.push(t("\u5224\u5b9a","Guard"));
    return marks.length?`<span class="et-mark">${marks.join(" · ")}</span>`:"";
  }
  function excerpts(trace,row,card,quoteIndex) {
    if(!card) return "";
    const entries=[];
    const items=row?[trace.rows[row.i]]:trace.rows;
    for(const item of items) {
      const r=item.row;
      for(const hit of item.matches.filter(h=>h.card===card)) entries.push(
        `<button type="button" data-et-text="${r.i}" data-version="${trace.version}"><b>${esc(r.id)} · ${t("\u6587\u672c\u5339\u914d，\u672a\u8bb0\u5f55\u539f\u59cb\u5f15\u7528","Text match, no original citation")} ↗</b><span data-i18n-skip>${esc(hit.quote)}</span></button>`);
      if(item.checked.includes(card)) entries.push(
        `<button type="button" data-et-node="${esc(r.id)}" class="et-rule"><b>${t("\u8f6c\u79fb\u5224\u5b9a","Branch")} · ${esc(r.id)} → ${esc(r.step.next_state_id)}</b>
        <span>${esc(observation(item.test))} ↗</span></button>`);
      for(const q of item.quotes.filter(v=>v.cards.includes(card))) {
        const selected=row && q.i===quoteIndex;
        const extra=r.cards.includes(card)?"":t(" · \u8de8\u6bb5\u5f15\u7528"," · Cross-section");
        const text=`<button type="button" data-et-text="${r.i}" data-quote="${q.i}" data-et-ref="${card.ref}" data-version="${trace.version}" class="${selected?"et-picked":""}">
          <b>${esc(r.id)} · ${t(...modes[q.method])}${extra} ↗</b><span data-i18n-skip>${esc(q.quote)}</span></button>`;
        const peers=q.cards.filter(source=>source!==card);
        const related=peers.length ? `<div class="et-peers"><span>${t("\u540c\u53e5\u51fa\u5904","Also cited")}</span>${peers.map(source=>
          `<button type="button" data-et-peer="${source.ref}" data-row="${r.i}" data-quote="${q.i}" title="${esc(source.title)}">${source.ref} · ${esc(source.endpoint)} ↗</button>`).join("")}</div>` : "";
        const link=related?`<div class="et-claim">${text}${related}</div>`:text;
        if(selected) entries.unshift(link); else entries.push(link);
      }
    }
    if(!entries.length && trace.m.analysis.retrieving) return "";
    if(!entries.length && trace.m.ranked) return `<div class="et-only">${trace.published?t("\u672a\u8bb0\u5f55\u8be5\u6750\u6599\u5bf9\u5e94\u7684\u539f\u53e5\u6216\u5206\u652f\u5224\u5b9a。","No sentence or branch reference recorded for this item."):t("\u6b63\u6587\u51fa\u5904\u5c06\u5728\u751f\u6210\u540e\u663e\u793a。","Citations will appear after drafting.")}</div>`;
    if(!entries.length) return `<div class="et-only">${trace.published?t("\u4ec5\u6709\u6bb5\u843d\u7ed1\u5b9a，\u672a\u8bb0\u5f55\u5bf9\u5e94\u539f\u53e5\u6216\u5206\u652f\u5224\u5b9a。","Available to the section. No sentence or branch link recorded."):t("\u5df2\u7ed1\u5b9a\u5230\u6bb5\u843d。","Available to the section.")}</div>`;
    return `<div class="et-excerpts">${entries.join("")}</div>`;
  }
  function journal(trace) {
    const stages=trace.rows.filter(item=>item.row.step);
    if(!stages.length) return "";
    return `<h2>${t("\u9010\u6bb5\u7ed1\u5b9a\u8bb0\u5f55","Section binding log")}</h2>
      <div class="bv-scroll"><table class="et-journal"><thead><tr>
      ${[t("\u5199\u4f5c\u72b6\u6001","State"),...(trace.m.ranked?[t("\u4f18\u5148\u6750\u6599","Priority"),t("\u6838\u5fc3 / \u8f85\u52a9 / \u80cc\u666f","Core / Support / Context")]:[t("\u6bb5\u843d\u53ef\u7528","Available")]),t("\u6b63\u6587\u5f15\u7528","Cited"),...(trace.hasMatches?[t("\u6587\u672c\u5339\u914d","Matches")]:[]),t("\u8f6c\u79fb\u4f9d\u636e","Transition"),t("\u4e0b\u4e00\u72b6\u6001","Next"),t("\u5904\u7406\u7528\u65f6","Elapsed")].map(s=>`<th>${s}</th>`).join("")}
      </tr></thead><tbody>${stages.map(({row,cited,matched,tracked,checked,test,core,support,background})=>{
        const s=row.step, stop=s.selected_condition==="STOP";
        const reason=test ? observation(test):
          stop ? t("\u8bc1\u636e\u6216\u6761\u4ef6\u4e0d\u8db3","Unresolved") : s.decision?.mode==="default"?t("\u9ed8\u8ba4\u5206\u652f","Default"):
          s.next_state_id ? t("\u7ed3\u6784\u8f6c\u79fb","Structural"):s.selected_condition==="END"?t("\u7ec8\u70b9","End"):t("\u5f85\u5224\u5b9a","Pending");
        return `<tr><td><button type="button" data-bind-open="${row.i}">${esc(row.id)} · ${esc(row.name)} ↗</button></td>
          <td>${row.cards.length}</td>${trace.m.ranked?`<td>${core?.length||0} / ${support?.length||0} / ${background?.length||0}</td>`:""}<td>${tracked?cited.length:"—"}</td>${trace.hasMatches?`<td>${tracked?"—":matched.length}</td>`:""}<td>${esc(reason)} ${checked.map(c=>c.ref).join(" ")}</td>
          <td><button type="button" data-et-node="${esc(row.id)}">${esc(s.next_state_id||s.selected_condition||"—")} ↗</button></td>
          <td>${Number.isFinite(s.latency_ms)?s.latency_ms+" ms":"—"}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  }
  return {build,counts,restLabel,prose,mark,reportBanner,flow,filters,badge,excerpts,journal};
})();
