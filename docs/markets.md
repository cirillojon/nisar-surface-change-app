# FISAR Markets in the NISAR workspace

Open `/workspace?mode=markets` or choose Markets in the workspace. Use **Map**, **Briefing** and **Research** to switch views. The FISAR wordmark returns to the Sugar map. Use Ctrl K or Command K to search. On the map, choose a commodity in the header, a country on the map or an event in the sidebar. Amber diamonds on a price chart open replays. The All range includes older events. The page URL preserves the selection, view, range, date and any manually adjusted camera. Reopening the URL uses the most recent available data. Following and alert thresholds stay on the device.

Events opens with the selected commodity. Choose **All commodities** to explore the full catalog. An arrow beside a commodity name indicates that opening the event will switch benchmarks. The chart stays on the selected benchmark until you choose an event. A numbered diamond groups events that overlap at the current zoom.

On phones, drag the map sheet up or down, or tap its handle to change the height. The sheet keeps its height when you switch between Overview, Location and Events. In Briefing and Research, use the center button in the bottom bar for details. Choose **Done** or press Escape to close them. After opening Following from a study, tap **Research** to return to that study. In landscape the price chart starts collapsed. In 3D, heading and tilt controls temporarily use the chart space. Rotation refits the view until you manually move the map. Use **Fit study area** to restore the frame or **World** to leave a replay.

## Research and sidebar views

Open `/workspace?mode=markets&space=research` to compare funds across shared sessions or browse the market table without choosing a commodity. The global Briefing at `/workspace?mode=markets&space=briefing` ranks developments across commodities. Select a commodity scope to narrow the stories.

Use **Map details** or **Page details** at the top of the sidebar to browse World, Briefing, Markets, Explore or Following independently. **Details** restores the current page selection. Use the map or Research action in the sidebar to open a selection in the main view.

- **Briefing** ranks up to five recent changes across supply, trade and infrastructure. Select a reading to see the underlying dates, sources, and the commodity move over the same period where available. Choose News for a deduplicated sample of recent reporting or Trade policy for dated WTO measures.
- **Markets** compares delivery months, companies, funds, macro indicators and disclosed positions. Select two contract months to calculate a spread. Drag or use arrow keys on a chart to inspect a reading. Selected months travel with shared links.
- **Explore** links eight themes to related evidence. Search by ticker, project, commodity, country or event. Try BHP for Escondida or PJM for power plants. Open Field to port for a seven-stop soybean study. Map lines show schematic relationships. US export inspections cover five US regions and identify intended destinations. Brazilian customs exports are monthly. The two sources cannot identify individual voyages.
- **Following** keeps watchlists, change thresholds and acknowledgements in local browser storage. Select Follow on a commodity, country, company, theme or reading. The next successful feed check can surface changes in the panel. For a numeric reading, set a threshold to compare against the last acknowledged level. News, reports and other linked observations can still signal independently. These are in-app alerts. There is no outbound messaging or brokerage integration.

Research loads `desk.json` and `universe.json` on demand. Following also reads them for updates. The [research guide](FISAR_RESEARCH.md) covers individual profiles, supply chains, production maps and the six additional refresh schedules. Each browser checks active bundles every five minutes. The schedule below gives polling intervals. Source publication frequencies differ.

