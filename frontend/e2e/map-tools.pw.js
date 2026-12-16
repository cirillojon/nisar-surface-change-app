import { env } from "node:process";
import { test, expect } from "@playwright/test";

const story = "/workspace?mode=stories&site=sylhet-haor-floods&date=2026-11-11";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const search = (page) => page.getByRole("combobox", { name: "Place name" });

test("the workspace keeps one visible search and restores keyboard focus from secondary tools", async ({ page }) => {
  await page.goto("/workspace?mode=stories");
  await expect(search(page)).toBeVisible();
  const site = button(page, "Site menu");
  const docs = button(page, "Search documentation");
  await expect(docs).toBeHidden();
  await site.click();
  await docs.click();
  const palette = page.getByRole("dialog", { name: "Search the docs" });
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(site).toBeFocused();
  await expect(docs).toBeHidden();
  await page.goto(story);
  await button(page, "Focus map").click();
  const layers = button(page, "Layers");
  await layers.click();
  const opacity = page.getByRole("slider", { name: "Map overlay opacity" });
  await opacity.press("ArrowLeft");
  const value = await opacity.inputValue();
  await page.keyboard.press("Escape");
  await expect(layers).toBeFocused();
  await expect(button(page, "Exit focus")).toBeVisible();
  await layers.click();
  await expect(opacity).toHaveValue(value);
});

