import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { earthTexturePlan } from "../platform/earth/earth-hero";

describe("home globe opening view", () => {
  it.each([
    [1280, "auto", 1_300_000],
    [390, "low", 350_000],
  ])("keeps the %ipx atlas within its transfer budget", (width, quality, budget) => {
    const plan = earthTexturePlan(width, { quality, loadReference: false });
    const bytes = plan.layers.reduce((total, { file, resolution }) =>
      total + statSync(`public/earth/${file}-${resolution}.webp`).size, 0);
    expect(bytes).toBeLessThan(budget);
    expect(plan.compactSurface).toBe(width === 390);
    expect(plan.layers.some(({ key }) => key === "cloudDetail")).toBe(width === 1280);
  });

  it("respects explicit high quality and the optional reference image", () => {
    const plan = earthTexturePlan(1280, { quality: "high" });
    expect(plan.layers).toContainEqual({ key: "detail", file: "world-v2/detail", resolution: 4096 });
    expect(plan.layers.some(({ key }) => key === "reference")).toBe(true);
  });
});
