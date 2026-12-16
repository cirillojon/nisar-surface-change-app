// Only public workspace assets and successful read responses. No basemap tiles,
// private requests, live job polling, third-party imagery or write replay.
const recent = "nisar-recent-v1";
const pinned = "nisar-saved-v1";
const origin = self.location.origin;
const backend = new URL(self.location.href).searchParams.get("api") || origin;
const shell = new URL("/workspace", origin).href;

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function category(url, request) {
  if (url.origin === origin) {
    if (["/earth/opening/surface-1280.webp", "/earth/mobile/surface-2048.webp"].includes(url.pathname)) return "asset";
    if (request.mode === "navigate" && /^\/workspace\/?$/.test(url.pathname)) return "shell";
    if (/^\/(assets|fonts)\/.+\.(js|css|woff2?|svg|png)$/.test(url.pathname)) return "asset";
  }
  if (url.origin !== backend) return null;
  if (/^\/api\/(scenes\/|sites(?:\/|$)|stories(?:\/|$)|change-types$|landchange$|nisar\/products$)/.test(url.pathname)) return "record";
  // Only fall back to these when someone deliberately saved their area.
  if (/^\/api\/(area-context|nisar\/(granules|coverage|browse-bounds|sme2\/(scene|images\/.+\.webp)))$/.test(url.pathname)) return "chosen";
  return null;
}

async function remember(key, response) {
  const cache = await caches.open(recent);
  await cache.put(key, response);
  const keys = await cache.keys();
  if (keys.length > 180) await Promise.all(keys.slice(0, -180).map((k) => cache.delete(k)));
}

async function stored(key) {
  return await caches.match(key, { cacheName: pinned }) ?? await caches.match(key, { cacheName: recent });
}

async function respond(event, kind) {
  const req = event.request;
  const key = kind === "shell" ? shell : req;
  // Vite's content hashes make these files safe to reuse. Dynamic records
  // still go to the network first whenever a connection is available.
  const hashed = kind === "asset" && new URL(req.url).pathname.startsWith("/assets/");
  if (hashed || !self.navigator.onLine) {
    const hit = await stored(key).catch(() => null);
    if (hit) return hit;
  }
  let result;
  try {
    result = await fetch(req);
  } catch (error) {
    if (req.signal.aborted) throw error;
    const saved = await stored(key);
    if (!saved) throw error;
    if (event.clientId && (kind === "record" || kind === "chosen")) {
      const client = await self.clients.get(event.clientId);
      client?.postMessage({ type: "nisar-cached" });
    }
    return saved;
  }
  if (kind !== "chosen" && result.status === 200 && !result.redirected && result.type !== "opaque") {
    event.waitUntil(remember(key, result.clone()).catch(() => {}));
  }
  return result;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("authorization") || req.headers.has("range")) return;
  if (req.mode === "navigate" && req.url === origin + "/") {
    event.respondWith(fetch(req).catch(async (error) => {
      if (await stored(shell)) {
        return Response.redirect(shell + "?mode=investigate");
      }
      throw error;
    }));
    return;
  }
  const kind = category(new URL(req.url), req);
  if (kind) event.respondWith(respond(event, kind));
});
