import { expect, test } from "@playwright/test";
import { saveMarket, switchWorkspace } from "./fisar.js";

const path = "/workspace?mode=markets";
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const map = (p) => p.getByRole("combobox", { name: "Market map" });
const panel = (p) => p.locator(".mk-content");
test.use({ contextOptions: { reducedMotion: "reduce" } });

test("USDA output and exports use a matched product, season and distinct country shares", async ({
  page,
}) => {
  await page.goto(path);
  await map(page).selectOption("output");
  await expect(page.locator(".mk-pin")).toHaveText(/Brazil · 22.7%/);
  await btn(page, "Exports").click();
  await expect(page.locator(".mk-pin")).toHaveText(/Brazil · 51.6%/);
  await expect(panel(page)).toContainText("61.5M t");
  await panel(page).getByText("Brazil", { exact: true }).click();
  await expect(panel(page)).toContainText("Share of world exports");
  await panel(page).getByText("Supply & stocks · 2026/27").click();
  await expect(panel(page)).toContainText("51.6%");
  await btn(page, "Cane crushed").click();
  await expect(panel(page)).toContainText("38,638,124");
});

test("the map draws one buyer relationship, preserves sort and restores a saved trade view", async ({
  page,
}) => {
  await page.goto(path + "&lens=trade");
  await panel(page).getByText("Brazil", { exact: true }).click();
  const buyers = panel(page).locator(".mi-partner");
  await expect(buyers.first()).toContainText("China");
  await btn(page, "Dependence").click();
  await expect(buyers.first()).not.toContainText("China");
  await btn(page, "Volume").click();
  const orderButton = btn(page, "Dependence");
  const before = await orderButton.boundingBox();
  await buyers.filter({ hasText: "Indonesia" }).click();
  expect(await orderButton.boundingBox()).toEqual(before);
  await expect(page).toHaveURL(/buyer=IDN/);
  await expect(panel(page).locator(".mi-focus")).toContainText("62.9%");
  await expect(page.locator(".mk-pin")).toContainText("Indonesia");
  await btn(page, "3D").click();
  await expect(page.locator(".globe-map")).toBeVisible();
  await expect(page.locator(".mk-pin")).toContainText("Indonesia");
  await btn(page, "2D").click();
  await saveMarket(page);
  await switchWorkspace(page, /My findings/);
  await expect(page.locator(".note-item").first()).toContainText("UN Comtrade");
  await btn(page, "Show on map").first().click();
  await expect(page).toHaveURL(/buyer=IDN/);
  await expect(panel(page).locator(".mi-focus")).toContainText("62.9%");
});

test("country search, manual framing and the date survive Back", async ({ page }) => {
  await page.goto(path);
  await btn(page, "Location").click();
  await page.getByRole("searchbox").fill("sugar in brazil");
  await panel(page).getByText("Sugar in Brazil").click();
  await expect(page.locator("#map-title")).toHaveText("Brazil");
  await page.locator(".leaflet-control-zoom-in").click();
  await expect(page).toHaveURL(/cam=/);
  const url = page.url();
  await panel(page).locator(".mk-event-row").filter({ hasText: "September mill" }).click();
  await expect(page).toHaveURL(/event=crush/);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("sugar in brazil");
  await page.getByRole("searchbox").fill("São Paulo fires");
  await expect(panel(page).locator(".mk-event-row")).toHaveCount(1);
});

test("shutdown reports retain their own dates and compare both contracts", async ({ page }) => {
  await page.goto(path + "&event=francine");
  await panel(page)
    .getByRole("button", { name: /Sep 13, 2024 · 41.85%/ })
    .click();
  await expect(page).toHaveURL(/report=2024-09-13/);
  await btn(page, "Compare contracts").click();
  await expect(page.locator(".mi-comparison")).toContainText("Natural gas");
  await expect(page.locator(".mi-comparison polyline")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".mi-shutdown [aria-pressed=true]")).toHaveText("13");
  await expect(page.locator(".mi-comparison")).toBeVisible();
  await page.getByRole("slider", { name: "Observation date" }).press("Home");
  await expect(page).not.toHaveURL(/report=/);
});

test("historic price discovery links to satellite evidence and restores the quote", async ({ page }) => {
  await page.goto(path + "&range=All&date=2024-08-23");
  await page.locator(".mi-headline").getByText("São Paulo fires").click();
  await expect(page).toHaveURL(/event=cane-fires/);
  await expect(panel(page)).toContainText("Five sessions");
  await page.goBack();
  await expect(page.locator(".mk-price-dot")).toHaveAttribute("data-quote", "2024-08-23");
});

