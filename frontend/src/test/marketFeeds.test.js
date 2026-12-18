import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import { contextView, subject, lenses, ranking, releases } from "../workspace/markets/intelligence.js";
import { productionFor, marketView, markets } from "../workspace/markets/model.js";
import { exposure, extraLenses } from "../workspace/markets/measures.js";
import { marketLink } from "../services/marketLink.js";

const feed = JSON.parse(readFileSync("public/markets/feed.json", "utf8"));
function view(commodity, lens, params = {}, doc = feed) {
  const p = new URLSearchParams({ commodity, lens, ...params });
  return contextView(marketView(p), p, doc);
}
test("all offered market layers resolve on real data, including the details behind each map point", () => {
  for (const id of Object.keys(markets)) {
    for (const key of Object.keys(extraLenses(id))) {
      expect(lenses(id, feed.data)).toHaveProperty(key);
      const v = view(id, key);
      expect(v.lens).toBe(key);
      expect(v.extra.missing).toBeFalsy();
      expect(subject(v).join()).not.toMatch(/NaN|undefined|Invalid Date/);
      expect(new Set(v.nodes.map((p) => p.key)).size).toEqual(v.nodes.length);
      for (const p of v.nodes) {
        expect(Math.abs(p.lat)).toBeLessThanOrEqual(90);
        expect(Math.abs(p.lon)).toBeLessThanOrEqual(180);
        expect(p.label).not.toMatch(/NaN|undefined|Infinity/);
      }
      if (v.nodes.length) {
        const p = v.nodes[0];
        expect(view(id, key, { point: p.key }).node.name).toEqual(p.name);
      }
    }
  }
});
test("sums reported shares once per origin and marks gaps without treating them as zero", () => {
  const product = {
    year: 2025,
    buyers: { USA: { JPN: [10, 25], CAN: [30, 80] }, CAN: { JPN: [20, 50], FRA: [10, 25] } },
  };
  const data = exposure(product, ["USA", "CAN", "CAN", "constructor"]);
  expect(data.origins).toEqual(["USA", "CAN"]);
  expect(data.nodes.find((r) => r.code === "JPN")).toMatchObject({ value: 75, partial: false });
  expect(data.nodes.find((r) => r.code === "FRA")).toMatchObject({ value: 25, partial: true });
  expect(data.nodes.find((r) => r.code === "CAN")).toMatchObject({ value: 80, partial: false });
  expect(view("sugar", "exposure", { origins: "BRA,THA", point: "IDN" }, {}).node.value).toBeCloseTo(
    82.297,
    3,
  );
});
test("cash bids use their own contract and inspected tonnes balance destinations", () => {
  for (const r of feed.data.cash) expect(r.price - r.settle).toBeCloseTo(r.basis, 3);
  for (const r of view("soybeans", "shipments").nodes)
    expect(r.partners.reduce((n, p) => n + p[1], 0)).toBe(r.value);
  const sample = {
    data: {
      shipments: [
        {
          id: "soybeans",
          region: "Gulf",
          days: ["2026-10-08", "2026-10-15"],
          dest: { China: [11, 15], Japan: [3, 0] },
        },
      ],
    },
  };
  const route = view("soybeans", "shipments", { point: "Gulf", buyer: "CHN" }, sample);
  expect(route.node.value).toBe(26);
  expect(route.node.series.map((r) => r[1])).toEqual([11, 15]);
  expect(route.destination).toBe("CHN");
  expect(view("soybeans", "shipments", { point: "Gulf", buyer: "constructor" }).destination).toBeNull();
});
test("vegetation anomalies compare only matched dates, gaps stay empty and transit rates use equal time units", () => {
  for (const sample of Object.values(feed.data.greenness))
    for (const [, value, prior, pixels, count] of sample) {
      expect(count).toBeGreaterThanOrEqual(2);
      expect(pixels).toBeGreaterThan(0);
      for (const n of [value, prior]) expect(Math.abs(n)).toBeLessThanOrEqual(1);
    }
  expect(view("soybeans", "greenness", {}, {}).nodes.every((p) => p.value === null)).toBe(true);
  const p = view("gas", "maritime", { traffic: "unknown" }).nodes[0];
  expect(p.value).toBe(p.tanker.at(-1) + p.tanker.at(-2));
  expect(p.mean).toBe(p.tanker.slice(0, 10).reduce((a, b) => a + b) / 5);
  for (const p of feed.data.retail)
    expect(p.series.find((row) => row[0] === p.start)?.[1]).toBeGreaterThan(0);
});
test("runtime production, balances and saved bookmarks use the same refresh", () => {
  const data = {
    crops: { rice: { year: 2029, values: { VNM: 8, WORLD: 10 } } },
    supply: { rice: [{}, { year: 2028, world: [20, 10], areas: { VNM: [12, 8] }, month: 2 }] },
  };
  const product = productionFor(data);
  expect(product.sourceFor("rice")[2]).toBe(2029);
  expect(product.share("rice", "VNM")).toBe("80.0%");
  expect(ranking("rice", "output", data)[0].share).toBe(0.6);
  expect(releases("rice", data).USDA).toBe("2028-02");
  const path = marketLink("lens=exposure&origins=USA,CAN&point=JPN&unknown=x");
  expect(path).toContain("origins=USA%2CCAN");
  expect(path).not.toContain("unknown");
});