test("a new story leaves the map clear and the measurement toolbar frees up the sidebar", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(story);
  await expect(page.locator(".pass-result")).toContainText("39.6");
  await expect(button(page, "What NISAR saw")).toBeVisible();
  await expect(page.locator(".scene-comparison-body")).toBeHidden();
  const canvas = page.locator(".map-canvas");
  const initial = await canvas.boundingBox();
  expect(initial.width * initial.height / (1280 * 720)).toBeGreaterThan(0.58);
  await button(page, "What NISAR saw").click();
  await expect(page.locator(".map-evidence .chain[data-open=true]")).toBeVisible();
  await button(page, "Measure").click();
  const panel = page.locator(".task-panel");
  await expect(panel).toBeVisible();
  await expect(page.locator(".sidebar")).toBeHidden();
  const tool = await panel.boundingBox();
  const measuring = await canvas.boundingBox();
  expect(tool.y + tool.height).toBeLessThanOrEqual(measuring.y + 1);
  expect(tool.height).toBeLessThan(100);
  expect(measuring.width).toBeGreaterThan(initial.width);
  await expect(page.locator(".pass-result")).toContainText("39.6");
  await page.screenshot({ path: info.outputPath("measure.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(button(page, "Measure")).toBeFocused();
  await expect(page.locator(".map-evidence .chain[data-open=true]")).toBeVisible();
  await expect(page.locator(".sidebar")).toBeVisible();
});

test("place search previews local sites, coordinates and findings without external geocoding", async ({ page }) => {
  const lookups = [];
  page.on("request", (req) => { if (/search.*place|places.*search|nominatim/i.test(req.url())) lookups.push(req.url()); });
  await page.goto(story);
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  await search(page).fill("24.885, 91.82");
  await expect(page.getByRole("option", { name: /24.8850, 91.8200/ })).toBeVisible();
  await search(page).press("Escape");
  await expect(page.getByRole("listbox", { name: "Places" })).toHaveCount(0);
  await search(page).fill("92, 44");
  await expect(page.getByText(/Use latitude/)).toBeVisible();
  await search(page).press("Enter");
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  await button(page, "Save view").click();
  const save = page.getByRole("dialog", { name: "Save to My findings" });
  await save.getByRole("textbox", { name: "Title" }).fill("Floodplain field visit");
  await button(save, "Save").click();
  await expect(save).toBeHidden();
  await search(page).fill("Krakatau");
  await expect(page.getByRole("option", { name: /Anak Krakatau/ })).toBeVisible();
  await search(page).press("Enter");
  await expect(page.locator("#map-title")).toContainText("Anak Krakatau");
  await page.getByRole("tab", { name: /My findings/ }).click();
  await search(page).fill("Field visit");
  await expect(page.getByRole("option", { name: /Floodplain field visit/ })).toBeVisible();
  await expect(page.locator("#map-title")).toContainText("Anak Krakatau");
  await search(page).press("Enter");
  await expect(page.locator("#map-title")).toContainText("Sylhet");
  await page.getByText("Edit dates", { exact: true }).click();
  await expect(page.getByLabel("Jump to pass")).toHaveValue("11");
  expect(lookups).toEqual([]);
});

test("focus preserves a provisional pair and lets the reader reopen its date picker", async ({ page }) => {
  const levels = new Set();
  page.on("request", (request) => {
    const zoom = /World_Imagery\/MapServer\/tile\/(\d+)\//.exec(request.url());
    if (zoom) levels.add(zoom[1]);
  });
  await page.goto(story.replace("date=2026-11-11", "compare=2026-07-14%2C2026-11-11%2Cwater"));
  const picker = page.locator(".scene-comparison");
  await expect(picker).not.toHaveAttribute("open");
  await picker.locator("summary").click();
  await expect(picker).toHaveAttribute("open");
  await expect(picker.getByLabel("Before date")).toBeVisible();
  await button(page, "Focus map").click({ timeout: 4000 });
  const result = page.locator(".pass-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText(/39.6.*Jul 14.*53.3%.*provisional.*Nov 11.*13.7%.*validated.*83.1%/i);
  await expect(picker).not.toHaveAttribute("open");
  await picker.locator("summary").click();
  await expect(picker.getByLabel("Before date").locator("option:checked")).toHaveText("2026-07-14");
  await picker.locator("summary").click();
  await page.keyboard.press("Escape");
  await expect(picker).not.toHaveAttribute("open");
  await expect(page.locator(".pass-result")).toContainText("39.6");
  expect(levels.size).toBeLessThanOrEqual(4);
});

test("ruler sketches and focus mode leave the analytical selection intact", async ({ page }) => {
  await page.goto(story);
  await expect(button(page, "Swipe")).toBeVisible();
  await button(page, "Focus map").click();
  await expect(page.locator(".sidebar")).toBeHidden();
  await button(page, "Measure").click();
  const map = page.locator(".map.leaflet-container");
  await map.click({ position: { x: 360, y: 140 } });
  await map.click({ position: { x: 440, y: 220 } });
  await expect(page.locator(".ruler-value")).toHaveText(/km/);
  await expect(button(page, "Run profile")).toBeEnabled();
  await button(page, "Undo measurement point").click();
  await expect(button(page, "Run profile")).toHaveCount(0);
  await button(page, "Area").click();
  await map.click({ position: { x: 350, y: 180 } });
  await map.click({ position: { x: 450, y: 270 } });
  await expect(button(page, "Investigate area")).toBeEnabled();
  await expect(page.locator(".ruler-value")).toHaveText(/km²/);
  await page.keyboard.press("Escape");
  await expect(button(page, "Measure")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, "Focus map")).toBeFocused();
  await expect(page.getByRole("tab", { name: "Stories" })).toHaveAttribute("aria-selected", "true");
  await button(page, "Layers").click();
  await page.getByLabel("Background map").selectOption("clean");
  await expect(page.locator(".background-choice")).toContainText("Clean satellite");
  await page.getByLabel("Background map").selectOption("optical");
  await expect(page.locator(".background-source")).toHaveText(/NASA VIIRS · \d{4}-\d\d-\d\d/);
  await button(page, "Close layers").click();
  await page.getByText("Edit dates", { exact: true }).click();
  await expect(page.getByLabel("Jump to pass")).toHaveValue("11");
});

for (const width of [320, 390, 707, 820, 1024, 1280]) {
  test("map and timeline stay reachable at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 650 : 840 });
    await page.goto(story);
    await expect(button(page, "Swipe")).toBeVisible();
    await expect(page.getByRole("button", { name: "Map layer key" })).toBeVisible();
    await expect(page.locator(".map-scale")).toContainText(/m/);
    await page.getByText("Edit dates", { exact: true }).click();
    await expect(page.getByLabel("Jump to pass")).toHaveValue("11");
    await page.getByText("Done", { exact: true }).click();
    if (env.MAP_REVIEW) await page.screenshot({ path: info.outputPath("map-" + width + ".png"), fullPage: true, animations: "disabled" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.getByLabel("Map center coordinates")).toHaveValue(/\d, -?\d/);
    for (const el of [button(page, "Swipe"), button(page, "Measure"), search(page), button(page, "Focus map"), button(page, "3D")]) {
      await el.click({ trial: true, timeout: 3000 });
    }
    await button(page, "Layers").click();
    await button(page, "Regional coverage").click({ trial: true, timeout: 3000 });
    await button(page, "Close layers").click();
    await button(page, "Focus map").click();
    await expect(page.locator(".map-evidence")).toBeHidden();
    await button(page, "Exit focus").click();
    await expect(button(page, "Focus map")).toBeVisible();
  });
}
