import { expect, test } from "@playwright/test";
import { readInvestigation } from "../src/workspace/investigation.js";

const study = "/workspace?mode=stories&site=okavango-flood-pulse&compare=2026-07-08%2C2026-10-24%2Cwater";
const etna = "/workspace?mode=investigate&place=etna&compare=2026-06-17%2C2026-10-27%2Cchange";
const july = "2026-07-08";
const pair = { from: july, to: "2026-10-24" };
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const snapshot = (url) => readInvestigation(new URL(url).hash)?.snapshot;
const camera = (page) => snapshot(page.url())?.view.camera;
const chart = (page) => page.getByRole("slider", { name: /Open water on .* NISAR passes/ });
async function showStory(page) {
  await page.goto(study);
  const toggle = page.locator('[aria-controls="workspace-panel"][aria-expanded=false]');
  await expect(page.locator("#map-title")).toContainText("Okavango");
  if (await toggle.count()) await toggle.click();
  await expect(page.locator("#selection-details")).toBeVisible();
}

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("story, chart and share link preview the same image until explicitly editing dates", async ({ page }) => {
  await showStory(page);
  await page.getByRole("button", { name: /Show Jul 8, 2026/ }).click();
  await button(page, "What NISAR saw").click();
  const plot = chart(page);
  await expect(plot).toHaveAttribute("aria-valuetext", july);
  await expect(page.locator(".chain-pass-date")).toHaveAttribute("datetime", july);
  await expect(page.locator(".pass-result")).toContainText("−9.3");
  await expect(page.getByTestId("chain-readout").first()).toHaveText(/11(\.0)?%/);
  const cursor = await plot.locator(".lane-cursor").boundingBox();
  await page.mouse.click(cursor.x + cursor.width / 2, cursor.y + cursor.height / 2);
  await expect.poll(() => snapshot(page.url())?.view).toMatchObject({ ...pair, previewDate: july });
  await button(page, "Share investigation").click();
  const share = page.getByRole("dialog", { name: "Share investigation" });
  const link = share.getByLabel("Investigation link");
  const url = await link.inputValue();
  expect(snapshot(url)).toMatchObject({ view: { ...pair, previewDate: july }, evidence: { display: "-9.3 percentage points" } });
  await share.getByLabel("Share only the image on " + july).check();
  const image = await link.inputValue();
  expect(snapshot(image).view.date).toBe(july);
  expect(snapshot(image).view.from).toBeUndefined();
  await page.goto(image);
  await expect(page.locator(".pass-result")).toContainText(july);
  await expect(page.locator(".pass-dates")).toHaveCount(0);
  await page.goto(url);
  await expect(plot).toHaveAttribute("aria-valuetext", july);
  const dates = page.locator(".pass-dates");
  await dates.getByRole("button", { name: /Preview Oct 24/ }).click();
  await expect(plot).toHaveAttribute("aria-valuetext", pair.to);
  await dates.getByRole("button", { name: /Preview Jul 8/ }).click();
  await expect(plot).toHaveAttribute("aria-valuetext", july);
  await plot.press("End");
  await expect(plot).toHaveAttribute("aria-valuetext", pair.to);
  await plot.press("Home");
  await plot.press("ArrowRight");
  await expect(plot).toHaveAttribute("aria-valuetext", july);
  await plot.press("ArrowRight");
  const next = await plot.getAttribute("aria-valuetext");
  expect(next).not.toBe(july);
  await expect.poll(() => snapshot(page.url())?.view).toMatchObject({ ...pair, previewDate: next });
  await page.getByText("Edit dates", { exact: true }).click();
  await button(page, "Use as end").click();
  await expect.poll(() => snapshot(page.url())?.view).toMatchObject({ from: july, to: next });
  await button(page, "Restore story dates").click();
  await expect.poll(() => snapshot(page.url())?.view).toMatchObject(pair);
  await expect(page.locator(".pass-result")).toContainText("−9.3");
});

test("a short landscape map keeps Swipe clear of the reset controls", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(study);
  await button(page, "What NISAR saw").click();
  await chart(page).press("Home");
  await expect(page.locator(".pass-showing")).toContainText("Jun 26");
  const controls = await page.locator(".leaflet-top.leaflet-left").boundingBox();
  const review = await page.locator(".map-canvas .ir-tools").boundingBox();
  expect(review.x >= controls.x + controls.width || review.y >= controls.y + controls.height).toBeTruthy();
  await button(page, "Swipe").click();
  await expect(page.getByLabel("Swipe divider")).toBeVisible();
});

