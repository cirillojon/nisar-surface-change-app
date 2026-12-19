import { expect, test } from "@playwright/test";
import { investigationPath } from "../src/workspace/investigation.js";

const story = "/workspace?mode=stories&site=okavango-flood-pulse&compare=2026-07-08%2C2026-10-24%2Cwater";
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const field = (scope, name) => scope.getByLabel(name, { exact: true });

// Measure the painted corner from the outside of the frame, including its border.
async function expectSharedCorner(frame, child, pseudo = null) {
  await expect(frame.locator(child).first()).toBeVisible();
  // A feed update can replace the first event between locating it and measuring its corners.
  await expect.poll(async () => {
    const offsets = await frame.evaluate((parent, { child, pseudo }) => {
      const item = parent.querySelector(child);
      const outer = parent.getBoundingClientRect();
      const inner = item.getBoundingClientRect();
      const paint = getComputedStyle(item, pseudo);
      const inset = parseFloat(getComputedStyle(parent).borderTopLeftRadius) - parseFloat(paint.borderTopLeftRadius);
      return [
        inner.left - outer.left + (pseudo ? parseFloat(paint.left) : 0) - inset,
        inner.top - outer.top + (pseudo ? parseFloat(paint.top) : 0) - inset,
      ];
    }, { child, pseudo });
    return Math.max(...offsets.map(Math.abs));
  }, { message: child }).toBeLessThan(0.6);
}

