// node --test scripts/test_my_dfa_branches.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const code = fs.readFileSync(path.join(__dirname, "../frontend/dfa-workspace.js"), "utf8");
const {appendMyDfaSection, sectionLinkFor, connectSection, sectionSources} =
  vm.runInNewContext(code+"\n({appendMyDfaSection,sectionLinkFor,connectSection,sectionSources})");

function graph() {
  return {
    nodes:[
      {id:"S0",type:"root",level:0,children:["S5","S6"]},
      {id:"S5",type:"leaf",level:1,parent:"S0",children:[]},
      {id:"S6",type:"leaf",level:2,parent:"S0",children:[]}
    ],
    edges:[
      {id:"T1",source:"S0",target:"S5",priority:1},
      {id:"T2",source:"S5",target:"S6",priority:3,predicate:"market.price.up"}
    ]
  };
}

test("adding after a selected section supports chains and sibling branches", () => {
  const g=graph();
  const original=structuredClone(g.edges);
  const a=appendMyDfaSection(g,"S5");
  const b=appendMyDfaSection(g,a.id);
  const c=appendMyDfaSection(g,"S5");
  assert.deepEqual(g.edges.slice(0,2),original);
  assert.deepEqual(g.edges.slice(2).map(e=>[e.source,e.target,e.predicate,e.priority]),
    [["S5",a.id,"TRUE",4],[a.id,b.id,"TRUE",1],["S5",c.id,"TRUE",5]]);
  assert.equal(new Set(g.edges.map(e=>e.id)).size,g.edges.length);
  assert.equal(a.parent,"S5");
  assert.ok(!g.nodes[0].children.includes(a.id));
  assert.ok(!sectionSources(g,a.id).some(n=>n===a || n===b));
  assert.ok(sectionSources(g,a.id).includes(c));
});

test("legacy root links can be moved and restored without rebuilding the section", () => {
  const g=graph();
  const a=appendMyDfaSection(g,"S0");
  a.label="Orders";
  const edge=g.edges.at(-1);
  delete edge.sectionLink;
  delete edge.priority;
  assert.equal(sectionLinkFor(g,a.id),edge);
  assert.equal(edge.predicate,"query.intent == 'S7'");
  connectSection(g,a,g.nodes[1]);
  assert.equal(edge.source,"S5");
  assert.equal(edge.predicate,"TRUE");
  assert.ok(g.nodes[1].children.includes(a.id));
  assert.ok(!g.nodes[0].children.includes(a.id));
  connectSection(g,a,g.nodes[0]);
  assert.equal(edge.predicate,"query.intent == 'S7'");
  assert.equal(a.label,"Orders");
  assert.equal(g.edges.length,3);
  assert.ok(!g.nodes[1].children.includes(a.id));
});

test("an invalid selection never silently attaches a new section to the root", () => {
  const g=graph();
  assert.equal(appendMyDfaSection(g,"S404"),null);
  assert.deepEqual(g,graph());
});
