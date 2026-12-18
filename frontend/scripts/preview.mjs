/** Local production preview for browser checks. Run after npm run build. */
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer, request } from "node:http";
import { extname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const dist = await realpath(fileURLToPath(new URL("../dist/", import.meta.url)));
const port = Number(process.env.PORT || 18982);
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".map": "application/json", ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".wasm": "application/wasm", ".woff": "font/woff", ".woff2": "font/woff2",
  ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".glb": "model/gltf-binary", ".ktx2": "image/ktx2",
};

function proxy(req, res, path) {
  const upstream = request({
    hostname: "127.0.0.1", port: 18981, path, method: req.method,
    headers: { ...req.headers, host: "127.0.0.1:18981" },
  }, response => {
    res.writeHead(response.statusCode, { ...response.headers, "cache-control": "no-store" });
    response.on("error", () => res.destroy());
    response.pipe(res);
  });
  upstream.on("error", () => {
    if (res.headersSent) res.destroy();
    else res.writeHead(502).end("Local API unavailable");
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}

createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (process.env.MARKET_PILOT === "1" && /^\/api\/pilot\/(board|history)$/.test(url.pathname)) {
      const file = fileURLToPath(new URL("../../.cache/market-feeds/pilot/" + url.pathname.split("/").pop() + ".json", import.meta.url));
      await stat(file);
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      const stream = createReadStream(file);
      if (req.headers["accept-encoding"]?.includes("gzip")) {
        res.setHeader("Content-Encoding", "gzip");
        await pipeline(stream, createGzip(), res);
      } else await pipeline(stream, res);
      return;
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return proxy(req, res, url.pathname + url.search);
    }
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    const path = decodeURIComponent(url.pathname);
    const candidate = resolve(dist, extname(path) ? "." + path : "index.html");
    if (!candidate.startsWith(dist + sep)) return res.writeHead(404).end();
    const file = await realpath(candidate);
    if (!file.startsWith(dist + sep) || !(await stat(file)).isFile()) return res.writeHead(404).end();
    const type = mime[extname(file).toLowerCase()] || "application/octet-stream";
    const compressible = /^(text\/|application\/(json|xml|wasm)|image\/svg)/.test(type);
    const gzip = compressible && (req.headers["accept-encoding"] || "").split(",").some(token =>
      /^\s*gzip\s*(?:;\s*q\s*=\s*(?:1(?:\.0*)?|0\.\d*[1-9]\d*))?\s*$/i.test(token));
    res.setHeader("Content-Type", type);
    if (compressible) res.setHeader("Vary", "Accept-Encoding");
    if (gzip) res.setHeader("Content-Encoding", "gzip");
    if (req.method === "HEAD") return res.end();
    const input = createReadStream(file);
    if (gzip) await pipeline(input, createGzip(), res);
    else await pipeline(input, res);
  } catch (error) {
    if (res.headersSent || res.destroyed) return;
    if (error instanceof URIError || error.code === "ERR_INVALID_ARG_VALUE") return res.writeHead(400).end();
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return res.writeHead(404).end();
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Preview at http://127.0.0.1:${port} with local API on 18981`);
});
