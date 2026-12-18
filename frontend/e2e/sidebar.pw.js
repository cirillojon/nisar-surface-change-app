import { test, expect } from "@playwright/test";
import { mockPilot } from "./pilotFixture.js";
const base = "/workspace?mode=markets&commodity=";
const panel = (p) => p.locator("#workspace-panel");
const main = (p) => p.locator(".mr-studio");
const button = (scope, name) => scope.getByRole("button", { name, exact: typeof name === "string" });

test("Producer directory restores country, sort, filter and scroll, and all events retains scope", async ({
  page,
}) => {
  await page.goto(base + "sugar");
  const side = panel(page);
  await expect(side.locator(".mk-rank")).toHaveCount(3);
  await side.locator(".fs-section").first().getByRole("button").click();
  await page.getByLabel("Sort locations").selectOption("az");
  await page.getByLabel("Find a country").fill("a");
  const usa = side.locator('[data-location="USA"]');
  await usa.scrollIntoViewIfNeeded();
  await usa.focus();
  const top = await side.locator(".mk-content").evaluate((e) => e.scrollTop);
  expect(top).toBeGreaterThan(0);
  await usa.press("Enter");
  await expect(side).toContainText("2020 crop area");
  await button(side, "All locations").click();
  await expect(usa).toBeFocused();
  await expect(page.getByLabel("Sort locations")).toHaveValue("az");
  await expect(page.getByLabel("Find a country")).toHaveValue("a");
  await expect.poll(() => side.locator(".mk-content").evaluate((e) => e.scrollTop)).toBe(top);
  await button(side, "Events").click();
  await button(side, "All commodities").click();
  await expect(button(side, "All commodities")).toHaveAttribute("aria-pressed", "true");
  const list = side.locator(".mk-event-row");
  const count = await list.count();
  await list.first().click();
  await button(side, "All events").click();
  await expect(button(side, "All commodities")).toHaveAttribute("aria-pressed", "true");
  await expect(list).toHaveCount(count);
});

test("Briefing replaces the place panel and links to sections in the current scope", async ({ page }) => {
  const data = await (await page.request.get("/markets/desk.json")).json();
  await page.clock.setFixedTime(new Date(data.sources.inspections.success));
  await page.goto(base + "sugar&country=BRA");
  await button(page.locator(".mr-nav"), "Briefing").click();
  const side = panel(page);
  await expect(side).toContainText("Global overview");
  await expect(side.locator(".mk-country,.mk-sections")).toHaveCount(0);
  await button(side, "Calendar").click();
  await expect(main(page).locator(".mr-calendar")).toBeFocused();
  await button(main(page), "Sugar").click();
  await expect(side).toContainText("Sugar overview");
  await expect(side).not.toContainText("Inspections");
  await button(side, /Reporting/)
    .first()
    .click();
  await expect(main(page).locator(".mr-reporting")).toBeFocused();
  await button(main(page), "Following").click();
  await expect(side).toContainText("Following overview");
  await expect(side).not.toContainText("Why it leads");
});

test("A port retains the export follow target, the weekly reading and the longer map basis", async ({
  page,
}) => {
  const feed = await (await page.request.get("/markets/feed.json")).json();
  const r = feed.data.ports.find((p) => p.key === "port885");
  const total = (a) => a.reduce((x, y) => x + y, 0);
  const weekly = 100 * (r.weekly.at(-1) / r.weekly.at(-2) - 1);
  const baseline = 100 * ((5 * total(r.weekly.slice(-2))) / total(r.weekly.slice(-12, -2)) - 1);
  await page.goto(base + "sugar&desk=markets&focus=port885&space=research");
  const side = panel(page);
  await expect(main(page)).toContainText("All cargo");
  await expect(main(page).locator(".mr-result")).toContainText(Math.abs(weekly).toFixed(2) + "%");
  await expect(side.locator(".fs-port")).toContainText(Math.abs(baseline).toFixed(1) + "%");
  await main(page)
    .getByRole("button", { name: /Follow Paranagu/ })
    .click();
  await button(side, "Show on map").click();
  await expect(page).toHaveURL(/lens=ports/);
  await expect(side).toContainText("Latest week vs previous");
  await expect(button(side, "Unfollow port exports")).toHaveAttribute("aria-pressed", "true");
  await button(side, "Unfollow port exports").click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("nisar.markets.following.v1"))),
  ).toHaveLength(0);
});

