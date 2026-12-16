import { expect, test } from "@playwright/test";

for (const [width, height, limit] of [[1440, 900, 4_000_000], [390, 844, 2_000_000]]) {
  test("home transfer budget at " + width + "px", async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator('.pf-hero-earth-mount[data-ready="true"]')).toBeAttached({ timeout: 30000 });
    await page.waitForLoadState("networkidle");
    const entries = await page.evaluate(() => ["navigation", "resource"].flatMap((type) =>
      performance.getEntriesByType(type).filter((r) => new URL(r.name).origin === location.origin)
        .map((r) => ({ path: new URL(r.name).pathname, bytes: r.encodedBodySize, transfer: r.transferSize }))));
    const total = entries.reduce((sum, e) => sum + e.transfer, 0);
    await info.attach("home-" + width + ".json", {
      body: JSON.stringify({ total, limit, entries }, null, 2), contentType: "application/json",
    });
    info.annotations.push({ type: "bytes transferred", description: String(total) });
    expect(entries.filter((e) => e.path.includes("/earth/opening/") && e.bytes > 0).length).toBeGreaterThan(2);
    expect(total, JSON.stringify(entries.sort((a, b) => b.transfer - a.transfer).slice(0, 8))).toBeLessThan(limit);
    // A software-rendered globe can take seconds per frame on a CI runner.
    // Jump to the lazy-loaded cards after measuring the full opening scene.
    const docs = page.locator("#read-the-docs");
    await docs.evaluate((section) => section.scrollIntoView({ behavior: "instant" }));
    await expect(docs).toBeInViewport();
    await expect(page.locator(".pf-doc-card-art img")).toHaveCount(4);
    await page.locator(".pf-doc-card-art img").evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
  });
}
