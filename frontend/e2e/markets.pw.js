import { expect, test } from "@playwright/test";
import { switchWorkspace } from "./fisar.js";

const markets = "/workspace?mode=markets";
const fire = markets + "&commodity=sugar&event=cane-fires";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const slider = (page) => page.getByRole("slider", { name: "Observation date" });
const layer = (page) => page.getByRole("combobox", { name: "Observation layer" });

test("Markets reassigns the map label with the leading producer and previews prices without changing dates", async ({
  page,
}) => {
  await page.goto(markets + "&range=All");
  const pin = page.locator(".mk-pin");
  await expect(pin).toHaveText(/Brazil/);
  await page.getByLabel("Commodity", { exact: true }).selectOption("lithium");
  await expect(pin).toHaveText([/Australia/]);
  await expect(page.locator(".mk-rank").first()).toContainText("Australia");
  await expect(page.locator(".mk-level")).toHaveCount(3);
  const before = page.url();
  await page.locator(".mk-plot").hover({ position: { x: 120, y: 24 } });
  await expect(page.locator(".mk-preview")).toContainText(/20\d\d ·/);
  expect(page.url()).toBe(before);
  await button(page, "Events").click();
  await expect(pin).toHaveCount(0);
});

test("Markets introduces its color once and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(markets);
  const sheen = page.locator(".mk-shell .mr-workspace-switch .pf-brand");
  await expect(sheen).toBeAttached();
  await expect
    .poll(() => sheen.evaluate((el) => getComputedStyle(el, "::before").visibility))
    .toBe("hidden");
  expect(await sheen.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("mk-enter");
  await button(page, "Events").click();
  expect(await sheen.evaluate((el) => getComputedStyle(el, "::before").visibility)).toBe("hidden");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await sheen.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("none");
  await switchWorkspace(page, "Stories");
  await expect(sheen).toHaveCount(0);
});

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("Markets keeps the original investigation separate from event dates", async ({ page }) => {
  await page.goto("/workspace?mode=investigate&place=anak-krakatau&date=2026-11-05");
  await expect(page.locator("#map-title")).toContainText("Krakatau");
  await page.getByRole("tab", { name: "Markets" }).click();
  await expect(page.locator("#mode-markets")).toBeFocused();
  await button(page, "All").click();
  await page.getByRole("button", { name: /Replay São Paulo fires/ }).click();
  await expect(page.locator(".mk-pair")).toContainText("18.39");
  await page.locator(".mk-pair button").last().click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Aug 26, 2024");
  await expect(page.locator(".mk-session")).toContainText("+3.53%");
  await expect(page.locator(".mk-value")).toContainText("19.04");
  await expect(page.locator(".mk-value")).not.toContainText("+3.53%");
  await expect(page.locator('img[src*="cane-fires-fires-2024-08-26"]')).toBeVisible();
  await layer(page).selectOption("visible");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Aug 26, 2024");
  await page.reload();
  await expect(layer(page)).toHaveValue("visible");
  await slider(page).press("Home");
  await expect(button(page, "Previous observation")).toBeDisabled();
  await button(page, "Play replay").click();
  await expect(button(page, "Previous observation")).toBeEnabled();
  await button(page, "Pause replay").click();
  await switchWorkspace(page, "Investigate");
  await expect(page.locator("#map-title")).toContainText("Krakatau");
  await expect(page).toHaveURL(/2026-11-05/);
});

