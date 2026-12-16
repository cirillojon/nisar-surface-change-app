import { expect, test } from "@playwright/test";
import { Buffer } from "node:buffer";

const sylhet = "/workspace?mode=investigate&site=sylhet-haor-floods&compare=2026-07-14%2C2026-11-11%2Cwater";
const island = "/workspace?mode=investigate&place=anak-krakatau&date=2026-11-05";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const snapshot = (url) => JSON.parse(Buffer.from(new URL(url).hash.split(".")[1], "base64url").toString());
const cameraAt = (url) => new URL(url).hash.includes("=1.") ? snapshot(url).view.camera : undefined;

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("the saved camera survives reopening a paired result, and fit area drops just the camera", async ({ page }) => {
  await page.goto(sylhet);
  await expect(button(page, "Share investigation")).toBeVisible();
  await button(page, "Zoom in").click();
  await expect.poll(() => cameraAt(page.url())?.length).toBe(3);
  const frame = snapshot(page.url()).view.camera;
  await button(page, "Share investigation").click();
  const dialog = page.getByRole("dialog", { name: "Share investigation" });
  const field = dialog.getByLabel("Investigation link");
  const selected = await field.inputValue();
  expect(snapshot(selected).view.camera).toEqual(frame);
  await expect(dialog).toContainText("-39.6 percentage points");
  await expect(dialog).toContainText("53.3%");
  await dialog.getByLabel("Map framing").selectOption("area");
  expect(snapshot(await field.inputValue()).view.camera).toBeUndefined();
  await button(dialog, "Close").click();
  await page.goto(selected);
  await page.reload();
  await expect(button(page, "Share investigation")).toBeVisible();
  await button(page, "Share investigation").click();
  expect(snapshot(await field.inputValue()).view.camera).toEqual(frame);
});

test("3D camera keeps its location and tilt when the investigation reopens", async ({ page }) => {
  test.setTimeout(90000); // Reopening initializes the software globe twice on CI.
  await page.goto(island);
  await expect(button(page, "Share investigation")).toBeVisible();
  await button(page, "3D").click();
  const tilt = button(page, "Tilt view");
  await expect(tilt).toBeVisible({ timeout: 25000 });
  await tilt.click();
  // The first tilt pivots around the ground and retains a readable study box.
  await expect.poll(() => cameraAt(page.url())?.[4] ?? -90).toBeGreaterThan(-48);
  const camera = cameraAt(page.url());
  expect(camera[4]).toBeLessThan(-42);
  expect(camera).toHaveLength(6);
  await button(page, "Share investigation").click();
  const field = page.getByLabel("Investigation link");
  const selected = await field.inputValue();
  expect(snapshot(selected).view.camera).toEqual(camera);
  await button(page.getByRole("dialog"), "Close").click();
  await page.goto(selected);
  await page.reload();
  const overhead = button(page, "Look straight down");
  await expect(overhead).toBeVisible({ timeout: 25000 });
  await overhead.click();
  await expect.poll(() => cameraAt(page.url())?.[4]).toBeCloseTo(-90, 2);
});

async function saveSlide(page, title, first) {
  await button(page, "Save view").click();
  const dialog = page.getByRole("dialog", { name: "Save to My findings" });
  await dialog.getByRole("textbox", { name: "Title" }).fill(title);
  await dialog.getByRole("textbox", { name: /Your notes/ }).fill("Observations on " + title);
  const story = dialog.getByRole("combobox", { name: /Add to one/ });
  if (first) {
    await story.selectOption("__new__");
    await dialog.getByLabel("New story's title").fill("Signals");
  } else await story.selectOption({ label: "Signals" });
  await button(dialog, "Save").click();
  await expect(dialog).toBeHidden();
}

test("present ordered saved map findings, step by keyboard, and exit on a phone", async ({ page }) => {
  await page.goto(sylhet);
  await saveSlide(page, "Monsoon", true);
  await page.goto(island);
  await saveSlide(page, "Island", false);
  await page.getByRole("tab", { name: /My findings/ }).click();
  await button(page, "Present story").click();
  const briefing = page.getByRole("region", { name: "Story presentation" });
  await expect(briefing).toContainText("Observations on Monsoon");
  await expect(briefing).toHaveAttribute("data-map-ready", "true");
  await expect(page).toHaveURL(/site=sylhet-haor-floods/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("ArrowRight");
  await expect(briefing).toContainText("Observations on Island");
  await expect(briefing).toHaveAttribute("data-map-ready", "true");
  await expect(page.locator(".save-toast")).toBeHidden();
  await expect(page).toHaveURL(/place=anak-krakatau/);
  const map = await page.locator(".map-canvas").boundingBox();
  const card = await briefing.boundingBox();
  expect(map.height).toBeGreaterThan(200);
  expect(card.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
  await button(briefing, "Previous").click();
  await expect(briefing).toContainText("Observations on Monsoon");
  await page.keyboard.press("Escape");
  await expect(briefing).toBeHidden();
  await expect(button(page, "Present story")).toBeVisible();
  await expect(page.getByRole("tab", { name: /My findings/ })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/mode=mine/);
});
