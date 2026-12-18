// Keep archived examples separate from the browser executor.
const studioExamples = (() => {
  const nvda = "Please prepare a stock analysis report on NVIDIA (NVDA) covering November 1 to December 11, 2026. Compare NVIDIA’s market performance with the Nasdaq Composite and examine the potential impact of changes in US 10-year Treasury yields and WTI crude oil prices on technology stock valuations. Focus on stock price movements and trading volume, incorporating major corporate news, developments in the artificial intelligence industry, US policy changes, and macroeconomic conditions. Identify the key drivers of unusual price fluctuations and assess market risks for the coming quarter.";
  const examples = [
    ["nvda", "NVIDIA vs. Nasdaq", nvda, "Nov 1 – Dec 11, 2026"],
    ["etf", "Who holds NVIDIA?", hubExamples[0][3], "ETF holdings & weights", "M3 20h18M5 16V9h3v7m3 0V4h3v12m3 0v-5h3v5"],
    ["jobs", "US jobs & inflation", hubExamples[1][3], "Payrolls, ADP & CPI", "M4 4v16h16M7 14l4-5 4 3 5-7M16 5h4v4"],
    ["oil", "Oil & shipping", hubExamples[2][3], "Brent, WTI & Hormuz", "M12 3C10 7 5 11 5 15a7 7 0 0 0 14 0c0-4-5-8-7-12ZM8 15q0 3 3 3"],
    ["rates", "Fed & politics", hubExamples[3][3], "Decisions vs. headlines", "M3 9h18L12 3ZM5 12v5m5-5v5m4-5v5m5-5v5M3 20h18"],
    ["metals", "Metals weekly", hubExamples[4][3], "Copper & inventories", "M2 19l2-6h6l2 6ZM12 19l2-6h6l2 6ZM7 11l2-6h6l2 6Z"],
    ["yields", "Rising yields", hubExamples[5][3], "An extra risk branch", "M4 20V4m0 8h5q4 0 4-4V4m0 8q0 4 4 4h4M10 7l3-3 3 3m2 6 3 3-3 3"]
  ];
  const canonical = text => text.trim().replace(/[’‘]/g,"'").replace(/\s+/g," ");
  const match = text => examples.find(item => canonical(item[2]) === canonical(text));
  const chart = () => {
    const lines = [1,2].map(i => nvdaSeries.map(day=>100*(day[i]/nvdaSeries[0][i]-1)));
    const vals = lines.flat(), low = Math.min(...vals), top = Math.max(...vals);
    const y = pct => 6+72*(top-pct)/(top-low);
    const path = (series,color) => {
      const pts = series.map((v,i)=> (5+245*i/(series.length-1)).toFixed(1)+","+y(v).toFixed(1));
      return '<polyline fill="none" stroke="'+color+'" stroke-width="2.4" points="'+pts.join(" ")+'"/><circle cx="250" cy="'+y(series.at(-1))+'" r="3" fill="'+color+'"/>';
    };
    return '<span class="case-chart"><span class="case-legend"><b>NVDA '+lines[0].at(-1).toFixed(2)+'%</b><b>Nasdaq '+lines[1].at(-1).toFixed(2)+'%</b></span>'+
      '<svg viewBox="0 0 256 84" role="img" aria-label="Cumulative change in closing prices from November 2 through December 11"><path d="M5 10H250M5 42H250M5 74H250" stroke="#ffffff30" stroke-dasharray="4 4"/>'+path(lines[1],"#f6cc85")+path(lines[0],"#71e5c8")+'</svg><span><small>Nov 2</small><small>Dec 11</small></span></span>';
  };
  let threshold = 5;
  function update(example) {
    const nav = document.getElementById("sampleBack");
    nav.hidden = !example;
    const equity = example?.[0] === "nvda";
    if (equity && state.analysis?.replay?.threshold) threshold = state.analysis.replay.threshold;
    const compare = document.getElementById("compareEquity");
    compare.hidden = !equity;
    compare.textContent = threshold === 5 ? "Try 25% cutoff" : "Restore 5% cutoff";
    url(example?.[0]);
    const mode = document.getElementById("sampleMode");
    mode.textContent = example ? "Saved example" : "Interactive demo";
    document.getElementById("sampleNote").textContent = example?.[0] === "nvda"
      ? "Public rerun · 143 items · WTI −19.97% · " + threshold + "% cutoff. Original video used 409 items."
      : example ? "Historical snapshot. Open a tab to inspect evidence, transitions or text."
      : "Run the Macro DFA from evidence or inspect an archived report.";
  }
  function url(id) {
    const link = new URL(location.href);
    if (id) link.searchParams.set("example",id);
    else link.searchParams.delete("example");
    if(id==="nvda") link.searchParams.set("mode","replay");
    else link.searchParams.delete("mode");
    link.searchParams.delete("graph");
    if (id === "nvda" && threshold === 25) link.searchParams.set("cutoff","25");
    else link.searchParams.delete("cutoff");
    if (link.href !== location.href) history.replaceState(null,"",link);
  }
  async function open(id, cutoff = 5, inspect = false) {
    const selected=examples.find(x=>x[0]===id);
    if(!selected || state.busy) return;
    if (els.query.value.trim() && !confirm("Replace your draft with this example?")) return;
    resetWorkspace();
    threshold = cutoff;
    els.query.blur();
    update(selected);
    await generateReport(selected[2],true);
    if (inspect && state.analysis?.replay) {
      resultViews.show("path",true,true);
      els.stageRail.scrollIntoView({block:"start",behavior:"instant"});
    } else els.conversation.scrollTop=0;
  }
  function reset() {
    update(null);
    els.conversation.scrollTop=0;
  }
  function init() {
    document.documentElement.classList.add("public-demo");
    document.getElementById("landingCover").hidden=true;
    document.body.classList.remove("landing-active");
    document.querySelector(".workspace").classList.add("pages-demo-mode");
    els.pagesDemoBanner.hidden=false;
    const gallery=document.createElement("div");
    gallery.id="exampleGallery";
    gallery.innerHTML='<div class="case-intro"><h2>Run the Macro DFA</h2><span>Local rules by default · Optional model execution</span></div>'+
      '<button class="case-lead" type="button" data-execute><span class="case-lead-copy"><small>Interactive execution &nbsp; / &nbsp; Published market data</small>'+
      '<strong>NVIDIA vs. Nasdaq</strong><span>Change the dates and inspect which condition holds.</span><b>Run from evidence &nbsp; →</b></span>'+chart()+'</button>'+
      '<div class="case-archive"><span>Saved examples</span><button type="button" data-replay="nvda">Open archived NVDA report →</button></div>'+
      '<div class="case-grid">'+examples.slice(1).map(([key,title,,detail,d])=>
      '<button type="button" data-replay="'+key+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg><span><strong>'+title+'</strong><small>'+detail+'</small></span><b aria-hidden="true">→</b></button>').join("")+'</div>';
    gallery.addEventListener("click", event=>{
      if(event.target.closest("[data-execute]")) return location.assign("./execute.html");
      const button=event.target.closest("[data-replay]");
      if(button) open(button.dataset.replay);
    });
    els.emptyState.prepend(gallery);
    document.getElementById("sampleBack").onclick=()=>{
      if(state.busy) return;
      resetWorkspace();
      els.query.blur();
      gallery.querySelector("button").focus({preventScroll:true});
    };
    const params = new URLSearchParams(location.search);
    const id=params.get("example");
    document.getElementById("compareEquity").onclick=()=>open("nvda",threshold===5?25:5,true);
    if(id==="nvda" && !params.has("cutoff") && params.get("mode")!=="replay") return location.replace("./execute.html");
    if(params.get("graph")==="macro"){
      update(null);
      els.offlineDfa.click();
      document.querySelector('[data-dfa-domain="macro"]')?.click();
    }
    else if(examples.some(x=>x[0]===id)) open(id,params.get("cutoff")==="25"?25:5, id==="nvda" && params.has("cutoff"));
    else update(null);
  }
  return {init,match,update,reset,cutoff:()=>threshold};
})();
