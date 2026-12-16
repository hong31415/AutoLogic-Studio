# Using the market evidence examples

[Open the gallery](https://hong31415.github.io/AutoLogic-Studio/) · [Watch the recording](https://www.youtube.com/watch?v=7jqls7QMEUM) · [Install the application](README.md#quick-start-on-windows)

## Follow the NVIDIA example

Open [NVIDIA vs. Nasdaq](https://hong31415.github.io/AutoLogic-Studio/?example=nvda) to see the exact request from the recording. The original recording used a structural path. The public rerun applies the built-in Macro template to a single equity. The property state is excluded before matching, so it cannot return as a connector. Historical templates, custom DFAs and past runs are unchanged.

1. Open **Evidence links** and compare the stock and benchmark over matching sessions. A record can support several sections but counts only once.
2. In **Sub-DFA**, open **External Demand**. Both successors are checked against E4, the WTI futures series (CL=F). Its first and last closes are $96.46 and $77.20. The signed return rounds to −19.97%. The comparison uses its magnitude.
3. At the default **5%** threshold, the absolute return passes the expansion test. The route includes **Prices and Inflation**, then **Risk Factors**. Choose [Try 25% cutoff](https://hong31415.github.io/AutoLogic-Studio/?example=nvda&cutoff=25) to examine the complementary route. The price section drops out and the report has five sections. Each trace contains both checks, the value and source IDs.
4. In **Report**, follow sentence references to the underlying records. The text is an edited reading example that uses the sections selected by each run. The browser does not generate fresh narrative.

### Rule and scope

The single-equity Macro adapter uses WTI when requested, otherwise Brent if requested, otherwise the equity itself. It compares the absolute first-to-last percentage move, rounded to two decimals, against a positive cutoff. Equality includes the price section. The example uses a hand-set 5% attention threshold, not a statistical test, inflation estimate or causal claim. A missing, ambiguous or conflicting measurement stops this decision. Structural edges remain structural. The backend completes routing before batch drafting and does not evaluate every free-text template condition against generated prose.

Set the backend environment variable `AUTOLOGIC_EQUITY_MOVE_PCT` to change the cutoff for new requests. From the repository root, run `python scripts/build_equity_demo.py` to rebuild both browser snapshots using only the public seed and a temporary cache. It requires the backend dependencies. The exported catalog uses an explicit field list.

### Recording and public snapshot

The [original recording](https://www.youtube.com/watch?v=7jqls7QMEUM&t=73s) shows 409 candidate items and seven sections, including a mismatched property heading. Its External Demand transition was selected structurally. The 117.98 seconds total and 109.70 seconds of model calls belong to that older run only. The updated public reruns contain 143 items (four time series and 139 news items). One hearing-specific search has no separate match. News headlines require independent verification.

The request covers November 1 through December 11, 2026. November 1 was a Sunday. The first close in the chart is November 2. The original report also compares a shorter core series starting November 11. The public build parses both month names and uses the entire requested interval for its main search. The two chart lines show cumulative percentage changes from each asset's own first close. They exclude dividends.

## Compare the other examples

| Example | Reference period | What to check |
| --- | --- | --- |
| [NVIDIA holdings](https://hong31415.github.io/AutoLogic-Studio/?example=etf) | Nov 13 – Dec 13, 2026 | Compare the holding weight, fund identifier and disclosure date. |
| [Jobs and inflation](https://hong31415.github.io/AutoLogic-Studio/?example=jobs) | February 2025 | ADP on Feb 5, payrolls on Feb 7 and the January CPI release on Feb 12. |
| [Oil and shipping](https://hong31415.github.io/AutoLogic-Studio/?example=oil) | June 2025 | Compare WTI and Brent futures with Strait of Hormuz coverage. |
| [Rates and politics](https://hong31415.github.io/AutoLogic-Studio/?example=rates) | Nov 13 – Dec 13, 2026 | Check the target range in the FOMC decision before interpreting political commentary. |
| [Metals weekly](https://hong31415.github.io/AutoLogic-Studio/?example=metals) | Week ending Mar 2, 2025 | Review nonferrous metals prices and copper warehouse warrants. |
| [Rising yields](https://hong31415.github.io/AutoLogic-Studio/?example=yields) | Week ending Apr 13, 2025 | Compare the route with the metals example. The additional macro review uses a 10-basis-point rise as a demonstration rule. |

## Run a different question locally

Start the Python backend and frontend as described in the README. Open **API Settings** and configure your own report model. In **Evidence sources**, select automatic routing or global markets. Choosing an offline example switches to saved data. Change back to a live source for a new search. Select **New Task** between unrelated questions.

Use a ticker, dates and the intended comparison. For example, ask the system to compare Tencent (0700.HK) with the Hang Seng Index over a specific month, or to compare spot gold (XAU/USD) with COMEX futures. State the currency and unit you need. You can also request SEC filings for a US stock or WASDE estimates for cotton supply in China.

The system can choose a writing template automatically, or you can select a template or an edited copy. The evidence search follows the selected states. It does not rewrite the saved global DFA. Literal comparisons of mapped fields can trigger transitions. Review complex natural-language conditions manually.

## Read the sources carefully

- **Prices and volume.** Yahoo Finance, AkShare and Sina provide daily series. Compare common trading dates. Futures rolls can move continuous series. Seven-day volume comparisons are sensitive to exchange holidays. Gold can be quoted in USD per ounce or CNY per gram. SHFE warrants measure registered inventory only.
- **Funds and filings.** State Street and Stock Analysis data use the published holdings date or update date. Some files list only the largest holdings. Missing entries do not establish zero ownership. SEC coverage is selective. Compare the fiscal period in each 10-Q or 10-K and check the filing date. Confirm management changes in primary disclosures.
- **Economic releases.** CPI enters the evidence window on its release date. The reference month is a separate field. ADP private employment and nonfarm payrolls measure different populations. Payroll figures can be revised. A 10-year Treasury yield is a market rate, distinct from the FOMC target range.
- **Agriculture.** USDA WASDE figures are marketing-year estimates. Check the issue date and country row. Cotton uses millions of 480-pound bales. Corn and soybean meal use million metric tons. Annual estimates do not establish monthly orders or factory utilization.
- **Headlines.** Publication dates use UTC. News can arrive after the market close. Same-day price moves alone cannot identify a cause. Click through to the source and compare publication time, corporate filings and official statements.
- **Coverage.** Without an explicit starting date the system normally looks back 30 days, or seven days for a weekly report. Older observations receive lower weight as a baseline. Check missing-source messages and the reason a branch stopped.

Optional FRED and Tavily credentials belong in local API Settings. Tavily may consume paid quota. An enabled switch indicates permission to use a source. It does not guarantee connectivity or access to a particular historical period. Keep API keys out of public files and URLs.