test("Market navigation keeps room for replay labels and actions when the panel is narrow", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("nisar.sidebar-width", "260"));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(path + "&commodity=gas&event=francine");
  const panel = page.locator(".panel-action");
  const share = btn(page, "Copy market view");
  const nav = page.getByRole("group", { name: "Explore markets" });
  await expect(panel).toBeVisible();
  await expect(share).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 640],
    [366, 740],
    [390, 844],
    [540, 390],
    [760, 390],
    [761, 820],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const mobile = width <= 760;
    const toggle = page.locator(mobile ? ".mk-details" : ".panel-action");
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await expect(nav).toBeVisible();
    await expect(
      page.getByRole("button", { name: "All events", exact: true }).locator("svg"),
    ).toBeVisible();
    const padding = await nav.getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const label = range.getBoundingClientRect();
        const box = button.getBoundingClientRect();
        return Math.min(label.left - box.left, box.right - label.right);
      }),
    );
    expect(padding).toHaveLength(3);
    expect(Math.min(...padding), width + "px").toBeGreaterThanOrEqual(8);
    await expect(panel).toBeInViewport();
    const position = await panel.boundingBox();
    if (mobile && height >= width) {
      expect(position.x + position.width / 2).toBeCloseTo(width / 2, 0);
      expect(position.y).toBeGreaterThan(height - 80);
    } else expect(position.x).toBeLessThan(20);
    await expect(page.locator(".mr-save-view")).toBeHidden();
    await toggle.click();
    await expect(nav).toBeHidden();
    expect(await panel.boundingBox()).toEqual(position);
    await toggle.click();
  }
  await saveMarket(page);
  await expect(page.locator(".mk-feedback")).toBeInViewport();
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [700, 390],
  [820, 720],
  [1440, 900],
]) {
  test("supply, ports, weather and partner detail fit " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const suffix of [
      "lens=trade&country=BRA&buyer=IND",
      "lens=ports&point=port885",
      "lens=conditions&point=site0",
      "event=crush",
      "event=south-brazil&compare=1",
    ]) {
      await page.goto(path + "&" + suffix);
      if (width <= 760) await btn(page, "Details").click();
      else if (height <= 510) await btn(page, "Show markets").click();
      await expect(panel(page)).toBeVisible();
      if (suffix.includes("port885")) await expect(panel(page)).toContainText("IMF PortWatch");
      if (suffix.includes("site0")) {
        const bundle = await (await page.request.get("/markets/feed.json")).json();
        const { name, usualRain, rain } = bundle.data.conditions.points[0];
        await expect(panel(page)).toContainText(name);
        const row = panel(page).locator(".mi-table").filter({ hasText: "Rain · mm" });
        await expect(row.locator("span")).toHaveText(["Rain · mm", String(usualRain), String(rain)]);
      }
      const extra = await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(extra, suffix).toBeLessThanOrEqual(1);
      const nav = page.getByRole("group", { name: "Explore markets" });
      expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth), suffix).toBeLessThanOrEqual(1);
      if (width <= 760) await btn(page, "Done").click();
      await expect(page.locator(".map-canvas")).toBeVisible();
    }
  });
}

test("each trade-enabled market has price history and a reporting basis for trade and port views", async ({
  page,
}) => {
  await page.goto(path);
  await expect(page.getByLabel("Commodity", { exact: true }).locator("option")).toHaveCount(46);
  const ids = await page
    .getByLabel("Commodity", { exact: true })
    .locator(":scope > option")
    .evaluateAll((opts) => opts.map((o) => o.value));
  expect(ids).toHaveLength(12);
  for (const id of ids) {
    await page.getByLabel("Commodity", { exact: true }).selectOption(id);
    await expect(page.locator(".mk-quote-price strong")).toContainText(/\d/);
    await map(page).selectOption("trade");
    await expect(panel(page)).toContainText("share of reported exports by value");
    await expect(panel(page).locator(".mi-partner").first()).toBeVisible();
    await map(page).selectOption("ports");
    await expect(panel(page)).toContainText("IMF PortWatch");
    await expect(panel(page).locator(".mi-entry").first()).toBeVisible();
  }
});

test("a country with seasonal coverage shows actual windows and the sources behind the estimates", async ({
  page,
}) => {
  await page.goto(path + "&commodity=cotton&country=PAK");
  await panel(page).getByText("Supply, trade & conditions").click();
  await panel(page).getByText("Crop calendar", { exact: true }).click();
  await expect(panel(page)).toContainText("Southern Punjab");
  await expect(panel(page)).toContainText("May 30 – Jun 15");
  await panel(page).getByText("Currency & economy").click();
  await expect(panel(page).getByRole("link", { name: /World Bank/ })).toBeVisible();
  await btn(page, "Overview").click();
  await expect(panel(page).getByText("Fund positioning")).toHaveCount(0);
  await panel(page)
    .getByRole("button", { name: /research$/i })
    .click();
  await panel(page).getByText("Fund positioning").click();
  await expect(panel(page).getByRole("link", { name: /CFTC/ })).toBeVisible();
  await panel(page).getByText("Release calendar").click();
  await expect(panel(page).getByRole("link", { name: "USDA WASDE" })).toBeVisible();
});

test("single-image price and image dates survive saving and reopening", async ({ page }) => {
  await page.goto(path + "&event=cane-fires&layer=rain&date=2024-08-24");
  await page.getByRole("slider", { name: "Price date" }).press("End");
  await expect(page).toHaveURL(/quote=2024-09-06/);
  await saveMarket(page);
  await switchWorkspace(page, /My findings/);
  await expect(page.locator(".note-item").first()).toContainText("Sep 6, 2024");
  await btn(page, "Show on map").first().click();
  await expect(page.locator(".mk-day")).toContainText("Aug 24");
  await expect(page.locator(".mk-price-dot")).toHaveAttribute("data-quote", "2024-09-06");
});

test.describe("phone navigation", () => {
  test.use({ serviceWorkers: "block" });
  test("a linked observation keeps the phone panel open if the user opens it before sites arrive", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    let waiting = false;
    await page.context().route(/\/api\/sites\?/, async (route) => {
      waiting = true;
      await pending;
      await route.continue();
    });
    await page.goto(
      "/workspace?mode=stories&site=okavango-flood-pulse&compare=2026-07-08%2C2026-10-24%2Cwater",
    );
    await expect.poll(() => waiting).toBe(true);
    await page.locator('[aria-controls="workspace-panel"][aria-expanded=false]').click();
    await expect(page.locator("#workspace-panel")).toBeVisible();
    release();
    await expect(page.locator("#map-title")).toContainText("Okavango");
    await expect(page.locator("#workspace-panel")).toBeVisible();
    await expect(btn(page, "What changed?")).toBeVisible();
  });
});
