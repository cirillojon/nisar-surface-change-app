import { expect, test } from "@playwright/test";
import { mockPilot } from "./pilotFixture.js";

const root = "/workspace?mode=markets&";
const research = root + "space=research&";
const phone = { width: 320, height: 740 };

test("A supply chain heading opens at the top, then Back returns to the heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(research + "studyMode=profile&desk=markets&focus=rubber");
  const heading = page.getByRole("button", { name: /Vehicle components/ }).first();
  await expect(heading).toBeVisible();
  await expect(page.locator(".fa-chain .md-change").first()).toBeVisible();
  const pane = page.locator(".mr-studio");
  await pane.evaluate((el) => (el.scrollTop = 320));
  await heading.hover();
  await expect(heading).toHaveCSS("border-radius", "8px");
  const y = (await heading.boundingBox()).y;
  await heading.click();
  await expect(page).toHaveURL(/sub=exposure/);
  await expect(page.locator("#mr-heading")).toBeInViewport();
  await page.goBack();
  await expect(heading).toBeFocused();
  await expect.poll(async () => Math.abs((await heading.boundingBox()).y - y)).toBeLessThan(2);
});

test("Follow preserves the Price header, range controls and plot position on a small phone", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(research + "commodity=soybeans&studyMode=price");
  const chart = page.locator(".mr-chart").first();
  await expect(chart.locator(".mr-plot")).toBeVisible();
  const heading = page.locator("#mr-heading");
  expect((await heading.boundingBox()).height).toBeLessThan(55);
  const position = await chart.boundingBox();
  const follow = page.locator(".mr-subject .mr-follow");
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => chart.boundingBox()).toEqual(position);
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "false");
});

test("Compact sort, filter, preview and row navigation remain distinct", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(research + "studyMode=table&group=funds");
  const sort = page.getByLabel("Sort by", { exact: true });
  const filter = page.getByLabel("Filter table");
  await sort.selectOption("4");
  await expect(page).toHaveURL(/order=4(%2C|,)-1/);
  await page.getByRole("button", { name: "Sort ascending" }).click();
  await expect(page).toHaveURL(/order=4(%2C|,)1/);
  await filter.fill("nonexistent fund");
  await expect(sort).toBeHidden();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(filter).toHaveValue("");
  await filter.fill("QQQ");
  const row = page.locator(".mr-table tbody tr").first();
  await row.locator(".fs-inspect").click();
  await expect(page.locator("#workspace-panel")).toContainText("Nasdaq 100");
  await page.getByRole("button", { name: "Close details", exact: true }).click();
  await row.locator("td").nth(2).click();
  await expect(page.getByRole("main", { name: "Nasdaq 100" })).toBeVisible();
  await page.goBack();
  await expect(filter).toHaveValue("QQQ");
  await expect(sort).toHaveValue("4");
});

test("Five-column tables wait for the actual available width", async ({ page }) => {
  await mockPilot(page);
  await page.goto(research + "studyMode=table&group=perps");
  const table = page.locator(".mr-scroll-table");
  await expect(table).toBeVisible();
  await expect(table.locator('.mr-table[data-group="perps"] th')).toHaveCount(5);
  for (const width of [390, 539, 540, 599, 600, 608, 620, 760, 761, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    await expect.poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("Producer labels clear map controls on compact phones", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(root + "commodity=gas");
  const pin = page.locator(".mk-pin").first();
  await expect(pin).toContainText("United States");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(pin).toBeVisible();
    const zoomOut = page.getByRole("button", { name: "Zoom out", exact: true });
    await zoomOut.click({ trial: true, position: { x: 33, y: 30 } });
    await expect.poll(() => pin.evaluate((el) => {
      const label = el.getBoundingClientRect();
      const controls = el.closest(".map-canvas").querySelectorAll(".leaflet-control, .mk-navigation, .mk-map-key");
      return [...controls].some((control) => {
        const box = control.getBoundingClientRect();
        return label.left < box.right && label.right > box.left && label.top < box.bottom && label.bottom > box.top;
      });
    })).toBe(false);
  }
});

test("Short globe views leave space to navigate and respect a manual chart choice", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(root + "commodity=sugar&country=BRA&view=3d");
  await expect(page.locator(".globe-controls")).toBeVisible();
  const timeline = page.locator(".mk-time");
  await expect(timeline).toHaveAttribute("data-expanded", "false");
  expect((await page.locator(".map-canvas").boundingBox()).height).toBeGreaterThan(375);
  await page.getByRole("button", { name: "Expand chart" }).click();
  await expect(timeline).toHaveAttribute("data-expanded", "true");
  await page.setViewportSize({ width: 360, height: 715 });
  await expect(timeline).toHaveAttribute("data-expanded", "true");
  await page.getByRole("button", { name: "Collapse chart" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(timeline).toHaveAttribute("data-expanded", "false");
});
