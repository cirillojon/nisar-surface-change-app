import { expect, test } from "@playwright/test";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";

const KEY = "nisar.notebook.v1";
const mine = "/workspace?mode=mine";
const site = "/workspace?mode=investigate&place=anak-krakatau&date=2026-11-05";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const notebook = (page) => page.getByRole("region", { name: "My findings", exact: true });

async function save(page, name) {
  await button(page, "Save view").click();
  const dialog = page.getByRole("dialog", { name: "Save to My findings" });
  await dialog.getByRole("textbox", { name: "Title" }).fill(name);
  await dialog.getByRole("textbox", { name: /Your notes/ }).fill("Read back after reload");
  await button(dialog, "Save").click();
  await expect(dialog).toBeHidden();
}

test("a real finding survives delete, undo, backup download and restore into an empty browser", async ({ page }) => {
  await page.goto(site);
  await save(page, "Field notebook");
  await page.getByRole("tab", { name: /My findings/ }).click();
  const panel = notebook(page);
  await expect(panel.getByText("Field notebook", { exact: true })).toBeVisible();
  await button(panel, "Delete").click();
  await button(panel, "Undo").click();
  await expect(button(panel, "Show on map")).toBeVisible();
  const download = page.waitForEvent("download");
  await button(panel, "Export backup").click();
  const file = await download;
  const bytes = await readFile(await file.path());
  const snapshot = JSON.parse(bytes.toString());
  expect(snapshot.findings[0]).toMatchObject({
    title: "Field notebook", notes: "Read back after reload", view: { place: "anak-krakatau", to: "2026-11-05" },
  });
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  await page.goto(mine);
  await expect(panel.getByText(/Nothing saved yet/)).toBeVisible();
  const input = panel.getByLabel("Notebook backup file");
  await input.setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: bytes });
  await expect(panel.getByText("Read back after reload")).toBeVisible();
  await page.reload();
  await expect(panel.getByText("Field notebook", { exact: true })).toBeVisible();
  await input.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"wrong"}') });
  await expect(panel.getByRole("alert")).toContainText("Import stopped");
  await expect(panel.getByText("Read back after reload")).toBeVisible();
});

test("a full browser keeps multiple saves in the tab and allows retry", async ({ page }) => {
  await page.addInitScript((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && !window.allowNotebookWrite) throw new DOMException("Quota", "QuotaExceededError");
      return set.call(this, name, value);
    };
  }, KEY);
  await page.goto(site);
  await save(page, "First temporary save");
  await expect(page.locator(".save-toast")).toContainText("storage is full");
  await save(page, "Second temporary save");
  await page.getByRole("tab", { name: /My findings/ }).click();
  const panel = notebook(page);
  await expect(panel.getByRole("alert")).toContainText("this tab only");
  await expect(panel.getByText(/temporary save$/)).toHaveCount(2);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
  await page.evaluate(() => { window.allowNotebookWrite = true; });
  await button(panel, "Retry storage").click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await page.goto(mine);
  await expect(panel.getByText(/temporary save$/)).toHaveCount(2);
});

test("two tabs keep both versions of a story after concurrent edits", async ({ context, page }) => {
  await page.goto(mine);
  await notebook(page).getByLabel("New story title").fill("First title");
  await button(notebook(page), "Start a story").click();
  const other = await context.newPage();
  await other.goto(mine);
  for (const tab of [page, other]) await button(notebook(tab), "Edit").click();
  await notebook(page).getByLabel("Story title", { exact: true }).fill("Local copy");
  await notebook(other).getByLabel("Story title", { exact: true }).fill("Other copy");
  await button(notebook(other), "Save").click();
  await expect(notebook(page).getByRole("alert")).toContainText("Another tab");
  await button(notebook(page), "Save").click();
  await button(notebook(page), "Merge copies").click();
  await page.reload();
  for (const name of ["Local copy", "Other copy"]) {
    await expect(notebook(page).getByRole("heading", { name })).toBeVisible();
  }
  await other.close({ runBeforeUnload: false });
});

test("initial 3D overview stays below 2 MB of decoded JavaScript and upgrades on demand", async ({ page }, testInfo) => {
  await page.goto("/workspace?mode=investigate");
  const toggle = button(page, "3D");
  await expect(toggle).toBeEnabled();
  const start = await page.evaluate(() => {
    performance.setResourceTimingBufferSize(3000);
    return performance.now();
  });
  await toggle.click();
  const overview = page.locator('[data-globe="overview"]');
  const canvas = overview.locator('canvas[data-ready="true"]');
  await expect(canvas).toBeVisible({ timeout: 15000 });
  await expect(overview.locator(".overview-markers button:visible").first()).toBeVisible();
  const globe = page.getByRole("group", { name: "Globe controls" });
  await button(globe, "Zoom in").click();
  await button(globe, "Zoom out").click();
  await button(globe, "Show the whole Earth").click();
  const resources = await page.evaluate((since) => performance.getEntriesByType("resource")
    .filter((r) => r.startTime >= since && r.name.startsWith(location.origin + "/") && /\.m?js($|\?)/.test(r.name))
    .map((r) => ({ file: new URL(r.name).pathname, bytes: r.decodedBodySize })), start);
  const total = resources.reduce((sum, r) => sum + r.bytes, 0);
  await testInfo.attach("3D decoded scripts", { body: JSON.stringify({ total, resources }, null, 2), contentType: "application/json" });
  expect(resources.some((r) => /DetailedGlobe|cesium/i.test(r.file))).toBe(false);
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThan(2_000_000);
  await button(overview, "Detailed globe").click();
  await expect(page.locator('[data-globe="detailed"] canvas').first()).toBeVisible({ timeout: 20000 });
  await expect(button(globe, "Heading and tilt")).toBeEnabled();
  await button(page, "Layers").click();
  const labels = page.getByRole("checkbox", { name: "Place names and borders" });
  await expect(labels).toBeChecked();
  await labels.uncheck();
  await expect(labels).not.toBeChecked();
  await button(page, "Close layers").click();
  await button(page, "2D").click();
  await expect(page.locator("[data-globe]")).toHaveCount(0);
});

test("zooming below the overview loads the precision controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workspace?mode=investigate");
  await button(page, "3D").click();
  const overview = page.locator('[data-globe="overview"]');
  await expect(overview.locator('canvas[data-ready="true"]')).toBeVisible({ timeout: 15000 });
  await button(overview, "Detailed globe").click({ trial: true });
  await button(overview, "Zoom in").click();
  await button(overview, "Zoom in").click();
  await expect(button(page, "Heading and tilt")).toBeVisible({ timeout: 20000 });
});
