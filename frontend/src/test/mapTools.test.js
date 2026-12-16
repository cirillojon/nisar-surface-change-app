import { describe, expect, it } from "vitest";
import { coordinateQuery, centerOf, localPlaces, measurement } from "../workspace/mapTools.js";

describe("map orientation", () => {
  it("parses signed decimal or compass coordinates locally, with latitude first", () => {
    expect(coordinateQuery(" -1.25, 29.7 ")).toMatchObject({ latitude: -1.25, longitude: 29.7 });
    expect(coordinateQuery("45°S 170°W")).toMatchObject({ latitude: -45, longitude: -170 });
    expect(coordinateQuery("90,180")).toMatchObject({ latitude: 90, longitude: 180 });
    for (const input of ["-0.1 N, 12", "0, 190", "103.1, -70"]) expect(coordinateQuery(input)).toEqual({ error: true });
    expect(coordinateQuery("Lake Chad")).toBeNull();
  });
  it("previews local stories and findings without losing geographic order", () => {
    const site = { name: "Kīlauea", slug: "summit", bbox: [-155.5, 19.2, -155, 19.8] };
    const data = { sites: [], landChange: { sites: [{ ...site, passes: [{}] }] }, storyIndex: new Map([["summit", { title: "Lava" }]]) };
    const findings = [{ title: "Kīlauea lava", view: { place: "summit" } }];
    for (const query of ["kilauea", "Lava"]) {
      const matches = localPlaces(data, findings, query);
      expect(matches.map(centerOf)).toEqual([[19.5, -155.25], [19.5, -155.25]]);
      expect(matches[1].finding).toEqual(findings[0]);
    }
  });
});

describe("temporary measurement", () => {
  it("uses the same ordered bounds as the eventual catalog search", () => {
    const a = measurement([[1, 2], [0, 1]], true);
    expect(a.bbox).toEqual([1, 0, 2, 1]);
    expect(a.summary).toBe((12363.68).toLocaleString() + " km²");
    expect(measurement([[61,2], [60,1]], true).summary).toBe((6088.4).toLocaleString() + " km²");
    expect(measurement([[1,2],[1,3]], true).canUse).toBe(false);
  });
  it("allows measurement without submitting a profile and checks length and date line", () => {
    expect(measurement([[0,0],[0,0.1]], false)).toMatchObject({ canUse: true, summary: "11.12 km" });
    expect(measurement([[0,0],[0,1]], false).canUse).toBe(false);
    expect(measurement([[0,179],[2,-179]], true).across).toBe(true);
    expect(measurement([[0,179]], true).canUse).toBeFalsy();
  });
});