test("Swipe opens immediately and returns to the tilted, rotated 3D view", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto(study);
  await button(page, "3D").click();
  const group = page.getByRole("group", { name: "Globe controls" });
  await expect(button(group, "Tilt view")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".globe-key")).toHaveText("Very dark returns");
  await button(group, "Tilt view").click();
  await button(group, "Heading and tilt").click();
  await expect(group).toContainText("No terrain relief");
  const bearing = group.getByRole("slider", { name: "Heading" });
  await bearing.press("PageUp");
  await expect.poll(() => camera(page)?.[3]).toBeGreaterThan(10);
  await expect(page.locator(".map-geography .map-scale")).toContainText("≈");
  const saved = camera(page);
  await button(page, "Swipe in 2D").click();
  await expect(page.getByLabel("Swipe divider")).toHaveValue("50");
  await expect(page.locator(".pass-result")).toContainText("−9.3");
  await page.keyboard.press("Escape");
  await button(page, "3D").click();
  await expect(button(group, "Look straight down")).toBeVisible({ timeout: 30000 });
  await expect.poll(() => camera(page)).toEqual(saved);
  await button(group, "Heading and tilt").click();
  await button(group, "North up").click();
  await expect(bearing).toHaveValue("0");
  await expect(group.getByRole("slider", { name: "Tilt" })).toHaveValue("45");
  await bearing.press("Escape");
  await expect(button(group, "Heading and tilt")).toBeFocused();
  await button(group, "Fit study area").click();
  await expect(button(group, "Tilt view")).toBeVisible();
  await expect.poll(() => camera(page)).toBeUndefined();
});

test("Etna 3D leads directly to the counted subset in 2D", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto(etna);
  await button(page, "3D").click();
  await expect(page.locator(".globe-key")).toContainText(/Darker.*Brighter/, { timeout: 30000 });
  await expect(page.locator(".pass-result")).toContainText("0.54%");
  await button(page, "Inspect counted pixels in 2D").click();
  await expect(button(page, "Locate strongest")).toBeVisible();
  await expect(page.locator(".ir-tools")).toContainText(/271.*50,622/);
  // Inspection is optional in shared links and transient in the address bar.
  await button(page, "Share investigation").click();
  const shared = await page.getByLabel("Investigation link").inputValue();
  expect(snapshot(shared).view.inspection?.mode).toBe("counted");
});

for (const [width, height] of [[390, 844], [792, 901], [320, 650]]) {
  test("evidence and layers leave the 3D study visible at " + width, async ({ page }, info) => {
    test.setTimeout(100000);
    await page.setViewportSize({ width, height });
    await showStory(page);
    await button(page, "3D").click();
    await expect(button(page, "Tilt view")).toBeVisible({ timeout: 30000 });
    const trigger = button(page, "What NISAR saw");
    const story = page.locator("#selection-details");
    const scroll = await story.evaluate((el) => { el.scrollTop = 80; return el.scrollTop; });
    await trigger.click();
    await expect(story).toBeHidden();
    await expect(chart(page)).toBeVisible();
    const check = async (panel) => {
      const box = await page.locator(".map-canvas").boundingBox();
      const content = await panel.boundingBox();
      expect(box.height).toBeGreaterThan(140);
      expect(content.y + content.height <= box.y + 1 || content.x + content.width <= box.x + 1).toBeTruthy();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height + 1);
      await expect(button(page, "Focus map")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".globe-key")).toBeVisible();
    };
    await check(page.locator(".side-tools .chain"));
    await page.screenshot({ path: info.outputPath("chart.png") });
    await chart(page).press("Escape");
    await expect(trigger).toBeFocused();
    await expect(story).toBeVisible();
    await expect.poll(() => story.evaluate((el) => el.scrollTop)).toBe(scroll);
    const layers = button(page, "Layers");
    await layers.click();
    await expect(page.getByLabel("Place names and borders")).toBeVisible();
    await check(page.locator("#layers-options"));
    if (width > 760) {
      await expect(story).toBeVisible();
      const reader = await story.boundingBox();
      const settings = await page.locator("#layers-options").boundingBox();
      expect(reader.y + reader.height).toBeLessThanOrEqual(settings.y + 1);
      expect(settings.height).toBeLessThan(height / 2);
    } else await expect(page.getByRole("tablist", { name: "Workspace mode" })).toBeInViewport();
    await button(page, "Regional coverage").click({ trial: true });
    const toggle = await button(page, "Regional coverage").boundingBox();
    const panel = await page.locator("#layers-options").boundingBox();
    expect(toggle.x).toBeGreaterThanOrEqual(panel.x);
    expect(toggle.y + toggle.height).toBeLessThanOrEqual(panel.y + panel.height + 1);
    await page.screenshot({ path: info.outputPath("layers.png") });
    await page.keyboard.press("Escape");
    await expect(layers).toBeFocused();
  });
}
