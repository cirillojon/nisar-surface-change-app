// Same bundled-route mix as the four-worker QA run. All traffic is loopback.
"use strict";

const http = require("node:http");
const { performance } = require("node:perf_hooks");
const port = Number(process.argv[2]);
const batches = Number(process.argv[3] || 4);
const routes = [
  "sites", "stories", "landchange", "sites/1", "sites/2/chain",
  "stories/okavango-flood-pulse", "findings/sylhet-haor-floods", "stories/feed?limit=6",
  "scenes/punjab-crop-cycles/2025-11-21.webp", "nisar/coverage-map/grid?product=GCOV&metric=passes",
  "stories/jamuna", "sites/5", "sites/6/chain", "health", "nisar/products",
  "stories/mexico-city-subsidence/export.geojson", "tools", "stories/etna",
  "scenes/columbia-basin-crops/2026-10-29.webp",
  "nisar/coverage-map/grid?product=GUNW&metric=days_since&window=cumulative",
];

function request(route, id) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const req = http.get({
      host: "127.0.0.1", port, path: "/api/" + route, agent: false,
      headers: { "Accept-Encoding": "gzip", "X-Request-ID": id },
    }, res => {
      let bytes = 0;
      res.on("data", chunk => { bytes += chunk.length; });
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode !== 200 || !bytes || res.headers["x-request-id"] !== id) {
          return reject(new Error(`${route} status=${res.statusCode} bytes=${bytes} id=${res.headers["x-request-id"]}`));
        }
        resolve(performance.now() - start);
      });
    });
    req.setTimeout(15_000, () => req.destroy(new Error("Request timeout on " + route)));
    req.on("error", reject);
  });
}

function times(rows) {
  const sorted = rows.slice().sort((a, b) => a - b);
  const percentile = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(2);
  return { n: rows.length, p50_ms: percentile(0.5), p95_ms: percentile(0.95),
    p99_ms: percentile(0.99), max_ms: percentile(1) };
}

async function phase(name, concurrency, n) {
  let next = 0;
  const elapsed = new Array(n);
  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < n) {
      const i = next++;
      elapsed[i] = await request(routes[i % routes.length], name + "-" + i);
    }
  }));
  const rps = +(1000 * n / (performance.now() - start)).toFixed(1);
  const summary = { name, concurrency, rps, ...times(elapsed) };
  console.error(JSON.stringify(summary));
  return { ...summary, routes: Object.fromEntries(routes.map((route, i) =>
    [route, times(elapsed.filter((_, j) => j % routes.length === i))])) };
}

(async () => {
  const report = [await phase("warmup", 4, 100)];
  // Multiple batches deliberately span worker recycling.
  for (let i = 1; i <= batches; i++) report.push(await phase("mixed-" + i, 200, 3000));
  report.push(await phase("recovery", 4, 400));
  console.log(JSON.stringify(report));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
