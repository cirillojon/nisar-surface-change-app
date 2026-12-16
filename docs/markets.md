# Markets in the NISAR workspace

Open `/workspace?mode=markets` or choose Markets in the workspace. Select a country on the map, a commodity in the header, or an event in the sidebar. Amber diamonds on a price chart open replays. The All range includes older events. The share link stores the selected data, view, range and date. It does not pin prices, camera angles or a copy of the data.

Events opens with the selected commodity. Choose **All commodities** to explore the full catalog. An arrow beside a commodity name indicates that opening the event will switch benchmarks. The chart stays on the selected benchmark until you choose an event. A numbered diamond groups events that overlap at the current zoom.

On phones, **Explore** or **Details** opens the panel. Choose **Done** or press Escape to return to the map. The Markets tab also toggles the panel. In landscape the price chart starts collapsed. In 3D, heading and tilt controls temporarily use the chart space. Rotation refits the view until you manually move the map. Use **Fit study area** to restore the frame or **World** to leave a replay.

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

## Rebuilding the local data

The prepared files are included in the local workspace. No download or Earthdata credentials are required to build the UI. From the repository root, the following optional commands use Python with requests, Pillow and NumPy.

```sh
python scripts/market_geography.py ../output/market-workspace
python scripts/market_land.py ../nisar-surface-change-global-markets/app/data/markets
python scripts/market_observations.py
```

The first command uses a cache of the source tables and boundaries. The second accepts the earlier research export directory containing `crops.npz` and `oil.json`. The third fetches available imagery and weather, reusing downloaded image files. Review the list of scenes and data coverage after regeneration. The browser requests only the active scene and production layers. Run `python -m pytest tests` at the repository root, then `npm run build`, `npm run lint`, `npm test` and `npm run test:browser` in `frontend` against the local API.
