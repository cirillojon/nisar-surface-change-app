// @vitest-environment node
import { expect, test } from "vitest";
import { areas, markets, marketView } from "../workspace/markets/model.js";
import {
  buyersFor,
  climate,
  connection,
  contextView,
  linkHome,
  marketSearch,
  sortLocations,
  mills,
  pointsFor,
  ranking,
  snapshot,
  study,
  supply,
  total,
  trade,
} from "../workspace/markets/intelligence.js";
import { validFinding } from "../services/notebookBackup.js";
import { marketLink } from "../services/marketLink.js";
import shutdown from "../workspace/markets/shutins.json";
import seasons from "../workspace/markets/seasons.json";
import positions from "../workspace/markets/positioning.json";

const view = (query) => {
  const params = new URLSearchParams(query);
  return contextView(marketView(params), params);
};

test("commodity coverage, origin matches and unreported trade weights stay separate", () => {
  expect(Object.keys(trade).sort()).toEqual(Object.keys(markets).sort());
  let pairs = 0;
  for (const [id, product] of Object.entries(trade)) {
    const list = ranking(id, "trade");
    expect(total(list.map((r) => r.share))).toBeLessThan(1.00001);
    expect(list.slice(0, 6).map((r) => r.code)).toEqual(Object.keys(product.buyers));
    expect(pointsFor(id, "ports").length).toBeGreaterThan(0);
    for (const [code, rows] of Object.entries(product.buyers)) {
      expect(areas[code]).toBeTruthy();
      pairs += Object.keys(rows).length;
      for (const [buyer, [value, share, weight]] of Object.entries(rows)) {
        if (
          !areas[buyer] ||
          code === buyer ||
          value < 1 ||
          share < 0 ||
          share > 100 ||
          (weight != null && weight < 0)
        )
          throw new Error([id, code, buyer].join("/"));
      }
    }
  }
  expect(pairs).toBe(3647);
  const mass = buyersFor("sugar", "BRA", "volume"),
    exposure = buyersFor("sugar", "BRA", "reliance");
  expect(mass[0].buyer).toBe("CHN");
  expect(exposure[0].buyer).not.toBe("CHN");
  expect(mass.at(-1).tonnes).toBeNull();
  expect(mass.find((b) => b.buyer === "IDN").percent).toBeCloseTo(62.9, 1);
});

test("matched USDA forecasts keep volumes and world denominators consistent", () => {
  expect(ranking("sugar", "output")[0].share).toBeCloseTo(40500 / 178083, 6);
  expect(ranking("sugar", "exports")[0].share).toBeCloseTo(31721 / 61489, 6);
  for (const [id, [last, now]] of Object.entries(supply)) {
    expect(last.world.every(Number.isFinite)).toBe(true);
    expect(now.world.every((n) => n > 0)).toBe(true);
    for (const mode of ["exports", "output"]) {
      const rows = ranking(id, mode);
      expect(rows.every((r) => areas[r.code] && r.share > 0)).toBe(true);
      expect(total(rows.map((r) => r.share))).toBeLessThanOrEqual(1.000001);
    }
  }
});

test("mill states reconcile to the two regional periods with independent cane and sugar totals", () => {
  for (const year of [0, 1])
    for (const field of [0, 1]) {
      const sum = total(
        Object.entries(mills.values)
          .filter(([k]) => !["Other", "Tot."].includes(k))
          .map(([, v]) => v[year][field]),
      );
      expect(Math.abs(sum - mills.values["Tot."][year][field])).toBeLessThan(4);
    }
  expect(mills.values.SP[1][1] - mills.values.SP[0][1]).toBe(-215272);
  expect(mills.values.Other[1][1] - mills.values.Other[0][1]).toBe(34190);
});

test("weather, port estimates, positioning, calendars and recovery maintain separate observation dates", () => {
  expect(climate.points).toHaveLength(24);
  for (const row of climate.points)
    expect(row.usualRain > 0 && row.rain >= 0 && Number.isInteger(row.fires)).toBe(true);
  expect(pointsFor("sugar", "ports")[0].diff).toBeCloseTo(-23.1, 1);
  expect(pointsFor("oil", "ports")[0].diff).toBeLessThan(-50);
  expect(shutdown.at(-1)).toMatchObject({ oil: 5.62, gas: 9.68 });
  expect(Math.max(...shutdown.map((r) => r.gas))).toBe(53.32);
  expect(seasons.cotton.PAK[0]).toContain("Southern Punjab");
  for (const cot of Object.values(positions)) {
    expect(cot.day <= snapshot && cot.prev < cot.day).toBe(true);
    expect(cot.weekly.at(-1) - cot.weekly.at(-2)).toBe(cot.change);
  }
});