test("Markets location, benchmarks, world reset and NISAR handoff", async ({ page }) => {
  await page.goto(markets);
  await button(page, "Location").click();
  await page.getByRole("searchbox").fill("brazil");
  await page.locator(".mk-row").first().click();
  await expect(page.locator("#map-title")).toHaveText("Brazil");
  await expect(page.locator('img[src*="land-sugar-2d"]')).toBeVisible();
  await button(page, "World production").click();
  await page.getByLabel("Commodity", { exact: true }).selectOption("lithium");
  await expect(page.locator(".mk-quote-price")).toContainText("CNY/t");
  await expect(page.locator(".mk-latest")).toContainText(/Daily|Saved/);
  await button(page, "All").click();
  await expect(button(page, "All")).toHaveAttribute("aria-pressed", "true");
  const history = page.getByRole("slider", { name: "Price date" });
  await history.press("Home");
  await expect(history).toHaveValue("0");
  const selected = await history.getAttribute("aria-valuetext");
  await expect(page).toHaveURL(/range=All.*date=/);
  await page.reload();
  await expect(history).toHaveAttribute("aria-valuetext", selected);
  await button(page, "Events").click();
  await expect(page.locator(".mk-event-row")).toHaveCount(1);
  await button(page, "All commodities").click();
  await expect(page.locator(".mk-event-row")).toHaveCount(13);
  await page
    .locator(".mk-content")
    .getByRole("button", { name: /High water in An Giang/ })
    .click();
  await expect(layer(page)).toHaveValue("radar");
  await expect(page.locator('img[src*="/api/scenes/"]')).toBeVisible();
  await page.getByText(/Inspect radar pass/).click();
  await expect(page).toHaveURL(/site=mekong-delta-rice.*date=2026-09-11/);
  await page.goBack();
  await expect(layer(page)).toHaveValue("radar");
});

test("Markets keeps the replay functional during a price outage", async ({ page }) => {
  await page.route("**/api/markets/sugar", (route) =>
    route.fulfill({ status: 503, json: { error: "Unavailable" } }),
  );
  await page.goto(fire);
  await expect(button(page, "Retry prices")).toBeVisible();
  await button(page, "Next observation").click();
  await expect(slider(page)).not.toHaveAttribute("aria-valuetext", "Aug 23, 2024");
  await page.unroute("**/api/markets/sugar");
  await button(page, "Retry prices").click();
  await expect(page.locator(".mk-value")).toContainText("¢/lb");
});

test("Markets holds the map steady while the first quote loads", async ({ page }) => {
  let release;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/markets/sugar", async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto(markets, { waitUntil: "domcontentloaded" });
  const canvas = page.locator(".map-canvas");
  await expect(page.locator(".mk-empty-plot")).toBeVisible();
  const start = await canvas.boundingBox();
  release();
  await expect(page.locator(".mk-level").first()).toBeVisible();
  expect(Math.abs((await canvas.boundingBox()).height - start.height)).toBeLessThanOrEqual(2);
});

test("Markets keeps the selected observation while switching into and out of 3D", async ({ page }) => {
  await page.goto(fire + "&date=2024-08-26");
  await button(page, "3D").click();
  await expect(page.locator(".cesium-widget canvas")).toBeVisible({ timeout: 30000 });
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Aug 26, 2024");
  await button(page, "World production").click();
  await page
    .locator(".mk-content")
    .getByRole("button", { name: /São Paulo fires/ })
    .click();
  await button(page, "2D").click();
  await expect(page.locator('img[src*="cane-fires-fires-2024-08-23"]')).toBeVisible();
});