for (const width of [390, 1440]) {
  test(`Nested controls share corner centers at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/workspace?mode=stories");
    const tabs = page.locator(".workspace-modes");
    await expectSharedCorner(tabs, "#mode-stories", "::after");
    if (width === 390) expect((await tabs.locator("#mode-stories").boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expectSharedCorner(page.locator(".leaflet-control-zoom"), ".leaflet-control-zoom-in");
    await expectSharedCorner(page.locator(".map-status .map-view-toggle"), "button");
    await tabs.locator("#mode-markets").click();
    await expectSharedCorner(page.locator(".mk-tools .map-view-toggle"), "button");
    if (width === 390) {
      const toggle = page.locator(".mk-tools .map-view-toggle");
      await expect(toggle).toHaveCSS("height", "36px");
      const modes = toggle.locator("button");
      await expect(modes).toHaveCount(2);
      for (const mode of await modes.all()) {
        await expect.poll(() => mode.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return width >= 44 && [-21.5, 21.5].every((offset) =>
            document.elementFromPoint(x + width / 2, y + height / 2 + offset)?.closest("button") === el);
        })).toBe(true);
      }
      await button(page, "Explore").click();
    }
    await expectSharedCorner(page.locator(".mk-sections"), "button");
    await button(page, "Events").click();
    await expectSharedCorner(page.locator(".mk-event-row").first(), "img");
    await button(page, "FISAR menu").click();
    await expectSharedCorner(page.locator(".mr-product-menu"), "nav a");
  });
}

async function openPanel(page) {
  await page.locator("#mode-stories").waitFor({ state: "attached" });
  const toggle = page.locator('[aria-controls="workspace-panel"][aria-expanded=false]');
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.locator("#workspace-panel")).toBeVisible();
}

// The menu has to receive the click, even when a sidebar shares the screen.
for (const [width, height] of [[320, 650], [390, 844], [760, 800], [761, 800]]) {
  test("layer and pass menus dismiss one level at a time at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(story);
    await expect(page.locator(".pass-result")).toContainText("9.3");
    await openPanel(page);
    const layers = button(page, "Layers");
    const focus = await button(page, "Focus map").boundingBox();
    const view = await button(page, "2D").boundingBox();
    expect(Math.abs(focus.y - view.y)).toBeLessThan(10);
    await layers.click();
    const background = field(page, "Background map");
    await background.click();
    await page.keyboard.press("Escape");
    await expect(background).toBeVisible();
    await expect(layers).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(layers).toBeFocused();

    await page.getByText("Edit dates", { exact: true }).click();
    const first = field(page, "Before date");
    await first.click();
    await page.keyboard.press("Escape");
    await expect(first).toBeInViewport({ ratio: 1 });
    await first.selectOption({ label: "2026-07-20" });
    await expect(page.locator(".compare .pass-jump").first().locator("select option:checked")).toContainText("2026-07-20");
    await page.keyboard.press("Escape");
    await expect(page.locator(".scene-comparison-body")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("story filters stay usable through resize, typing, month boundaries and dismissal", async ({ page }) => {
  await page.goto("/workspace?mode=stories");
  await openPanel(page);
  await button(page, "Latest").click();
  const filters = page.locator(".story-filters");
  const who = filters.getByRole("combobox", { name: "Found by" });
  await who.selectOption("auto");
  const from = field(filters, "From");
  await from.fill("2024-01-31");
  const trigger = button(filters, "Open From calendar");
  await trigger.click();
  const calendar = page.getByRole("dialog", { name: "From calendar" });
  await expect(button(calendar, "January 31, 2024")).toBeFocused();
  await page.keyboard.press("PageDown");
  await expect(button(calendar, "February 29, 2024")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(from).toHaveValue("2024-03-01");
  await expect(trigger).toBeFocused();
  for (const width of [1081, 1080, 761, 760, 390, 320]) {
    await page.setViewportSize({ width, height: 775 });
    await openPanel(page);
    await expect(who).toHaveValue("auto");
    const boxes = await filters.locator(".date-entry").evaluateAll((fields) =>
      fields.map((el) => ({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth })));
    expect(boxes[1].y > boxes[0].y || boxes[1].x >= boxes[0].x + boxes[0].width).toBeTruthy();
    expect(await filters.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await trigger.click();
    await expect(calendar).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  await from.press("Alt+ArrowDown");
  await button(calendar, "Clear").click();
  await expect(from).toHaveValue("");
});

test("the date calendar respects the catalog bounds without submitting the form", async ({ page }) => {
  const bbox = [90, 23, 90.22, 23.12];
  const catalog = { product: "GCOV", start: "2026-09-01", end: "2026-10-30", layer: "color", mode: "time" };
  await page.route(/\/api\/(nisar\/(granules|coverage)|area-context)\?/, (route) => {
    return route.fulfill({ status: 502, json: { error: "Catalog unavailable" } });
  });
  await page.goto(investigationPath({ mode: "investigate", bbox, catalog, drawn: true, evidenceOpen: false }));
  await openPanel(page);
  const form = page.locator(".granule-form");
  await expect(field(form, "From")).toHaveValue(catalog.start);
  await form.evaluate((el) => el.addEventListener("submit", () => { el.dataset.submitted = "true"; }));
  await button(form, "Open From calendar").click();
  await button(form, "Next month").click();
  await expect(button(form, "Next month")).toBeDisabled();
  await expect(button(form, "October 31, 2026")).toBeDisabled();
  await button(form, "October 29, 2026").click();
  await button(form, "Open To calendar").click();
  await expect(button(form, "Previous month")).toBeDisabled();
  await expect(button(form, "October 28, 2026")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(form).not.toHaveAttribute("data-submitted", "true");
  await expect(field(form, "From")).toHaveValue("2026-10-29");
});

test.describe("short touch screen", () => {
  test.use({ viewport: { width: 320, height: 650 }, hasTouch: true });
  test("coverage and orbit controls clear the zoom buttons", async ({ page }) => {
    // Recorded from /api/nisar/orbit. The layout check should work during
    // CelesTrak outages too. The backend suite exercises propagation and caching.
    await page.clock.setFixedTime(new Date("2026-12-16T03:46:00Z"));
    await page.route(/\/api\/nisar\/orbit\?/, (route) => route.fulfill({ json: {
      start: "2026-12-16T03:45:00Z", step_s: 60, period_min: 99.83,
      elements: { source: "CelesTrak", epoch: "2026-12-15T13:15:19Z", stale: false },
      points: [[0, -173.888, -72.6364, 777.8], [60, 178.8137, -75.6567, 778.5], [120, 168.106, -78.3645, 778.9]],
    } }));
    await page.goto(story);
    await openPanel(page);
    const zoom = page.locator(".leaflet-top.leaflet-left");
    for (const [name, field, close] of [
      ["Regional coverage", "Product", "Close the coverage heatmap"],
      ["Orbit", "Speed", "Close NISAR's path"],
    ]) {
      await button(page, "Layers").tap();
      await button(page, name).tap();
      const panel = page.locator(".map-layer-panels");
      const controls = await zoom.boundingBox();
      expect((await panel.boundingBox()).x).toBeGreaterThanOrEqual(controls.x + controls.width);
      if (name === "Orbit") await expect(panel.locator(".map-layer-readout")).toContainText("779 km");
      await panel.getByRole("combobox", { name: field }).tap();
      await page.keyboard.press("Escape");
      await button(page, close).tap();
      await expect(panel).toBeHidden();
    }
  });
});

test("a calendar inside Compare places closes independently and preserves its typed value", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto(story);
  await openPanel(page);
  await button(page, "What changed?").click();
  await button(page, "Compare places").click();
  const compare = page.locator(".rs-dialog");
  await field(compare, "Start date").fill("2026-07-08");
  const trigger = button(compare, "Open Start date calendar");
  await trigger.click();
  await expect(button(compare, "July 8, 2026")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await button(compare, "July 20, 2026").click();
  await expect(field(compare, "Start date")).toHaveValue("2026-07-20");
  await expect(compare).toBeVisible();
});
