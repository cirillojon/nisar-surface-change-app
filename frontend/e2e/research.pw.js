import { test, expect } from "@playwright/test";
import { fisarMenu, saveMarket, switchWorkspace } from "./fisar.js";

const base = "/workspace?mode=markets&commodity=";
const work = (p) => p.locator(".mr-studio");
const nav = (p) => p.locator(".mr-nav");

test("A company comparison, selected session and period survive sharing, Following and the map", async ({
  page,
}) => {
  await page.goto(base + "rice");
  await nav(page).getByLabel("Search markets").click();
  await page.getByRole("combobox", { name: "Search all markets" }).fill("BHP");
  await page.keyboard.press("Enter");
  await expect(work(page)).toContainText("BHP Group");
  await work(page).getByText("3M", { exact: true }).click();
  await page.getByLabel("Compare with", { exact: true }).selectOption("RIO");
  await expect(page).toHaveURL(/sub=63/);
  // A comparison needs the same two colors in the key, line, cursor and end values.
  const chart = work(page).locator(".mr-chart");
  await expect(chart.locator(".mr-values .mr-key")).toHaveCount(2);
  const colors = (selector, prop = "backgroundColor") =>
    chart.locator(selector).evaluateAll((nodes, key) => nodes.map((n) => getComputedStyle(n)[key]), prop);
  const lines = await colors(".mr-plot path[vector-effect]", "stroke");
  expect(new Set(lines).size).toBe(2);
  await expect(chart.locator(".mr-endpoints")).toHaveCount(0);
  for (const part of [".mr-values .mr-key", ".mr-plot b"]) {
    expect(await colors(part)).toEqual(lines);
  }
  const slider = work(page).getByRole("slider");
  await slider.press("Home");
  await expect(slider).toHaveValue("0");
  await expect(chart.locator(".mr-endpoints")).toBeVisible();
  expect(await colors(".mr-endpoints .mr-key")).toEqual(lines);
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  const selected = await slider.getAttribute("aria-valuetext");
  await work(page).getByText("Save comparison").click();
  await work(page).locator(".mr-sections").getByRole("button", { name: "Following", exact: true }).click();
  await work(page)
    .getByRole("link", { name: /BHP.*RIO/ })
    .click();
  await expect(slider).toHaveAttribute("aria-valuetext", selected);
  await nav(page).getByText("Map", { exact: true }).first().click();
  await expect(page.locator(".map-frame")).toBeVisible();
  await nav(page).locator(".mr-label").last().click();
  await page.reload();
  await expect(slider).toHaveAttribute("aria-valuetext", selected);
  await expect(work(page)).toContainText("57.5%");
  await expect(page).toHaveURL(/sub=63/);
});

