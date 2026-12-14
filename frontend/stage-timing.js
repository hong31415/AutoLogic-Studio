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
    const tick=()=>panel.textContent=ui("本次已等待 ","Elapsed ")+((performance.now()-start)/1000).toFixed(1)+" s";
    tick();
    timer=setInterval(tick,100);
  }
  function show(timing, target=panel, relabel=false) {
    if(timing?.stages_ms) timings.set(target,timing);
    else timings.delete(target);
    if(target===panel && !relabel) {clearInterval(timer); details.hidden=!timing?.stages_ms; details.open=false; }
    target.hidden=!timing?.stages_ms;
    if(target.hidden) return;
    const labels={query:ui("问题解析","Query"),template:ui("结构与索引","DFA & index"),
       matching:ui("子图匹配","Matching"),evidence:ui("证据与转移","Evidence & routing"),
       draft:ui("正文组装","Draft"), model:ui("模型生成","Model"),
       parse:ui("文件解析","Parsing"),induction:ui("结构归纳","Induction"),save:ui("检查与保存","Save")};
    const keys=Object.keys(labels).filter(key=>Number.isFinite(timing.stages_ms[key]));
    const total=keys.reduce((acc,key)=>acc+timing.stages_ms[key],0);
    const chip=(label,value)=>`<span>${label} <b>${format(value)}</b></span>`;
    target.innerHTML=`<strong>◷ ${ui("阶段合计","Stage total")} ${format(total)}</strong>`
      +keys.map(k=>chip(labels[k],timing.stages_ms[k])).join("")
      +(target===panel && !keys.includes("model")?`<span>${ui("模型未调用","No model call")}</span>`:"");
    if(target===panel) {
      button.textContent="◷ "+format(total)+" ▾";
      button.title=ui("查看分阶段耗时","Show stage times");
      breakdown.innerHTML=target.innerHTML;
    }
    target.title=ui("服务端各阶段耗时之和。报告耗时不含浏览器传输、界面绘制和历史记录保存。","Sum of server stages. Report times exclude browser transfer, rendering and history persistence.");
  }
  function fail() {
    clearInterval(timer);
    details.hidden=true;
    panel.textContent=ui("中断前已等待 ","Elapsed before failure ")+format(performance.now()-start);
  }
  function localize() {
    for (const [target,timing] of timings) show(timing,target,true);
  }
  return {begin,show,fail,localize};
})();