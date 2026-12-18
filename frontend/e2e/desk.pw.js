import { test, expect } from "@playwright/test";
import { saveMarket, switchWorkspace } from "./fisar.js";
const root = "/workspace?mode=markets&commodity=";

const body = (p) => p.locator(".md-content");
const row = (p, title) => body(p).locator(".md-row").filter({ hasText: title }).first();

test("World loads without research, Briefing joins real inspection windows and retains the saved view", async ({
  page,
}) => {
  const requests = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/desk.json")) requests.push(r.url());
  });
  const snapshot = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(snapshot.sources.inspections.success));
  await page.goto(root + "soybeans");
  await expect(page.locator(".mk-sections")).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.locator(".mr-nav").getByText("Briefing").click();
  await expect(page.locator(".mr-lead")).toHaveCount(1);
  await expect(body(page)).toContainText("Why it leads");
  expect(requests.length).toBeGreaterThan(0);
  await page.locator(".mr-nav").getByText("Map", { exact: true }).click();
  await page.getByRole("button", { name: "Themes & facilities" }).click();
  await row(page, "Chinese agricultural demand").click();
  await row(page, "US soybeans for China").click();
  await expect(body(page)).toContainText("Other destinations");
  await expect(body(page)).toContainText("Same observation window");
  await expect(body(page)).toContainText("Seasonal range");
  await page.getByRole("button", { name: "5 years", exact: true }).click();
  await expect(body(page)).toContainText("5 matches");
  await body(page).getByText("Similar moves in the past").click();
  await row(page, "indicator").click();
  await expect(page).toHaveURL(/range=All/);
  await saveMarket(page);
  await switchWorkspace(page, /My findings/);
  await page.getByRole("button", { name: "Show on map" }).first().click();
  await expect(body(page)).toContainText("Other destinations");
  await expect(page).toHaveURL(/focus=chinaFlow/);
});

test("swap maturities, scrub the curve and open a filing without changing the map layout", async ({
  page,
}) => {
  await page.goto(root + "soybeans&desk=markets");
  await body(page).locator(".md-feature").click();
  const left = await page.locator(".map-frame").boundingBox();
  await expect(body(page)).toContainText("Soybean crush spread");
  await page.getByLabel("Deferred month").selectOption("2");
  await page.getByLabel("Near month").selectOption("1");
  await page.reload();
  await expect(page.getByLabel("Near month")).toHaveValue("1");
  await expect(page.getByLabel("Deferred month")).toHaveValue("2");
  await expect(page.getByLabel("Deferred month").locator("option").nth(1)).toBeDisabled();
  await page.getByRole("slider", { name: "Inspect history" }).first().press("End");
  await expect(body(page).locator(".md-trace").first()).toContainText("Nearest");
  await page.getByRole("button", { name: "All markets" }).click();
  await row(page, "Companies").click();
  await page.getByLabel("Company or ticker").fill("BHP");
  await row(page, "BHP Group").click();
  await body(page).getByRole("button", { name: "3M", exact: true }).click();
  await expect(body(page).getByText("Original filing").first()).toHaveAttribute(
    "href",
    /^https:\/\/www.sec.gov\/Archives\//,
  );
  await row(page, "Escondida").click();
  await expect(body(page)).toContainText("57.5%");
  await row(page, "Escondida strike suspended").click();
  await expect(body(page)).toContainText("Owner share prices");
  await expect(page.locator(".map-frame")).toBeVisible();
  expect(await page.locator(".map-frame").boundingBox()).toEqual(left);
});

