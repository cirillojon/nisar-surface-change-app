import { test, expect } from "@playwright/test";
import { saveMarket, switchWorkspace } from "./fisar.js";
const map = (p) => p.getByRole("combobox", { name: "Market map" });
const root = "/workspace?mode=markets&commodity=";
test.use({ contextOptions: { reducedMotion: "reduce" } });
test("a multi-supplier exposure is actionable and restorable in both map renderers", async ({ page }) => {
  await page.goto(root + "sugar&lens=exposure&origins=BRA,THA&point=IDN");
  await expect(page.locator(".ms-number")).toContainText("%");
  await expect(page.locator(".ms-origins [aria-pressed=true]")).toHaveCount(2);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(page.locator(".globe-map")).toBeVisible();
  await expect(page.locator(".mk-pin")).toContainText("Indonesia");
  await page.getByRole("group", { name: "Exporters" }).getByRole("button", { name: "Thailand" }).click();
  await expect(page).toHaveURL(/origins=BRA(&|$)/);
  await page.goBack();
  await expect(page.locator(".ms-panel h2")).toHaveText("Indonesia");
  await saveMarket(page);
  await switchWorkspace(page, /My findings/);
  await page.getByRole("button", { name: "Show on map" }).first().click();
  await expect(page.locator(".ms-panel h2")).toHaveText("Indonesia");
});
test("inspect shipments, switch the cash contract view and match a dated WASDE revision to the chart", async ({
  page,
}) => {
  await page.goto(root + "soybeans&lens=shipments&point=Gulf");
  const firstPartner = page.locator(".ms-panel .mi-entry:has(.mk-country-name)").first();
  const amount = await firstPartner.locator("strong").innerText();
  await firstPartner.click();
  await expect(page.locator(".ms-number strong")).toHaveText(amount);
  await expect(page.locator(".ms-panel h2")).toContainText("→");
  await expect(page).toHaveURL(/buyer=/);
  await expect(page.locator(".ms-panel")).toContainText("Actual route unknown");
  await map(page).selectOption("cash");
  await page.locator(".ms-panel .mi-entry").first().click();
  await expect(page.locator(".ms-panel")).toContainText("CBOT");
  await map(page).selectOption("releases");
  const row = page.locator(".ms-report button:enabled").nth(1);
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  const d = new URL(page.url()).searchParams.get("date");
  await expect(page.locator(".mk-price-dot")).toHaveAttribute("data-quote", d);
  await expect(page.locator(".ms-report a").first()).toHaveAttribute("href", /\.xls/);
});
for (const [id, keys] of [
  ["rice", ["greenness", "hazards", "retail", "maritime"]],
  ["gas", ["storage", "fields", "pipes"]],
  ["oil", ["crude", "storage"]],
  ["copper", ["mining"]],
  ["sugar", ["mills_now"]],
]) {
  test("new " + id + " layers fit the narrow phone panel and return to the map", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 690 });
    await page.goto(root + id);
    for (const key of keys) {
      await map(page).selectOption(key);
      const summary = page.locator(".mk-summary button").last();
      await summary.click();
      const panel = page.locator(".ms-panel");
      await expect(panel).toBeVisible();
      await expect(panel).not.toContainText(/NaN|undefined|Invalid Date|Source unavailable/);
      const rows = panel.locator(".mi-entry");
      if (key !== "storage" && (key !== "hazards" || (await rows.count()))) {
        await rows.first().click();
        await expect(summary).toHaveText("Details");
        await summary.click();
      }
      await expect(panel.locator(".ms-number").or(panel.getByText(/No overlap/))).toBeVisible();
      expect(
        await page.locator(".mk-content").evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      if (key === "retail") {
        await expect(panel).toContainText("Matched markets");
        await expect(panel).not.toContainText(/([A-Z]{3})\/\1\//);
        const picker = panel.getByRole("combobox", { name: "Local product" });
        if ((await picker.locator("option").count()) > 1) {
          const next = await picker.locator("option").nth(1).getAttribute("value");
          await picker.selectOption(next);
          await expect(page).toHaveURL(/item=/);
          await expect(picker).toHaveValue(next);
        }
      }
      if (key === "maritime") await panel.getByText("Tankers", { exact: true }).first().click();
      if (key === "greenness") await expect(panel).toContainText("7-day forecast");
      await summary.click();
      await expect(map(page)).toBeVisible();
    }
  });
}
test("a missing local feed leaves production and replay controls available", async ({ page }) => {
  await page.route("**/markets/feed.json", (r) => r.fulfill({ status: 503, body: "offline" }));
  await page.goto(root + "soybeans&lens=cash");
  await expect(page.locator(".ms-panel")).toContainText("Source unavailable");
  await map(page).selectOption("production");
  await expect(page.locator(".mk-content")).toContainText("Top producers");
  await expect(page.locator(".mk-content")).not.toContainText(/undefined|Invalid Date/);
});

test("a feed refresh updates data in place and a later outage keeps that reading", async ({ page }) => {
  const url = "/markets/feed.json";
  const bundle = await (await page.request.get(url)).json();
  let offline = false;
  await page.route("**" + url, (r) =>
    offline ? r.fulfill({ status: 503, body: "Unavailable" }) : r.fulfill({ json: bundle }),
  );
  await page.clock.install();
  await page.goto(root + "soybeans&lens=cash&point=Chicago");
  const stat = page.locator(".ms-number");
  await expect(stat).toContainText("¢");
  const bid = bundle.data.cash.find((p) => p.place === "Chicago" && p.id === "soybeans");
  bid.basis = 9.81;
  bid.price = bid.settle + bid.basis;
  const checked = page.waitForResponse((r) => r.url().endsWith(url));
  await page.clock.fastForward(301000);
  await checked;
  await expect(stat).toContainText("+9.81¢");
  offline = true;
  const failed = page.waitForResponse((r) => r.url().endsWith(url) && r.status() === 503);
  await page.clock.fastForward(301000);
  await failed;
  await page.clock.fastForward(2000);
  await expect(stat).toContainText("+9.81¢");
  await expect(page).toHaveURL(/point=Chicago/);
});
