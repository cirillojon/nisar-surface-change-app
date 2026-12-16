import { expect, test } from "@playwright/test";

const gallery = "/workspace?mode=investigate&place=anak-krakatau&compare=2026-09-18%2C2026-09-30%2Cchange";
const study = "/workspace?mode=investigate&site=sylhet-haor-floods&compare=2026-07-14%2C2026-11-11%2Cwater";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });

test("gallery change inspector exposes the counted grid and location without selecting a new site", async ({ page }) => {
  await page.goto(gallery);
  const scope = page.getByRole("region", { name: "Image comparison tools" });
  await button(scope, "Inspect").click();
  await button(scope, "Show counted pixels").click();
  await expect(scope).toContainText("14 counted");
  await expect(scope).toContainText("3,553 eligible");
  await expect.poll(() => page.locator(".ir-mask").evaluateAll((els) => els[0]?.naturalWidth ?? 0)).toBeGreaterThan(0);
  await button(scope, "Show full layer").click();
  await expect(page.locator(".ir-mask")).toHaveCount(0);
  await button(scope, "Show counted pixels").click();
  await button(scope, "Frame cluster").click();
  await expect(page.locator(".leaflet-image-review-pane .ir-extent")).toBeVisible();
  await expect(page.getByLabel("Map center coordinates")).toHaveValue(/^-6\.099\d, 105\.415\d/);
  await expect(scope).toContainText("14 counted");
  await button(scope, "Locate strongest").click();
  await expect(scope).toContainText("Counted · brighter");
  await expect(scope).toContainText("Smoothed change");
  await expect(page.locator(".leaflet-image-review-pane path")).toBeVisible();
  await button(scope, "Inspect center").click();
  await expect(scope).toContainText("HH grid");
  await scope.getByText("Coverage & key").click();
  await expect(scope).toContainText("excluded as likely water");
  await page.keyboard.press("Escape");
  await expect(button(scope, "Swipe")).toBeFocused();
  await expect(page.locator("#map-title")).toContainText("Anak Krakatau");
});

for (const width of [1280, 390]) {
  test("study comparison stays interactive at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await page.goto(study);
    const scope = page.getByRole("region", { name: "Image comparison tools" });
    await button(scope, "Map layer key").click();
    await expect(scope).toContainText("HH below −18 dB");
    await button(scope, "Swipe").click();
    const slider = page.getByRole("slider", { name: "Swipe divider" });
    await expect(slider).toHaveAttribute("aria-valuetext", /50% 2026-07-14, 50% 2026-11-11/);
    await expect(page.locator(".map-evidence")).toBeHidden();
    const frames = page.locator(".leaflet-image-review-pane img");
    await expect(frames).toHaveCount(2);
    await expect.poll(() => frames.evaluateAll((imgs) => imgs.filter((img) => img.style.clipPath.includes("inset")).length)).toBe(2);
    await slider.press("ArrowRight");
    await expect(slider).toHaveValue("51");
    const box = await slider.boundingBox();
    const x = box.x + 20 + (box.width - 40) * 0.51;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y, { steps: 4 });
    await page.mouse.up();
    expect(Number(await slider.inputValue())).toBeGreaterThan(51);
    await button(scope, "Before").click();
    await expect(frames).toHaveCount(1);
    await button(scope, "After").click();
    await expect(frames).toHaveCount(1);
    await button(scope, "Close map comparison").click();
    await expect(frames).toHaveCount(0);
    await expect(page.locator(".map-evidence")).toBeVisible();
    await button(scope, "Swipe").click();
    await page.locator(".scene-comparison > summary").click();
    await expect(page.locator(".scene-comparison-body")).toBeVisible();
    await expect(slider).toHaveCount(0);
    await page.getByText("Done", { exact: true }).click();
    await button(scope, "Swipe").click();
    await button(page, "Measure").click();
    await expect(slider).toHaveCount(0);
    await button(page, "Close measurement").click();
    await expect(button(scope, "Swipe")).toHaveAttribute("aria-pressed", "false");
  });
}