test("A table inspector follows the row and restores the sorted table after opening a study", async ({
  page,
}) => {
  await page.goto(base + "coffee&space=research&studyMode=table&group=funds");
  const table = page.locator(".mr-table");
  const side = panel(page);
  await button(panel(page), "Browse markets in sidebar").click();
  await button(table, "Change").click();
  await page.getByLabel("Filter table").fill("QQQ");
  const row = table.locator("tbody tr").first();
  await row.locator(".fs-inspect").click();
  await expect(side).toContainText("Nasdaq 100");
  await expect(side).toContainText("Yahoo Finance");
  await expect(side).toContainText("USD");
  const url = page.url();
  await side.locator(".fs-open").click();
  await expect(page.getByRole("main", { name: "Nasdaq 100" })).toBeVisible();
  await button(main(page), /Back to table/).click();
  await expect(page).toHaveURL(url);
  await expect(row.getByRole("button").first()).toBeFocused();
  await expect(table.locator("th[aria-sort=descending]")).toContainText("Change");
  await expect(page.getByLabel("Filter table")).toHaveValue("QQQ");
  await expect(side).not.toContainText("Compare with");
});

test("The selected delivery pair shares a signed spread and survives hiding and reopening details", async ({
  page,
}) => {
  await page.goto(base + "copper&space=research&studyMode=curve");
  const select = page.getByLabel("First delivery month");
  await select.selectOption({ index: 1 });
  await page.getByLabel("Second delivery month").selectOption({ index: 0 });
  const value = await page.locator(".mr-spread b").innerText();
  expect(parseFloat(value)).toBeGreaterThan(0);
  await expect(panel(page).locator(".fs-pair")).toContainText("+" + value);
  const url = page.url();
  await page.locator(".panel-action").click();
  await page.locator(".panel-action").click();
  await expect(page).toHaveURL(url);
  await expect(panel(page).locator(".fs-pair")).toContainText("+" + value);
  await expect(panel(page).locator(".md-trace")).toHaveCount(0);
});

test("A benchmark retains its snapshot time and an unmatched fund returns to its own price", async ({
  page,
}) => {
  const feed = await (await page.request.get("/markets/feed.json")).json();
  await page.setViewportSize({ width: 992, height: 820 });
  const stamp = new Date(feed.data.quotes.copper.fetched).toISOString().slice(11, 16) + " UTC";
  await page.goto(base + "copper&space=research&studyMode=table&group=commodities");
  await expect(panel(page)).toContainText(stamp);
  const row = main(page).locator("tr[aria-current]");
  await expect(row).toContainText(stamp);
  const asOf = await row.locator("td:nth-child(2)").evaluate((cell) => {
    const session = cell.querySelector("time").getBoundingClientRect();
    const snapshot = cell.querySelector("small");
    const bounds = snapshot.getBoundingClientRect();
    return {
      belowSession: bounds.top >= session.bottom,
      lines: Math.round(bounds.height / parseFloat(getComputedStyle(snapshot).lineHeight)),
      overflow: cell.scrollWidth - cell.clientWidth,
    };
  });
  expect(asOf).toEqual({ belowSession: true, lines: 1, overflow: 0 });
  await row.hover();
  const gap = await row.evaluate(
    (el) => el.getBoundingClientRect().width - parseFloat(getComputedStyle(el.cells[0], "::before").width),
  );
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  const [subject, details] = await row
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect()));
  expect(details.left).toBeGreaterThan(subject.right);
  await page.goto("/workspace?mode=markets&space=research&desk=markets&focus=SPY&studyMode=perp&sub=63");
  const open = button(panel(page), /SPY daily price/);
  await expect(open).toBeVisible();
  await open.click();
  await expect(page).toHaveURL(/focus=SPY/);
  await expect(page).toHaveURL(/studyMode=price/);
  await expect(page).toHaveURL(/sub=63/);
  await expect(page.getByRole("main", { name: "S&P 500" })).toBeVisible();
});

