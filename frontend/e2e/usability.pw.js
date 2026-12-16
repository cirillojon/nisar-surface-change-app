import { expect, test } from "@playwright/test";
import { readInvestigation } from "../src/workspace/investigation.js";

const story = "/workspace?mode=stories&site=sylhet-haor-floods&compare=2026-07-14%2C2026-11-11%2Cwater";
const island = "/workspace?mode=investigate&place=anak-krakatau&compare=2026-09-18%2C2026-09-30%2Cchange";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const snapshot = (url) => readInvestigation(new URL(url).hash)?.snapshot;
const sharePanel = (page) => page.getByRole("dialog", { name: "Share investigation" });
const link = (page) => sharePanel(page).getByLabel("Investigation link").inputValue();

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("story dates match the report without a compare link, and dialogs pause playback", async ({ page }) => {
  await page.goto(story.split("&compare=")[0] + "&date=2026-11-11");
  await expect(page.locator(".pass-result")).toContainText("39.6");
  await button(page, "What changed?").click();
  const report = page.locator("dialog.rs-dialog");
  await button(report, "Previous comparable pass").click();
  await expect(report).toContainText("Closing keeps 2026-07-14 → 2026-11-11");
  await button(page, "Close investigation tools").click();
  const play = page.locator(".scenes-docked button[aria-pressed]").filter({ hasText: /Play|Pause/ });
  await page.getByText("Edit dates", { exact: true }).click();
  for (const action of ["What changed?", "Share investigation"]) {
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "true");
    await button(page, action).click();
    await expect(play).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
  }
});

test("report sharing sends the previewed dates without changing the map, applying keeps the framing", async ({ page, context }) => {
  await page.goto(story);
  await expect(page.getByRole("group", { name: "Map comparison" })).toContainText("39.6");
  await button(page, "Zoom in").click();
  await expect.poll(() => snapshot(page.url())?.view.camera).toHaveLength(3);
  const camera = snapshot(page.url()).view.camera;
  await button(page, "What changed?").click();
  const report = page.locator("dialog.rs-dialog");
  await button(report, "Previous comparable pass").click();
  await expect(report).toContainText("Closing keeps 2026-07-14");
  await button(report, "Share this result").click();
  const url = await link(page);
  expect(snapshot(url)).toMatchObject({
    view: { from: "2026-10-18", to: "2026-11-11", camera, mode: "stories" },
    evidence: { display: "-3.5 percentage points", quality: "validated", reference: expect.stringContaining("provisional") },
  });
  const recipient = await context.newPage();
  await recipient.goto(url);
  await expect(recipient.getByRole("group", { name: "Map comparison" })).toContainText("3.5");
  await recipient.getByText("Edit dates", { exact: true }).click();
  await expect(recipient.getByLabel("Before date")).toHaveValue("9");
  await recipient.close();
  await button(sharePanel(page), "Close").click();
  await expect(report.locator(".rs-number")).toContainText("-3.5");
  expect(snapshot(page.url()).view.from).toBe("2026-07-14");
  await button(report, "Apply dates to map").click();
  await expect(page.getByRole("tab", { name: "Stories" })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => snapshot(page.url())?.view.from).toBe("2026-10-18");
  await button(page, "Share investigation").click();
  expect(snapshot(await link(page)).view.camera).toEqual(camera);
  await expect(sharePanel(page)).toContainText("-3.5 percentage points");
});

test("an incompatible pair remains visual only in the map and the shared headline", async ({ page }) => {
  await page.goto(story);
  await button(page, "What changed?").click();
  const report = page.locator(".rs-dialog");
  await report.getByRole("combobox", { name: "From", exact: true }).selectOption("2026-10-30");
  await expect(button(report, "Share this result")).toHaveCount(0);
  await button(report, "Inspect images only").click();
  await expect(page.locator(".pass-result")).toContainText("Visual comparison only");
  await button(page, "Share investigation").click();
  await expect(sharePanel(page).locator(".snapshot-measurement")).toContainText("2026-11-11 only");
  await expect(sharePanel(page).locator(".snapshot-warning")).toContainText("Radar modes differ");
  expect(snapshot(await link(page)).evidence.readings).toBeUndefined();
});

