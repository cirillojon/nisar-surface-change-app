import { test, expect } from "@playwright/test";

const base = "/workspace?mode=markets&space=research&studyMode=profile&desk=markets&focus=";
const tab = (page, name) => page.locator(".mr-sections").getByRole("button", { name, exact: true });

test("Supply chain highlights stay separated when hovering either neighbor", async ({ page }) => {
  await page.goto(base + "palladium");
  const chain = page.locator(".fa-chain > div").filter({ hasText: "Rubber" }).first();
  const selected = chain.locator("button[aria-current=page]");
  await expect(selected).toHaveText(/Palladium/);
  await chain.scrollIntoViewIfNeeded();
  const before = await selected.boundingBox();
  for (const key of ["platinum", "rubber"]) {
    const neighbor = chain.locator(`[data-return="${key}"]`);
    await neighbor.hover();
    const gap = await chain.evaluate((group) => {
      const [a, b] = group.querySelectorAll("button:is(:hover, [aria-current])");
      const bottom = a.getBoundingClientRect().bottom - parseFloat(getComputedStyle(a, "::after").bottom);
      const top = b.getBoundingClientRect().top + parseFloat(getComputedStyle(b, "::after").top);
      return top - bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(await selected.boundingBox()).toEqual(before);
  }
  await chain.locator('[data-return="rubber"]').click();
  await expect(page).toHaveURL(/focus=rubber/);
});

test("Corn, the CORN fund and a processor stay distinct through research, world and search", async ({
  page,
}) => {
  await page.goto(base + "corn");
  await expect(page.locator(".fa-page .mr-chart")).toContainText("¢/bu");
  await expect(page.locator(".fa-page")).toContainText("Weekly net export sales");
  await tab(page, "Exposure").click();
  await expect(page.locator(".fa-page")).toContainText("Valero Aurora");
  await page.locator(".fa-chain").getByRole("button", { name: /VLO/ }).click();
  await expect(page.locator("#mr-heading")).toHaveText("Valero Energy");
  await tab(page, "Financials").click();
  await expect(page.locator(".fa-table tbody tr").first()).toContainText("10-K");
  await expect(page.locator(".fa-table a").first()).toHaveAttribute("href", /sec.gov.*1035002/);
  await page.goBack();
  await expect(tab(page, "Exposure")).toHaveAttribute("aria-pressed", "true");
  await tab(page, "Geography").click();
  await page.locator(".fa-ranks").getByText("Brazil", { exact: true }).click();
  await expect(page.locator(".fa-caption")).toContainText("Brazil");
  await page
    .locator(".fa-page")
    .getByText(/Open map/)
    .click();
  await expect(page.locator(".map-canvas")).toBeVisible();
  await expect(page.locator(".mk-legend")).toContainText("Brazil");
  await page.getByRole("button", { name: "Follow Corn", exact: true }).click();
  await page.locator(".mr-label").getByText("Research", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Unfollow Corn", exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search all markets").fill("corn");
  await page.getByRole("dialog", {name: "Search markets"}).getByRole("option", { name: /Teucrium Corn/ }).click();
  await expect(page.locator("#mr-heading")).toHaveText("Teucrium Corn");
  await expect(page.locator(".fa-page .mr-chart")).toContainText("USD");
});

test("Profile comparisons use shared dates and a core market retains its sections", async ({ page }) => {
  await page.goto(base + "TSLA&sub=compare&vs=F");
  await expect(page.locator(".fa-page")).toContainText("shared dates");
  await expect(page.getByLabel("Compare with", { exact: true })).toHaveValue("F");
  await page.getByLabel("Research subject", { exact: true }).selectOption("copper");
  await tab(page, "Exposure").click();
  await expect(page.locator(".fa-page")).toContainText("Escondida");
  await tab(page, "Geography").click();
  await expect(page.locator(".fa-map")).toBeVisible();
});

test("Small screens retain navigation and keep financial results and monthly units in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 770 });
  await page.goto(base + "VLO");
  const tools = page.getByRole("navigation", { name: "Asset research" });
  await expect(tools).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const financials = tools.getByRole("button", { name: "Financials", exact: true });
  if (await financials.isVisible()) await financials.click();
  else await tools.getByLabel("More asset research").selectOption("financials");
  await expect(financials).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".fa-table")).toBeVisible();
  expect(await page.locator(".fa-scroll").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(
    1,
  );
  await page.getByLabel("Research subject", { exact: true }).selectOption("uranium");
  await expect(page.locator(".fa-page .mr-chart")).toContainText("Monthly");
  expect(await page.locator(".mr-studio").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(
    1,
  );
});
