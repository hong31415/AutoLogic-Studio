// Run with node --test scripts/test_my_dfa_language.cjs. No local services required.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../frontend/dfa-workspace.js"), "utf8");
const zh = {
  nodes:[{id:"S1", label:"外需", guideline:"分析外需", materials:["价格走势","需求变化"]}],
  edges:[{id:"T1",source:"S0",target:"S1",condition_label:"唯一稳定后继，直接转移"}]
};
const en = {
  nodes:[{id:"S1", label:"External Demand", guideline:"Analyze external demand", materials:["Price trend","Demand change"]}],
  edges:[{id:"T1",source:"S0",target:"S1",condition_label:"Direct transition"}]
};

function fixture() {
  const ctx = {IS_ENGLISH:true};
  ctx.ui = (cn,english) => ctx.IS_ENGLISH ? english : cn;
  const create = vm.runInNewContext(script + "\ncreateMyDfaText",ctx);
  const requests = [];
  const text = create(async url => {
    requests.push(url);
    return {template:url.endsWith("=en") ? en : zh};
  },{macro:["宏观","Macro"]});
  const draft = {baseDomain:"macro",name:"Macro · 我的 DFA",...structuredClone(zh)};
  return {ctx, text, draft, requests};
}

test("legacy copies and new sections change language without modifying saved text", async () => {
  const {ctx,text,draft,requests} = fixture();
  draft.nodes.push({id:"S2",label:"新段落",guideline:"描述该段落的写作目标、证据要求和输出边界。",materials:[]});
  draft.edges.push({id:"U2",source:"S0",target:"S2",condition_label:"用户意图要求该段落"});
  const before = structuredClone(draft);
  await Promise.all([text.load("macro"),text.load("macro")]);
  assert.equal(requests.length,2);
  assert.equal(text.name(draft),"Macro · My DFA");
  const display = text.view(draft);
  assert.equal(display.nodes[0].label,"External Demand");
  assert.equal(display.nodes[1].label,"New Section");
  assert.equal(display.edges[0].condition_label,"Direct transition");
  assert.doesNotMatch(JSON.stringify([display.nodes,display.edges]), /[\u3400-\u9fff]/);
  ctx.IS_ENGLISH = false;
  assert.equal(text.name(draft),"宏观 · 我的 DFA");
  assert.deepEqual(text.view(draft),before);
});

test("only untouched template fields are localized, including individual requirement lines",async () => {
  const {text,draft,requests} = fixture();
  await text.load("macro",zh);
  assert.deepEqual(requests,["/writing-dfa?domain=macro&language=en"]);
  draft.name = "我的研究报告";
  draft.nodes[0].guideline = "只核对订单";
  draft.nodes[0].materials[0] = "我的订单证据";
  draft.edges[0].condition_label = "订单变化 > 5%";
  const display = text.view(draft);
  assert.equal(text.name(draft),draft.name);
  assert.equal(display.nodes[0].guideline,draft.nodes[0].guideline);
  assert.deepEqual([...display.nodes[0].materials],["我的订单证据","Demand change"]);
  assert.equal(display.edges[0].condition_label,draft.edges[0].condition_label);
  draft.origin = "uploaded-template-copy";
  assert.equal(text.view(draft).nodes[0].label,"外需");
});
