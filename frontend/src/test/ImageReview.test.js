import { describe, expect, it, vi } from "vitest";
import { changeMap, createChangeMaps, pixelStatus } from "../services/landchange.js";
import { LAYERS } from "../services/layers.js";
import { cellCenter, countedExtent, displayCell, splitClip } from "../components/land/reviewGrid.js";

describe("visible change and the counted-pixel grid", () => {
  it("reports the same change, separates water and gaps, and marks both directions", () => {
    const a = Uint8Array.from([255, 20, 120, 190, 130]);
    const b = Uint8Array.from([120, 70, 120, 100, 230]);
    const raw = changeMap(a, b, 5, 1, { radius: 0, removeShift: false });
    const grid = changeMap(a, b, 5, 1, { radius: 0, removeShift: false, inspect: true });
    expect(grid).toMatchObject({ commonPixels: 4, land: 3, brighter: 1, darker: 1, strongest: 4, changedPct: raw.changedPct });
    expect([0, 1, 2, 3, 4].map((i) => grid.sample(i).status)).toEqual(["missing", "excluded", "below", "darker", "brighter"]);
    expect(grid.countedBounds).toEqual([3, 0, 5, 1]);
    const [sw, ne] = countedExtent([20, 10, 30, 15], grid);
    expect(sw[1]).toBe(26);
    expect(ne[1]).toBe(30);
    expect(sw[0]).toBeCloseTo(10);
    expect(ne[0]).toBeCloseTo(15);
    expect(countedExtent([20, 10, 30, 15], changeMap(a, a, 5, 1, { inspect: true }))).toBeNull();
    expect(grid.sample(5)).toBeNull();
    expect(grid.sample(null)).toBeNull();
    expect(grid.sample(0).before).toBeNaN();
    expect(grid.sample(4).difference).toBeCloseTo(35 * 100 / 254);
    expect(pixelStatus(-18, -19, 4)).toEqual("below");
    expect(pixelStatus(-18, -19, -4)).toEqual("below");
    expect(pixelStatus(-18.1, -19, 5)).toEqual("excluded");
  });
  it("uses the displayed water threshold in the same order as the key", () => {
    expect(LAYERS.water.ramp.labels).toEqual(["HH below −18 dB", "HH ≥ −18 dB"]);
  });
  it("keeps smoothed and shift-adjusted pixel counts identical to the original summary", () => {
    const width = 37;
    const height = 23;
    const a = Uint8Array.from({ length: width * height }, (_, i) => i % 256);
    const b = Uint8Array.from(a, (v, i) => i % 16 ? 255 - v : 90);
    for (const removeShift of [true, false]) {
      const opts = { removeShift, range: [-32, 3] };
      const summary = changeMap(a, b, width, height, opts);
      const grid = changeMap(a, b, width, height, { ...opts, inspect: true });
      const tally = { missing: 0, excluded: 0, below: 0, brighter: 0, darker: 0 };
      for (let i = 0; i < a.length; i++) tally[grid.sample(i).status]++;
      expect(grid.shift).toBe(summary.shift);
      expect(tally.brighter).toBe(summary.brighter);
      expect(tally.darker).toBe(summary.darker);
      expect(tally.missing).toBe(a.length - summary.commonPixels);
      expect(tally.excluded).toBe(summary.commonPixels - summary.land);
    }
  });
  it("reuses downloaded layers without retaining pixel arrays on playback frames", async () => {
    const a = { hh_url: "a", date: "2026-03-01" };
    const b = { hh_url: "b", date: "2026-04-01" };
    const load = vi.fn(async (url) => ({ width: 1, height: 1, values: [url === "a" ? 100 : 200] }));
    const maps = createChangeMaps({ load, draw: () => "image" });
    const previous = await maps.get(a, b, false);
    const current = await maps.inspect(a, b, false);
    expect(load).toHaveBeenCalledTimes(2);
    expect(current.changedPct).toBe(previous.changedPct);
    expect(current.sample(0).status).toBe("brighter");
    expect(maps.peek(a, b, false).sample).toBeUndefined();
    expect((await maps.inspect(a, {})).error).toContain("HH");
  });
});

describe("map comparison alignment", () => {
  it("locates cell centers on the painted image including high latitudes and boundaries", () => {
    const bbox = [-32, 63.3, -31, 63.6];
    const grid = { width: 113, height: 288 };
    for (const i of [0, 112, 113, 19992, grid.width * grid.height - 1]) {
      expect(displayCell(bbox, grid, cellCenter(bbox, grid, i))).toBe(i);
    }
    expect(displayCell(bbox, grid, { latitude: 63.3, longitude: -31 })).toBe(grid.width * grid.height - 1);
    expect(displayCell(bbox, grid, { latitude: 63.601, longitude: -31 })).toBeNull();
  });
  it("keeps complementary clips when panning and zooming", () => {
    expect(splitClip(210, 610, 310, true)).toBe("inset(0 75% 0 0)");
    expect(splitClip(210, 610, 310, false)).toBe("inset(0 0 0 25%)");
    expect(splitClip(-320, -80, 50, false)).toBe("inset(0 0 0 100%)");
    expect(splitClip(230, 800, 50, true)).toBe("inset(0 100% 0 0)");
  });
});