| Interval | Additional checks | Interpretation |
|---|---|---|
| Hourly | [USGS](https://waterdata.usgs.gov/monitoring-location/USGS-07010000/), [NOAA](https://water.noaa.gov/gauges/memt1), [GDELT](https://www.gdeltproject.org/), [Google News](https://news.google.com/) | Gauge heights use local datums. NOAA forecast times are distinct from observations. GDELT timestamps refer to indexing. Google News items use publisher timestamps. |
| 6 hours | [Yahoo Finance](https://finance.yahoo.com/) delivery months and stocks, [SEC EDGAR](https://www.sec.gov/search-filings) | Daily observations may be delayed or provisional. Equity returns compare the close before a filing date with the first and fifth sessions starting on that date. Acceptance times can follow the close. |
| 12 hours | [Cboe](https://www.cboe.com/tradable_products/vix/vix_historical_data/) | VIX, OVX and GVZ measure options-implied volatility on the S&P 500, USO and GLD, respectively. |
| Daily | [USDA grain transport and export sales](https://www.ams.usda.gov/services/transportation-analysis/gtr-datasets), [origin bids](https://agtransport.usda.gov/d/an4w-mnp7), [FGIS](https://agtransport.usda.gov/d/sruw-w49i) | Weekly totals. Sales cover the current marketing year. Commitments equal accumulated exports plus outstanding sales. Lock 27 measures throughput. The live USACE queue page opens separately. |
| Daily | [EIA refining](https://www.eia.gov/dnav/pet/pet_pnp_wiup_dcu_nus_w.htm), [EIA-930](https://www.eia.gov/electricity/gridmonitor/), [FRED](https://fred.stlouisfed.org/), [WTO](https://qr.wto.org/en/qrs), [Berkshire 13Fs](https://13f.info/manager/0001067983-berkshire-hathaway-inc) | PADD utilization is weekly. Grid demand uses local days with 24 reported hours. CPI is monthly. Policy entries sample the first six notification pages. The 13F comparison uses original filings, EDGAR dates and selected consolidated common shares from 13F.info. It excludes subsequent amendments. |
| Weekly | [EIA-860M](https://www.eia.gov/electricity/data/eia860m/), [Comex Stat](https://comexstat.mdic.gov.br/en/geral), [NASS harvest](https://esmis.nal.usda.gov/publication/crop-progress) | Five largest sampled plants per grid by operating nameplate capacity, monthly Brazilian soybean exports to China under HS 1201 and selected-state harvest progress during the growing season. |

A futures strip uses up to five selected upcoming months quoted on the same date. The calendar spread is the earlier price minus the later price in contract units. The soybean gross processing spread follows the [CME convention](https://www.cmegroup.com/education/courses/introduction-to-grains-and-oilseeds/understanding-soybean-crush). It values 44 lb of meal and 11 lb of soybean oil against one bushel of soybeans using the same month and date. It excludes operating costs.

The briefing uses historical rarity, size, deviation from a seasonal median, freshness and availability of linked evidence. It discounts small starting volumes and limits concentration by category and commodity. A seasonal comparison matches observations within three calendar days in prior years or the same calendar month. Historical comparisons use the same measure and direction, omit overlapping windows, and display commodity dates separately. Observation dates can precede publication. These comparisons cannot establish causation or substitute for a point-in-time trading backtest.

Changed structured inputs are saved locally under `.cache/market-feeds/vintages` with their retrieval times. This history starts with local collection. News, forecasts, alerts from external hazards and continuous quotes are excluded from this archive. The app links to ALFRED for older published revisions. News groups use shared topics and title similarity. Coverage is sampled and links may roll off. A location mentioned in a headline is only a geographic reference.

The site descriptions, ownership percentages and past disruptions are curated with original source links. Theme membership describes a research connection. Ownership, power contracts, regional demand and market prices are independent facts. Review redistribution terms before publishing new bundles.

## Reading a replay

The amber marker identifies a dated report, observation or reference day. The cursor tracks the image date. The dot sits on the latest available quote on or before that date, up to seven calendar days old. Dashed segments join sessions separated by gaps. For example, the August 25, 2024 image uses the August 23 quote. Daily observations can precede the close on the same day.

The layer picker shows how many images are available and the closest date for each instrument. Arrows and playback move between actual observations. With a single image the slider explores prices while the map stays on that image. **Price only** identifies a comparison date without an image in the selected layer.

For NISAR replays, open water is the archive measurement for the selected pass. The event and next-session comparison stays tied to the original event date. When two dates differ, separate links open the event record and the selected pass. The thin outline marks the image bounds. Gaps inside them may reveal background imagery.

The sidebar compares the last available session on or before the marker to the next trading session within seven days. Percentage change is 100 × (later price / earlier price − 1). Before the event the chart compares against the first day shown. From the event onward it compares against the event reference session. Without an event the chart uses the first session of the displayed range. Prices can move for many reasons, including contract rolls. These comparisons measure timing and magnitude. They do not isolate an event's effect, estimate crop damage or predict returns.

For the [São Paulo example](/workspace?mode=markets&commodity=sugar&event=cane-fires&date=2024-08-26), the August 23 and 26, 2024 sugar observations are 18.39 and 19.04 US cents per pound. The 3.53% change spans the weekend. The [IPAM account](https://ipam.org.br/more-than-80-of-the-outbreaks-of-heat-in-sao-paulo-occurred-in-agricultural-areas/) describes thermal detections across August 22–24. A detection is not a measurement of burned area.

## Data and attribution

- The [FAOSTAT production series](https://www.fao.org/faostat/en/#data/QCL) provides 2024 crop tonnage. Energy production in TWh comes from [Our World in Data](https://github.com/owid/energy-data) for 2024. Copper and lithium use 2025 mine output in tonnes from [USGS via Our World in Data](https://ourworldindata.org/grapher/minerals). Shares use each source's world denominator. [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) supplies simplified 1:110m boundaries and representative label points. Small territories can be absent. Blank means no mapped figure. World markers indicate the leading producers.
- The amber crop layer is an adaptation of IFPRI [MapSPAM 2020 v2.2](https://doi.org/10.7910/DVN/SWPENT), released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Opacity varies logarithmically with hectares of physical area per five arc-minute cell. Coffee combines Arabica and Robusta. The oil map adapts [Global Energy Monitor's March 2026 extraction tracker](https://globalenergymonitor.org/projects/global-oil-gas-extraction-tracker/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It shows operating oil-producing fields with exact point locations. Regional layers extend across borders. Both maps are historical context.
- The event catalog in `frontend/src/workspace/markets/events.json` links every account to its source. NISAR passes use the existing app archive. Other views use [NASA GIBS](https://www.earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs) and the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/catalog) collections for Copernicus Sentinel-1 RTC, Sentinel-2 L2A and USGS Landsat Collection 2. Scene identifiers, dates and extents are in `frames.json`. Some layers have a single usable frame. A blank region can mean missing coverage. The basemap outside the image footprint has its own capture dates.
- Compact keys approximate the NASA GIBS [rain rate](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml), [surface temperature](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Land_Surface_Temp.xml) and [soil moisture](https://gibs.earthdata.nasa.gov/colormaps/v1.3/SMAP_Analyzed_Soil_Moisture.xml) palettes. The rain scale is logarithmic. Colors blend with the basemap. [NASA POWER](https://power.larc.nasa.gov/) supplies daily corrected precipitation and two-meter air temperature at the event center. Differences use the same calendar day in 2012–2021 with at least nine valid observations. These point values differ from the satellite map variables.
- The Flask endpoint `/api/markets/<slug>` retrieves ten futures series from Yahoo Finance and daily palm oil and lithium carbonate series from Sina Finance. The symbol, contract description, currency, units, market time where supplied and retrieval time are available in the panel. Quotes may be delayed. New York dates use the America/New_York timezone. Chinese daily records use their supplied session dates. The latest bar can still change. The active workspace checks every two minutes. Each backend process keeps a 90-second cache and falls back to its last successful response or the dated snapshots under `app/data/markets`. Check the quote date when using a fallback. Review display and redistribution rights before publishing new snapshots.

## Investigating supply

Select **Production** at the lower map edge to change the measure. For example, start with [Brazilian sugar exports](http://127.0.0.1:18982/workspace?mode=markets&commodity=sugar&lens=exports), switch to Production, and compare the resulting shares. Select Brazil to see the seasonal balance and mill report. [Trade](http://127.0.0.1:18982/workspace?mode=markets&commodity=sugar&lens=trade&country=BRA) switches to a historical customs product. Rank buyers by weight or sourcing share. Only a selected relationship draws a line. Long links on the globe prioritize the buyer and can continue past the horizon.

Location accepts a country, product, event or combination such as `sugar in Brazil`. Choose a historical price to surface catalog events within seven days in Overview. Open [Hurricane Francine](http://127.0.0.1:18982/workspace?mode=markets&commodity=oil&event=francine&compare=1) to compare contracts and inspect each shutdown bulletin. The report day, satellite image date and trading day may all differ. Selecting a shutdown report chooses the nearest available image. The other direction preserves the actual report date even if an image has no matching report.

The bookmark saves a browser-local copy in **My findings**. It keeps the selection, manually adjusted camera, dates, reference price, source vintages and a separate evidence snapshot. Returning to My findings checks the available quote and, for saved radar scenes, the NISAR record. Supply updates appear after a new data snapshot is installed. No background alerts run. Sharing copies a link to the view. The recipient sees available data at open time. Personal notes and saved prices stay in the notebook.

### What the numbers cover

The table describes the December 16, 2026 baseline. The updater checks publishers on separate schedules. Observation dates and reporting periods differ. Prices use the Markets API. Replays preserve historical evidence. Current balances, economic indicators and trade data are separate from each replay.

| Measure | Source and calculation |
| --- | --- |
| Production and exports | [USDA PSD](https://apps.fas.usda.gov/psdonline/app/index.html#/app/advQuery) for seven agricultural products. Sum reporting units for world volumes including aggregates such as the EU. Rank only matched countries. Use the same commodity, marketing year and mass unit within each comparison. Stocks divided by domestic use excludes exports. [December WASDE](https://www.usda.gov/oce/commodity/wasde/wasde1226.pdf) provides the previous and revised estimates for four products. |
| Mill output | [Brazilian Ministry of Agriculture](https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira) cumulative totals through Sep 30 less Sep 15, for both 2025 and 2026. All four bulletins are linked in the state breakdown. Revisions and rounding can affect the reported difference. The rainfall image samples part of São Paulo. |
| Trade | [UN Comtrade](https://comtradeplus.un.org/) annual 2024 HS data. Export value shares use the sum reported across available exporters including unmapped reporters. Partner detail covers the six largest mapped reporting origins per product. Among buyers with matched totals, dependence is imports from this origin divided by imports from all suppliers, in USD. Net weight is in tonnes. Missing weights sort last. Customs products, local output and futures can differ. Figures omit unreported flows. |
| Ports | [IMF PortWatch](https://portwatch.imf.org/) daily port estimates through Dec 11, 2026. Compare mean daily exports in the last 14 days with the previous 70. The 18 selected ports provide regional context. All cargo contributes. Neither commodity-specific shipments nor actual shipping routes can be inferred. |
| Growing conditions | [ERA5 via Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) precipitation totals and mean temperatures for Nov 11 through Dec 10, 2026 against the same 30 dates in 2016–25 at 24 locations. [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) counts nominal and high-confidence NOAA-20 thermal detections within approximately 50 km, including possible repeats. [Copernicus GDO](https://drought.emergency.copernicus.eu/) reports agricultural drought risk for the Dec 1 interval. Unclassified cells do not establish absence of drought. A local flag marks declines of at least 50% in rainfall or port activity. These are review thresholds, not verified disruptions. |
| Planting and harvest | [FAO Crop Calendar](https://mtdp.fao.org/?tab=crop-calendar) dated windows for covered crop and zone pairs. Missing, invalid and full-year windows are omitted. The Lesotho data request failed and is excluded. No planting dates are inferred from rainfall. |
| Positioning and economy | [CFTC disaggregated futures-only reports](https://www.cftc.gov/MarketReports/CommitmentsofTraders/HistoricalCompressed/index.htm) for nine contracts. Managed-money longs less shorts, ranked as a fraction of open interest against available observations since Jan 2024. [Frankfurter](https://frankfurter.dev/) units of local currency per USD. [World Bank](https://data.worldbank.org/) annual real GDP growth and consumer inflation, latest available 2024 or 2025. Scheduled dates link to each publisher and can change. |
| Disruptions and returns | The eight [BSEE](https://www.bsee.gov/) releases linked in `shutins.json` cover Gulf oil and gas production shut in Sep 10–17, 2024. The chart indexes each contract to 100 at the last available close on or before the event. Returns to sessions one and five are compared with up to 60 preceding absolute moves of the same length ending by that reference close. Overlapping windows, benchmark differences and futures rolls limit interpretation. No attribution or forecast is implied. |

### Market map layers

Choose **Explore map layers** in Overview or use the selector on the map. Only relevant layers appear for each commodity. Pick a marker for its reading, observation date and publisher. Share and My findings preserve the selection, including suppliers, destination, vessel type and local product.

| Layer | What the numbers mean |
|---|---|
| [Import exposure](http://127.0.0.1:18982/workspace?mode=markets&commodity=sugar&lens=exposure&origins=BRA,THA&point=IDN) | Select up to six exporters. Sum each buyer's reported share of import value from those origins for the same year and HS product. A ≥ sign indicates missing partner records. Domestic supply is outside the denominator. Links are schematic. [UN Comtrade](https://comtradeplus.un.org/) |
| [Crop health](http://127.0.0.1:18982/workspace?mode=markets&commodity=soybeans&lens=greenness&point=site19) | [NASA MOD13Q1](https://modis.ornl.gov/documentation.html) 16-day vegetation composites at 24 sample sites. Subtract the mean of the same composite in at least two of the previous three years from median NDVI. At least a quarter of the roughly 4 km sample must be good pixels. Mixed land cover and clouds limit interpretation. Compare [Open-Meteo forecasts](https://open-meteo.com/en/docs) and [US crop ratings](https://esmis.nal.usda.gov/publication/crop-progress) where available. |
| [Grain flows](http://127.0.0.1:18982/workspace?mode=markets&commodity=soybeans&lens=shipments&point=Gulf&buyer=CHN) and crude exports | [USDA inspections](https://agtransport.usda.gov/Exports/Grain-Inspections/sruw-w49i) for soybeans and wheat. Four-week totals and twelve weekly observations by region. Select a declared destination for a schematic link. Inspections do not confirm delivery. [JODI](https://www.jodidata.org/oil/database/overview.aspx) provides monthly crude exports in thousand barrels per day. |
| [Cash vs futures](http://127.0.0.1:18982/workspace?mode=markets&commodity=soybeans&lens=cash&point=Chicago) | Current delivery bids from the [USDA Illinois report](https://www.ams.usda.gov/mnreports/ams_3192.pdf). Basis equals the average cash bid less the settlement for the printed CBOT contract month, in cents per bushel. Markers represent regions. |
| [Hazard overlap](http://127.0.0.1:18982/workspace?mode=markets&commodity=rice&lens=hazards) | Scan up to 18 alerts each for floods, wildfires and tropical cyclones from [GDACS](https://www.gdacs.org/) over 21 days. Intersect available footprints with positive cells in the MapSPAM or GEM display layer. Five arc-minute cell counts approximate overlap. Oil symbols cover several pixels. Counts cannot establish damaged area, facility counts or production losses. |
| [US inventories](http://127.0.0.1:18982/workspace?mode=markets&commodity=gas&lens=storage) and pipeline flows | [EIA gas](https://www.eia.gov/dnav/ng/hist_xls/NW2_EPG0_SWO_R48_BCFw.xls) and [commercial oil](https://www.eia.gov/dnav/pet/hist_xls/WCESTUS1w.xls) versus the same week in five prior years. [ENTSOG](https://transparency.entsog.eu/) physical gas flows at five European entry points in GWh per day, subject to revision. |
| [Chokepoints](http://127.0.0.1:18982/workspace?mode=markets&commodity=oil&lens=maritime) | [IMF PortWatch](https://portwatch.imf.org/) daily vessel counts summarized over 12 weeks. Compare the latest two weeks to the preceding ten at a common rate. Vessel class does not establish the cargo. |
| [Report history](http://127.0.0.1:18982/workspace?mode=markets&commodity=soybeans&lens=releases) | [USDA WASDE](https://esmis.nal.usda.gov/publication/world-agricultural-supply-and-demand-estimates) revisions for the same season. Select a row or chart diamond to inspect a session. Futures changes compare the preceding close with the release-day bar. Missing comparable revisions or price pairs stay absent. The latest bar can change. |
| [Regional production](http://127.0.0.1:18982/workspace?mode=markets&commodity=copper&lens=mining&point=Escondida) | [Cochilco](https://boletin.cochilco.cl/) monthly copper production at three Chilean mines, [Norwegian Offshore Directorate](https://factpages.sodir.no/en/field/TableView/Production/Saleable/Monthly) saleable volumes at seven fields, and [Brazil MAPA](https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira) cumulative sugar output and cane processed by state. Site markers are approximate. |
| [Retail prices](http://127.0.0.1:18982/workspace?mode=markets&commodity=rice&lens=retail&point=PAK) | [WFP via HDX](https://data.humdata.org/organization/wfp) local-currency medians. Hold markets, product, unit and currency constant across the latest and year-earlier month or the previous available month. Intermediate months require the same markets. Compare median benchmark closes for completed months with at least ten sessions. Prices can move independently. |

### Production updates

The Vercel build uses its existing `VITE_API_BASE_URL` for prices, both data bundles and continuous markets. The Fly deployment workflow starts the API and two workers on the existing always-on machine. No workstation, wallet or new market key is required. Keep one machine and one mounted volume. Another independent volume would start another collector.

- `MARKETS_DIR=/app/app-data/markets` enables the scheduler. On first boot it seeds missing bundles from the image. Redeploys preserve the volume. Every 15 minutes the scheduler checks which of 52 source groups are due. It runs one importer at a time, prioritizes frequent checks and limits memory and run time. Cached inputs and revision copies expire after 30 days. Scheduled refreshes pause below 256 MiB of free space.
- `/api/markets/feed.json`, `/api/markets/desk.json` and `/api/markets/universe.json` support conditional requests. During an outage the browser keeps its last good response or loads the dated Vercel snapshot on a cold start. The 12 benchmark archives in `quotes/` refresh independently of requests to `/api/markets/<slug>`. The image contains the initial fallback series.
- `MARKETS_STREAM=1` starts one read-only Hyperliquid collector and enables `/api/pilot/board` and `/api/pilot/history`. A new volume needs an initial backfill. Board responses older than 15 seconds are rejected. Hourly bars, weekend comparisons and sampled positions survive a restart. The raw archive, cache and full sample files have no public routes.
- [Markets status](https://nisar-surface-change.fly.dev/api/markets/status) shows worker ages, source count and failed or overdue checks. The Fly deployment check and hourly **Markets freshness** GitHub workflow verify the stream, recent history and all three bundles. Individual provider failures produce warnings. A stopped worker or unusable stream fails the check independently of NISAR health.
- For recovery, inspect Fly logs for provider, disk or connection failures. The entrypoint restarts exited workers after 60 seconds. Rerunning **Fly Deploy** on main restarts both and preserves the volume. To intentionally disable continuous data, set `MARKETS_STREAM='0'` and pause the corresponding freshness checks. Remove `MARKETS_DIR` as well to revert to static bundles.

### Optional local updater

The browser checks the local bundle on entering Markets and every five minutes while active. **Data updates** shows the last successful check in UTC and any failed checks. Each reading has its own observation date. The repository includes dated `feed.json`, `desk.json` and `universe.json` files. Local static previews serve those files. Production reads the Fly volume. The current commodity benchmark uses a separate API.

Start a single worker from the repository root in a Python 3.11+ environment.

```sh
python -m pip install -r requirements-markets.txt
python -u scripts/market_refresh.py --watch
```

Omit `--watch` for one pass. Use `--force --only cash storage` to check selected feeds immediately. The worker checks for due feeds every 15 minutes until stopped. Restart it after a reboot. The local Windows review uses `.cache/market-feeds/lib` for xlrd and openpyxl. Its process ID and logs are in `.cache/market-feeds/worker.pid`, `updater.log` and `updater-error.log`. Verify the process ID still belongs to the Markets worker before stopping it.

| Check interval | Feeds |
|---|---|
| 2 minutes in active view | Current benchmark, subject to publisher delays and the API's 90-second cache |
| 6 hours | Hazard overlap and seven-day forecast |
| 12 hours | Quote archives, cash bids, energy inventories, CFTC positioning |
| Daily | Pipelines, ports, chokepoints, grain inspections, US crop ratings, WASDE history, release schedules, currency and World Bank indicators, ERA5, FIRMS and drought |
| 3 days | MODIS composites and Brazil mill reports |
| Weekly | WFP prices, field and mine output, JODI crude exports and USDA supply balances |
| 30 days | Annual crop, energy and mineral production, FAO crop calendars and UN Comtrade for the year two years back |

A check can return the same observation. Interrupted Comtrade batches keep complete commodities for up to seven days within the same trade year. The public bundle changes only after the full set passes validation. The updater validates responses and replaces files atomically. Failed checks retain previous data and retry after an hour, or after a day for weekly and monthly jobs. The worker writes all three bundles under `frontend/public/markets`, updates their copies in `frontend/dist` when present and saves quote archives under `app/data/markets`. These file destinations apply to local runs without `MARKETS_DIR`. Direct API quotes continue independently.

Event narratives, selected imagery and historical weather, shutdown and mill examples, site coordinates, boundaries and reference rasters stay tied to their source editions. Updating these requires a deliberate review. Check attribution and redistribution terms for new feeds before publishing.

## Rebuilding the local data

The prepared files are included in the local workspace. No download or Earthdata credentials are required to build the UI. From the repository root, the following optional commands use Python with requests, Pillow and NumPy.

```sh
python scripts/market_geography.py ../output/market-workspace
python scripts/market_land.py ../nisar-surface-change-global-markets/app/data/markets
python scripts/market_observations.py
```

The first command uses a cache of the source tables and boundaries. The second accepts the earlier research export directory containing `crops.npz` and `oil.json`. The third fetches available imagery and weather, reusing downloaded image files. Review the list of scenes and data coverage after regeneration. The browser requests only the active scene and production layers. Run `python -m pytest tests` at the repository root, then `npm run build`, `npm run lint`, `npm test` and `npm run test:browser` in `frontend` against the local API.

## Continuous markets

The world map remains the default. The same workspace URL accepts `space=briefing` or
`space=research`. The map, price charts and source panel share the subject. Use Ctrl K
or Command K to search. Research supports comparisons on the intersection of session dates.
Hover previews a point, while clicking or using the arrow keys selects it. The local
Following list stores saved comparisons and contract alerts on the device. Contract
alerts are evaluated while Following is open. There is no push notification service.

Use Research → Perps for the selected contract’s last trade, mark, reference price,
spread, funding and open interest. A saved contract in My findings reopens that view
without recording a conventional futures price as the contract price. Research →
Weekends pairs the selected market with its dated future. If the market or saved date
has no matching session, choose an available replay explicitly. Gaps indicate hours
without qualifying trades. The difference is measured in percentage points.

For optional local testing with the regular Flask preview on port 18981, install
`requirements-markets.txt` and run this in a separate terminal at the repository root.

```powershell
python scripts/market_pilot.py
```

Then run the local preview from the repository root.

```powershell
Set-Location frontend
npm run build
$env:MARKET_PILOT = "1"
$env:PORT = "18983"
npm run review
```

This preview setting serves the two local snapshots via
`/api/pilot/board` and `/api/pilot/history`. Keep one collector per checkout.
Stop it with Ctrl C. Use `--once` for a historical refresh without streaming.
The ignored `.cache/market-feeds/pilot` directory stays outside the static build.
The regular frontend and Flask API work without the collector.

- Market discovery polls the mainnet HIP-3 directory approximately every three minutes.
  The explicit allowlist protects instrument names, units and reference types. Review both
  `TRACK` and `research.js` before enabling another listing. Delisted markets are excluded.
- One read-only socket receives trades, best bids/offers and asset context. The collector
  writes a local snapshot every two seconds. The active view polls it every four seconds.
  Reconnect resets trade and book state. Historical hourly trade bars refresh hourly.
  Five-minute open-interest and funding samples are retained for up to 2,016 observations.
- A new contract alert requires a recent trade, a fresh two-sided book, a current connection,
  verified metadata and a usable spread. Current preview limits are two minutes for a trade,
  one minute for the book, fifteen seconds for the board and context, six minutes for metadata
  and 30 basis points for the spread. Roll windows and missing futures months pause alerts.
  Thresholds are conservative engineering defaults. They need evaluation for each market.
- Weekend comparisons use last trades from separate Friday 16:00 ET hourly bars.
  The perpetual stops before Sunday 18:00 ET and the dated future uses the first quote
  in the Sunday 18:00 ET bar. Unknown months, mixed rolls and missing observations are
  excluded. NYMEX BZ is a Brent comparator. The first and last bar are never spliced.
  A report or satellite pass marks timing only. The HIP-4 WTI panel displays the Yes book
  of a separate outcome tied to the XYZ perpetual. It supplies no independent confirmation.

Review specifications, roll behavior and display permissions before adding new contracts. Where a reference cannot be verified, month-dependent alerts stay paused.
See [Hyperliquid streaming](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions),
[XYZ specifications](https://docs.trade.xyz/perpetuals/specifications-and-schedules/specification-index/),
[roll schedules](https://docs.trade.xyz/perpetuals/specifications-and-schedules/roll-schedules/) and
[oracle methodology](https://docs.trade.xyz/perpetuals/mechanics/oracle-price/).
