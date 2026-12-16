// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  areas,
  countryAt,
  countryBox,
  delta,
  events,
  eventCommodity,
  eventsFor,
  layers,
  markets,
  marketView,
  priceOn,
  producers,
  productionMask,
  regionalLayer,
  series,
} from "../workspace/markets/model.js";
import { chartGeometry, nearestIndex, sessionPair } from "../workspace/markets/chart.js";
import { wholeEarthHeight } from "../services/globe.js";
import weather from "../workspace/markets/weather.json";

const view = (query) => marketView(new URLSearchParams(query));

test("a replay uses the last available trading session and never looks forward", () => {
  const points = [
    ["2024-08-23", 18.39],
    ["2024-08-26", 19.04],
  ];
  expect(priceOn(points, "2024-08-22")).toBeNull();
  expect(priceOn(points, "2024-08-25")).toEqual(points[0]);
  expect(priceOn(points, "2024-08-26")).toEqual(points[1]);
  expect(priceOn(points, "2024-09-03")).toBeNull();
  expect(delta(19.04, 18.39)).toBe("+3.53%");
});

test("deep links honor valid combinations and safely resolve invalid ones", () => {
  expect(view("commodity=__proto__&country=unknown&event=unknown")).toMatchObject({ id: "sugar", code: null });
  expect(view("commodity=oil&event=cane-fires&layer=unknown&date=nope&country=USA")).toMatchObject({
    id: "sugar",
    day: "2024-08-23",
    layer: "fires",
    code: null,
  });
  expect(view("event=south-brazil&commodity=rice&view=3d")).toMatchObject({ id: "rice", globe: true });
  expect(view("event=cane-fires&date=2024-08-26&layer=visible").day).toBe("2024-08-26");
});

test("the geographic lookup, production totals and both regional projections agree", () => {
  expect(countryAt({ latitude: -21.2, longitude: -48.2 })).toBe("BRA");
  expect(countryAt({ latitude: -21.2, longitude: 311.8 })).toBe("BRA");
  expect(countryAt({ latitude: 0, longitude: 0 })).toBeUndefined();
  expect(producers("sugar")[0]).toBe("BRA");
  for (const id of Object.keys(markets)) {
    expect(series[id].WORLD).toBeGreaterThan(0);
    expect(
      events.some((e) => e.goods.includes(id)),
      id,
    ).toBe(true);
    for (const code of producers(id)) {
      expect(areas[code]).toBeDefined();
      expect(countryBox(code).every(Number.isFinite)).toBe(true);
      expect(series[id][code]).toBeLessThanOrEqual(series[id].WORLD);
    }
    if (regionalLayer(id))
      for (const globe of [true, false]) {
        expect(existsSync("public" + productionMask(id, "BRA", globe).url)).toBe(true);
      }
  }
});

test.each(events)("each observation for $id has a source, footprint and local image", (e) => {
  const v = view("event=" + e.id);
  expect(v.days).toContain(e.day);
  expect(v.days.length).toBeGreaterThan(1);
  expect(weather[e.id][e.day]).toHaveLength(4);
  for (const code of e.iso) expect(areas[code], code).toBeDefined();
  for (const [layer, frame] of Object.entries(v.views)) {
    expect(layers[layer]).toBeDefined();
    expect(frame.box).toHaveLength(4);
    const dates = Object.keys(frame.items);
    expect(dates.length).toBeGreaterThan(0);
    expect(dates).toEqual([...dates].sort());
    for (const date of dates) {
      expect(weather[e.id][date], date).toHaveLength(4);
      expect(frame.items[date]).toBeTruthy();
      if (layer !== "radar") {
        const path = "public/markets/" + e.id + "-" + layer + "-" + date + ".webp";
        expect(existsSync(path), path).toBe(true);
      }
    }
  }
});

