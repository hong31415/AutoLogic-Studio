# Using the market evidence examples

[Open the gallery](https://hong31415.github.io/AutoLogic-Studio/) · [Watch the recording](https://www.youtube.com/watch?v=7jqls7QMEUM) · [Install the application](README.md#quick-start-on-windows)

## Follow the NVIDIA example

Open [NVIDIA vs. Nasdaq](https://hong31415.github.io/AutoLogic-Studio/?example=nvda) to see the exact request from the recording. The user chose the Macro template. Its headings are inherited from macroeconomic reports, which explains why the stock report contains sections such as Real Estate and External Demand.

1. In **Evidence links**, select a section, inspect a record and follow its source link. Check the instrument, currency, date and unit. A record can support several sections but counts only once in the total.
2. In **Sub-DFA**, select an edge to inspect a transition. Compare the selected route with other possible routes. Open External Demand to explore its internal steps.
3. In **Report**, select a heading to jump to that section. Compare the November 23 price and volume discussion in Prices and Inflation with the risk assessment at the end.

### Recording and public snapshot

The [recording at 01:13](https://www.youtube.com/watch?v=7jqls7QMEUM&t=73s) shows 409 unique candidate items, an entry state and seven report sections. It took 117.98 seconds, including 109.70 seconds for model calls. The presenter used GPT-6.3 Astra for this demonstration. These timings describe that recording only.

The public page presents the seven sections transcribed from the screen at 01:46–02:00. Its evidence browser and transition details come from a separate offline execution of the same request with the public seed data. The browser lists 143 distinct items, including four time series and 139 news items. Some news coverage from the recording is unavailable, including a separate match for the congressional hearing. Treat the text as a recorded example. The public reconstruction does not verify every claim in it.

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
