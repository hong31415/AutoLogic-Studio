# AutoLogic Studio

[**Explore the interactive demo**](https://hong31415.github.io/AutoLogic-Studio/) &nbsp; · &nbsp; [**Watch the two-minute video**](https://www.youtube.com/watch?v=7jqls7QMEUM) &nbsp; · &nbsp; [Local installation](#quick-start-on-windows) &nbsp; · &nbsp; [MIT License](LICENSE)

AutoLogic Studio learns how writers organize professional reports. A writing DFA represents recurring sections and the conditions for moving between them. The query narrows the candidate graph. At configured forks, retrieved measurements select the next state. Other transitions follow the chosen structure. The model drafts the resulting sections after routing.

## Open a report in one click

Each link opens the original question and its saved result. Select **Evidence links** to inspect the source records, **Sub-DFA** to follow the writing decisions, or **Report** to read the sections. Select **Examples** to return to the gallery. No installation or API key is required.

| Open example | What to inspect |
| --- | --- |
| [**NVIDIA vs. Nasdaq · video example →**](https://hong31415.github.io/AutoLogic-Studio/?example=nvda) | Follow the revised Macro route through seven states and six sections. Compare the [25% cutoff](https://hong31415.github.io/AutoLogic-Studio/?example=nvda&cutoff=25). |
| [ETF holdings →](https://hong31415.github.io/AutoLogic-Studio/?example=etf) | Match a fund's NVIDIA weight to its disclosure date. |
| [US employment and inflation →](https://hong31415.github.io/AutoLogic-Studio/?example=jobs) | Compare nonfarm payrolls, ADP and CPI release dates. |
| [Oil and shipping →](https://hong31415.github.io/AutoLogic-Studio/?example=oil) | Compare Brent and WTI with news about the Strait of Hormuz. |
| [Fed decisions and politics →](https://hong31415.github.io/AutoLogic-Studio/?example=rates) | Separate rate decisions from political commentary. |
| [Metals weekly →](https://hong31415.github.io/AutoLogic-Studio/?example=metals) | Trace prices and inventories through the weekly report. |
| [Rising yields →](https://hong31415.github.io/AutoLogic-Studio/?example=yields) | Compare the extra macro risk branch with the metals example. |

### The NVIDIA request in the video

> Please prepare a stock analysis report on NVIDIA (NVDA) covering November 1 to December 11, 2026. Compare NVIDIA’s market performance with the Nasdaq Composite and examine the potential impact of changes in US 10-year Treasury yields and WTI crude oil prices on technology stock valuations. Focus on stock price movements and trading volume, incorporating major corporate news, developments in the artificial intelligence industry, US policy changes, and macroeconomic conditions. Identify the key drivers of unusual price fluctuations and assess market risks for the coming quarter.

The report compares the first trading close on November 2 with December 11. NVIDIA fell 36.89% and the Nasdaq Composite fell 6.26% in the recorded example. The report then examines trading volume, interest rates, oil prices, company news and policy risks.

[Watch the request and results](https://www.youtube.com/watch?v=7jqls7QMEUM&t=73s) or [jump to the report](https://www.youtube.com/watch?v=7jqls7QMEUM&t=106s). The recording shows **409 unique evidence items**, **8 states** and **7 sections**. A candidate item can appear in multiple sections. Its presence alone does not establish a citation or a causal link.

**Update to the recorded example.** The earlier video shows a structural transition and an inherited property heading. The current [public rerun](https://hong31415.github.io/AutoLogic-Studio/?example=nvda) uses 143 distinct seed items. For single-stock queries, the built-in Macro template omits the property state before matching. The remaining states use equity-specific instructions.

**Try the decision.** Open Sub-DFA and select External Demand. The two saved backend runs use the same prices and different thresholds. WTI fell 19.97% over the observation window. At 5%, the absolute change opens Prices and Inflation. Choose **Try 25% cutoff** to go directly to Risk Factors. The cutoff is an explicit application rule. It is not learned from historical reports. Pages displays the saved decisions and an edited, source-linked example without calling a live model. See the [evidence guide](EVIDENCE.md) for reproduction steps.

## Running this source release

This repository contains the research demo and its Python backend. It has no bundled account credentials or personal work history. The Windows portable distribution and its encrypted configuration are managed separately.

For a separate offline walkthrough in the locally installed application, install the dependencies below and run the website. Open **Switch writing DFA**, select **NVDA · Driver check**, then choose **Use offline example**. The demonstration uses historical snapshots. For live generation, configure your own providers in **API Settings**. The optional **Claude / API** and **GPT / API** profiles use a third-party gateway configured by the server operator.

In **My DFA**, select a node and choose **Add Section after** to create a branch. Choose **Connect from** to change the incoming link of a section you added. Saving updates the local copy only.

## Highlights

- Chinese and International/English interfaces with language-aware model output
- Offline Global Writing DFA views for precious metals, ETF, macro, cotton, and agriculture
- User-created and editable DFAs
- Upload-driven DFA induction for TXT, Markdown, CSV, JSON, HTML, DOCX, PPTX, XLSX, and PDF templates, with live progress, classified storage, preview, reuse, and editable copies
- Query parsing, semantic state matching, Query-Specific Sub-DFA construction, evidence binding, and report assembly traces
- Optional writing-state constraints: leave the field blank for DFA-driven state selection, or name required writing states when a fixed structure is genuinely needed
- Selectable DeepSeek, GPT/OpenAI, Kimi, Doubao, and OpenAI-compatible report models
- Selectable DashScope, OpenAI, Doubao, Zhipu, and custom embedding providers
- Compact, standard, and detailed report-length presets
- In-app API configuration for report models, embeddings, and market data
- AkShare, Tushare, optional iFinD, and optional MySQL integrations
- Markdown report download and version-preserving report revision

## Repository layout

```text
AutoLogic-Studio/
  backend/
    app/                       # HTTP API, pipeline, providers, persistence
    logicrag_core/             # Bundled DFA learning and query-processing code
    logicrag_runtime/          # Sanitized derived DFA artifacts only
    .env.example               # Public configuration template
  frontend/                    # HTML/CSS/JavaScript application and assets
  scripts/
    sanitize_runtime.py        # Removes private paths/credentials from DFA artifacts
    security_audit.py          # Scans tracked files before publishing
  vendor/README.md             # Optional proprietary SDK installation guidance
  configure_keys.ps1           # Safe local credential setup helper
  start_all.ps1                # Starts frontend and backend together
```

Personal queries, custom user DFAs, raw corpora, retrieved market data, logs, personal databases, `.env`, and proprietary vendor binaries are intentionally excluded from Git.

## Frontend demo and complete application

For the global evidence feeds, example queries, snapshot dates and limitations, see the [evidence guide](EVIDENCE.md).

The static frontend can show an offline demonstration, but live market data and model-generated conclusions require the Python backend. Follow the Windows quick start below to run the complete application. The frontend is served at `http://127.0.0.1:8790/` by default.

## Quick start on Windows

Requirements:

- Python 3.10+
- PowerShell 5.1+

Install dependencies:

```powershell
python -m pip install -r backend/requirements.txt
```

Create your private configuration file:

```powershell
.\configure_keys.ps1
```

Alternatively:

```powershell
Copy-Item backend/.env.example backend/.env
notepad backend/.env
```

Start the complete application:

```powershell
.\start_all.ps1
```

Open <http://127.0.0.1:8790/>. Use `stop_all.ps1` to stop both services.

## Configure APIs

Open **API Settings** in the running web interface to save and switch report-model, embedding, and market-data profiles. Secrets are masked when existing settings are displayed. They are sent to the backend when saved and stored in `backend/.env`, which is ignored by Git. Do not commit this file or put keys in frontend source code. On a server exposed to other users, configure `SUBDFA_CONFIG_ADMIN_TOKEN` and use HTTPS before allowing anyone to enter credentials.

Open [Evidence sources](http://127.0.0.1:8790/#/evidence) to see which built-in providers are configured, disabled or missing dependencies. Each provider has a detail page with supported data, access requirements, limits and a sample request. Selecting a source changes the runtime selection only. Configuration status does not verify provider connectivity, permissions or data coverage.

Use **Manage settings** to open [API Settings](http://127.0.0.1:8790/#/api/evidence) at the evidence section. **Back to studio** returns to the current report or draft in the same tab without reloading it.

You can also select one supplemental HTTPS endpoint for JSON or CSV data. **Save and use** stores its address and field mapping in this browser. **Use temporarily** keeps it only on the current page. Keep secrets out of URLs and enter keys in the separate API key field. Supplemental keys stay in memory for the current selection and are sent to the backend with report requests. After refreshing, select the saved endpoint again and re-enter its key if required.

You may also edit `backend/.env` directly, as shown below.

### Report model

```dotenv
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

The default report model is `deepseek-flash`. To use DeepSeek V4 Pro, select `deepseek-v4-pro` in API Settings and save.

The web interface also supports saved GPT/OpenAI, Kimi, Doubao, and custom OpenAI-compatible profiles. Select the active provider there or set `SUBDFA_GENERATION_PROVIDER` in `backend/.env`.

### Optional report gateway

To use **Claude / API** or **GPT / API**, set `REPORT_GATEWAY_BASE_URL` to the trusted HTTPS API root in `backend/.env` or the server environment. Include the provider's path prefix, such as `/v1`, and restart the backend. The server has no default gateway. It keeps this address out of the settings response and rejects address changes from the browser.

For an existing installation, reselect the profile in **API Settings** and enter its corresponding gateway key. The two profiles now use `GATEWAY_CLAUDE_API_KEY` and `GATEWAY_GPT_API_KEY`. Their provider IDs are `gateway_claude` and `gateway_gpt`. Verify that the gateway supports your model and request protocol before use. Writing instructions and evidence are sent to that service. The separate **GPT / OpenAI Direct** profile has its own configuration.

### Semantic embedding

```dotenv
LOGICRAG_EMBEDDING_API_KEY=
LOGICRAG_EMBEDDING_MODEL=text-embedding-v4
LOGICRAG_EMBEDDING_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
LOGICRAG_EMBEDDING_BATCH_SIZE=10
```

The web interface also supports OpenAI, Doubao, Zhipu, and custom embedding profiles. Without an embedding key, the platform falls back to local hash embeddings.

### Market-data providers

AkShare does not require a personal key. Tushare requires your own token:

```dotenv
SUBDFA_MARKET_DATA_SOURCE=auto
TUSHARE_TOKEN=
```

iFinD is optional and requires an official SDK installation and your own licensed account. See `vendor/README.md`.

### Database

The public template disables database persistence by default. To enable MySQL:

```dotenv
SUBDFA_DATABASE_ENABLED=true
SUBDFA_DATABASE_HOST=127.0.0.1
SUBDFA_DATABASE_PORT=3306
SUBDFA_DATABASE_NAME=logicrag_subdfa
SUBDFA_DATABASE_USER=root
SUBDFA_DATABASE_PASSWORD=
```

## Private training corpus

The repository includes sanitized derived Global Writing DFA artifacts for the offline demonstration, not the raw FinLDP corpus. To re-induce a Global Writing DFA from a corpus you are authorized to use:

```dotenv
FINLDP_ROOT=D:\path\to\your\FinLDP-Bench
AUTOLOGIC_MAX_CASE_FILES=10000
AUTOLOGIC_FREQUENCY_THRESHOLD=0.03
```

Raw datasets under `data/` and `FinLDP-Bench-*` are ignored by Git.

## API

The frontend proxies the backend under `/api/v1`.

```http
GET /api/v1/health
```

```http
POST /api/v1/pipeline/preview
Content-Type: application/json

{
  "query": "Generate a macro report using high-frequency evidence.",
  "language": "en",
  "theta": 0.5,
  "tau": 0.2,
  "fallback_top_k": 3
}
```

Template-induced DFAs are built as background jobs. Uploaded source files and a local DFA record are retained under `backend/data/template_uploads/`; when database persistence is enabled, the same record is also indexed in `template_dfas`.

```http
POST /api/v1/template-dfa-jobs
GET  /api/v1/template-dfa-jobs/{job_id}
GET  /api/v1/template-dfas
GET  /api/v1/template-dfas/{dfa_id}
POST /api/v1/template-dfas/archive
```

```http
POST /api/v1/reports/generate
Content-Type: application/json

{
  "query": "Generate a macro report using high-frequency evidence.",
  "language": "en",
  "use_ai": true
}
```

## Privacy checklist before publishing

1. Keep all real credentials only in `backend/.env`.
2. Run the runtime sanitizer after rebuilding Global Writing DFA artifacts:

   ```powershell
   python scripts/sanitize_runtime.py
   ```

3. Stage files and run:

   ```powershell
   python scripts/security_audit.py
   ```

4. Confirm that `.env`, logs, personal databases, `vendor/ifind-sdk/`, personal query caches, and raw corpora are absent from `git status`.

See `SECURITY.md` for the full policy.

## License

The original AutoLogic Studio source code and documentation in this repository
are available under the [MIT License](LICENSE).

Third-party libraries, [provider icons](frontend/assets/providers/README.md),
datasets, and external services remain subject to their respective licenses
and terms of use. The [FinLDP-Bench dataset](https://github.com/JacobQAQ/FinLDP-Bench)
is distributed separately.
