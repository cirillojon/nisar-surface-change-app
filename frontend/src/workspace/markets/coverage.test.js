import { expect, test } from "vitest";
import {
  catalog,
  chains,
  geography,
  periodEnd,
  groups,
  moreRows,
  profilePatch,
  universe,
  underlying,
} from "./coverage.js";
import { applyMarketPatch } from "./marketNavigation.js";
import { contractRoute, indexEntries, matching, searchMarkets } from "./research.js";
import { currentItem, snapshot } from "./useFollowing.js";
import { marketLink } from "../../services/marketLink.js";
import { readFileSync } from "node:fs";
const seed = JSON.parse(readFileSync("public/markets/universe.json", "utf8"));

test("All catalog keys and industry stages resolve to distinct subjects", () => {
  expect(universe).toHaveLength(230);
  expect(new Set(chains.map((p) => p.root)).size).toBe(chains.length);
  for (const group of Object.keys(groups)) {
    expect(moreRows(group, seed.data).every((row) => Number.isFinite(row[2]))).toBe(true);
  }
  for (const a of universe) {
    for (const key of a.links) {
      expect(catalog[key]?.group).toBe("commodities");
      expect(geography(underlying(key), seed.data).values.WORLD).toBeGreaterThan(0);
    }
  }
  for (const chain of chains) {
    expect(catalog[chain.root]).toBeDefined();
    for (const stage of chain.stages) for (const key of stage.keys) expect(catalog[key], key).toBeDefined();
  }
});

test("Following and profiles retain instrument identity through a navigation reset", () => {
  const params = new URLSearchParams(
    "mode=markets&commodity=sugar&contract=xyz:CL&country=BRA&origin=gasoline",
  );
  applyMarketPatch(params, { ...profilePatch("VLO", "exposure"), path: "corn" });
  expect(marketLink(params)).toContain("path=corn");
  expect(
    params.has("commodity") || params.has("contract") || params.has("country") || params.has("origin"),
  ).toBe(false);
  for (const focus of ["corn", "CORN", "VLO", "graphite", "DGS1"]) {
    const model = { catalog: {}, plants: {}, news: [] };
    const item = currentItem({ id: "sugar", model, focus });
    expect(item.key).toBe("s:" + focus);
    expect(currentItem({ id: "sugar", model, origin: catalog[focus] }).key).toBe(item.key);
    const latest = snapshot(item, model, seed.data);
    expect(latest.day).toMatch(/^20/);
    expect(Number.isFinite(latest.value)).toBe(true);
  }
  expect(matching("gold")).toBe("xyz:GOLD");
  expect(matching("B")).toBe(null);
  expect(contractRoute("xyz:TSLA").contract).toBe("xyz:TSLA");
});

test("Commodity, fund, operating company and perpetual have independent search hits", () => {
  const entries = indexEntries(
    {
      id: "sugar",
      model: { catalog: {}, plants: {}, news: [] },
      records: seed.data,
      params: new URLSearchParams(),
    },
    true,
  );
  const hits = searchMarkets(entries, "corn").map((row) => row.patch.focus);
  expect(hits).toContain("corn");
  expect(hits).toContain("CORN");
  expect(searchMarkets(entries, "Valero")[0].patch.focus).toBe("VLO");
  expect(searchMarkets(entries, "xyz:TSLA")[0].patch.contract).toBe("xyz:TSLA");
});

test("Mixed frequency comparisons use the last observation of each period and preserve gaps", () => {
  expect(
    periodEnd(
      [
        ["2026-01-02", 1],
        ["2026-01-31", 2],
        ["2026-03-27", 4],
      ],
      "Monthly",
    ),
  ).toEqual([
    ["2026-01-01", 2],
    ["2026-03-01", 4],
  ]);
});