test("Markets chart, layers and map controls stay separated at compact widths", async ({ page }) => {
  await page.goto(fire);
  await expect(page.locator(".mk-pair")).toBeVisible();
  for (const width of [320, 390, 620, 759, 768, 960, 1120, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(layer(page)).toBeVisible();
    const toolbar = await layer(page).boundingBox();
    const toggle = await button(page, "3D").boundingBox();
    const plot = await slider(page).boundingBox();
    const map = await page.locator(".map-canvas").boundingBox();
    const clock = await page.locator(".mk-time").boundingBox();
    expect(toggle.y).toBeGreaterThanOrEqual(map.y);
    expect(toggle.x + toggle.width).toBeLessThanOrEqual(map.x + map.width);
    expect(toggle.y + toggle.height).toBeLessThanOrEqual(toolbar.y);
    expect(toolbar.x).toBeGreaterThanOrEqual(map.x);
    expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(map.y + map.height);
    const image = page.locator('img[src*="cane-fires-fires-"]:visible').first();
    await expect
      .poll(async () => {
        const box = await image.boundingBox();
        return box && box.y >= toggle.y + toggle.height && box.y + box.height <= toolbar.y;
      })
      .toBe(true);
    const summary = page.locator("[data-phone] .fm-summary");
    const dock = (await summary.isVisible()) ? await summary.boundingBox() : clock;
    expect(Math.abs(map.y + map.height - dock.y)).toBeLessThan(1);
    if (dock !== clock) expect(Math.abs(dock.y + dock.height - clock.y)).toBeLessThan(1);
    expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(width);
    expect(plot.y).toBeGreaterThan(toggle.y + toggle.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(
      await page.locator(".mk-content").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await expect(button(page, "Details")).toBeVisible();
  await expect(slider(page)).toBeInViewport();
  await button(page, "Details").click();
  await expect(page.locator(".mk-content")).toBeVisible();
});

test("Markets separates the weekend image from the closing price, and single images allow price inspection", async ({
  page,
}) => {
  await page.goto(fire + "&date=2024-08-25");
  const dot = page.locator(".mk-price-dot");
  await expect(dot).toHaveAttribute("data-quote", "2024-08-23");
  await expect(page.locator(".mk-value")).toContainText("Aug 23 quote");
  const price = await dot.boundingBox();
  const event = await page.locator(".mk-event-line").boundingBox();
  const image = await page.locator(".mk-hair").boundingBox();
  expect(Math.abs(price.x + price.width / 2 - event.x)).toBeLessThan(1);
  expect(image.x).toBeGreaterThan(event.x + 20);
  await expect(layer(page).locator('option[value="rain"]')).toContainText("1 image");
  await layer(page).selectOption("rain");
  await expect(page.locator(".mk-day")).toContainText("One image · Aug 24");
  await expect(page.locator(".mk-play")).toHaveCount(0);
  const history = page.getByRole("slider", { name: "Price date" });
  await history.press("End");
  await expect(dot).toHaveAttribute("data-quote", "2024-09-06");
  await expect(page.locator(".mk-day")).toContainText("Aug 24");
  await expect(page).toHaveURL(/date=2024-08-24/);
});

test("Markets keeps the NISAR evidence, pass and next session distinct", async ({ page }) => {
  await page.goto(markets + "&event=sylhet");
  await expect(page.locator(".mk-evidence")).toContainText("53.3% open water");
  await expect(page.locator(".mk-pair")).toContainText("Price only");
  await expect(page.locator(".mk-pair button").last()).toBeDisabled();
  await expect(page.getByRole("link", { name: /Event record|Inspect radar pass/ })).toHaveCount(1);
  await expect(page.locator(".mk-day")).toContainText("Next · Jul 26");
  const line = await page.locator(".mk-event-line").boundingBox();
  const label = await page.locator(".mk-event-at span").boundingBox();
  expect(Math.abs(line.x - (label.x + label.width / 2))).toBeLessThan(2);
  await button(page, "Next observation").click();
  await expect(page.locator(".mk-evidence")).toContainText("Jul 26");
  await expect(page.locator(".mk-evidence")).not.toContainText("53.3%");
  await expect(page.locator(".mk-price-dot")).toHaveAttribute("data-quote", "2026-07-24");
  await expect(page.getByRole("link", { name: /Event record|Inspect radar pass/ })).toHaveCount(2);
});

test("Markets phone camera and details give the image its own space and restore focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(fire + "&view=3d&date=2024-08-26");
  const map = page.locator(".map-canvas");
  await expect(page.locator(".cesium-widget canvas")).toBeVisible({ timeout: 30000 });
  expect((await map.boundingBox()).height).toBeGreaterThan(375);
  await expect(page.locator(".mk-summary")).toContainText("São Paulo fires");
  const compass = button(page, "Heading and tilt");
  await compass.click();
  const camera = page.getByRole("region", { name: "Camera settings" });
  await expect(camera).toBeVisible();
  const rect = await map.boundingBox();
  expect((await camera.boundingBox()).y).toBeGreaterThanOrEqual(rect.y + rect.height);
  await expect(slider(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(compass).toBeFocused();
  await button(page, "Details").click();
  await expect(page.locator(".mk-pair")).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(button(page, "Details")).toBeFocused();
  await button(page, "Details").click();
  await button(page, "Done").click();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(button(page, "Expand chart")).toBeVisible();
  expect((await map.boundingBox()).height).toBeGreaterThan(195);
  await button(page, "Expand chart").click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Aug 26, 2024");
  await page.setViewportSize({ width: 700, height: 390 });
  const navigation = await page.locator(".mk-navigation").boundingBox();
  const picker = await layer(page).boundingBox();
  expect(picker.x + picker.width <= navigation.x || picker.y >= navigation.y + navigation.height).toBe(
    true,
  );
  await layer(page).click({ trial: true });
});

test("Markets keeps nearby replay targets apart and can return from a historical quote", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(markets + "&commodity=rice&range=All");
  const flags = page.locator(".mk-flag");
  await expect(flags).toHaveCount(4);
  const a = await flags.nth(2).boundingBox(),
    b = await flags.nth(3).boundingBox();
  expect(a.height).toBeGreaterThanOrEqual(44);
  expect(a.y + a.height).toBeLessThanOrEqual(b.y);
  const history = page.getByRole("slider", { name: "Price date" });
  const periods = page.getByRole("group", { name: "Price history" });
  const area = await periods.boundingBox();
  await history.press("ArrowLeft");
  await expect(button(page, "Latest")).toBeVisible();
  expect(await periods.boundingBox()).toEqual(area);
  await history.press("Home");
  await expect(page.locator(".mk-value")).toContainText(/2022/);
  await button(page, "Latest").click();
  expect(await periods.boundingBox()).toEqual(area);
  await expect(page).not.toHaveURL(/date=/);
  await expect(button(page, "Latest")).toHaveCount(0);
});

test("Markets links the map to the producer list, separates vintages and expands grouped events", async ({
  page,
}) => {
  await page.goto(markets + "&range=All");
  const rank = page.locator(".mk-rank").filter({ hasText: "India" });
  await rank.focus();
  await expect(page.locator(".mk-pin")).toContainText("India · 23.4% · 2024");
  await page.locator(".mk-marker").filter({ hasText: "India" }).click();
  await expect(page.locator(".mk-legend")).toContainText("Crop area · 2020");
  await expect(page.locator(".mk-total")).toContainText("453.2 million tonnes");
  await page.locator(".mk-total summary").click();
  await expect(page.locator(".mk-total small")).toContainText("2024");
  await button(page, "Events").click();
  await expect(page.locator(".mk-event-row")).toHaveCount(3);
  const group = button(page, "2 events at this zoom");
  await group.hover();
  await expect(page.locator(".mk-pin")).toContainText("2 events at this zoom");
  await group.click();
  await expect(page.locator(".mk-event-row")).toHaveCount(2);
  await button(page, "Back to events").click();
  await button(page, "All commodities").click();
  await expect(page.locator(".mk-event-row .mk-switch-to")).toHaveCount(13);
  await expect(page.locator(".mk-flag")).toHaveCount(3);
});

test.describe("Markets touch replay", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("the first screen identifies both clocks and the map refits until manually zoomed", async ({
    page,
  }) => {
    await page.goto(markets + "&event=sylhet");
    await expect(page.locator(".mk-summary")).toContainText("53.3% open water");
    await expect(page.locator(".mk-value")).toContainText(/Jul 15.*\+5.93%/);
    await expect(page.locator(".mk-day")).toContainText("Jul 14");
    const observation = page.locator('img[src*="/api/scenes/"]:visible').first();
    await expect(observation).toBeVisible();
    const inside = () =>
      observation.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const map = el.closest(".map-canvas").getBoundingClientRect();
        return (
          box.width > 0 &&
          box.left >= map.left &&
          box.top >= map.top &&
          box.right <= map.right &&
          box.bottom <= map.bottom
        );
      });
    await expect.poll(inside).toBe(true);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(inside).toBe(true);
    const initial = (await observation.boundingBox()).width;
    await button(page, "Zoom in").tap();
    await expect.poll(async () => (await observation.boundingBox()).width).toBeGreaterThan(initial * 1.6);
    await page.setViewportSize({ width: 390, height: 844 });
    const zoomed = (await observation.boundingBox()).width;
    await button(page, "Fit study area").tap();
    await expect.poll(inside).toBe(true);
    expect(Math.abs((await observation.boundingBox()).width - zoomed)).toBeGreaterThan(2);
    await button(page, "Next observation").tap();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Jul 26, 2026");
    await button(page, "Details").tap();
    await expect(page.locator(".mk-pair button").last()).toBeInViewport();
  });
  test("large type keeps the comparison, layer and touch controls in reach", async ({ page }) => {
    await page.goto(fire + "&date=2024-08-25");
    await expect(page.locator(".mk-value")).toContainText("Aug 23 quote");
    await page.addStyleTag({
      content: `.mk-shell :is(button,select,small,strong,span,p){font-size: max(16px,1rem) !important} .mk-shell{filter:grayscale(1)}`,
    });
    await expect(button(page, "Next observation")).toBeInViewport();
    await expect(layer(page)).toBeInViewport();
    await expect(button(page, "Details")).toBeInViewport();
    await expect(page.locator(".mk-price-dot")).toBeInViewport();
    await expect(page.locator(".mk-event-at span")).toBeInViewport();
    for (const name of ["World production", "Next observation", "Details", "Play replay"]) {
      const target = await button(page, name).boundingBox();
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    }
    await button(page, "Details").tap();
    await expect(page.locator(".mk-pair")).toBeInViewport();
    expect(
      await page.locator(".mk-content").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  });
});

test("Markets retains north when tilting a freshly fitted NISAR image", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(markets + "&view=3d&event=sylhet");
  await expect(page.locator(".mk-summary")).toContainText("53.3% open water");
  await button(page, "Fit study area").click();
  await button(page, "Heading and tilt").click();
  const heading = page.getByRole("slider", { name: "Heading" });
  const tilt = page.getByRole("slider", { name: "Tilt" });
  await expect(tilt).toHaveValue("0");
  await expect(heading).toHaveValue("0");
  await tilt.press("ArrowRight");
  await expect(tilt).toHaveValue("1");
  await expect(heading).toHaveValue("0");
  await heading.press("ArrowRight");
  await expect(heading).toHaveValue("1");
  await tilt.press("ArrowLeft");
  await expect(tilt).toHaveValue("0");
  await expect(heading).toHaveValue("1");
  await button(page, "Close camera settings").click();
  for (const [width, height] of [
    [320, 640],
    [700, 390],
  ]) {
    await page.setViewportSize({ width, height });
    if (height === 390) await button(page, "Expand chart").click();
    const picker = await layer(page).boundingBox();
    const controls = await page.locator(".mk-navigation").boundingBox();
    const camera = await page.locator(".globe-controls").boundingBox();
    for (const box of [controls, camera]) {
      expect(picker.x + picker.width <= box.x || picker.y >= box.y + box.height).toBe(true);
    }
    await layer(page).click({ trial: true });
  }
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [700, 390],
  [790, 768],
  [1100, 800],
  [1440, 900],
]) {
  test(`Study tabs and the compact Markets switch stay anchored at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/workspace?mode=stories");
    const tab = (name) => page.locator("#mode-" + name);
    const boxes = () =>
      page.locator(".workspace-modes button").evaluateAll((buttons) =>
        buttons.map((button) => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return [left, top, width, height].map(Math.round);
        }),
      );
    await expect(tab("markets")).toBeInViewport();
    const initial = await boxes();
    expect(initial).toHaveLength(4);
    const panel = page.locator(".panel-action");
    const trigger = await panel.boundingBox();
    await panel.click();
    expect(await panel.boundingBox()).toEqual(trigger);
    await panel.click();
    const check = async () => {
      expect(await boxes()).toEqual(initial);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    for (const name of ["investigate", "mine"]) {
      await tab(name).click();
      await expect(tab(name)).toHaveAttribute("aria-selected", "true");
      await check();
    }
    await tab("markets").click();
    const picker = page.getByRole("link", { name: "FISAR home" });
    await expect(picker).toBeVisible();
    await expect(page.getByRole("img", { name: "FISAR" })).toBeVisible();
    await expect(page.locator(".workspace-modes")).toHaveCount(0);
    const position = await picker.boundingBox();
    const phone = width <= 760 && height >= width;
    if (phone) await expect(page.locator(".mk-overview-spark")).toBeVisible();
    if (phone || height <= 510) await button(page, "Expand chart").click();
    await expect(page.locator(".mk-level").first()).toBeVisible();
    expect(
      await page.locator(".map-header").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    expect(await picker.boundingBox()).toEqual(position);
    const toggle = page.locator(width > 760 ? ".panel-action" : ".mk-details");
    const anchor = await toggle.boundingBox();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", String(width <= 760));
    if (phone) {
      // The handle and Done move with the sheet. The main destinations stay anchored.
      const moved = await toggle.boundingBox();
      expect(moved.x).toBe(anchor.x);
      expect(moved.y).toBeLessThan(anchor.y);
      await expect(toggle).toBeInViewport();
    } else expect(await toggle.boundingBox()).toEqual(anchor);
    expect(await picker.boundingBox()).toEqual(position);
    await toggle.click();
    expect(await toggle.boundingBox()).toEqual(anchor);
    await picker.press("ArrowDown");
    await expect(page.getByRole("link", { name: "Stories" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tab("stories")).toHaveAttribute("aria-selected", "true");
    await expect(tab("stories")).toBeFocused();
    await check();
  });
}

test("Markets keeps range, chart and replay controls anchored as data changes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(markets + "&commodity=rice");
  await button(page, "Expand chart").click();
  await expect(page.locator(".mk-level").first()).toBeVisible();
  const all = button(page, "All");
  const anchor = await all.boundingBox();
  await all.click();
  await expect(page.locator(".mk-flag")).toHaveCount(4);
  await expect.poll(() => all.boundingBox()).toEqual(anchor);
  const expand = page.locator(".mk-expand");
  const box = await expand.boundingBox();
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  expect(await expand.boundingBox()).toEqual(box);
  await expand.click();
  await page.goto(fire);
  await expect(page.locator(".mk-price-dot")).toBeVisible();
  const next = button(page, "Next observation");
  const position = await next.boundingBox();
  for (let step = 0; step < 3; step++) {
    await next.click();
    expect(await next.boundingBox()).toEqual(position);
  }
});

test("The price gauge uses the latest 30 calendar days and handles a flat series", async ({ page }) => {
  await page.route("**/api/markets/*", async (route) => {
    const flat = route.request().url().endsWith("/coffee");
    await route.fulfill({
      json: {
        points: [
          ["2026-02-28", 42],
          ["2026-03-01", 12],
          ["2026-03-29", flat ? 12 : 16],
          ["2026-03-30", flat ? 12 : 13],
        ],
        symbol: flat ? "KC" : "SB",
        cached: true,
        fetched: "2026-03-30T12:00:00Z",
      },
    });
  });
  await page.goto(markets);
  const stats = page.locator(".mk-range-stats strong");
  await expect(stats).toHaveText(["12.00", "16.00"]);
  await expect(page.locator(".mk-quote-price")).toContainText("-18.75%");
  const gauge = page.locator(".mk-gauge");
  const position = () =>
    gauge.evaluate((el) => {
      const mark = el.querySelector("i").getBoundingClientRect();
      const rail = el.getBoundingClientRect();
      return Math.round((100 * (mark.x + mark.width / 2 - rail.x)) / rail.width);
    });
  expect(await position()).toBe(25);
  await page.getByLabel("Commodity", { exact: true }).selectOption("coffee");
  await expect(stats).toHaveText(["12.00", "12.00"]);
  expect(await position()).toBe(50);
});

test("Production flags follow the selected country across the list, map and mobile summary", async ({
  page,
}, info) => {
  await page.goto(markets);
  const painted = async (selector, country) => {
    const mark = page.locator(selector);
    await expect(mark).toHaveAttribute("aria-hidden", "true");
    await expect(mark.locator("use")).toHaveAttribute("href", "/markets/country-flags.svg#" + country);
    await expect.poll(() => mark.evaluate((el) => el.getBBox().width)).toBeGreaterThan(0);
  };
  await expect(page.locator(".mk-range-stats strong").first()).not.toHaveText("—");
  await painted(".mk-rank:has-text('Brazil') .mk-country-flag", "BRA");
  await expect(page.locator(".mk-rank .mk-country-flag")).toHaveCount(3);
  await page.locator(".mk-content").screenshot({ path: info.outputPath("producers.png") });
  await button(page, "Location").click();
  await page.getByRole("searchbox", { name: "Find a country" }).fill("United States");
  await painted(".mk-content .mk-country-flag", "USA");
  await page
    .locator(".mk-content")
    .getByRole("button", { name: /^United States/ })
    .click();
  await painted(".mk-country .mk-country-flag", "USA");
  const outline = page.locator(".mk-country-map path:last-child");
  const usa = await outline.getAttribute("d");
  expect(usa).toMatch(/^M/);
  await expect(page.locator(".mk-country")).toContainText("of world output");
  await page.screenshot({ path: info.outputPath("country.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await painted(".mk-summary .mk-country-flag", "USA");
  await page.screenshot({ path: info.outputPath("phone.png") });
  await button(page, "Details").click();
  await button(page, "Overview").click();
  await page.locator(".mk-rank").filter({ hasText: "India" }).click();
  await painted(".mk-summary .mk-country-flag", "IND");
  await expect(page.locator(".mk-summary")).toContainText("India");
  await expect(outline).not.toHaveAttribute("d", usa);
});

for (const width of [390, 1440]) {
  test(`Country share rows stay in place across production layers at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let release;
    const waiting = new Promise((resolve) => {
      release = resolve;
    });
    await page.route("**/api/markets/sugar", async (route) => {
      await waiting;
      await route.continue();
    });
    await page.goto(markets + "&country=USA", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".mk-empty-plot")).toBeVisible();
    const map = page.locator(".map-canvas");
    const size = await map.boundingBox();
    release();
    await expect(page.locator(".mk-level").first()).toBeVisible();
    expect(await map.boundingBox()).toEqual(size);
    const key = page.locator(".mk-region-key summary");
    await key.click();
    await expect(page.getByRole("link", { name: /MapSPAM/ })).toBeVisible();
    await key.press("Escape");
    await expect(key).toBeFocused();
    if (width === 390) await button(page, "Details").click();
    await page.locator(".fs-other summary").click();
    await page.locator(".fs-other").evaluate((el) => el.scrollIntoView({ block: "start" }));
    const rows = page.locator(".mk-output");
    const positions = () =>
      rows.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().y + node.closest(".sidebar-scroll").scrollTop),
      );
    const panel = page.locator(".mk-content");
    const height = () => panel.evaluate((node) => node.scrollHeight);
    const initial = await positions();
    const content = await height();
    for (const name of ["Natural gas", "Crude oil", "Soybeans", "Copper", "Sugar"]) {
      const row = rows.filter({ hasText: name });
      await row.scrollIntoViewIfNeeded();
      const before = await row.boundingBox();
      await row.click();
      await expect(row).toHaveAttribute("aria-pressed", "true");
      expect((await row.boundingBox()).y).toEqual(before.y);
      expect(await positions()).toEqual(initial);
      expect(await height()).toBe(content);
    }
    await page.locator(".mk-total summary").click();
    const expanded = await positions();
    await rows.filter({ hasText: "Natural gas" }).click();
    expect(await positions()).toEqual(expanded);
    if (width === 390) await button(page, "Done").click();
    await expect(page.locator(".mk-legend")).toContainText("Natural gas · 2024");
    await key.click();
    await expect(page.locator(".mk-region-key a")).toHaveText(/Energy Institute/);
  });
}
