// Run with node --test scripts/test_my_dfa_language.cjs. No local services required.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../frontend/dfa-workspace.js"), "utf8");
const zh = {
  nodes:[{id:"S1", label:"\u5916\u9700", guideline:"\u5206\u6790\u5916\u9700", materials:["\u4ef7\u683c\u8d70\u52bf","\u9700\u6c42\u53d8\u5316"]}],
  edges:[{id:"T1",source:"S0",target:"S1",condition_label:"\u552f\u4e00\u7a33\u5b9a\u540e\u7ee7，\u76f4\u63a5\u8f6c\u79fb"}]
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
  },{macro:["\u5b8f\u89c2","Macro"]});
  const draft = {baseDomain:"macro",name:"Macro · \u6211\u7684 DFA",...structuredClone(zh)};
  return {ctx, text, draft, requests};
}

test("legacy copies and new sections change language without modifying saved text", async () => {
  const {ctx,text,draft,requests} = fixture();
  draft.nodes.push({id:"S2",label:"\u65b0\u6bb5\u843d",guideline:"\u63cf\u8ff0\u8be5\u6bb5\u843d\u7684\u5199\u4f5c\u76ee\u6807、\u8bc1\u636e\u8981\u6c42\u548c\u8f93\u51fa\u8fb9\u754c。",materials:[]});
  draft.edges.push({id:"U2",source:"S0",target:"S2",condition_label:"\u7528\u6237\u610f\u56fe\u8981\u6c42\u8be5\u6bb5\u843d"});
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
  assert.equal(text.name(draft),"\u5b8f\u89c2 · \u6211\u7684 DFA");
  assert.deepEqual(text.view(draft),before);
});

test("only untouched template fields are localized, including individual requirement lines",async () => {
  const {text,draft,requests} = fixture();
  await text.load("macro",zh);
  assert.deepEqual(requests,["/writing-dfa?domain=macro&language=en"]);
  draft.name = "\u6211\u7684\u7814\u7a76\u62a5\u544a";
  draft.nodes[0].guideline = "\u53ea\u6838\u5bf9\u8ba2\u5355";
  draft.nodes[0].materials[0] = "\u6211\u7684\u8ba2\u5355\u8bc1\u636e";
  draft.edges[0].condition_label = "\u8ba2\u5355\u53d8\u5316 > 5%";
  const display = text.view(draft);
  assert.equal(text.name(draft),draft.name);
  assert.equal(display.nodes[0].guideline,draft.nodes[0].guideline);
  assert.deepEqual([...display.nodes[0].materials],["\u6211\u7684\u8ba2\u5355\u8bc1\u636e","Demand change"]);
  assert.equal(display.edges[0].condition_label,draft.edges[0].condition_label);
  draft.origin = "uploaded-template-copy";
  assert.equal(text.view(draft).nodes[0].label,"\u5916\u9700");
});
