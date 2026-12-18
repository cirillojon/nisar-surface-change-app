# FISAR research coverage

Research opens across markets. Choose a row, use search or open Supply chains in the Research sidebar. Existing price studies retain their tools and link to a Research profile. The original Map layers remain available. The extended map uses country production totals and supports the flat and globe views.

## Data and scope

- The catalog combines the existing 12 mapped commodities and 10 macro series with `frontend/src/workspace/markets/registry.json`. The registry includes both the earlier and additional issuers and funds. Keys are case sensitive. For example `corn` is the Chicago futures series, `CORN` is a fund, and `xyz:GOLD` is a perpetual. Barrick Mining uses `B`.
- Prices come from Yahoo Finance daily observations. The last observation may be partial during trading hours. Futures can roll. A close-to-close change excludes dividends and can include a change of delivery month. A fund can hold other securities or derivatives. Fund links indicate research context, not verified holdings.
- World Bank Pink Sheet monthly series, Statistics Canada monthly farm prices, Cameco monthly uranium and USGS annual mineral summaries retain separate units. Rare earths uses the neodymium oxide series. EIA ethanol is US output in thousand barrels per day. The first day of the month or year in storage is a period key.
- SEC submissions must match the registered ticker. Annual company facts require the same filing, currency and approximately one year of operations. A missing metric stays blank. Where multiple recognized sales totals overlap, the wider line is used without adding the components. Net margin divides reported net income by sales. P/E uses the first available completed month-end close after the filing and annual diluted EPS. It excludes losses, foreign annual forms, currency mismatches, unmatched share classes and later splits. These historical observations are not a trailing daily valuation model.
- Comparisons use common dates. Monthly or annual comparisons use the last available reading for each shared period. There is no forward fill. Reactions around SEC releases compare the last observation strictly before and the first strictly after a filing date. They measure timing and do not establish causality.
- FAOSTAT, FAO Forestry and Our World in Data supply geographic context. Processed goods can show an upstream material. Country totals are unrelated to an issuer's sourcing percentages. A filing address is distinct from an operating site. Only cited facilities or contracts establish a named commercial relationship.
- The industry paths in `coverage.js` are curated. Update them when reviewing the registry. Do not infer a supplier agreement from a sector relationship. The 12 additional perpetuals were matched to one-share USD references in the [trade.xyz specification index](https://docs.trade.xyz/perpetuals/specifications-and-schedules/specification-index). The collector still requires a listed contract. Prices remain separate from the securities feed.

## Refresh and verification

The Fly scheduler seeds `universe.json` beside `feed.json` and `desk.json` and publishes atomically to the persistent volume. No personal watchlists go to the providers. These are check intervals in hours, independent of the publisher's own release cadence.

| Job | Hours | Inputs |
| --- | ---: | --- |
| listings | 6 | Daily equity, fund and futures observations |
| benchmarks | 24 | Physical prices and ethanol production |
| indicators | 24 | FRED observations |
| fundamentals | 24 | SEC filings and annual XBRL facts |
| cornProgress | 168 | USDA NASS weekly corn harvest, seasonal |
| origins | 720 | Annual production geography |

Inspect `/api/markets/status` for overdue, failed and retained items. Per-series observation dates are in `/api/markets/universe.json` under `sources`. If an individual provider fails or regresses, the previous record is retained. If an entire group fails the prior snapshot survives. The packaged snapshot is the client fallback when the API is unavailable on initial load.

To refresh a single group with the standalone worker dependencies installed, run `python scripts/market_refresh.py --force --only listings` from the repository root. The production worker uses the same loaders. Run `python -m pytest tests/test_market_universe.py tests/test_market_runtime.py` and the frontend coverage tests after changing the catalog. Confirm publisher terms for new series before external redistribution.