for (const width of [320, 768]) {
  test("Details contain focus and SPY returns to neutral Research at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto("/workspace?mode=markets&space=research&studyMode=home");
    const target = page.locator('[data-return="fund-SPY"]');
    await target.click();
    const toggle = page.locator(".panel-action");
    await toggle.click();
    const close = button(page, "Close details");
    await expect(close).toBeFocused();
    await panel(page).getByLabel("Sidebar view", { exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(close).toBeVisible();
    await close.focus();
    await expect(panel(page).locator(".fs-sheet-header")).toContainText("S&P 500");
    await page.keyboard.press("Shift+Tab");
    await expect(panel(page).locator("summary").last()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await close.click();
    await expect(toggle).toBeFocused();
    await button(main(page), "All markets").click();
    await expect(target).toBeFocused();
    await expect(page.locator(".rh-home")).toBeVisible();
    await expect(page.locator(".map-frame")).toHaveCount(0);
  });
}

test("Grouped sidebar pickers keep pointer selections clear and show keyboard focus inside the field", async ({
  page,
}) => {
  await page.goto("/workspace?mode=markets&space=research");
  const field = panel(page).getByLabel("Sidebar market", { exact: true });
  const label = field.locator("..");
  await field.click();
  const group = field.locator('optgroup[label="Futures"]');
  await expect(group).toBeVisible();
  const option = group.locator("option").first();
  await expect
    .poll(async () => (await option.boundingBox()).y - (await group.boundingBox()).y)
    .toBeGreaterThanOrEqual(32);
  const row = await option.boundingBox();
  await page.mouse.click(row.x + row.width / 2, row.y + row.height / 2);
  await expect(field).toHaveValue("sugar");
  await expect(field).toBeFocused();
  await expect(label).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(field).toBeFocused();
  await expect(label).toHaveCSS("outline-style", "solid");
  await expect(label).toHaveCSS("outline-offset", "-2px");
});

test("Sidebar charts keep their own market, date and period until opened in Research", async ({ page }) => {
  await page.goto("/workspace?mode=markets&space=research");
  const side = panel(page),
    work = main(page);
  const mode = side.getByLabel("Sidebar view", { exact: true });
  const peek = side.getByLabel("Sidebar market", { exact: true });
  const cursor = side.getByRole("slider", { name: "Inspect sidebar price" });
  await button(work.getByRole("group", { name: "Comparison period" }), "3M").click();
  await expect(page).toHaveURL(/sub=63/);
  const start = page.url();
  await mode.click();
  await page.keyboard.press("Escape");
  await expect(side).toBeVisible();
  await peek.selectOption("QQQ");
  await button(side, "1W").click();
  await cursor.press("Home");
  const day = (await cursor.getAttribute("aria-valuetext")).match(/\d{4}-\d\d-\d\d/)[0];
  await button(side, "Browse markets in sidebar").click();
  await expect(peek).toBeHidden();
  await mode.selectOption("details");
  await expect(peek).toHaveValue("QQQ");
  await expect(cursor).toHaveValue("0");
  await expect(page).toHaveURL(start);
  await expect(work.getByRole("slider", { name: "Compare fund returns by session" })).toHaveValue("62");
  await button(side, "Open Nasdaq 100 in Research").click();
  await expect(page.getByLabel("Research subject")).toHaveValue("QQQ");
  expect(new URL(page.url()).searchParams.get("sub")).toBe("5");
  expect(new URL(page.url()).searchParams.get("date")).toBe(day);
  await button(work.locator(".mr-sections"), "All markets").click();
  await expect(page).toHaveURL(start);
});

test("An independent sidebar can follow, compare and promote a pair without interrupting Briefing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base + "sugar&space=briefing");
  const side = panel(page),
    work = main(page);
  const switcher = side.getByLabel("Sidebar view", { exact: true });
  await expect(side.locator(".mp-peek")).toBeVisible();
  const start = page.url();
  await button(side, "Calendar").click();
  await expect(work.locator(".mr-calendar")).toBeFocused();
  const top = await work.evaluate((e) => e.scrollTop);
  await switcher.selectOption("markets");
  await side.locator(".md-row:visible").filter({ hasText: "S&P 500" }).first().click();
  await button(side, "1W").click();
  const cursor = side.getByRole("slider", { name: "Inspect history" });
  await cursor.press("Home");
  await side.locator(".md-funds .md-row:visible").filter({ hasText: "QQQ" }).click();
  await expect(side.locator(".mp-returns")).toContainText("QQQ");
  await expect(cursor).toHaveValue("0");
  await button(side, "Follow S&P 500 in sidebar").click();
  await switcher.selectOption("following");
  await expect(side.locator(".mp-list")).toContainText("S&P 500");
  await switcher.selectOption("explore");
  await expect(button(side, /Field to port/)).toBeVisible();
  await switcher.selectOption("world");
  await side.getByLabel("Sidebar commodity").selectOption("coffee");
  await button(side, "Location").click();
  await side.locator('[data-location="BRA"]').click();
  await expect(side.locator(".mk-country")).toContainText("Brazil");
  await button(side, "Events").click();
  await side.locator(".mk-event-row:visible").first().click();
  await expect(button(side, "All events")).toBeVisible();
  await switcher.selectOption("markets");
  await expect(button(side, "1W")).toHaveAttribute("aria-pressed", "true");
  await expect(cursor).toHaveValue("0");
  await expect(page).toHaveURL(start);
  expect(await work.evaluate((e) => e.scrollTop)).toBe(top);
  await button(side, "Open S&P 500 in Research").click();
  await expect(page.getByLabel("Research subject")).toHaveValue("SPY");
  await expect(switcher).toHaveValue("details");
  const params = new URL(page.url()).searchParams;
  expect(params.get("vs")).toBe("QQQ");
  expect(params.get("sub")).toBe("5");
  expect(params.get("date")).toBeTruthy();
  await button(work, /Back to briefing/).click();
  await expect(page).toHaveURL(start);
  await expect.poll(() => work.evaluate((e) => e.scrollTop)).toBe(top);
  await switcher.selectOption("following");
  await button(side, /Open Following/).click();
  await expect(page).toHaveURL(/studyMode=following/);
});

test("Research tools stay reachable from home, the chart, the table and Following", async ({ page }) => {
  await mockPilot(page);
  await page.goto("/workspace?mode=markets&space=research");
  const strip = main(page).locator(".mr-sections");
  for (const label of ["Price", "Curve", "Table", "Following", "All markets"]) {
    const tool = button(strip, label);
    await tool.click();
    await expect(tool).toHaveAttribute("aria-pressed", "true");
    if (label === "Price") await expect(page.getByLabel("Research subject")).toHaveValue("SPY");
    if (label === "Curve") {
      await expect(page.getByLabel("Second delivery month")).toBeVisible();
      await page.getByLabel("Commodity", { exact: true }).selectOption("coffee");
      await expect(tool).toHaveAttribute("aria-pressed", "true");
      await expect(main(page).locator("#mr-heading")).toContainText("Arabica");
    }
  }
  await page.setViewportSize({ width: 320, height: 720 });
  await button(page.locator(".mr-destinations"),"Following").click();
  for (const width of [320, 390, 480, 600, 768, 1024]) {
    await page.setViewportSize({ width, height: 720 });
    // Following has a dedicated destination on portrait phones. Return through
    // Research to check that the full tool strip is still one tap away.
    if (width <= 600) {
      const dock = page.locator(".mr-destinations");
      await expect(button(dock, "Following")).toHaveAttribute("aria-pressed", "true");
      await expect(button(dock, "Following")).toBeInViewport();
      await button(dock, "Research").click();
      await expect(strip).toBeInViewport();
      await expect(button(strip, "Following")).toHaveCount(0);
      await expect(button(strip, "Perps")).toBeInViewport();
      await button(dock, "Following").click();
      await expect(main(page).locator("#mr-heading")).toHaveText("Following");
    } else await expect(button(strip, "Following")).toBeVisible();
    const navigation = width <= 600 ? page.locator(".mr-destinations") : strip;
    await expect
      .poll(() =>
        navigation.evaluate((el) => {
          const boxes = Array.from(el.querySelectorAll("button,select"))
            .filter((node) => node.offsetWidth)
            .map((node) => node.getBoundingClientRect());
          return boxes.every(
            (r, i) =>
              r.left >= 0 && r.right <= window.innerWidth && (!i || r.left >= boxes[i - 1].right - 0.5),
          );
        }),
      )
      .toBe(true);
  }
});

test("World in the sidebar only leaves Research on an explicit map action", async ({ page }) => {
  await page.goto("/workspace?mode=markets&space=research");
  const side = panel(page);
  await side.getByLabel("Sidebar view", { exact: true }).selectOption("world");
  await side.getByLabel("Sidebar commodity").selectOption("coffee");
  await button(side, "Location").click();
  await side.locator('[data-location="BRA"]').click();
  await expect(main(page).locator(".rh-home")).toBeVisible();
  await button(side, "Show Brazil on map").click();
  await expect(page.locator(".map-frame")).toBeVisible();
  expect(new URL(page.url()).searchParams.has("space")).toBe(false);
  await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("coffee");
  await expect(side.locator(".mk-country")).toContainText("Brazil");
  await page.goBack();
  await expect(main(page).locator(".rh-home")).toBeVisible();
  await expect(side.getByLabel("Sidebar view", { exact: true })).toHaveValue("details");
});

test("Loading optional tools keeps Following in position", async ({ page }) => {
  let finish;
  const ready = new Promise((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/pilot/history", async (route) => {
    await ready;
    await route.fulfill({ json: {} });
  });
  await page.goto("/workspace?mode=markets&space=research");
  const strip = main(page).locator(".mr-sections");
  const following = button(strip, "Following");
  await expect(button(strip, "Curve")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await following.boundingBox();
  finish();
  await expect(button(strip, "Weekends")).toBeVisible();
  expect(await following.boundingBox()).toEqual(before);
});

test("Sidebar entrance never adds a second scroll range to Briefing", async ({ page }) => {
  await page.goto(base + "soybeans&space=briefing");
  await expect(panel(page).locator(".mp-peek")).toBeVisible();
  const overflow = await panel(page)
    .locator(".sidebar-scroll:visible")
    .evaluate((el) => {
      // Recreate the first frame even if the transition finished before the check.
      const frame = el.animate([{ transform: "translateY(4px)" }, { transform: "translateY(0)" }], {
        duration: 190,
      });
      frame.pause();
      frame.currentTime = 0;
      const extra = document.documentElement.scrollHeight - innerHeight;
      frame.cancel();
      return extra;
    });
  expect(overflow).toBe(0);
});

test("Map can hold another market in its sidebar without changing the map selection", async ({ page }) => {
  const side = panel(page);
  const mode = side.getByLabel("Sidebar view", { exact: true });
  await page.goto(base + "gas&country=USA");
  await expect(mode).toHaveValue("details");
  await expect(button(side, "Follow United States · Natural gas")).toHaveText("Follow");
  const start = page.url();
  const frame = page.locator(".map-frame");
  const rect = await frame.boundingBox();
  await mode.selectOption("markets");
  await side.locator(".md-row:visible").filter({ hasText: "S&P 500" }).first().click();
  await button(side, "1W").click();
  await mode.selectOption("world");
  await side.getByLabel("Sidebar commodity").selectOption("coffee");
  await button(side, "Location").click();
  await side.locator('[data-location="BRA"]:visible').click();
  await expect(side.locator(".mk-country:visible")).toContainText("Brazil");
  await expect(page).toHaveURL(start);
  await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("gas");
  expect(await frame.boundingBox()).toEqual(rect);
  await mode.selectOption("markets");
  await expect(button(side, "1W")).toHaveAttribute("aria-pressed", "true");
  await button(side, "Return to map details").click();
  await expect(side.locator(".mk-country:visible")).toContainText("United States");
  await mode.selectOption("world");
  await button(side, "Show Brazil on map").click();
  await expect(page).toHaveURL(/country=BRA/);
  await expect(page.getByLabel("Commodity", { exact: true })).toHaveValue("coffee");
  await expect(mode).toHaveValue("details");
});

test("Phone map keeps the same sidebar picker and the map controls remain usable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(base + "sugar");
  await page.locator(".panel-action").click();
  const side = panel(page);
  const mode = side.getByLabel("Sidebar view", { exact: true });
  await mode.selectOption("explore");
  await expect(button(side, /Field to port/)).toBeVisible();
  await mode.selectOption("briefing");
  await expect(side.locator(".md-content:visible")).toContainText("Top stories");
  await mode.selectOption("following");
  await expect(button(side, /Open Following/)).toBeVisible();
  await button(side, "Return to map details").click();
  await button(side, "Events").click();
  await expect(side.locator(".mk-event-row").first()).toBeVisible();
  await page.locator(".panel-action").click();
  await expect(side).toBeHidden();
});
