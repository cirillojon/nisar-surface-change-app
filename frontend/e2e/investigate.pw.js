import { expect, test } from "@playwright/test";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { investigationPath } from "../src/workspace/investigation.js";
import { TOUR_LINE } from "../src/services/tour.js";

const study = "/workspace?mode=investigate&site=sylhet-haor-floods&date=2026-10-30";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const dialog = (page) => page.locator("dialog.rs-dialog");
async function select(page, origin = "") {
  await page.goto(origin + study);
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  const toggle = page.locator('[aria-controls="workspace-panel"][aria-expanded=false]');
  if (await toggle.count()) await toggle.click();
  await expect(button(page, "What changed?")).toBeVisible();
}

// Chromium can keep a service worker online after a tab goes offline.
// Shut down the test's own origin to prove every byte comes from storage.
const disconnected = test.extend({
  localOrigin: async ({ baseURL }, run) => {
    const server = createServer((req, res) => {
      const upstream = request(baseURL + req.url, { method: req.method, headers: req.headers }, (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      });
      upstream.on("error", () => res.destroy());
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    const restart = async () => {
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
    };
    const stop = () => {
      if (!server.listening) return;
      server.close();
      server.closeAllConnections();
    };
    try { await run({ url: "http://127.0.0.1:" + port, stop, restart }); }
    finally { stop(); }
  },
});

test("Sylhet's story, report and map keep the same endpoints and measurement", async ({ page }) => {
  await page.goto("/workspace?mode=stories&site=sylhet-haor-floods&date=2026-11-11");
  await page.getByText("Possible explanations", { exact: true }).click();
  await page.getByRole("button", { name: /Show Mid Jul–Nov on the map/ }).click();
  await button(page, "What changed?").click();
  const panel = dialog(page);
  await expect(panel.getByRole("combobox", { name: "From", exact: true })).toHaveValue("2026-07-14");
  await expect(panel.locator(".rs-number")).toContainText("-39.6");
  await expect(panel).toContainText("2026-10-30 · different radar mode");
  await button(panel, "Previous comparable pass").click();
  await expect(panel.locator(".rs-number")).toContainText("-3.5");
  await button(panel, "Story dates").click();
  await expect(panel.locator("img[alt*='Very dark pixels']")).toHaveCount(2);
  await button(panel, "Apply dates to map").click();
  await expect(page).toHaveURL(/compare=2026-07-14%2C2026-11-11%2Cwater/);
  const details = page.locator(".scene-comparison");
  await expect(details).not.toHaveAttribute("open");
  await details.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
  await details.locator("summary").click();
  await expect(details).not.toHaveAttribute("open");
  await button(page, "What changed?").click();
  await expect(panel.locator(".rs-number")).toContainText("-39.6");
});

test("matched changes, shared window, incomparable data and triplet comparison", async ({ page }) => {
  await select(page);
  await button(page, "What changed?").click();
  const panel = dialog(page);
  await expect(panel.locator(".rs-number")).toContainText("percentage points");
  await expect(panel).toContainText("83.1%");
  await button(panel, "Compare places").click();
  await expect(panel.getByLabel("Start date", { exact: true })).toHaveValue("2026-10-06");
  await expect(panel.getByLabel("End date", { exact: true })).toHaveValue("2026-10-30");
  await button(panel, "Full record").click();
  await button(panel, "Add location").click();
  await panel.getByLabel("Location 3").selectOption("mexico-city-subsidence");
  await expect(panel.locator(".rs-number")).toHaveCount(3);
  await expect(panel).toContainText("Line-of-sight");
  await panel.getByLabel("End date", { exact: true }).fill("2020-01-01");
  await expect(panel.getByText(/Fewer than two passes/)).toHaveCount(3);
  await expect(panel.locator(".rs-number")).toHaveCount(0);
  await panel.getByLabel("End date", { exact: true }).fill("2026-12-01");
  await panel.getByLabel("Location 3").selectOption("kilauea");
  await expect(panel).toContainText("of eligible pixels changed by more than 4 dB");
  await button(panel, "View pair on map").last().click();
  await expect(page.locator("#map-title")).toContainText(/K.l[a-z]+/i);
});

test("watch an earlier observation and explicitly mark the new date reviewed", async ({ page }) => {
  await select(page);
  await button(page, "Research tools").click();
  await button(page, "Watch this area").click();
  const panel = dialog(page);
  await button(panel, "Watch this area").click();
  await expect(panel).toContainText("2026-11-11");
  await page.reload();
  await button(page, "Research tools").click();
  await button(page, "Watching").click();
  await expect(panel).toContainText("2026-10-30");
  await button(panel, "Mark reviewed").click();
  await expect(panel).toContainText("Reviewed through 2026-11-11");
  await button(panel, "Stop watching").click();
  await expect(button(panel, "Stop watching")).toHaveCount(0);
});

disconnected("save an investigation, go completely offline, reopen its image and evidence, reconnect", async ({ page, context, localOrigin }) => {
  await select(page, localOrigin.url);
  await button(page, "Research tools").click();
  await button(page, "Offline").click();
  const panel = dialog(page);
  await button(panel, "Save for offline use").click();
  await expect(panel).toContainText("Saved for offline use.", { timeout: 25000 });
  localOrigin.stop();
  await context.setOffline(true);
  expect(await page.evaluate(() => fetch("/api/health").then(() => true, () => false))).toBe(false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".rs-connection")).toContainText("Offline");
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  await page.goto(localOrigin.url + "/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/workspace\?mode=investigate/);
  await button(page, "Research tools").click();
  await button(page, "Offline").click();
  await button(panel, "Open saved view").click();
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  await button(page, "What changed?").click();
  await expect(panel.locator(".rs-number")).toContainText("percentage points");
  await expect.poll(() => panel.locator('img[alt*="2026-10-30"]').evaluateAll((imgs) =>
    imgs.length && imgs[0].complete && imgs[0].naturalWidth > 0)).toBe(true);
  await localOrigin.restart();
  await context.setOffline(false);
  expect(await page.evaluate(() => fetch("/api/health").then((r) => r.ok))).toBe(true);
  await button(panel, "Offline").click();
  await button(panel, "Clear offline data").click();
  await button(panel, "Remove offline copies").click();
  await expect(panel).toContainText("Offline copies cleared");
});

disconnected("height profile shares its endpoints and reopens without reprocessing offline", async ({ page, context, localOrigin }) => {
  const view = { mode: "investigate", line: TOUR_LINE, motion: "los", product: "GUNW" };
  // Map tiles can fill the resource timing buffer before a lazy tool loads.
  await page.addInitScript(() => performance.setResourceTimingBufferSize(24));
  await page.goto(localOrigin.url + investigationPath(view));
  await button(page, "What changed?").click();
  const panel = dialog(page);
  await expect(panel.locator(".rs-number")).toContainText("line-of-sight");
  await button(panel, "Offline").click();
  await button(panel, "Save for offline use").click();
  await expect(panel).toContainText("Saved for offline use.");
  // A pinned investigation must work even after recent files rotate out.
  await page.evaluate(() => caches.delete("nisar-recent-v1"));
  localOrigin.stop();
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await button(page, "What changed?").click();
  await expect(panel.locator(".rs-number")).toContainText("line-of-sight");
});

test.describe("Upstream outages", () => {
  test.use({ serviceWorkers: "block" });
  test("a drawn box with an unavailable catalog keeps its extent and never reports zero change", async ({ page }) => {
    const bbox = [90, 23, 90.22, 23.12];
    const catalog = { product: "GCOV", start: "2026-09-01", end: "2026-10-30", layer: "color", mode: "time" };
    // Simulate an upstream service outage without contacting NASA.
    await page.route(/\/api\/(nisar\/(granules|coverage)|area-context)\?/, (route) =>
      route.fulfill({ status: 502, json: { error: "Catalog unavailable" } }));
    await page.goto(investigationPath({ mode: "investigate", bbox, catalog, drawn: true, evidenceOpen: false }));
    await button(page, "What changed?").click();
    await expect(dialog(page)).toContainText("Coverage is unknown");
    await expect(dialog(page).locator(".rs-number")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await button(page, "Share investigation").click();
    await expect(page.getByRole("dialog")).toContainText(bbox.join(", "));
  });
});

for (const [width, height] of [[320, 750], [390, 844], [1280, 900]]) {
  test("visual review of the change report at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height });
    await select(page);
    await button(page, "What changed?").click();
    const panel = dialog(page);
    await expect(panel.locator(".rs-number")).toBeVisible();
    await expect(panel.locator("img[alt*='Very dark pixels']")).toHaveCount(2);
    await panel.locator("img").evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    await page.evaluate(() => document.fonts.ready);
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await expect(panel).toHaveScreenshot("change-" + width + ".png", {
      animations: "disabled", maxDiffPixelRatio: 0.025, threshold: 0.25,
    });
    await page.keyboard.press("Escape");
    const passPanel = page.locator(".scene-comparison");
    await passPanel.locator("summary").click();
    await expect(passPanel.locator(".scene-comparison-body")).toBeVisible();
    expect(await passPanel.locator(".scene-comparison-body").evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
    })).toBe(true);
    await expect(passPanel.getByRole("combobox", { name: "Before date" }).locator("option:checked")).toHaveText("2026-10-06");
  });
}
