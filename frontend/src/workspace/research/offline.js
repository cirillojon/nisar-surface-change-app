import { api, API_BASE, assetUrl } from "../../services/api.js";
import { validInvestigationView } from "../investigation.js";
import { SEARCH_LIMIT } from "../../components/catalog/useCatalogSearch.js";
import { measure } from "./measure.js";

const PINNED = "nisar-saved-v1";
const RECENT = "nisar-recent-v1";
const INDEX = "/__offline/investigations-v1";
const API = new URL(API_BASE || "/", location.href).origin;
const SHELL = ["/workspace", "/api/change-types", "/api/sites?limit=500", "/api/nisar/products", "/api/landchange", "/api/stories"];
export const supported = () => import.meta.env.PROD && !!navigator.serviceWorker && !!window.caches;

function resources() {
  return performance.getEntriesByType("resource").map((r) => new URL(r.name))
    .filter((u) => u.origin === location.origin && /^\/(assets|fonts)\/.*\.(js|css|woff2?)$/.test(u.pathname))
    .map((u) => u.href);
}

function urlOf(path) {
  const url = new URL(path.startsWith("/api/") ? assetUrl(path) : path, location.href);
  if (url.origin !== location.origin && url.origin !== API) throw new Error("Only app-hosted evidence can be saved.");
  return url.href;
}

async function cacheFiles(cache, files, overwrite = false) {
  const queue = [...new Set(files.filter(Boolean).map(urlOf))];
  const work = async () => {
    while (queue.length) {
      const url = queue.shift();
      const cacheKey = new Request(url, { credentials: "omit" });
      if (!overwrite && await cache.match(cacheKey)) continue;
      const immutable = /^\/(assets|fonts)\//.test(new URL(url).pathname);
      const cached = immutable && await caches.match(cacheKey, { cacheName: RECENT });
      const response = cached || await fetch(cacheKey, { cache: immutable ? "force-cache" : "default" });
      if (response.status !== 200 || response.redirected || (new URL(url).pathname !== "/workspace" && response.headers.get("content-type")?.includes("text/html"))) {
        throw new Error("Part of this record could not be downloaded.");
      }
      await cache.put(cacheKey, response);
    }
  };
  await Promise.all([work(), work(), work()]);
}

let installation;
async function workerReady() {
  let timer;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("This browser did not enable offline access.")), 15000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

export function prepareOffline() {
  if (!supported()) return;
  installation ??= navigator.serviceWorker.register("/sw.js?api=" + encodeURIComponent(API))
    .then(workerReady)
    .then(async () => {
      const recent = await caches.open(RECENT);
      // Requests during the initial navigation precede clients.claim().
      const initial = performance.getEntriesByType("resource").map((r) => new URL(r.name))
        .filter((u) => u.origin === API && /^\/api\/(scenes|sites)\//.test(u.pathname))
        .slice(-30).map((u) => u.href);
      await cacheFiles(recent, [...SHELL, ...resources()]);
      await cacheFiles(recent, initial);
    }).catch((error) => {
      installation = undefined;
      throw error;
    });
  return installation;
}

export async function savedViews() {
  const cache = await caches.open(PINNED);
  const response = await cache.match(INDEX);
  if (!response) return [];
  const list = await response.json();
  if (!Array.isArray(list) || !list.every((item) => validInvestigationView(item?.view) && typeof item.title === "string")) {
    throw new Error("The stored view index is unreadable.");
  }
  return list;
}

export function evidenceFiles(ws) {
  const { view } = ws.draft;
  const { site, landSite, story } = ws.v;
  const files = [...SHELL, ...resources()];
  if (site) files.push("/api/sites/" + site.id, "/api/sites/" + site.id + "/chain", site.footprint?.image_url);
  if (story) files.push("/api/stories/" + story.slug);
  const earlier = site && !view.from && measure(site, undefined, view.date).a?.date;
  for (const s of site?.scenes ?? landSite?.passes ?? []) {
    if ([view.from, view.to, view.date, earlier].includes(s.date)) files.push(s.image_url, s.hh_url);
  }
  if (view.catalog) {
    const { product, start, end } = view.catalog;
    const bbox = ws.catalog.target.bbox.join(",");
    if (!ws.catalog.view.sharp) {
      files.push(api.getUri({ url: "/api/nisar/granules", params: { bbox, product, start, end, limit: SEARCH_LIMIT } }));
    }
    const { mapLayers, day, scenes } = ws.catalog.view;
    const raw = scenes?.find((s) => s.date === day?.date)?.image_url;
    if (raw?.startsWith("/api/")) files.push(raw);
    for (const tile of mapLayers?.tiles ?? []) {
      if (tile.url && urlIsScene(tile.url)) files.push(tile.url);
    }
    if (product === "SME2") {
      const granules = view.catalog.mode === "mosaic" ? ws.catalog.results.granules : day?.granules.map((it) => it.granule) ?? [];
      for (const { title: granule } of granules) {
        const scene = ws.data.queryClient.getQueryData(["sme2-scene", granule, bbox]);
        if (!scene?.images) continue;
        files.push(api.getUri({ url: "/api/nisar/sme2/scene", params: { granule, bbox } }), ...Object.values(scene.images));
      }
    }
  }
  return files;
}

function urlIsScene(path) {
  const url = new URL(path, location.href);
  return url.origin === API && /^\/api\/(scenes|nisar\/sme2\/images)\//.test(url.pathname);
}

async function writeSnapshot(ws, researchBundle) {
  const { view, title, evidence } = ws.draft;
  if (!validInvestigationView(view)) throw new Error("Select a complete investigation first.");
  await prepareOffline();
  const cache = await caches.open(PINNED);
  const profile = view.line && ws.data.queryClient.getQueryData(["profile-job", JSON.stringify(view.line)]);
  const completed = profile && (ws.data.queryClient.getQueryData(["profile", profile.id]) ?? profile);
  if (view.line && !completed?.result) throw new Error("Wait for the height profile to finish before saving.");
  await cacheFiles(cache, [...evidenceFiles(ws), researchBundle], true);
  const list = await savedViews();
  const entry = { title, view, evidence, saved: new Date().toISOString(), profile: completed?.result };
  const next = [entry, ...list.filter((item) => JSON.stringify(item.view) !== JSON.stringify(view))];
  await cache.put(INDEX, Response.json(next));
  return next;
}

export function saveOffline(ws, researchBundle) {
  const save = () => writeSnapshot(ws, researchBundle);
  return navigator.locks ? navigator.locks.request(PINNED, save) : save();
}

export async function clearOffline() {
  await Promise.all([caches.delete(PINNED), caches.delete(RECENT)]);
  installation = undefined;
}
