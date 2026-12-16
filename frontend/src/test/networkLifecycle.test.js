import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../services/api.js";
import { granulesQuery, orbitQuery, siteQuery, sme2SceneQuery, coverageMapGridQuery } from "../services/queries.js";
import { loadImage, LOAD_TIMEOUT_MS } from "../services/imageCache.js";

const adapter = api.defaults.adapter;
afterEach(() => {
  api.defaults.adapter = adapter;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("cancels obsolete reads at the Axios transport", async () => {
  const client = new QueryClient();
  const signals = [];
  api.defaults.adapter = ({ signal }) => new Promise((_, reject) => {
    signals.push(signal);
    signal.addEventListener("abort", () => reject(new Error("cancelled")));
  });
  const bbox = [1, 2, 3, 4];
  const queries = [
    siteQuery(7), granulesQuery({ bbox, product: "GCOV" }), orbitQuery({ start: "2026-01-01", end: "2026-01-02" }),
    sme2SceneQuery({ granule: "test", bbox }), coverageMapGridQuery({ month: "2026-01" }),
  ];
  const jobs = Promise.allSettled(queries.map((q) => client.fetchQuery(q)));
  await vi.waitFor(() => expect(signals.length).toBe(queries.length));
  expect(signals.every((s) => !s.aborted)).toBe(true);
  await client.cancelQueries();
  expect(signals.every((s) => s.aborted)).toBe(true);
  expect((await jobs).every((job) => job.status === "rejected")).toBe(true);
  client.clear();
});

it("shares a pending frame, retries failures and hung decodes, and evicts old entries", async () => {
  vi.useFakeTimers();
  const frames = [];
  vi.stubGlobal("Image", class {
    constructor() { frames.push(this); }
  });
  const failed = loadImage("retry");
  expect(loadImage("retry")).toBe(failed);
  frames[0].onerror();
  await failed;
  const stalled = loadImage("retry");
  expect(stalled).not.toBe(failed);
  frames[1].decode = () => new Promise(() => {});
  frames[1].onload();
  await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS);
  await stalled;
  const loaded = loadImage("retry");
  frames[2].onload();
  await loaded;
  expect(loadImage("retry")).toBe(loaded);
  for (let i = 0; i < 140; i++) {
    const next = loadImage("frame" + i);
    frames.at(-1).onload();
    await next;
  }
  const next = loadImage("retry");
  expect(next).not.toBe(loaded);
  frames.at(-1).onload();
  await next;
});