test("event returns use the prior close, skip weekends, and exclude future returns from frequency", () => {
  const points = [
    ["2024-08-21", 98],
    ["2024-08-22", 99],
    ["2024-08-23", 100],
    ["2024-08-26", 104],
    ["2024-08-27", 103],
    ["2024-08-28", 106],
    ["2024-08-29", 107],
    ["2024-08-30", 109],
  ];
  expect(study(points, "2024-08-24")).toMatchObject({
    similar: 0,
    n: 2,
    base: points[2],
    after: points[3],
  });
  expect(study(points, "2024-08-24", 5).move).toBeCloseTo(9);
  expect(study(points.slice(0, -1), "2024-08-24", 5)).toBeNull();
  expect(study(points, "2024-08-20")).toBeNull();
});

test("Pacific relationships cross the date line without drawing through Europe", () => {
  const route = connection("USA", "CHN");
  expect(route).toHaveLength(2);
  for (const { positions } of route)
    expect(positions.every(([, lon], i) => i === 0 || Math.abs(lon - positions[i - 1][1]) < 10)).toBe(true);
  expect(connection("USA", "CHN", false)).toHaveLength(1);
  expect(Math.abs(linkHome("BRA", "IDN").lon - areas.IDN.center[0])).toBeLessThanOrEqual(50);
});

test("filters tolerate unsupported lenses, forged partners and unknown sampling points", () => {
  expect(view("event=crush&lens=trade&country=USA").lens).toBeNull();
  expect(view("commodity=gas&lens=conditions").lens).toBeNull();
  expect(view("lens=trade&country=BRA&buyer=constructor").buyer).toBeNull();
  expect(view("lens=conditions&point=missing").node).toBeUndefined();
  expect(marketSearch("São Paulo fires", "sugar").related[0].id).toBe("cane-fires");
  expect(marketSearch("sugar in Brazil", "gas").combinations).toContainEqual(["sugar", "BRA"]);
});

test("a saved market investigation can only reopen whitelisted workspace parameters", () => {
  const market = {
    id: "sugar",
    snapshot,
    price: 17.52,
    search: "mode=markets&commodity=sugar&country=BRA",
  };
  const f = { id: "m", kind: "market", title: "Brazil", market };
  expect(validFinding(f)).toBe(true);
  const fund = { id: "SPY", snapshot, search: "mode=markets&space=research&desk=markets&focus=SPY" };
  expect(validFinding({ ...f, market: fund })).toBe(true);
  for (const change of [{ id: "QQQ" }, { price: 26 }, { search: "mode=markets&focus=SPY" }]) {
    expect(validFinding({ ...f, market: { ...fund, ...change } })).toBe(false);
  }
  expect(validFinding({ ...f, market: { ...market, price: NaN } })).toBe(false);
  expect(validFinding({ ...f, market: { ...market, search: "mode=mine" } })).toBe(false);
  expect(marketLink(market.search + "&notes=private&next=https://example.org")).toBe(
    "/workspace?" + market.search,
  );
});

test("Location order uses raw output or GDP, with missing observations last either way", () => {
  const codes = ["USA", "BRA", "ARG", "CAN", "IND"];
  const values = { USA: 0.0004, BRA: 0.0005, ARG: 0.0004, IND: 0 };
  expect(sortLocations(codes, "outputDesc", values)).toEqual(["BRA", "ARG", "USA", "IND", "CAN"]);
  expect(sortLocations(codes, "outputAsc", values)).toEqual(["IND", "ARG", "USA", "BRA", "CAN"]);
  expect(sortLocations(codes, "gdpDesc", { CAN: 300, BRA: 200 })[0]).toBe("CAN");
  expect(sortLocations(codes, "gdpAsc", { CAN: 300, BRA: 200 })[0]).toBe("BRA");
  expect(sortLocations(codes, "az", values)).toEqual(["ARG", "BRA", "CAN", "IND", "USA"]);
  expect(sortLocations(codes, "za", values)).toEqual(["USA", "IND", "CAN", "BRA", "ARG"]);
});
