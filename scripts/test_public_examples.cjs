// Run with node --test scripts/test_public_examples.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const read = name => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
const ctx = vm.createContext({window:{}});
for (const name of ["hub-examples", "demo-chart", "demo-examples", "hub-snapshots", "nvda-replay"]) {
  vm.runInContext(read("frontend/" + name + ".js"), ctx);
}
const lookup = q => vm.runInContext("studioExamples.match(" + JSON.stringify(q) + ")", ctx);
const {hubSnapshots, nvdaReplay} = ctx.window;

test("each English example has a direct URL, an input and a saved output", () => {
  const readme = read("README.md");
  const queries = [nvdaReplay.query, ...Object.keys(hubSnapshots)];
  const slugs = new Set();
  for (const query of queries) {
    const [slug,,text] = lookup(query);
    assert.equal(text, query);
    assert.ok(readme.includes("?example=" + slug + ")"));
    slugs.add(slug);
    const analysis = slug === "nvda" ? nvdaReplay : hubSnapshots[query];
    assert.ok(analysis.report_sections.length);
    assert.ok(analysis.report_sections.every(s => s.content.trim() && s.label));
    assert.doesNotMatch(JSON.stringify(analysis), /[\u3400-\u9fff]/);
  }
  assert.equal(slugs.size, 7);
});

test("the video report and the reconstructed evidence have distinct provenance", () => {
  const a = nvdaReplay;
  assert.equal(lookup(a.query.replace("’", "'"))[0], "nvda");
  assert.equal(a.constraints.start_date, "2026-11-01");
  assert.equal(a.constraints.end_date, "2026-12-11");
  assert.equal(a.subdfa.node_ids.length, 7);
  assert.equal(a.report_sections.length, 6);
  assert.equal(a.replay.recorded_items, 409);
  const records = Object.values(a.materials).flatMap(m => m.evidence_bindings);
  assert.ok(records.every(r => r.origin === "seed"));
  assert.equal(new Set(records.map(r => r.catalog_id)).size, 143);
  const series = vm.runInContext("nvdaSeries", ctx);
  assert.equal(series.length, 29);
  assert.equal(series[0][0], "2026-11-02");
  for (const [column, symbol] of [[1,"NVDA"],[2,"^IXIC"]]) {
    const source = records.find(r => r.instrument === symbol).records;
    series.forEach(([day,...values],i) => {
      assert.equal(day,source[i].date);
      assert.ok(Math.abs(values[column-1] - source[i].close) <= .005);
    });
  }
});

test("two measured paths share the same evidence and omit the property state", () => {
  for (const [cutoff, id, count] of [[5,"T010",6],[25,"T011",5]]) {
    const a=ctx.window.nvdaReplays[cutoff];
    const d=a.evidence_steps.find(s=>s.state_id==="S5").decision;
    assert.equal(d.mode,"measured");
    assert.equal(d.edge_id,id);
    assert.equal(d.checks.length,2);
    assert.equal(d.checks.filter(c=>c.status==="true").length,1);
    assert.ok(d.checks.every(c=>c.value===-19.97 && c.threshold===cutoff && c.evidence_ids[0]==="E4"));
    assert.equal(a.report_sections.length,count);
    assert.equal(a.subdfa.node_ids.includes("S6"),cutoff===5);
    assert.doesNotMatch(JSON.stringify(a),/Real Estate|[\u3400-\u9fff]/i);
    const records=Object.values(a.materials).flatMap(m=>m.evidence_bindings);
    const sources=new Set(records.map(r=>r.catalog_id));
    assert.equal(sources.size,143);
    for (const section of a.report_sections) {
      for (const cite of section.citations) {
        assert.ok(section.content.includes(cite.quote));
        assert.ok(cite.evidence_ids.every(i=>sources.has(i)));
      }
    }
  }
});