test("Following persists locally and flags a threshold once across reloads", async ({ page }) => {
  const doc = await (await page.request.get("/markets/desk.json")).json();
  const series = doc.data.securities.BHP;
  const price = series.at(-1)[1];
  await page.route("**/markets/desk.json", (route) => route.fulfill({ json: doc }));
  await page.goto(root + "copper&desk=markets&focus=BHP");
  await expect(body(page)).toContainText("Original filing");
  await page.getByRole("button", { name: "Follow BHP Group", exact: true }).click();
  await page.getByLabel("Sidebar view").selectOption("following");
  await page.getByRole("button", { name: /Open Following/ }).click();
  await page.getByLabel("Edit alert for BHP Group").click();
  await page.getByLabel("Alert for BHP Group", { exact: true }).selectOption("3");
  series.at(-1)[1] = price * 1.02;
  await page.reload();
  await expect(page.getByLabel("Alert for BHP Group", { exact: true })).toHaveValue("3");
  await expect(page.locator(".mr-studio").getByText("Mark read", { exact: true })).toHaveCount(0);
  series.at(-1)[1] = price * 1.06;
  await page.reload();
  await page.locator(".mr-studio").getByText("Mark read", { exact: true }).click();
  await page.reload();
  await expect(body(page)).toContainText("BHP Group");
  await expect(page.locator(".mr-studio").getByText("Mark read", { exact: true })).toHaveCount(0);
  await page.getByLabel("Unfollow BHP Group").click();
  await expect(page.locator(".mr-studio")).toContainText("Follow BHP Group");
  expect(page.url()).not.toContain("threshold");
});

test("US and China markers both face the globe, switch to the field-to-port chain", async ({ page }) => {
  await page.goto(root + "soybeans&view=3d&desk=briefing&focus=chinaFlow");
  await expect(page.locator(".globe-map")).toBeVisible();
  await expect(page.locator(".mk-marker")).toHaveCount(2, { timeout: 22000 });
  await row(page, "field to port").click();
  await expect(body(page).locator(".md-route button")).toHaveCount(7);
  await body(page).locator(".md-route button").nth(2).click();
  await expect(body(page)).toContainText("USACE lock queues");
  await body(page).getByText("Next stop").click();
  await expect(body(page)).toContainText("NOAA forecast");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(body(page)).toContainText("Memphis");
});

test("a missing research bundle allows a return to world and to the original layers", async ({ page }) => {
  await page.route("**/markets/desk.json", (r) => r.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto(root + "gas&desk=markets&focus=CEG");
  await expect(body(page)).toContainText("Research feed unavailable");
  await page.getByText("Map overview", { exact: true }).click();
  await page.getByLabel("Market map").selectOption("storage");
  await expect(page.locator(".ms-panel")).toContainText("Bcf");
  await expect(page).not.toHaveURL(/desk=/);
});

for (const width of [320, 390, 768, 1280]) {
  test("research navigation, news, energy and curves fit at " + width + "px", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const snapshot = await (await page.request.get("/markets/desk.json")).json();
    await page.clock.setFixedTime(new Date(snapshot.sources.headlines.success));
    await page.setViewportSize({ width, height: width < 400 ? 700 : 820 });
    await page.goto(root + "soybeans&desk=explore");
    if (width <= 760) await page.locator(".mk-details").click();
    const check = async () => {
      await expect(body(page)).toBeVisible();
      expect(
        await page.locator(".md-content").evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(2);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    };
    await body(page).getByRole("searchbox").fill("PJM");
    await row(page, "PJM power demand").click();
    await expect(body(page)).toContainText("Peak hourly demand");
    await check();
    await row(page, "US power plants").click();
    await expect(body(page)).toContainText("PJM grid demand");
    await check();
    await page.goto(root + "soybeans&desk=briefing");
    if (width <= 760) await page.locator(".mk-details").click();
    await row(page, "News").click();
    await body(page).getByLabel("News topic").selectOption(snapshot.data.headlines[0].tags[0]);
    await expect(body(page).locator(".md-row").first()).toBeVisible();
    await body(page).locator(".md-row").first().click();
    await expect(body(page).locator(".md-article a").first()).toHaveAttribute("href", /^https:/);
    await check();
    await page.goto(root + "soybeans&desk=markets");
    if (width <= 760) await page.locator(".mk-details").click();
    await body(page).locator(".md-feature").click();
    await expect(body(page)).toContainText("Calendar spread");
    await check();
    expect(errors).toEqual([]);
  });
}
