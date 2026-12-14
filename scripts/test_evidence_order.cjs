// Run with node --test scripts/test_evidence_order.cjs (no servers or keys).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const sources=["evidence-ranking.js","evidence-trace.js"].map(name=>
  fs.readFileSync(path.join(__dirname,"..","frontend",name),"utf8")).join("\n");
const ids = items=>Array.from(items,c=>c.catalogId);
function fixture() {
  const state={reportReady:true,revisions:[]};
  const api=vm.runInNewContext(sources+"\n;({evidenceTrace,evidenceRanking})",{state});
  const cards=Array.from({length:12},(_,i)=>({catalogId:"E"+(i+1),records:[],type:"other"}));
  const links=ids=>({evidence_plan:{links:ids.map(id=>({id,tier:"core"}))}});
  const analysis={materials:{A:links(["E1","E2"]), B:links(["E2","E3"])},
    report_sections:[
      {node_id:"A",content:"First. Later.",citations:[
        {method:"model",quote:"Later.",evidence_ids:["E1","E1","E12"]},
        {method:"model",quote:"First.",evidence_ids:["E12","E3","E99"]},
        {method:"model",quote:"Missing.",evidence_ids:["E7"]}]},
      {node_id:"B",content:"Again.",citations:[{method:"record",quote:"Again.",evidence_ids:["E12"]}]}
    ]};
  const rows=["A","B"].map((id,i)=>({id,i}));
  const m={cards,analysis,rows,...api.evidenceRanking.connect(analysis,rows,cards)};
  return {state,analysis,cards,rows,build:version=>api.evidenceTrace.build(m,version)};
}

test("all citations precede candidates, including sources outside the shortlist",()=>{
  const {build,rows}=fixture();
  const trace=build();
  assert.deepEqual(ids(trace.rows[0].sources),["E12","E3","E1","E2"]);
  assert.deepEqual(ids(trace.rows[0].core),["E1","E2"]);
  assert.deepEqual(ids(rows[0].cards),["E1","E2"]);
  assert.deepEqual(ids(trace.rows[1].sources),["E12","E2","E3"]);
  assert.deepEqual(ids(trace.cited),["E12","E3","E1"]);
  assert.deepEqual(ids(trace.rest),["E2","E4","E5","E6","E7","E8","E9","E10","E11"]);
  assert.equal(trace.citedBy.get(trace.cited[0]).length,2);
  assert.equal(trace.sources.length,12);
  assert.equal(new Set(ids(trace.sources)).size,12);
});

test("revisions use their own text order and citation set",()=>{
  const {build,state,analysis}=fixture();
  const [a,b]=analysis.report_sections;
  state.revisions.push({version:2,status:"complete",sections:[b,{...a,citations:[
    {method:"model",quote:"Later.",evidence_ids:["E10"]}]}]});
  const v2=build(2);
  assert.deepEqual(ids(v2.cited),["E12","E10"]);
  assert.equal(v2.rest.length,10);
  assert.deepEqual(ids(build(1).cited),["E12","E3","E1"]);
});

test("a branch observation does not count as a text citation",()=>{
  const {build,rows}=fixture();
  rows[0].step={decision:{edge_id:"x",checks:[{edge_id:"x",status:"true",evidence_ids:["E9"]}]}};
  const trace=build();
  assert.deepEqual(ids(trace.checked),["E9"]);
  assert.ok(ids(trace.rows[0].rest).includes("E9"));
  assert.ok(ids(trace.rest).includes("E9"));
});

test("old text matches are separate, suppress ambiguous matches and do not mutate the report",()=>{
  const {build,analysis,cards}=fixture();
  const content="An exact long sentence in a report.";
  analysis.report_sections=[{node_id:"A",content}];
  cards[10].fact=content;
  assert.deepEqual(ids(build().matched),["E11"]);
  assert.equal(build().hasCitations,false);
  assert.equal(analysis.report_sections[0].citations,undefined);
  cards[9].fact=content;
  assert.deepEqual(ids(build().matched),[]);
  assert.equal(build().rest.length,12);
});

test("a pending or blocked report has no text citations",()=>{
  const {build,state,analysis}=fixture();
  state.reportReady=false;
  assert.equal(build().cited.length,0);
  state.reportReady=true;
  analysis.report_status="blocked";
  assert.equal(build().cited.length,0);
});
