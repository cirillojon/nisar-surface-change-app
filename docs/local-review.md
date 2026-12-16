# Local production review

## Review the map workspace

Use the [local production preview](http://127.0.0.1:18982/workspace?mode=stories). The values below come from the bundled NISAR observations. A later data refresh or reprocessing can change them. **Preview** in a report refers to a proposed selection of dates. It uses the same data as the map.

### Check the Sylhet comparison

1. Open **Sylhet haor basin** from **Stories**. On a phone use **Story** to reopen the panel. The story and map should agree. Open water fell from **53.3% on July 14** to **13.7% on November 11, 2026**, a drop of 39.6 percentage points. The July pass is provisional. The estimate covers the part imaged on all 12 passes, or 83.1% of the box.
2. Choose **Jul 14** in the story. The earlier radar image should appear, with **Viewing Jul 14** beside the unchanged comparison. Open **What changed?** and check that **From** is July 14 and **To** is November 11. Close the report. Select **Share**, check **Image on map** and open the copied link in a new tab. It should restore the July image and the July–November result together.
3. In the original tab, choose **Nov 11** and zoom in. In **What changed?**, choose **Previous comparable pass**. Check the **Preview** label. October 18 to November 11 gives a 3.5-point drop. October 30 used a different radar mode. **Share this result** should send the October–November comparison. Close both dialogs and confirm that the original map still shows the 39.6-point drop.
4. Repeat step 3 and choose **Apply dates to map**. Zoom and center should hold. Choose **Jul 14** in the story again. The map should show July while the edited October–November result stays at 3.5 points. **Share** should preserve that combination. **Story options** should still identify the story evidence by its own dates.
5. Open **Edit dates** to check the two applied dates, pass quality and radar mode warnings. Choose **Done** and confirm the pair remains. Open it again and choose **Clear pair**. With November 11 as the end date the story comparison returns. In **What changed?**, try **Full record** for the 21.2-point drop from June 20 and **Story dates** to return to July 14.

### Check the map tools

1. On the 2D map, open **Layers**. Check the water threshold, adjust opacity and change the background. The radar dates should stay the same. Close **Layers** and check the **Key**. Try **Swipe**, move the divider with the mouse or arrow keys, and switch between **Before** and **After**. Press Escape to close the comparison controls.
2. Use **Focus map** and **Measure**. Try two points, then switch to **Area** and mark opposite corners of a rectangle. Escape dismisses the sketch. Press Escape again to restore the panels. The study result should stay unchanged. **Recenter** fits the selection back into view.
3. Open [Anak Krakatau](http://127.0.0.1:18982/workspace?mode=investigate&place=anak-krakatau&compare=2026-09-18%2C2026-09-30%2Cchange). Compare **View radar images** with **Show the change map**. Read **Reported event** separately from the measured change. The radar difference alone cannot establish its cause.
4. With the change map visible, select **Show 14 counted pixels** and **Frame cluster**. A dashed box should surround the 14 pixels on the west coast that count toward 0.39% of 3,553 eligible pixels. **Show full layer** should restore the surrounding differences. Return to **Show counted pixels** and choose **Locate strongest** to check a smoothed change of +5.80 dB and separate grid readings.
5. Open **Share** with a point selected. Check the link in another tab with **Include my inspection** enabled and disabled. Only the first should restore the counted layer and selected point. Repeat with the **Swipe** divider moved. Compare **This framing** with **Fit study area**. The readings should stay the same. Exit the inspection before switching to **3D** to check a tilted camera.
6. Use **Save view** to save two maps to one story. Type a saved title, a place name or coordinates such as `24.885, 91.82` in **Find a place**. Check the search preview before opening it. In **My findings**, choose **Present story** and step between maps with the arrow keys.

## Try the investigation tools

Open the [Sylhet study on October 30](http://127.0.0.1:18982/workspace?mode=investigate&site=sylhet-haor-floods&date=2026-10-30). On a phone, choose **Details** to see the tools.

1. Choose **What changed?**. The previous compatible pass is October 6. The estimated open-water share dropped from 37.6% to 15.0% over the common 83.1% of the study area. The report expresses that as a decrease of 22.6 percentage points. Expand **Source granules** for the record IDs.
2. Close the report and open **Research tools**. Choose **Compare places** and try Sylhet, Mexico City and Kīlauea. Narrow the date window. Each column keeps its own units and actual pass dates. Choose **View pair on map** to see the full images.
3. Return to [Sylhet on October 30](http://127.0.0.1:18982/workspace?mode=investigate&site=sylhet-haor-floods&date=2026-10-30). Open **Research tools**, select **Watch this area**, then confirm the watch in the dialog. The November 11 pass is newer than the October 30 selection. Review the pass and choose **Mark reviewed**. Published sites compare against the app’s record. Drawn boxes query the catalog on return, reconnect or manual refresh. No background service sends notifications.
4. Open **Edit dates** and drag the slider, or change the image layer in **Layers**. Try **Undo**, **Redo** and **Map history**. This tab remembers the last 30 configurations and groups rapid slider movements together.
5. Choose **Share**. Check **Map settings, sources and capture time**, optionally include notes, then open the copied link in a new tab. Anyone with the link can read the selected location and included text. A localhost link works on this computer. To transfer saved work to another device, use a notebook backup.
6. Save a view, open [My findings](http://127.0.0.1:18982/workspace?mode=mine), then choose **Export backup**. The JSON includes findings, notes, stories, deleted items and their relationships. **Import backup** merges the records and retains conflicting versions. Try deleting and restoring a finding. If saving fails, export the in-memory copy before closing the tab. Watches, browser history and downloaded imagery stay in this browser.
7. Open **Research tools**, choose **Offline** and select **Save for offline use**. Wait for confirmation before disconnecting. Reload the workspace and open the saved view. The recent cache is bounded and browsers can evict site data. A saved record includes selected app-hosted passes and available evidence. Completed profiles can reopen without a processing job. Third-party imagery, terrain and live catalog calls need a network connection.
8. From the [world map](http://127.0.0.1:18982/workspace?mode=investigate), choose **3D**. Drag the globe and try the markers. The overview uses Three.js. Selecting a site, zooming in further or choosing **Detailed globe** loads the full Cesium engine. A focused investigation can go straight to that heavier view.

### Reading the comparisons

The study report compares validated units from the same product and compatible acquisition mode. Open-water comparisons require a sufficient shared footprint. A change is flagged only when it exceeds twice the median magnitude from at least four earlier pairs at the same interval, with a nonzero median and a difference above the available footprint uncertainty. The flag is descriptive. It does not establish statistical significance or causation.

Gallery images use the existing HH change map. Eligible pixels have measurements on both dates and exclude likely water below −18 dB on both. The displayed share counts changes above 4 dB in magnitude after smoothing and any selected median correction. Vertical displacement assumes negligible horizontal movement. Missing and incompatible data are reported separately.

### What the automated checks measure

The browser suite checks home transfer sizes on a fresh 1440 × 900 and 390 × 844 viewport, including the document, compressed same-origin responses and transfer overhead. The limits are 4 MB and 2 MB. A separate 2 MB limit covers decoded JavaScript added on the first switch to the world overview. Detailed Cesium remains a separate on-demand download of roughly 3.98 MB of JavaScript before compression. API latency covers the local route mix specified below. NASA service outages use deterministic fixtures.

The Playwright review compares rendered reports at 320, 390 and 1280 pixels with the checked-in PNGs. Review any screenshot differences before updating the baselines. The local preview and CI use disposable data and disable rate limits for repeatable testing.

## Reproduce the checks

Use Docker with Linux containers, Python 3.11 or later and Node.js 22. Run these commands from the repository root. No Earthdata login, paid service or deployment credentials are needed.

## Check the API image

```sh
docker build -t nisar-api:ci .
python scripts/check_production.py --image nisar-api:ci --report production-results.json
```

The checker runs a disposable copy with one CPU, 2 GiB of memory, four synchronous Gunicorn workers and the bundled SQLite database. Rate limits are disabled for these local checks. Requests go to a randomly allocated loopback port. Stop other load tests before measuring.

* The load client checks HTTP responses, nonempty bodies and request IDs across 20 local routes. After warm-up, **each of four batches of 3,000 requests at 200 in flight must have p95 below 1,000 ms**. The report includes per-route timings, batch throughput and recovery.
* The catalog check compares site observations with the bundled source and CSV files. It compares findings with their GeoJSON and tool results, reads the scene images and reconstructs every heatmap cell from the source arrays.
* A separate network-disabled container runs migrations and exercises worker concurrency. The catalog delay and profile computation are simulated. Four and eight simultaneous coverage requests must leave the health and data routes responsive. A single slow product must return partial results at the 15-second deadline. Four concurrent submissions for each of 24 lines must start exactly 24 computations.

To isolate API latency from Docker Desktop's host port forwarding, run the client in another container on the API's loopback interface. For a longer run use ten batches. Record which client location you used when comparing results.

```sh
docker pull node:22-bookworm-slim
python scripts/check_production.py --image nisar-api:ci --node-image node:22-bookworm-slim --batches 10 --report production-soak.json
```

The live health route and external lookups bypass the bundled response cache. Cached database results require SQLite and refresh on commits. Map, gallery, story and driver files are checked on each applicable read. Citations refresh each day. The Gunicorn master loads the shared map arrays before forking and workers recycle after 1,000–3,000 requests by default. Set `MAX_REQUESTS` and `MAX_REQUESTS_JITTER` to change those limits.

## Review the browser build

Start a fresh local API in a separate terminal. Leave it running during the review. Stop it with Ctrl+C.

```sh
docker run --rm -p 127.0.0.1:18981:8880 -e FLASK_ENV=production -e ALLOWED_ORIGINS=http://127.0.0.1:18982 -e RUN_INPROC_WORKER=0 -e RATELIMIT_ENABLED=false nisar-api:ci
```

Wait for [health](http://127.0.0.1:18981/api/health) to show a positive site count. Keep `VITE_API_BASE_URL` empty so browser requests use the local proxy. Then run the following commands.

```sh
cd frontend
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Playwright starts the local preview automatically. For manual checks, run `node scripts/preview.mjs` from `frontend` and open [the preview](http://127.0.0.1:18982/). It serves the compiled `dist` directory with gzip for supported assets, disables browser caching for repeat measurements and forwards `/api` to port 18981. Rebuild after changing frontend source files.
