import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import { marketLink } from "../services/marketLink.js";
import {
  buildDesk,
  deskView,
  inspectionWindows,
  seasonal,
  clusterNews,
  routeHome,
  rankSignals,
  analogs,
  pct,
  themes,
  titleOf,
} from "../workspace/markets/deskModel.js";
import { snapshot, alertFor } from "../workspace/markets/useFollowing.js";
import { marketView } from "../workspace/markets/model.js";

const doc = JSON.parse(readFileSync("public/markets/desk.json", "utf8"));
const records = { ...JSON.parse(readFileSync("public/markets/feed.json", "utf8")).data, ...doc.data };
const asOf = doc.sources.inspections.success.slice(0, 10);
const model = buildDesk(records, asOf);

test("four-week destination bridge balances every tonne without using overlapping weeks", () => {
  const dates = [
    "2026-10-22",
    "2026-10-29",
    "2026-11-05",
    "2026-11-12",
    "2026-11-19",
    "2026-11-26",
    "2026-12-03",
    "2026-12-10",
  ];
  const rows = dates.map((d, i) => [d, i < 4 ? 20 : 14, i < 4 ? 10 : 4]);
  const [r] = inspectionWindows(rows);
  expect(r.prev.total).toBe(80);
  expect(r.now.total).toBe(56);
  expect(r.now.rest).toBe(40);
  expect(r.contribution).toBe(100);
  expect(inspectionWindows([...rows.slice(0, 4), ...rows.slice(5), ["2026-12-17", 14, 4]])).toHaveLength(0);
  expect(pct(10, 0)).toBeNull();
});
test("real FGIS four-week totals reconcile with the separate regional destination summaries", () => {
  for (const id of ["soybeans", "wheat"]) {
    const sites = records.shipments.filter((s) => s.id === id);
    const day = sites[0].days.at(-1);
    const match = inspectionWindows(records.inspections[id]).find((s) => s.now.day === day);
    if (!match || doc.sources.inspections.through !== day) continue;
    const total = sites
      .flatMap((r) => Object.values(r.dest))
      .flatMap((a) => a.slice(-4))
      .reduce((a, b) => a + b, 0);
    expect(match.now.total).toBe(total);
    expect(match.now.china + match.now.rest).toBe(total);
  }
});
test("seasonal median matches weeks across leap years without backfilling missing years", () => {
  const series = [
    ["2018-01-04", 999],
    ["2020-03-05", 6],
    ["2021-03-04", 7],
    ["2022-02-24", 200],
    ["2023-03-03", 8],
    ["2024-03-06", 10],
  ];
  const r = seasonal(series, 5);
  expect(r.prior.map((a) => a[1])).toEqual([8, 7, 6]);
  expect(r.median).toBe(7);
  expect(r.difference).toBeCloseTo(42.857, 2);
  expect(seasonal(series.slice(-3))).toBeNull();
});
test("briefing has diverse categories, sensible cutoff and a baseline for historical comparisons", () => {
  expect(model.brief.length).toBe(5);
  expect(new Set(model.brief.map((x) => x.group)).size).toBe(5);
  expect(rankSignals(model.catalog, "2100-01-01")).toHaveLength(0);
  for (const series of Object.values(model.catalog)) {
    expect(Number.isFinite(series.lat) && Number.isFinite(series.lon)).toBeTruthy();
    expect(series.day).toBe(series.series.at(-1)[0]);
    for (const r of analogs(series)) expect(r.day < series.day).toBeTruthy();
  }
  for (const item of Object.values(themes)) for (const k of item[4]) expect(titleOf(k, model)).toBeTruthy();
});
test("real quoted months stay ordered and lookups match one-date crush components", () => {
  const s = records.strips.soybeans;
  expect(s.curve.length).toBeGreaterThanOrEqual(2);
  expect(s.curve.map((r) => r[0])).toEqual(s.curve.map((r) => r[0]).sort());
  for (const [, value, beans, meal, oil] of s.crush)
    expect(value).toBeCloseTo(meal * 0.022 + oil * 0.11 - beans / 100, 3);
  expect(records.macro.CUSR0000SAF11.length).toBeGreaterThan(12);
  expect(Object.keys(model.plants).length).toBeGreaterThanOrEqual(40);
});
test("cluster syndicated stories without merging regions or different dates", () => {
  const a = {
    title: "Brazil copper supply losses weigh on global prices",
    url: "https://a.test/a",
    publisher: "Alpha",
    tags: ["copper"],
    at: "2026-12-10T00:01:00Z",
  };
  const groups = clusterNews([
    a,
    { ...a, url: "https://b.test/b", publisher: "Beta" },
    { ...a, url: "https://c.test/c", title: a.title.replace("Brazil", "Chile") },
    { ...a, url: "https://d.test/d", at: "2026-12-01T00:01:00Z" },
    { ...a, url: "javascript:alert(1)" },
  ]);
  expect(groups).toHaveLength(3);
  expect(groups[0].items).toHaveLength(2);
  expect(groups[0].code).toBe("BRA");
});
test("first subscription, threshold and disclosure alerts are independent", () => {
  const item = { id: "copper", focus: "BHP", threshold: 3 };
  const before = { securities: { BHP: [["2026-12-01", 50]] } };
  item.seen = snapshot(item, model, before);
  const after = {
    securities: { BHP: [["2026-12-02", 51]] },
    filings: { BHP: { reports: [{ accession: "12" }] } },
  };
  const latest = snapshot(item, model, after);
  expect(alertFor(item, latest).updates).toEqual(["filing"]);
  expect(alertFor({ ...item, initial: true }, latest).updates).toEqual([]);
  expect(alertFor({ ...item, threshold: 1 }, latest).updates).toEqual(["reading", "filing"]);
  expect(alertFor({ ...item, seen: latest }, latest).updates).toEqual([]);
});
test("desk routes keep the location and camera without exporting private watch data", () => {
  const search = marketLink(
    "?commodity=soybeans&desk=explore&focus=journey&point=brazilRoute&view=3d&notes=secret&threshold=3",
  );
  expect(search).not.toContain("secret");
  expect(search).not.toContain("threshold");
  const p = new URLSearchParams(search.split("?")[1]);
  const view = deskView(marketView(p), p, model);
  expect(view.destination).toBe("CHN");
  expect(view.node.code).toBe("BRA");
  expect(view.globe).toBeTruthy();
  p.set("focus", "constructor");
  expect(deskView(marketView(p), p, model).focus).toBe("");
});
test("globe frames the near arc across the date line", () => {
  const center = routeHome([179, 35], [-179, 35]);
  expect(Math.abs(center.lon)).toBeCloseTo(180);
  expect(center.lat).toBeCloseTo(35, 1);
  expect(center.height).toBeGreaterThan(0);
});