test("Briefing to activity, matching observations, shared navigation and table", async ({ page }) => {
  const desk = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(desk.sources.inspections.success));
  await page.goto(base + "soybeans&space=briefing");
  await work(page).getByText("Inspect history").first().click();
  await expect(page).toHaveURL(/space=research/);
  await page.goto(base + "soybeans&space=research&desk=markets&focus=chinaFlow");
  await expect(work(page)).toContainText("Four weeks by destination");
  const previous = work(page).locator(".mr-metrics").first();
  const old = await previous.innerText();
  await work(page).getByRole("slider").press("Home");
  await expect(previous).not.toHaveText(old);
  await work(page).getByText("Table", { exact: true }).click();
  await page.getByLabel("Table group").selectOption("funds");
  await work(page).getByRole("button", { name: "Change", exact: true }).click();
  await expect(work(page).locator("table")).toContainText("COPX");
  await expect(work(page).locator("table")).not.toContainText("YoY");
});
test("Perp quotes pause independently of stream activity and the exchange comparison stays separate", async ({
  page,
}) => {
  const t = Date.now();
  const quote = {
    price: 70,
    bid: 69.99,
    ask: 70.01,
    bidSize: 7,
    askSize: 7,
    bookAt: t,
    tradeAt: t,
    contextAt: t,
    month: "2027-02",
    volume: 101,
    interest: 12,
    funding: -0.00000001,
  };
  await page.route("**/api/pilot/board", (r) =>
    r.fulfill({
      json: { asOf: t, verified: t, available: { xyz: ["xyz:CL"] }, quotes: { "xyz:CL": quote } },
    }),
  );
  const bars = [
    [t - 7200000, 72, 300],
    [t - 3600000, 69, 406],
  ];
  await page.route("**/api/pilot/history", (r) =>
    r.fulfill({
      json: {
        "xyz:CL": {
          bars: bars.map(([t, v, n]) => [t, v, 1, n]),
          weeks: [{ bars, fri: "2026-12-04", end: t, symbol: "CLF27.NYM", close: 71, reopen: 73 }],
        },
      },
    }),
  );
  await page.goto(base + "oil&space=research&contract=xyz:CL&studyMode=perp");
  await expect(work(page)).toContainText("Recent trade");
  await expect(work(page)).toContainText("-0.000001%");
  await saveMarket(page);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("nisar.notebook.v1")).findings[0],
  );
  expect(saved.title).toBe("Perpetuals · xyz:CL");
  expect(saved.market.price).toBeUndefined();
  expect(saved.market.search).toContain("studyMode=perp");
  await work(page).getByText("Monitor contract").click();
  quote.tradeAt -= 240000;
  await page.reload();
  await expect(work(page)).toContainText("Last trade stale");
  await work(page).getByText("Weekends", { exact: true }).click();
  await expect(work(page)).toContainText("406 trades");
  await expect(page.locator("#workspace-panel")).toContainText("CLF27.NYM");
  await expect(page.locator("#workspace-panel")).toContainText("Missing hours");
  await expect(page.locator("#workspace-panel")).not.toContainText("Last trade stale");
  await expect(work(page)).toContainText("+2.82%");
  await work(page).locator(".mr-sections").getByRole("button", { name: "Following", exact: true }).click();
  await expect(work(page)).toContainText("Alerts paused");
  await page.goto(base + "wheat&space=research&studyMode=weekend");
  await expect(work(page)).toContainText("No matched weekend");
  await expect(work(page).getByRole("slider")).toHaveCount(0);
  await work(page)
    .getByRole("button", { name: /WTI.*xyz:CL/ })
    .click();
  await expect(work(page)).toContainText("406 trades");
  await page.goto(base + "oil&space=research&contract=xyz:CL&studyMode=weekend&weekend=2026-11-13");
  await work(page)
    .getByRole("button", { name: /Open latest replay/ })
    .click();
  await expect(page).toHaveURL(/weekend=2026-12-04/);
});
test("Compact research, replay, globe and search remain accessible", async ({ page }) => {
  for (const width of [320, 390, 761, 820, 1024, 1141, 1381]) {
    await page.setViewportSize({ width, height: 790 });
    await page.goto(base + "rice&space=research&event=sylhet");
    await expect(work(page).locator(".mr-scenes")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    expect(await work(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    if (width <= 390) {
      await page.getByRole("button", { name: "Details", exact: true }).click();
      await expect(page.locator(".mk-content")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(work(page).getByRole("slider")).toBeVisible();
    }
  }
});

test("Historical activity follows the selected four weeks onto the map, price timeline and finding", async ({
  page,
}) => {
  const desk = await (await page.request.get("/markets/desk.json")).json();
  const records = desk.data.inspections.soybeans.slice(-5, -1);
  const day = records.at(-1)[0],
    qty = records.reduce((n, r) => n + r[2], 0).toLocaleString("en-US") + " t";
  await page.goto(base + "soybeans&space=research&desk=markets&focus=chinaFlow");
  await work(page).getByRole("slider").press("ArrowLeft");
  await expect(page).toHaveURL(new RegExp("inspect=" + day));
  await expect(work(page).locator(".mr-values")).toContainText(qty);
  await expect(work(page).locator(".mr-anchor")).toHaveCount(2);
  const response = await page.request.get("/api/markets/soybeans");
  expect(response.ok()).toBeTruthy();
  const { points } = await response.json();
  const prior = desk.data.inspections.soybeans.at(-6)[0];
  const close = (date) => points.findLast(([d]) => d <= date)[1];
  const move = (100 * (close(day) - close(prior))) / close(prior);
  const expected = Number(move.toFixed(2));
  const futures = work(page)
    .locator(".mr-result > div")
    .filter({ hasText: /futures/ })
    .locator(".md-change");
  await expect(futures).toBeVisible();
  expect(parseFloat(await futures.textContent())).toBe(expected);
  const matched = (move > 0 ? "+" : "") + move.toFixed(2) + "%";
  await nav(page).getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.locator(".map-frame")).toContainText(qty);
  await expect(page.locator("#market-quote-at-date")).toContainText(matched);
  await saveMarket(page);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("nisar.notebook.v1")).findings[0],
  );
  expect(saved.evidence.comparisonNote).toContain(qty);
  expect(saved.evidence.date).toBe(day);
  await page.locator(".mk-time").getByText("Latest", { exact: true }).click();
  await expect(page.locator(".mk-time").getByText("Latest", { exact: true })).toHaveCount(0);
});
test("In-place reporting filters, dates and return focus survive a research visit", async ({ page }) => {
  const snapshot = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(snapshot.sources.headlines.success));
  await page.goto(base + "gas&space=briefing");
  await work(page)
    .getByRole("button", { name: /All reporting/ })
    .click();
  const search = page.getByLabel("Filter reporting");
  await search.fill("a");
  await expect(page).toHaveURL(/reports=a/);
  const target = work(page).locator(".mr-news").last();
  await target.scrollIntoViewIfNeeded();
  const offset = await work(page).evaluate((e) => e.scrollTop);
  await target.click();
  await expect(page).toHaveURL(/space=research/);
  await expect(work(page)).toContainText("Daily observations skip");
  await expect(work(page).locator(".mr-values")).not.toContainText("Since ");
  await page.goBack();
  await expect(search).toHaveValue("a");
  await expect(target).toBeFocused();
  expect(Math.abs((await work(page).evaluate((e) => e.scrollTop)) - offset)).toBeLessThan(4);
});
test("A disabled continuous feed has a named way out and stays out of normal navigation", async ({ page }) => {
  await page.route("**/api/pilot/**", (r) => r.fulfill({ status: 404 }));
  await page.goto(base + "gas&space=research&studyMode=perp&contract=xyz:CL");
  await expect(work(page)).toContainText("Continuous market data is unavailable");
  await work(page)
    .getByText(/Open Brent price/)
    .click();
  await expect(page.getByRole("main", { name: "Brent" })).toBeVisible();
  await expect(page).toHaveURL(/commodity=oil/);
  await expect(work(page).getByText("Perps", { exact: true })).toHaveCount(0);
  await expect(work(page).getByText("Monitor contract")).toHaveCount(0);
});
test("Contract selection, table group, status sorting and geographic context agree", async ({ page }) => {
  const t = Date.now();
  const q = { price: 80, bid: 80, ask: 80.01, bidSize: 3, askSize: 4, bookAt: t, contextAt: t, tradeAt: t };
  await page.route("**/api/pilot/board", (r) =>
    r.fulfill({ json: { verified: t, asOf: t, available: {}, quotes: { "xyz:CL": q } } }),
  );
  await page.route("**/api/pilot/history", (r) =>
    r.fulfill({
      json: {
        "xyz:CL": {
          bars: [
            [t - 25 * 3600000, 75, 1, 1],
            [t - 3600000, 80, 1, 1],
          ],
        },
      },
    }),
  );
  await page.goto(base + "gas&space=research&studyMode=perp");
  await page.getByLabel("Perpetual contract").selectOption("xyz:CL");
  await expect(page.getByRole("main", { name: "WTI" })).toBeVisible();
  await expect(page).toHaveURL(/commodity=oil/);
  await work(page).getByText("Table", { exact: true }).click();
  await expect(page.getByLabel("Table group")).toHaveValue("perps");
  const rows = work(page).locator("tbody tr");
  await expect(rows.first()).toContainText("WTI");
  await expect(rows.first()).toContainText("+6.67%");
  await work(page).getByRole("button", { name: "Status" }).click();
  await expect(rows.first()).toContainText("Recent trade");
  await work(page)
    .getByRole("button", { name: /Status/ })
    .click();
  await expect(rows.first()).toContainText("Feed paused");
});
test("A phone can change research tools and return keyboard focus from details", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base + "soybeans&space=research&desk=markets&focus=chinaFlow");
  const strip = work(page).getByRole("navigation", {name:"Research tools"});
  await strip.getByRole("button",{name:"Curve",exact:true}).click();
  await expect(page.getByLabel("Second delivery month")).toBeVisible();
  const details = page.getByRole("button", { name: "Details", exact: true });
  await details.click();
  await expect(page.getByRole("button", { name: "Close details", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(details).toBeFocused();
  await strip.getByRole("button",{name:"Table",exact:true}).click();
  await expect(page.getByLabel("Table group")).toBeVisible();
  expect(await work(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
});

test("Dated activity stays on the same observation across the globe and both workspaces", async ({
  page,
}) => {
  const desk = await (await page.request.get("/markets/desk.json")).json();
  const rows = desk.data.inspections.soybeans.slice(-5, -1);
  const day = rows.at(-1)[0],
    label = rows.reduce((t, r) => t + r[2], 0).toLocaleString("en-US") + " t";
  await page.goto(base + "soybeans&desk=markets&focus=chinaFlow&inspect=" + day);
  await expect(page.locator(".map-frame")).toContainText(label);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(page.locator(".globe-map")).toBeVisible();
  await expect(page.locator(".mk-marker").filter({ hasText: label })).toHaveCount(1, { timeout: 22000 });
  await nav(page).getByRole("button", { name: "Research" }).click();
  await expect(work(page).locator(".mr-values")).toContainText(label);
  await work(page).getByText("Price", { exact: true }).click();
  await expect(work(page).getByText("Matched", { exact: true })).toHaveAttribute("aria-pressed", "true");
  await nav(page).getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.locator(".globe-map")).toBeVisible();
  await expect(page).toHaveURL(/view=3d/);
});
test("Short landscape, phone and tablet all have a single period control and no overflow", async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 680],
    [390, 844],
    [640, 370],
    [761, 755],
    [820, 800],
    [1024, 768],
    [1400, 910],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(base + "copper&space=research&desk=markets&focus=BHP&vs=RIO&sub=63");
    await expect(work(page).locator(".mr-difference")).toBeVisible();
    await expect(nav(page).getByLabel("Search markets")).toBeVisible();
    await expect(page.locator(".panel-action")).toBeVisible();
    expect(
      await page.locator(".map-header").evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(1);
    if (width > 760) {
      if (width <= 960) await page.getByRole("button", { name: "Details", exact: true }).click();
      await expect(page.locator(".md-content")).toContainText("57.5%");
      await expect(page.getByRole("button", { name: "3M", exact: true })).toHaveCount(1);
    }
    expect(await work(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("A story dropped on refresh never falls through to an unrelated return", async ({ page }) => {
  await page.goto(base + "gas&space=research&desk=briefing&focus=news-expired");
  await expect(page.getByRole("main", { name: "Story unavailable" })).toBeVisible();
  await expect(work(page).getByRole("slider")).toHaveCount(0);
  await work(page)
    .getByText(/Current reporting/)
    .click();
  await expect(page.getByLabel("Filter reporting")).toBeVisible();
  await expect(work(page).getByText("Natural gas", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Phone search keeps the field and long results within the dialog", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(base + "soybeans&space=briefing");
  const button = nav(page).getByLabel("Search markets");
  await button.click();
  const input = page.getByRole("combobox", { name: "Search all markets" });
  await expect(input).toBeFocused();
  expect(await input.evaluate((el) => el.clientWidth)).toBeGreaterThan(155);
  const hits = page.getByRole("listbox", { name: "Search results" });
  await expect(hits.getByRole("option").first()).toBeVisible();
  expect(await hits.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await input.fill("Brazil");
  const brazil = hits.getByRole("option", { name: /Brazil Country/ });
  await expect(brazil.locator(".mk-country-flag")).toBeVisible();
  await input.press("ArrowDown");
  await expect(hits.getByRole("option", { selected: true })).toHaveCount(1);
  await input.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Treasury contract, Curve and Back work without a saved desk or spread", async ({ page }) => {
  const t = Date.now();
  const quote = {
    price: 4.98,
    bid: 4.97,
    ask: 4.99,
    mark: 4.98,
    oracle: 4.98,
    interest: 200,
    bookAt: t,
    contextAt: t,
    tradeAt: t,
  };
  await page.route("**/api/pilot/board", (r) =>
    r.fulfill({ json: { asOf: t, verified: t, quotes: { "para:10Y": quote } } }),
  );
  await page.route("**/api/pilot/history", (r) =>
    r.fulfill({
      json: {
        "para:10Y": {
          bars: [
            [t - 36 * 3600000, 4.8, 1, 5],
            [t - 5 * 3600000, 4.9, 1, 1],
            [t - 7200000, 4.97, 1, 2],
            [t - 3600000, 4.98, 1, 3],
          ],
        },
      },
    }),
  );
  const url = base + "soybeans&brief=all&space=research&studyMode=perp&contract=para%3A10Y";
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(url);
  const stats = work(page).getByRole("region", { name: "Contract details" });
  await expect(stats).toContainText("4.97 / 4.99");
  const chart = work(page).locator(".mr-chart");
  const desktop = await chart.boundingBox();
  const side = await stats.boundingBox();
  expect(side.x).toBeGreaterThan(desktop.x + desktop.width);
  expect(side.y).toBeCloseTo(desktop.y);
  expect(side.height).toBeCloseTo(desktop.height);
  await expect(chart.getByRole("button", { name: "1W" })).toHaveAttribute("aria-pressed", "true");
  await expect(chart.locator(".mr-isolated")).toHaveAttribute("d", /^M[^M]+M[^M]+$/);
  await expect(chart.locator(".mr-gaps")).toHaveAttribute("d", /^M[^M]+M[^M]+$/);
  const cursor = chart.getByRole("slider");
  await expect(cursor).toHaveAttribute("max", "3");
  await cursor.press("Home");
  await cursor.press("ArrowRight");
  await expect(chart).toContainText("1 trade");
  await expect(cursor).toHaveAttribute("aria-valuetext", /4\.90 %/);
  await expect(page).toHaveURL(new RegExp("inspect=" + (t - 4 * 3600000)));
  await chart.getByRole("button", { name: "1D" }).click();
  await expect(page).not.toHaveURL(/inspect=/);
  await expect(cursor).toHaveAttribute("max", "2");
  await expect(cursor).toHaveValue("2");
  await expect(work(page).locator(".mr-timing")).toBeHidden();
  await work(page).getByText("Pricing & availability").click();
  await expect(work(page).locator(".mr-timing")).toContainText("Book ·");
  await expect(work(page).locator(".mr-timing")).toContainText("Context ·");
  await work(page).getByText("Pricing & availability").click();
  await expect(stats.getByText("Open interest · units")).toBeInViewport();
  const curve = work(page).getByRole("button", { name: "Curve", exact: true });
  await curve.click();
  const front = page.getByRole("combobox", { name: "First delivery month" });
  const next = page.getByRole("combobox", { name: "Second delivery month" });
  await expect(front).toBeVisible();
  expect(await front.inputValue()).not.toBe(await next.inputValue());
  await page.goBack();
  await expect(stats).toBeVisible();
  await work(page).getByRole("button", { name: "Table", exact: true }).click();
  await curve.click();
  await expect(front).toBeVisible();
  await front.selectOption({ index: 1 });
  await page.reload();
  expect(await front.inputValue()).not.toBe(await next.inputValue());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(stats).toBeVisible();
  const mobile = await chart.boundingBox();
  expect((await stats.boundingBox()).y).toBeGreaterThanOrEqual(mobile.y + mobile.height);
  expect(await work(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("Table subject, value and date stay aligned with the headers during hover", async ({ page }) => {
  await page.goto(base + "soybeans&space=research&studyMode=table");
  const table = work(page).getByRole("table");
  const row = table.locator("tbody tr").nth(1);
  await expect(row).toBeVisible();
  const initial = await row.boundingBox();
  await row.hover();
  const cells = await row
    .locator("td")
    .evaluateAll((items) => items.map((i) => Math.round(i.getBoundingClientRect().x)));
  const headers = await table
    .locator("th")
    .evaluateAll((items) => items.map((i) => Math.round(i.getBoundingClientRect().x)));
  expect(cells).toEqual(headers);
  expect(await row.boundingBox()).toEqual(initial);
});

test("Location ranks the active commodity, switches metric, filters and stays usable on phones", async ({
  page,
}) => {
  await page.goto(base + "soybeans&browse=locations");
  const sort = page.getByLabel("Sort locations");
  const rows = page.locator(".mk-location-order ~ button.mk-row");
  await expect(sort).toHaveValue("outputDesc");
  await expect(rows.first()).toContainText("Brazil");
  await sort.selectOption("outputAsc");
  await expect(rows.first()).not.toContainText("Brazil");
  await expect(rows.last()).toContainText("—");
  await sort.selectOption("gdpDesc");
  await expect(rows.first()).toContainText("United States");
  await expect(rows.first()).toContainText("$");
  await expect(rows.last()).toContainText("—");
  await page.getByLabel("Find a country").fill("Brazil");
  await expect(rows.first()).toContainText("Brazil");
  await expect(rows.first()).toContainText("$");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.reload();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await expect(sort).toBeVisible();
  await expect(page.getByLabel("Find a country")).toHaveValue("Brazil");
  await page.getByLabel("Find a country").clear();
  await sort.selectOption("za");
  await expect(rows.first()).toContainText("Zimbabwe");
  const line = page.locator(".mk-location-order");
  expect(await line.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("Reporting shows publisher covers and keeps the row intact if an image fails", async ({ page }) => {
  const snapshot = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(snapshot.sources.headlines.success));
  snapshot.data.gdelt = [];
  snapshot.data.headlines = snapshot.data.headlines.slice(0, 1);
  snapshot.data.headlines[0].image = "https://news.example.org/cover.jpg";
  await page.route("**/markets/desk.json", (route) => route.fulfill({ json: snapshot }));
  await page.route("https://news.example.org/cover.jpg", (route) => route.abort());
  await page.goto(base + "gas&space=briefing&briefView=reports");
  const cover = work(page).locator(".mr-cover").first();
  await expect(cover).toBeVisible();
  await expect(cover.locator("img")).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(cover.locator("img")).toHaveAttribute("hidden", "");
  expect((await cover.innerText()).trim()).toBeTruthy();
  await expect(work(page).locator(".mr-news").first()).toContainText(snapshot.data.headlines[0].title);
});

test("Selected rows clear adjacent rules and the first location restores its rule on exit", async ({
  page,
}) => {
  const clear = "rgba(0, 0, 0, 0)";
  await page.goto(base + "cocoa&space=research&studyMode=table&group=curves");
  const table = work(page).getByRole("table");
  const first = table.locator("tbody tr").first();
  await expect(first).toHaveAttribute("aria-current", "true");
  const cell = first.locator("td").first();
  await expect(table.locator("th").first()).toHaveCSS("border-bottom-color", clear);
  await expect(cell).toHaveCSS("border-bottom-color", clear);
  const sheen = () => cell.evaluate((el) => getComputedStyle(el, "::before").filter);
  const original = await sheen();
  await first.hover();
  await expect.poll(sheen).toMatch(/brightness\(1\.1\)/);
  await page.mouse.move(1, 1);
  await expect.poll(sheen).toBe(original);

  await page.goto(base + "soybeans&browse=locations");
  const order = page.locator(".mk-location-order");
  await expect(order).toBeVisible();
  await expect(order).not.toHaveCSS("border-bottom-color", clear);
  await page.locator(".mk-location-order + .mk-row").hover();
  await expect(order).toHaveCSS("border-bottom-color", clear);
  await page.mouse.move(1, 1);
  await expect(order).not.toHaveCSS("border-bottom-color", clear);

  await page.goto(base + "oil&lens=fields");
  const chip = page.locator(".mi-layer-control > small");
  await expect(chip).toBeVisible();
  const field = await page.getByLabel("Market map", { exact: true }).boundingBox();
  expect(await chip.boundingBox()).toMatchObject({ y: field.y, height: field.height });
});

test("Research tracks the active label, keeps the range inside the chart and the plot stable", async ({
  page,
}) => {
  await page.goto(base + "gas&space=research&studyMode=price&range=All");
  const studio = work(page);
  const strip = studio.locator(".mr-sections");
  const price = strip.getByRole("button", { name: "Price", exact: true });
  const plot = studio.locator(".mr-plot input").first();
  await expect(plot).toBeVisible();
  const aligned = () =>
    strip.evaluate((nav) => {
      const label = nav.querySelector('button[aria-pressed="true"] span').getBoundingClientRect();
      const line = nav.querySelector(".mr-indicator").getBoundingClientRect();
      return Math.max(Math.abs(label.x - line.x), Math.abs(label.width - line.width));
    });
  await expect.poll(aligned).toBeLessThan(1);
  const start = (await studio.locator("#mr-heading").boundingBox()).x;
  expect((await strip.locator("button span").first().boundingBox()).x).toBeCloseTo(start, 0);
  const range = studio.locator(".mr-chart").getByRole("group", { name: "Price history" });
  const box = await studio.locator(".mr-chart").first().boundingBox();
  expect((await range.boundingBox()).x).toBeGreaterThan(box.x + box.width / 2);
  const before = await plot.boundingBox();
  await plot.hover();
  await expect(studio.locator(".mr-values > div:last-child > button")).toHaveCount(0);
  expect(await plot.boundingBox()).toEqual(before);
  await strip.getByText("Curve", { exact: true }).click();
  await expect.poll(aligned).toBeLessThan(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await price.click();
  await expect(strip.locator(".mr-indicator")).toHaveCSS("transition-duration", "0s");
  await expect.poll(aligned).toBeLessThan(1);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect.poll(aligned).toBeLessThan(1);
  await expect(range).toBeVisible();
});

test("Briefing disclosures keep their trigger in place and calendar actions have breathing room", async ({
  page,
}) => {
  await page.goto(base + "soybeans&space=briefing");
  await expect(work(page).getByRole("heading", { name: "Market briefing" })).toBeVisible();
  const details = work(page)
    .locator(".mr-development details")
    .filter({ hasText: /More · Ports/ })
    .first();
  const summary = details.locator("summary");
  await summary.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const y = (await summary.boundingBox()).y;
  for (const open of [true, false]) {
    await summary.click();
    await expect(details).toHaveJSProperty("open", open);
    await details.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
    });
    if (open) await expect(details.locator(".mr-item").first()).toHaveCSS("border-left-width", "0px");
    expect((await summary.boundingBox()).y).toBeCloseTo(y, 0);
  }
  const release = work(page).locator(".mr-release:has(button)").first();
  const date = await release.locator(":scope > small").boundingBox();
  for (const kind of ["a", "button"]) {
    const action = release.locator(kind).first();
    await expect(action).toHaveCSS("border-radius", "8px");
    const box = await action.boundingBox();
    expect(kind === "a" ? date.y - box.y - box.height : box.y - date.y - date.height).toBeGreaterThan(0);
  }
});

test("Fund sidebar returns match the selected research period and open a synchronized comparison", async ({
  page,
}) => {
  await page.goto(base + "soybeans&desk=markets&focus=SPY&space=research&studyMode=price");
  await expect(page.locator(".panel-action")).toHaveAttribute("aria-expanded", "true");
  const peer = page.locator(".md-funds .md-row").filter({ hasText: "QQQ" });
  await expect(peer).toBeVisible();
  await work(page).getByRole("button", { name: "3M", exact: true }).click();
  await expect(page.getByLabel("SPY closing prices in USD")).toContainText("3M low");
  const change = await peer.locator(".md-change").innerText();
  await peer.click();
  await expect(page.getByLabel("Compare with", { exact: true })).toHaveValue("QQQ");
  await expect(work(page).locator(".mr-values strong").nth(1)).toHaveText(change);
  await expect(peer.locator(".fs-key")).toHaveCSS(
    "background-color",
    await work(page)
      .locator(".mr-values .mr-key")
      .nth(1)
      .evaluate((e) => getComputedStyle(e).backgroundColor),
  );
  await expect(page).toHaveURL(/sub=63/);
  await peer.click();
  await expect(page.getByLabel("Compare with", { exact: true })).toHaveValue("");
});

test("Reporting has one lead, topic navigation and a retraceable path through a story and its theme", async ({
  page,
}) => {
  const snapshot = await (await page.request.get("/markets/desk.json")).json();
  const now = new Date(snapshot.sources.headlines.success);
  await page.clock.setFixedTime(now);
  snapshot.data.gdelt = [];
  // De-clustered fixture with enough stories to scroll and test return focus.
  const titles = [
    "Brent refinery inspection",
    "Pacific freight",
    "Wheat harvest",
    "Cooling grid",
    "Copper supply",
    "Soybean imports",
    "Natural gas exports",
    "Offshore production",
    "Distillate inventory",
    "Pipeline repairs",
    "Diesel cargo",
    "Drilling equipment",
  ];
  const tags = ["oil", "shipping", "wheat", "power", "copper", "soybeans", "gas"];
  snapshot.data.headlines = titles.map((title, i) => ({
    ...snapshot.data.headlines[0],
    title,
    publisher: "Test desk",
    tags: [tags[i] || "oil"],
    url: "https://example.org/report/" + i,
    at: new Date(+now - 60000 * i).toISOString(),
  }));
  await page.route("**/markets/desk.json", (route) => route.fulfill({ json: snapshot }));
  await page.goto(base + "soybeans&space=briefing&briefView=reports");
  const root = work(page);
  const topic = page.getByLabel("Reporting topic", { exact: true });
  await expect(root.locator(".mr-feature")).toContainText(titles[0]);
  await expect(root.locator(".mr-news").filter({ hasText: titles[0] })).toHaveCount(1);
  await expect(topic).toBeHidden();
  await root.getByRole("button", { name: "Energy", exact: true }).click();
  await expect(root.locator(".mr-news")).toHaveCount(8);
  await expect(root.locator(".mr-edition")).not.toContainText("Wheat harvest");
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(topic).toHaveValue("Energy");
  await expect(topic).toBeVisible();
  await expect(root.locator(".mr-topics")).toBeHidden();
  await topic.selectOption("Shipping");
  await expect(root.locator(".mr-feature")).toContainText("Pacific freight");
  await topic.selectOption("Energy");
  await page.setViewportSize({ width: 1440, height: 750 });
  await page.getByLabel("Filter reporting").fill("Test desk");
  const target = root.locator(".mr-news").last();
  await target.scrollIntoViewIfNeeded();
  const offset = await root.evaluate((e) => e.scrollTop);
  const path = page.url();
  await target.click();
  await expect(root.locator(".mr-news-study")).toBeVisible();
  const story = page.url();
  expect((await root.locator(".mr-news-study").boundingBox()).y).toBeGreaterThan(
    (await root.locator(".mr-chart").first().boundingBox()).y,
  );
  const sidebar = page.locator(".md-content");
  const theme = sidebar.getByRole("button", { name: /European energy security/ });
  await theme.click();
  await expect(page).toHaveURL(/focus=europe/);
  await root.getByRole("button", { name: "← Back to story" }).click();
  await expect(page).toHaveURL(story);
  await expect(theme).toBeFocused();
  await root.getByRole("button", { name: "← Back to reporting" }).click();
  await expect(page).toHaveURL(path);
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport({ ratio: 0.99 });
  // Details stays open on return. Its narrower article column can change the maximum scroll offset.
  const [top, max] = await root.evaluate((e) => [e.scrollTop, e.scrollHeight - e.clientHeight]);
  expect(Math.abs(top - Math.min(offset, max))).toBeLessThan(4);
});

test("A second bookmark click removes only that finding and survives reload", async ({ page }) => {
  const saved = page.getByRole("button", { name: "Saved to My findings", exact: true });
  const save = page.getByRole("button", { name: "Save market view", exact: true });
  for (const commodity of ["coffee", "oil"]) {
    await page.goto(base + commodity + "&space=research&studyMode=price");
    await expect(work(page).locator(".mr-plot").first()).toBeVisible();
    await saveMarket(page);
  }
  await fisarMenu(page);
  await saved.click();
  await fisarMenu(page);
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await fisarMenu(page);
  await expect(save).toBeVisible();
  const findings = await page.evaluate(
    () => JSON.parse(localStorage.getItem("nisar.notebook.v1")).findings,
  );
  expect(findings.filter((f) => !f.deletedAt).map((f) => f.market.id)).toEqual(["coffee"]);
  expect(findings.filter((f) => f.deletedAt).map((f) => f.market.id)).toEqual(["oil"]);
});

test("Briefing scale, country output, sidebar periods and unframed research ranges at narrow widths", async ({
  page,
}) => {
  const snapshot = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(snapshot.sources.inspections.success));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(base + "soybeans&space=briefing");
  const chart = work(page).locator(".mr-lead-chart");
  await expect(chart.locator(".mr-high")).toBeVisible();
  expect((await chart.locator(".mr-high").boundingBox()).height).toBeLessThan(22);
  await expect(chart.locator(".mr-dates time")).toHaveCount(2);
  await expect(work(page).locator(".mr-matched")).toContainText("Previous");
  await page.goto(base + "gas&country=USA");
  await page.locator(".mk-details").first().click();
  const output = page.locator(".mk-total summary");
  const label = await output.locator("span").boundingBox();
  const value = await output.locator("strong").boundingBox();
  expect(Math.abs(label.y - value.y)).toBeLessThan(3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "soybeans&desk=markets&focus=SPY");
  const series = page.locator(".md-series");
  await expect(series.locator(".md-chart")).toBeVisible();
  await series.getByRole("button", { name: "1W" }).click();
  await expect(series.locator(".md-meta").first()).toContainText("SPY · 1W");
  await expect(series.locator(".md-tabs")).toHaveCSS("box-shadow", "none");
  await page.goto(base + "coffee&space=research&studyMode=price");
  const periods = work(page).getByRole("group", { name: "Price history" });
  await expect(periods).toHaveCSS("box-shadow", "none");
  await periods.getByText("All", { exact: true }).click();
  await expect(page).toHaveURL(/range=All/);
  await work(page).locator(".mr-sections").getByText("Curve", { exact: true }).click();
  await expect(work(page).locator(".mr-chart")).toContainText("same-session daily close by delivery month");
});

const researchRoot = "/workspace?mode=markets&space=research";

test("Research opens without a commodity, synchronizes fund dates and preserves the comparison window", async ({
  page,
}) => {
  const quotes = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/markets/")) quotes.push(r.url());
  });
  const desk = await (await page.request.get("/markets/desk.json")).json();
  await page.goto(researchRoot);
  await expect(page.getByRole("main", { name: "Market research" })).toBeVisible();
  await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("");
  await expect(page.getByRole("button", { name: "Save market view" })).toHaveCount(0);
  await expect(page.locator(".rh-plot polyline")).toHaveCount(5);
  const table = page.locator(".mr-table");
  await expect(table.locator("tbody tr")).toHaveCount(46);
  await expect(table.locator("[aria-current=true]")).toHaveCount(0);
  const period = page.getByRole("group", { name: "Comparison period" });
  await period.getByText("3M").click();
  await expect(page).toHaveURL(/sub=63/);
  const cursor = page.getByRole("slider", { name: "Compare fund returns by session" });
  await expect(cursor).toHaveValue("62");
  const spy = desk.data.securities.SPY.slice(-63);
  const target = page.locator('[data-return="fund-SPY"]');
  const format = (x) =>
    x.toLocaleString("en-US", { maximumFractionDigits: 2, signDisplay: "exceptZero" }) + "%";
  await expect(target.locator("strong")).toHaveText(format(100 * (spy.at(-1)[1] / spy[0][1] - 1)));
  await cursor.press("Home");
  await expect(target.locator("strong")).toHaveText("0%");
  await cursor.press("ArrowRight");
  await expect(target.locator("strong")).toHaveText(format(100 * (spy[1][1] / spy[0][1] - 1)));
  await target.click();
  await expect(page).toHaveURL(new RegExp("date=" + spy[1][0]));
  await expect(page.getByRole("main", { name: "S&P 500" })).toBeVisible();
  await expect(page.getByLabel("Research subject")).toHaveValue("SPY");
  await expect(page.locator(".mr-title")).not.toContainText("Sugar");
  expect(new URL(page.url()).searchParams.has("commodity")).toBe(false);
  await saveMarket(page);
  await expect(page.locator(".mr-save-view")).toHaveAttribute("aria-pressed", "true");
  const finding = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("nisar.notebook.v1")).findings.at(-1),
  );
  expect(finding.title).toBe("SPY · S&P 500");
  expect(finding.market.id).toBe("SPY");
  expect(quotes).toEqual([]);
  await page.getByRole("button", { name: "All markets", exact: true }).click();
  await expect(target).toBeFocused();
  await expect(period.getByText("3M")).toHaveAttribute("aria-pressed", "true");
  await switchWorkspace(page, /My findings/);
  await expect(page).toHaveURL(/mode=mine/);
  await page.reload();
  await page.getByRole("button", { name: "Open research" }).click();
  const subject = page.getByLabel("Research subject");
  await expect(subject).toHaveValue("SPY");
  await expect(page).toHaveURL(new RegExp("date=" + spy[1][0]));
  await expect(page.locator(".mr-save-view")).toHaveAttribute("aria-pressed", "true");
  await subject.selectOption("QQQ");
  await expect(page.getByRole("main", { name: "Nasdaq 100" })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("commodity")).toBe(false);
});

test("Research pins the session under the pointer across the full plot, including near the edges", async ({
  page,
}) => {
  await page.goto(researchRoot);
  await page.getByRole("group", { name: "Comparison period" }).getByText("3M").click();
  const hero = page.locator(".rh-hero");
  const cursor = hero.getByRole("slider");
  const date = hero.locator(".rh-dates time");
  await expect(cursor).toHaveValue("62");
  for (const width of [1440, 640, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(hero.locator(".rh-legend button")).toHaveCount(5);
    const plot = await cursor.boundingBox();
    const y = plot.y + plot.height / 2;
    for (const i of [61, 3, 31]) {
      const x = plot.x + (i / 62) * plot.width;
      if (i !== 31) {
        await page.mouse.move(x, y);
        await expect(cursor).toHaveValue(String(i));
      }
      await page.mouse.click(x, y);
      await page.mouse.move(0, 0);
      await expect(cursor).toHaveValue(String(i));
      await expect(date).toBeVisible();
      expect(await cursor.getAttribute("aria-valuetext")).toContain(await date.textContent());
      const chip = await date.boundingBox();
      expect(chip.x).toBeGreaterThanOrEqual(plot.x);
      expect(chip.x + chip.width).toBeLessThanOrEqual(plot.x + plot.width);
      for (const tick of await hero.locator(".rh-dates small:visible").all()) {
        const label = await tick.boundingBox();
        expect(Math.max(label.x - chip.x - chip.width, chip.x - label.x - label.width)).toBeGreaterThan(3);
      }
    }
    await cursor.press("Escape");
    await expect(cursor).toHaveValue("62");
    await expect(date).toBeHidden();
    expect(await hero.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("Research table keeps filters, sorting and return focus while drilling into individual markets", async ({
  page,
}) => {
  await page.goto(base + "soybeans");
  const chip = page.locator(".mi-layer-control > small");
  await expect(chip).toContainText("Soybeans");
  expect(await chip.evaluate((e) => getComputedStyle(e, "::before").content)).toBe("none");
  await nav(page).getByRole("button", { name: "Research" }).click();
  const group = page.getByRole("navigation", { name: "Market groups" });
  await expect(group.locator("[data-active]")).toContainText("Commodities");
  const filter = page.getByLabel("Filter table");
  await filter.fill("arabica");
  const coffee = page.locator(".mr-table tbody button").filter({ hasText: "Coffee" });
  await coffee.click();
  await expect(page.getByRole("main", { name: "Arabica" })).toBeVisible();
  await work(page).getByText("Table", { exact: true }).click();
  await expect(work(page).getByLabel("Table group")).toBeVisible();
  await nav(page).getByRole("button", { name: "Research" }).click();
  await expect(filter).toHaveValue("arabica");
  await expect(coffee).toBeFocused();
  await group.getByRole("button", { name: "Funds" }).click();
  await expect(filter).toHaveValue("");
  await work(page).getByRole("button", { name: "Change", exact: true }).click();
  await filter.fill("QQQ");
  await page.reload();
  const qqq = page.locator(".mr-table tbody button").filter({ hasText: "QQQ" });
  await qqq.click();
  await expect(page.getByRole("main", { name: "Nasdaq 100" })).toBeVisible();
  await page.goBack();
  await expect(qqq).toBeFocused();
  await expect(group.locator("[data-active]")).toContainText("Funds");
  await expect(filter).toHaveValue("QQQ");
  await expect(page.locator('.mr-table th[aria-sort="descending"]')).toContainText("Change");
});

test("Returning from the overview restores the country and map layer that opened it", async ({ page }) => {
  await page.goto(base + "soybeans&country=BRA&view=2d");
  await expect(page.locator(".mk-country-map").first()).toBeAttached();
  const original = page.url();
  await nav(page).getByRole("button", { name: "Research" }).click();
  await expect(page.locator(".rh-home")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Market groups" })
    .getByRole("button", { name: "Macro" })
    .click();
  await nav(page).getByRole("button", { name: "Map", exact: true }).click();
  await expect(page).toHaveURL(original);
  await expect(page.locator(".mk-country-map").first()).toBeAttached();
});

test("Global keeps its ranked lead across commodities until the reader chooses a scope", async ({
  page,
}) => {
  const desk = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(desk.sources.inspections.success));
  await page.goto(base + "soybeans&space=briefing");
  const lead = page.locator(".mr-lead-title");
  await expect(lead).toBeVisible();
  const title = await lead.innerText();
  await page.getByLabel("Commodity", { exact: true }).selectOption("oil");
  await expect(work(page).getByRole("button", { name: "Global", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(lead).toHaveText(title);
  await work(page).getByRole("button", { name: "Crude oil", exact: true }).click();
  await expect(page).toHaveURL(/brief=market/);
  await page.getByLabel("Commodity", { exact: true }).selectOption("gas");
  await expect(work(page).getByRole("button", { name: "Natural gas", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(work(page).getByRole("heading", { name: "Natural gas briefing" })).toBeVisible();
});

test("Research and Briefing keep primary navigation aligned at phone, landscape and desktop widths", async ({
  page,
}) => {
  await page.goto(researchRoot);
  for (const [width, height] of [
    [320, 660],
    [390, 844],
    [640, 370],
    [761, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const tabs = nav(page).locator(".mr-label");
    const positions = () =>
      tabs.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
    const check = async () => {
      for (const el of [page.locator(".map-header"), work(page)])
        expect(await el.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      await expect(page.getByRole("img", { name: "FISAR" })).toBeVisible();
      const actions = await page.locator(".map-header :is(button,select)").evaluateAll((els) =>
        els
          .filter((e) => e.offsetWidth > 0 && !e.closest('[data-open="false"]'))
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          })
          .map((e) => e.getAttribute("aria-label") || e.textContent),
      );
      expect(actions).toEqual([]);
    };
    await expect(page.locator(".rh-home")).toBeVisible();
    await check();
    const start = await positions();
    await tabs.nth(1).click();
    await expect(page.locator(".mr-brief-title")).toBeVisible();
    await check();
    expect(await positions()).toEqual(start);
    await nav(page).getByRole("button", {name:"Research", exact:true}).click();
    await expect(page.locator(".rh-home")).toBeVisible();
  }
});

test("FISAR shows the workspace and site links on hover, then resets to the Sugar map on click", async ({
  page,
}) => {
  await page.goto(base + "copper&space=research&studyMode=price&range=All&view=3d");
  const wordmark = page.getByRole("link", { name: "FISAR home" });
  const picker = page.getByRole("button", { name: "FISAR menu" });
  const menu = page.locator("#mr-product-menu");
  await expect(menu).toBeHidden();
  await wordmark.hover();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "NISAR home" })).toHaveAttribute("href", "/");
  await expect(menu.getByRole("link", { name: "Data & Methods" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Site menu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy market view" })).toHaveCount(0);
  await menu.getByRole("link", { name: "Investigate" }).hover();
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(600, 400);
  await expect(menu).toBeHidden();
  await wordmark.focus();
  await wordmark.press("ArrowDown");
  await expect(menu.getByRole("link", { name: "Stories" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await expect(menu).toBeHidden();
  await wordmark.click();
  await expect(page).toHaveURL(/workspace\?mode=markets&commodity=sugar$/);
  await expect(menu).toBeHidden();
  await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("sugar");
  await expect(page.locator(".mk-quote h2")).toContainText("Sugar No. 11");
  await expect(page.locator(".map-frame")).toBeVisible();
});

test("The search shortcut opens just one dialog and leaves the panel and focus intact", async ({
  page,
}) => {
  await page.goto(base + "sugar");
  const toggle = page.locator(".panel-action");
  const finder = page.getByRole("dialog", { name: "Search markets", exact: true });
  const docs = page.getByRole("dialog", { name: "Search the docs" });
  await toggle.focus();
  await page.keyboard.press("Control+k");
  await expect(finder).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await (await fisarMenu(page)).getByRole("button", { name: "Search documentation" }).click();
  await expect(docs).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.keyboard.press("Meta+k");
  await expect(finder).toBeVisible();
  await page.keyboard.press("Meta+k");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("The left panel stays open or closed across destinations and the desktop tabs remain centered", async ({
  page,
}) => {
  await page.goto(base + "oil");
  const toggle = page.locator(".map-header .panel-action");
  const panel = page.locator("#workspace-panel");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const anchor = await toggle.boundingBox();
  expect(anchor.x).toBeLessThan(20);
  const check = async (name) => {
    await nav(page).getByRole("button", { name, exact: true }).click();
    await expect(nav(page).getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await toggle.boundingBox()).toEqual(anchor);
    const group = await nav(page).locator(".mr-destinations").boundingBox();
    expect(Math.abs(group.x + group.width / 2 - page.viewportSize().width / 2)).toBeLessThan(1);
  };
  await check("Briefing");
  await expect(panel).toBeVisible();
  await check("Research");
  await expect(panel).toContainText("Market groups");
  await expect(panel).not.toContainText("Sugar No. 11");
  await toggle.click();
  await check("Map");
  await expect(panel).toBeHidden();
  await check("Research");
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(panel).not.toContainText("SPY");
  await page.locator('[data-return="fund-SPY"]').click();
  await expect(page.getByRole("main", { name: "S&P 500" })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("commodity")).toBe(false);
  await expect(panel).toBeVisible();
  await work(page).getByRole("button", { name: "All markets", exact: true }).click();
  await expect(panel).toContainText("Market groups");
  await page.getByLabel("Commodity", { exact: true }).selectOption("coffee");
  await expect(page.getByRole("main", { name: "Arabica" })).toBeVisible();
});

test("Touch has independent wordmark navigation, home and Research details", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto(researchRoot);
    const menu = page.locator("#mr-product-menu");
    const toggle = page.locator(".panel-action");
    await page.getByRole("button", { name: "FISAR menu" }).tap();
    await expect(menu).toBeVisible();
    await expect(page.getByRole("main", { name: "Market research" })).toBeVisible();
    await page.getByRole("button", { name: "FISAR menu" }).tap();
    await expect(menu).toBeHidden();
    await toggle.tap();
    await expect(
      page.locator("#workspace-panel").getByRole("navigation", { name: "Market groups" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await page.getByRole("link", { name: "FISAR home" }).tap();
    await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("sugar");
    await expect(menu).toBeHidden();
  } finally {
    await page.close();
  }
});

test("Compact market fields reserve a separate caret and retain full option names", async ({ page }) => {
  await page.goto("/workspace?mode=markets&space=research&desk=markets&focus=SPY&studyMode=price");
  const compare = work(page).getByLabel("Compare with", { exact: true });
  await compare.selectOption("UNG");
  const name = "UNG · United States Natural Gas";
  const chartField = work(page).locator(".mr-quote-tools .mk-selector");
  await expect(chartField).toHaveAttribute("title", name);
  await expect(compare.locator("option:checked")).toHaveText(name);
  await expect(nav(page).getByLabel("Open Following")).toHaveCount(0);
  await expect(nav(page).locator(".mk-selector > span")).toHaveText("SPY");
  for (const width of [1440, 1080, 768, 760, 540, 390, 320]) {
    await page.setViewportSize({ width, height: 812 });
    const header = page.locator(".map-header");
    await expect
      .poll(async () => (await header.boundingBox()).height)
      .toBeLessThanOrEqual(width < 540 ? 92 : 50);
    for (const field of [nav(page).locator(".mk-selector"), chartField]) {
      const metrics = await field.evaluate((el) => {
        const text = el.querySelector("span"),
          icon = el.querySelector("svg");
        const t = text.getBoundingClientRect(),
          i = icon.getBoundingClientRect();
        return {
          gap: i.left - t.right,
          offset: Math.abs((i.top + i.bottom - t.top - t.bottom) / 2),
          ellipsis: getComputedStyle(text).textOverflow,
          content: text.scrollWidth,
          space: text.clientWidth,
        };
      });
      expect(metrics.gap).toBeGreaterThanOrEqual(8);
      expect(metrics.offset).toBeLessThan(1);
      expect(metrics.ellipsis).toBe("ellipsis");
      if (width === 1440) expect(metrics.content).toBeLessThanOrEqual(metrics.space);
    }
  }
  await compare.selectOption("COPX");
  await expect(page).toHaveURL(/vs=COPX/);
  await expect(chartField).toHaveAttribute("title", "COPX · Global X Copper Miners");
});
