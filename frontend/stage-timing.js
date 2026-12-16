const stageTiming = (() => {
  const panel = document.getElementById("stageTiming");
  const details=document.getElementById("timingDetails");
  const button=document.getElementById("timingButton");
  const breakdown=document.getElementById("timingBreakdown");
  document.addEventListener("click",event=>{ if(!event.target.closest("[data-language-toggle]") && !details.contains(event.target)) details.open=false; });
  document.addEventListener("keydown",event=>{ if(event.key==="Escape") details.open=false; });
  const timings=new Map();
  let timer;
  let start;
  function format(ms) {
    return ms<1000 ? (ms<.1?"<0.1":ms.toFixed(1))+" ms" : (ms/1000).toFixed(2)+" s";
  }
  function begin() {
    clearInterval(timer);
    timings.delete(panel);
    start=performance.now();
    panel.hidden=false;
    details.hidden=true;
    const tick=()=>panel.textContent=ui("\u672c\u6b21\u5df2\u7b49\u5f85 ","Elapsed ")+((performance.now()-start)/1000).toFixed(1)+" s";
    tick();
    timer=setInterval(tick,100);
  }
  function show(timing, target=panel, relabel=false) {
    if(timing?.stages_ms) timings.set(target,timing);
    else timings.delete(target);
    if(target===panel && !relabel) {clearInterval(timer); details.hidden=!timing?.stages_ms; details.open=false; }
    target.hidden=!timing?.stages_ms;
    if(target.hidden) return;
    const labels={query:ui("\u95ee\u9898\u89e3\u6790","Query"),template:ui("\u7ed3\u6784\u4e0e\u7d22\u5f15","DFA & index"),
       matching:ui("\u5b50\u56fe\u5339\u914d","Matching"),evidence:ui("\u8bc1\u636e\u4e0e\u8f6c\u79fb","Evidence & routing"),
       draft:ui("\u6b63\u6587\u7ec4\u88c5","Draft"), model:ui("\u6a21\u578b\u751f\u6210","Model"),
       parse:ui("\u6587\u4ef6\u89e3\u6790","Parsing"),induction:ui("\u7ed3\u6784\u5f52\u7eb3","Induction"),save:ui("\u68c0\u67e5\u4e0e\u4fdd\u5b58","Save")};
    const keys=Object.keys(labels).filter(key=>Number.isFinite(timing.stages_ms[key]));
    const total=keys.reduce((acc,key)=>acc+timing.stages_ms[key],0);
    const chip=(label,value)=>`<span>${label} <b>${format(value)}</b></span>`;
    target.innerHTML=`<strong>◷ ${ui("\u9636\u6bb5\u5408\u8ba1","Stage total")} ${format(total)}</strong>`
      +keys.map(k=>chip(labels[k],timing.stages_ms[k])).join("")
      +(target===panel && !keys.includes("model")?`<span>${ui("\u6a21\u578b\u672a\u8c03\u7528","No model call")}</span>`:"");
    if(target===panel) {
      button.textContent="◷ "+format(total)+" ▾";
      button.title=ui("\u67e5\u770b\u5206\u9636\u6bb5\u8017\u65f6","Show stage times");
      breakdown.innerHTML=target.innerHTML;
    }
    target.title=ui("\u670d\u52a1\u7aef\u5404\u9636\u6bb5\u8017\u65f6\u4e4b\u548c。\u62a5\u544a\u8017\u65f6\u4e0d\u542b\u6d4f\u89c8\u5668\u4f20\u8f93、\u754c\u9762\u7ed8\u5236\u548c\u5386\u53f2\u8bb0\u5f55\u4fdd\u5b58。","Sum of server stages. Report times exclude browser transfer, rendering and history persistence.");
  }
  function fail() {
    clearInterval(timer);
    details.hidden=true;
    panel.textContent=ui("\u4e2d\u65ad\u524d\u5df2\u7b49\u5f85 ","Elapsed before failure ")+format(performance.now()-start);
  }
  function localize() {
    for (const [target,timing] of timings) show(timing,target,true);
  }
  return {begin,show,fail,localize};
})();