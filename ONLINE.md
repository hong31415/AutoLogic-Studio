# Inspect evidence-conditioned execution

[Run the Macro DFA](https://hong31415.github.io/AutoLogic-Studio/execute.html) · [Global graph](https://hong31415.github.io/AutoLogic-Studio/?graph=macro) · [Archived reading example](https://hong31415.github.io/AutoLogic-Studio/?example=nvda&mode=replay)

## What runs where

| Mode | Evidence | Writer and branch selector |
| --- | --- | --- |
| Pages / Local rules (default) | Four published time series filtered on each visit | A deterministic numerical demonstration. No model call or prewritten section. |
| Pages / On-device LLM | Same series | A separate language model invocation for each section and each fork. Requires a browser with an installed LanguageModel API model. |
| Pages / My HTTPS endpoint | Same series | A user-supplied OpenAI-compatible chat endpoint. It must accept browser requests and CORS. Use a scoped temporary key. |
| Python / online | State-specific connectors or the published seed | The configured report model writes and evaluates branches. This is the reference implementation for Section 3.2. |
| Archive / replay | Saved observations | A saved path and edited text. The recorded video and threshold examples predate the online executor. |

GitHub Pages hosts static assets. The browser executes the loop and can call a model, but there is no hosted Python process or project API key. The public exercise has a fixed market universe and an editable request. It does not search current news. The browser matcher uses English topic hints. The Python matcher can also use embeddings. Use the Python deployment for new securities, additional sources or custom graphs.

## A reproducible experiment

1. Start with [the full period](https://hong31415.github.io/AutoLogic-Studio/execute.html). Select **S5**. Inspect the dated records, the new paragraph, the prior summary, the two outgoing conditions and the selected edge. The first trading session is November 2.
2. In the default rule mode, WTI moves from 96.46 to 77.20. A fall of 19.97% does not support the historical predicate `market.price.up`. The section describes negative and positive NVDA daily returns. Given the prior NVDA context, the demonstration treats these opposing signs as support for `risk.signal.volatile`. It takes T011 to S7. No evidence is requested for S6.
3. Switch to [November 23 through December 2](https://hong31415.github.io/AutoLogic-Studio/execute.html?window=rise). WTI rises from 80.17 to 86.99. The price condition now holds. If both tests pass, the historical frequencies of T010 and T011 are 79.735% and 16.99%. T010 takes the report through S6.
4. [Withhold the S5 evidence](https://hong31415.github.io/AutoLogic-Studio/execute.html?window=missing). The executor stops at S5 before writing it. For a different stop, set the dates to November 2 and 3 in rule mode. A falling WTI series and a single NVDA return cannot meet either test. A written S5 remains in the partial draft.
5. **Download trace** records the query, graph, observations, text, summary, checks, selected IDs and event order. Change the engine and repeat to inspect a model decision. A model need not make the same decision as the local rules. Neither missing support nor a service failure triggers a replay.

The browser interprets a named price increase using the signed close-to-close return and shows its interpretation of volatility explicitly. These numerical interpretations are demonstration rules. Only the graph, predicates and frequencies come from the published Macro artifact. The runner does not rewrite the predicates or learn thresholds from these four series. `scripts/export_macro.py` exports the English template. `node scripts/export_public_series.cjs` extracts only dated observations and attribution from the public archive.

## Python execution

Start the application using the [README](README.md), configure a model and select Macro. For a reproducible input, POST the following JSON to `/api/v1/reports/generate` or `/api/v1/runs/stream`. Explicit online mode with demo data sends public evidence to the configured model. This may incur provider charges. Use `"data_source":"global"` for active market connectors.

```json
{
  "execution_mode": "online",
  "use_ai": true,
  "domain": "macro",
  "language": "en",
  "remote_embedding": false,
  "data_source": "demo",
  "tau": 0.2,
  "query": "Analyze NVDA and the Nasdaq Composite from November 1 to December 11, 2026. Compare trading volume, industrial activity, domestic demand, external demand, WTI prices, US 10-year Treasury yields and risk."
}
```

The generation endpoints use online execution by default for model-enabled, non-demo requests. The offline gallery, non-AI requests, analysis preview and explicitly selected `legacy` mode remain separate for compatibility. Preview is not a model execution trace.

- **Match.** The query selects core states. The executor adds connectors and retains candidate edges. A non-writing entry resolves query intent. The original graph remains available. No property node is categorically excluded. Explicit property requests can select that state and may need additional evidence.
- **Retrieve.** Fetch feeds only when a state is visited. Reuse a feed already read during this request. Repeated records keep their source IDs. State selection and publication-time filters are separate operations.
- **Write.** Send only the current state's catalog, action, request and bounded prior summary. Large catalogs can require several reading calls within a state. A complete multi-section draft is never sent for advance path selection.
- **Check.** A sole successor is taken directly. At forks the model returns supported edge IDs with evidence IDs, a quote from the new text and a reason. Unknown edges, invalid references or unlocatable quotes stop execution. The highest historical frequency wins among supported edges, with edge ID as a deterministic tie-break. A reference check does not certify the model's interpretation.
- **Move.** Update the rolling summary only after the check. Visit the selected successor or stop. A final state is written before termination. Missing evidence, no supported condition, cycles and model failures do not open an arbitrary branch.

Inspect `analysis.raw_subdfa` for candidates, `analysis.subdfa` for visited states and `analysis.evidence_steps` for the inputs, summaries and decisions. The Python summary bound is 900 characters. The smaller browser example uses 720. A stopped draft can be inspected but is not a completed report.

From `backend/`, run `python -m pytest tests/test_online_execution.py`. Tests include a local HTTP streaming request with a controlled model adapter. They test control flow, not model accuracy. Historical timings, report counts and benchmark scores should only be attributed to the runs that produced them.