test("keyboard skips hidden map paths, operates the divider and restores Swipe on another screen", async ({ page, context }) => {
  await page.goto(story);
  const map = page.locator(".map.leaflet-container");
  await expect(button(page, "Swipe")).toBeVisible();
  await expect(page.locator(".leaflet-sites-pane path[tabindex='-1']").first()).toBeAttached();
  await map.focus();
  await page.keyboard.press("Tab");
  await expect(button(page, "Zoom in")).toBeFocused();
  await button(page, "Skip to map tools").press("Enter");
  await expect(button(page, "Swipe")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Swipe divider")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await button(page, "Share investigation").click();
  const url = await link(page);
  expect(snapshot(url).view.inspection).toEqual({ mode: "swipe", cut: 51 });
  await sharePanel(page).getByLabel("Include my inspection").uncheck();
  expect(snapshot(await link(page)).view.inspection).toBeUndefined();
  const receiver = await context.newPage();
  await receiver.setViewportSize({ width: 390, height: 844 });
  await receiver.goto(url);
  await expect(receiver.getByLabel("Swipe divider")).toHaveValue("51");
  await expect(receiver.locator(".scene-comparison-body")).toBeHidden();
  await receiver.keyboard.press("Escape");
  await expect(button(receiver, "Swipe")).toBeFocused();
  await expect(receiver.getByLabel("Swipe divider")).toHaveCount(0);
});

test("counted pixels, point and corrected HH result survive sharing in a fresh tab", async ({ page, context }) => {
  await page.goto(island);
  await button(page, "Show 14 counted pixels").click();
  await button(page, "Locate strongest").click();
  await expect(page.locator(".ir-reading")).toContainText("5.80 dB");
  await button(page, "Share investigation").click();
  const url = await link(page);
  expect(snapshot(url).view.inspection).toMatchObject({ mode: "counted", point: { latitude: expect.closeTo(-6.09911, 5) } });
  expect(snapshot(url).evidence.display).toBe("0.39%");
  const receiver = await context.newPage();
  await receiver.goto(url);
  await expect(receiver.locator(".ir-mask")).toBeVisible();
  await expect(receiver.locator(".ir-point")).toBeVisible();
  await expect(receiver.locator(".ir-reading")).toContainText("5.80 dB");
  await button(receiver, "Close map comparison").click();
  await button(receiver, "What changed?").click();
  const report = receiver.locator("dialog.rs-dialog");
  await report.getByRole("combobox", { name: "From", exact: true }).selectOption("2026-09-06");
  await button(report, "Share this result").click();
  const other = snapshot(await link(receiver));
  expect(other.view.from).toBe("2026-09-06");
  expect(other.view.inspection).toBeUndefined();
  expect(other.evidence.display).toMatch(/%$/);
  expect(other.evidence.readings).toContain("eligible pixels");
});

for (const width of [320, 390, 917, 1280]) {
  test("dated comparison and controls stay visible at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 650 : width === 390 ? 844 : 720 });
    await page.goto(story);
    await expect(page.locator(".pass-result")).toContainText("39.6 percentage points");
    await expect(page.locator(".pass-result")).toContainText("83.1%");
    await expect(page.locator(".pass-result")).toContainText("Jul 14 53.3%");
    await expect(page.locator(".scene-comparison-body")).toBeHidden();
    await page.getByText("Edit dates", { exact: true }).click();
    await expect(page.getByLabel("Jump to pass").locator("option").filter({ hasText: "2026-10-30" })).toContainText("different radar mode");
    await expect.poll(() => page.locator(".scene-comparison-body .compare img").evaluateAll(
      (images) => images.filter((image) => image.complete && image.naturalWidth > 0).length
    )).toBe(2);
    await page.screenshot({ path: info.outputPath("dates-" + width + ".png") });
    await page.getByText("Done", { exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await button(page, "Swipe").click({ trial: true });
    await page.screenshot({ path: info.outputPath("story-" + width + ".png") });
    await page.goto(island);
    await expect(button(page, "Show 14 counted pixels")).toBeVisible();
    await page.screenshot({ path: info.outputPath("before-" + width + ".png") });
    await button(page, "Show 14 counted pixels").click();
    await expect(button(page, "Show full layer")).toBeVisible();
    await button(page, "Frame cluster").click();
    await button(page, "Locate strongest").click();
    await expect(page.getByText(/Smoothed change/).first()).toBeInViewport();
    await page.getByText("Coverage & key", { exact: true }).click();
    await expect(page.locator(".ir-tools details div").first()).toBeInViewport();
    await expect(button(page, "Layers")).toBeInViewport({ ratio: 1 });
    await expect(button(page, "Close map comparison")).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("island-" + width + ".png") });
    await button(page, "Zoom in").click({ trial: true });
    await button(page, "Close map comparison").click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
