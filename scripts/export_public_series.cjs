// Export only observations. The browser runner has no access to draft text or replay decisions.
const fs = require("node:fs");
const path = require("node:path");
global.window = {};
require("../frontend/nvda-replay.js");
const items = Object.values(window.nvdaReplay.materials).flatMap(m => m.evidence_bindings);
const data = ["DGS10","NVDA","^IXIC","CL=F"].map(symbol => {
  const b=items.find(r=>r.instrument===symbol);
  return {id:b.catalog_id,symbol,url:b.source_url,provider:b.provider,
    rows:b.records.map(({date,close,value,volume})=>({date,value:+(close??value).toFixed(4),...(symbol==="NVDA"?{volume}:{})}))};
});
fs.writeFileSync(path.resolve(__dirname,"../frontend/market-series.js"),"window.marketSeries="+JSON.stringify(data)+";\n");