test("weekends keep quote dots on their trading sessions and break the price line", () => {
  const points = [
    ["2024-08-23", 18.39],
    ["2024-08-26", 19.04],
    ["2024-08-27", 18.9],
  ];
  const graph = chartGeometry(points, "2024-08-25", "2024-08-27");
  expect(graph.visible).toEqual(points);
  expect(graph.x("2024-08-23")).toBe(0);
  expect(graph.x("2024-08-25")).toBe(50);
  expect(graph.x("2024-08-26")).toBe(75);
  expect(graph.gaps).toBe("M0.000,90.000L750.000,10.000");
  expect(graph.line).toMatch(/^M0.000,90.000M750.000,10.000L1000.000/);
  expect(sessionPair(points, "2024-08-25")).toEqual(points.slice(0, 2));
  expect(sessionPair([points[0], ["2024-09-15", 15]], "2024-08-25")).toBeNull();
  expect(sessionPair(points, "2024-08-20")).toBeNull();
});

test("a missing price series or a single quote still gives a usable plot", () => {
  const graph = chartGeometry([], "2024-08-10", "2024-08-22");
  expect(graph.line).toBe("");
  expect(graph.levels).toEqual([]);
  expect(graph.x("2024-08-16")).toBe(50);
  const one = chartGeometry([["2024-08-10", 20]], "2024-08-10", "2024-08-10");
  expect(one.y(20)).toBe(50);
  expect(one.levels).toEqual([20]);
  expect(one.x("2024-08-10")).toBe(0);
});

test("each event layer retains a time scale even with a single image", () => {
  for (const event of events) {
    const { views, days } = view("event=" + event.id);
    for (const layer of Object.keys(views)) {
      const selection = view("event=" + event.id + "&layer=" + layer);
      const domain = [...days, ...selection.days].sort();
      const { x } = chartGeometry([], domain[0], domain.at(-1));
      const stops = selection.days.map(x);
      stops.forEach((pos, index) => {
        expect(pos).toBeGreaterThanOrEqual(0);
        expect(pos).toBeLessThanOrEqual(100);
        expect(nearestIndex(stops, pos)).toBe(index);
      });
    }
  }
  expect(nearestIndex([0, 8, 86, 100], 32)).toBe(1);
  expect(nearestIndex([0, 8, 86, 100], 80)).toBe(2);
});

test("a scoped event list preserves a compatible commodity and discloses the global switch", () => {
  const local = eventsFor(view("browse=events&commodity=sugar"));
  expect(local.every((e) => e.goods.includes("sugar"))).toBe(true);
  const all = eventsFor(view("browse=events&commodity=sugar&scope=all"));
  expect(all).toHaveLength(events.length);
  const brazil = all.find((e) => e.id === "south-brazil");
  expect(eventCommodity(brazil, "rice")).toBe("rice");
  expect(eventCommodity(brazil, "sugar")).toBe("soybeans");
  expect(eventsFor(view("country=BRA&commodity=sugar")).every((e) => e.iso.includes("BRA"))).toBe(true);
});

test.each([
  [1180, 550],
  [320, 420],
  [844, 220],
])("3D framing leaves a margin on the shorter side at %d × %d", (w, h) => {
  const radius = 6378137;
  const fov = Math.PI / 3;
  const altitude = wholeEarthHeight({
    canvas: { clientWidth: w, clientHeight: h },
    camera: { frustum: { fov } },
    globe: { ellipsoid: { maximumRadius: radius } },
  });
  const angularRadius = Math.asin(radius / (radius + altitude));
  const diameter = (Math.max(w, h) * Math.tan(angularRadius)) / Math.tan(fov / 2);
  expect(diameter).toBeLessThan(Math.min(w, h) * 0.9);
  expect(diameter).toBeGreaterThan(Math.min(w, h) * 0.8);
});

test("each selectable location has one local SVG symbol", () => {
  const svg = readFileSync(new URL("../../public/markets/country-flags.svg", import.meta.url), "utf8");
  const symbols = [...svg.matchAll(/<symbol id="([A-Z]{3})"/g)].map((match) => match[1]);
  expect(symbols.sort()).toEqual(Object.keys(areas).sort());
});
