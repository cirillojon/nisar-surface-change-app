import { test, expect } from "@playwright/test";

const root = "/workspace?mode=markets&";
const btn = (page, name) => page.getByRole("button", { name, exact: true });
const dock = (page) => page.locator(".mr-destinations");
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

async function swipe(page, target, dx, dy, cancel = false, inspect) {
  const cdp = await page.context().newCDPSession(page);
  const { x, y, width, height } = await target.boundingBox();
  for (let i = 0; i <= 8; i++) {
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await cdp.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{ x: x + width * 0.28 + (dx * i) / 8, y: y + height / 2 + (dy * i) / 8 }],
    });
  }
  if (inspect) await inspect();
  // Exercise both a quick upward flick followed by a tap and a slow downward pull.
  if (dy > 0) await page.waitForTimeout(130);
  await cdp.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("Painted producer dots win over neighboring hit areas at phone widths", async ({ page }) => {
  test.setTimeout(150000);
  let count = 0;
  for (const [width, height] of [
    [320, 700],
    [390, 844],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height });
    for (const item of ["sugar", "coffee", "cocoa", "wheat", "soybeans", "cotton"]) {
      await page.goto(root + "commodity=" + item);
      const dots = page.locator(".mk-marker i");
      await expect(dots.first()).toBeVisible();
      await expect(page.locator(".mk-overview-spark path")).toHaveAttribute("d", /^M/);
      const bad = await dots.evaluateAll((els) =>
        els.flatMap((dot) => {
          const { left, top, width, height } = dot.getBoundingClientRect();
          const found = document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".mk-marker");
          return found === dot.closest(".mk-marker") ? [] : [dot.parentElement.getAttribute("aria-label")];
        }),
      );
      count += await dots.count();
      expect.soft(bad, item + " at " + width).toEqual([]);
      if (item === "sugar") {
        const india = page.locator('.mk-marker[aria-label^="India ·"] i');
        const box = await india.boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.locator(".mk-summary")).toContainText("India");
      }
    }
  }
  test.info().annotations.push({ type: "Producer centers checked", description: String(count) });
});

for (const [name, query] of [
  ["fund performance", "space=research&studyMode=home"],
  ["soybeans", "commodity=soybeans&space=research&studyMode=price"],
  ["aluminum", "space=research&studyMode=profile&desk=markets&focus=aluminum"],
]) {
  test(name + " supports touch inspection without changing the date on scroll", async ({ page }) => {
    await page.goto(root + query);
    const range = page.locator('.mr-studio input[type="range"]:visible').first();
    const studio = page.locator(".mr-studio");
    await expect(range).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    const read = () => range.getAttribute("aria-valuetext");
    const latest = await read();
    expect(latest).toBeTruthy();
    const top = async () =>
      Math.round((await range.boundingBox()).y + (await studio.evaluate((e) => e.scrollTop)));
    const base = await top();
    await swipe(page, range, 0, -116);
    await expect.poll(() => studio.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
    await studio.evaluate((e) => e.scrollTo({ top: 0, behavior: "instant" }));
    await swipe(page, range, 70, 0, true);
    await expect.poll(read).toBe(latest);
    await swipe(page, range, 0, 0);
    await expect.poll(read).not.toBe(latest);
    const pinned = await read();
    await expect.poll(top).toBe(base);
    await swipe(page, range, 80, 0);
    await expect.poll(read).not.toBe(pinned);
    await btn(studio, "Latest").first().tap();
    await expect.poll(read).toBe(latest);
  });
}

test("The map sheet can be dragged, expanded by button, and dismissed", async ({ page }) => {
  await page.goto(root + "commodity=sugar");
  const handle = page.locator(".fm-handle");
  await expect(handle).toBeVisible();
  await expect(page.locator(".mk-overview-spark path")).toHaveAttribute("d", /^M/);
  const top = async () => (await handle.boundingBox()).y;
  const rest = await top();
  // The quote moves with the finger before release. Cancellation returns to rest.
  await swipe(page, page.locator(".mk-summary"), 0, -132, true, async () => {
    await expect.poll(top).toBeCloseTo(rest - 132, 0);
    await expect(page.locator(".mk-rank").first()).toBeVisible();
  });
  await expect.poll(top).toBe(rest);
  // A fast first move can already be outside the header on a mouse or trackpad.
  await page.mouse.move(155, rest + 18);
  await page.mouse.down();
  await page.mouse.move(155, rest - 345);
  await expect.poll(top).toBeCloseTo(rest - 363, 0);
  await page.mouse.up();
  await expect.poll(top).toBeLessThan(65);
  await btn(page, "Collapse details").tap();
  await expect.poll(top).toBe(rest);
  await swipe(page, handle, 0, -80);
  await expect(page.locator(".mk-rank").first()).toBeInViewport();
  await btn(page, "Expand details").tap();
  await expect(btn(page, "Collapse details")).toBeInViewport();
  await expect.poll(top).toBeLessThan(65);
  await swipe(page, handle, 0, 100);
  await expect(btn(page, "Expand details")).toBeInViewport();
  await btn(page, "Done").tap();
  await expect.poll(top).toBe(rest);
  await swipe(page, handle, 0, -410);
  await expect(btn(page, "Collapse details")).toBeInViewport();
  await expect.poll(top).toBeLessThan(65);
  await swipe(page, handle, 0, 425);
  await expect.poll(top).toBe(rest);
  await btn(page, "Expand chart").tap();
  await expect(page.locator("#market-plot")).toBeVisible();
  await btn(page, "Collapse chart").tap();
  await expect(page.locator(".mk-overview-spark")).toBeVisible();
});

test("A global development opens its own map and returns to its reading", async ({ page }) => {
  await page.goto(root + "space=briefing&commodity=sugar");
  const lead = page.locator(".mr-lead");
  const label = await lead.locator(".mr-lead-title").innerText();
  await expect(page.locator(".mr-brief .mr-development>.mr-item").nth(1)).toBeVisible();
  await expect(page.locator(".map-header .mk-selector > span")).toHaveText("Global");
  await lead.getByRole("button", { name: /^Locate on map/ }).tap();
  await expect(page.locator(".fm-context")).toBeVisible();
  const loc = page.url();
  await page.locator(".fm-context button").last().tap();
  await expect(page.locator(".mr-return").filter({ hasText: "Back to map" })).toBeVisible();
  await page.getByText("← Back to map", { exact: true }).tap();
  await expect(page).toHaveURL(loc);
  await page.locator(".fm-context button").first().tap();
  await expect(lead.locator(".mr-lead-title")).toHaveText(label);
});

test("Search supports clearing, following in place, undo and recent items", async ({ page }) => {
  await page.goto(root + "space=research&studyMode=profile&desk=markets&focus=aluminum");
  await btn(dock(page), "Following").tap();
  await expect(page.locator("#mr-heading")).toHaveText("Following");
  await btn(dock(page), "Research").tap();
  await expect(page).toHaveURL(/focus=aluminum/);
  await btn(page, "Search markets").tap();
  const input = page.getByLabel("Search all markets");
  await expect(input).toHaveAttribute("enterkeyhint", "search");
  await input.fill("nodata958473");
  await expect(page.locator(".mr-finder")).toContainText("No matches");
  await btn(page, "Clear search").tap();
  await expect(input).toBeFocused();
  await input.fill("copper");
  const add = btn(page, "Follow Copper").first();
  await add.tap();
  await btn(page, "Unfollow Copper").first().tap();
  await add.tap();
  await page.locator("#mr-hit-0").tap();
  await btn(page, "Search markets").tap();
  await expect(page.locator("#mr-hits")).toContainText("Recent");
  await btn(page, "Close search").tap();
  await btn(dock(page), "Following").tap();
  await expect(page.locator(".fm-digest")).toBeVisible();
  await expect(page.locator(".mr-studio")).toContainText("Snapshot");
  await btn(page.locator(".mr-studio"), "Unfollow Copper").tap();
  await expect(page.locator(".fs-empty")).toBeVisible();
});

test("320px directory keeps its columns, typed filter and place across switches", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(root + "space=research&studyMode=home");
  await btn(page, "Markets ↓").tap();
  const tools = page.locator(".fs-table-tools");
  await expect(tools).toBeInViewport();
  const readTop = () => page.locator(".mr-studio").evaluate((e) => e.scrollTop);
  await expect.poll(readTop).toBeGreaterThan(200);
  expect(
    await tools
      .locator(".mk-selector span")
      .evaluateAll((es) => es.every((e) => e.clientWidth >= e.scrollWidth)),
  ).toBe(true);
  await page.getByLabel("Sort by", { exact: true }).selectOption("4");
  const filter = page.getByLabel("Filter table");
  await filter.tap();
  await page.keyboard.type("soy");
  await expect(page).toHaveURL(/filter=soy/);
  await expect(filter).toHaveValue("soy");
  await expect(page.locator(".fm-filter small")).toHaveText(/\d+ \/ \d+/);
  await expect(page.locator(".fs-inspect").first()).toBeInViewport();
  await filter.blur();
  const saved = await readTop();
  await btn(dock(page), "Briefing").tap();
  await expect(page.locator(".mr-lead")).toBeVisible();
  await btn(dock(page), "Research").tap();
  await expect(filter).toHaveValue("soy");
  await expect.poll(readTop).toBe(saved);
  await page
    .locator(".mr-table tbody tr")
    .filter({ hasText: "Snapshot" })
    .first()
    .locator(".fs-inspect")
    .tap();
  await expect(page.locator("#workspace-panel")).toContainText("Snapshot");
});

test("Crowded taps can be disambiguated and the globe keeps its camera tools", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto(root + "commodity=sugar");
  await expect(page.locator('.mk-marker[aria-label^="Brazil ·"]')).toBeVisible();
  const point = await page.evaluate(() => {
    const markers = [...document.querySelectorAll(".mk-marker")].map((el) => {
      let r = el.getBoundingClientRect();
      return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    for (let a of markers)
      for (let b of markers) {
        let d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 17 || d > 41) continue;
        let x = (a.x + b.x) / 2,
          y = (a.y + b.y) / 2;
        let t = document.elementFromPoint(x, y);
        if (t?.matches(".mk-marker")) return [x, y];
      }
  });
  expect(point).toBeTruthy();
  await page.touchscreen.tap(...point);
  const nearby = page.getByRole("dialog", { name: "Nearby locations" });
  await expect(nearby).toBeVisible();
  const choice = nearby.locator("div > button").last();
  const label = (await choice.innerText()).split(" · ")[0];
  await choice.tap();
  await expect(page.locator(".mk-summary")).toContainText(label);
  // Country detail is a regional overlay. Return to production for globe markers.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(root + "commodity=sugar&view=3d");
  await expect(btn(page, "Heading and tilt")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".mk-marker i").first()).toBeVisible();
  await expect
    .poll(() =>
      page.locator(".mk-marker i").evaluateAll(
        (dots) =>
          dots.length > 0 &&
          dots.every((dot) => {
            const r = dot.getBoundingClientRect();
            return (
              document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".mk-marker") ===
              dot.closest(".mk-marker")
            );
          }),
      ),
    )
    .toBe(true);
  await btn(page, "Heading and tilt").tap();
  await expect(page.getByRole("slider", { name: "Tilt", exact: true })).toBeInViewport();
  await btn(page, "Tilt view").tap();
  await expect(btn(page, "Look straight down")).toBeVisible();
  await btn(page, "Close camera settings").tap();
  await expect(btn(page, "Heading and tilt")).toBeFocused();
});

test("Reporting combines search and topic filtering and keeps the panel in the dock", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(root + "space=briefing&briefView=reports");
  const search = page.getByLabel("Filter reporting");
  const topics = page.getByLabel("Reporting topic", { exact: true });
  await expect(topics).toBeInViewport();
  await expect(search).toBeInViewport();
  const center = async (el) =>
    el.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return r.y + r.height / 2;
    });
  expect(Math.abs((await center(topics)) - (await center(search)))).toBeLessThan(2);
  await topics.selectOption({ index: 1 });
  await expect(page).toHaveURL(/topic=/);
  await search.fill("noreport3974");
  await expect(page.getByText("No matching reports for this selection.")).toBeVisible();
  await search.clear();
  await btn(page, "Back to briefing").tap();
  await expect(page.locator(".mr-lead")).toBeVisible();
  await expect(dock(page).locator("button")).toHaveCount(5);
  await btn(dock(page), "Details").tap();
  const header = page.locator(".fs-sheet-header");
  await expect(header).toBeInViewport();
  await swipe(page, header, 0, 173);
  await expect(page.locator("#workspace-panel")).toBeHidden();
  await expect(btn(dock(page), "Details")).toBeFocused();
});

test("Research stays vertical and Following returns to the exact study", async ({ page }) => {
  await page.goto(root + "space=research&studyMode=home");
  const studio = page.locator(".mr-studio");
  const strip = studio.locator(".mr-sections");
  await expect(studio.locator(".rh-hero")).toBeVisible();
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(btn(strip, "Weekends")).toBeInViewport();
    await expect(btn(strip, "Perps")).toBeInViewport();
    await expect(strip.getByLabel("More research tools")).toBeHidden();
    await swipe(page, studio.locator(".rh-title"), 68, 0);
    await swipe(page, studio.locator(".rh-title"), -68, 0);
    expect(
      await studio.evaluate(
        (e) => e.scrollLeft + Math.max(e.scrollWidth - e.clientWidth, 0) + window.scrollX,
      ),
    ).toBe(0);
  }
  await page.goto(root + "commodity=soybeans&space=research&studyMode=price&range=1M");
  const profile = studio.getByRole("button", { name: /Research profile/ });
  await expect(profile).toBeInViewport();
  const before = page.url();
  await btn(dock(page), "Following").tap();
  await btn(studio, "← Back to research").tap();
  await expect(page).toHaveURL(before);
  await profile.tap();
  await expect(page).toHaveURL(/studyMode=profile/);
  await btn(dock(page), "Details").tap();
  await expect(page.locator(".fs-sheet-header")).toBeInViewport();
  await btn(page, "Close details").tap();
  await expect(btn(dock(page), "Details")).toBeFocused();
});

test("Switching map tabs, searching and sorting preserve the chosen sheet height", async ({ page }) => {
  await page.goto(root + "commodity=sugar&country=BRA");
  const handle = page.locator(".fm-handle");
  const switcher = page.getByRole("group", { name: "Explore markets" });
  const height = async () => Math.round((await handle.boundingBox()).y);
  await expect(handle).toBeVisible();
  await btn(page, "Expand details").tap();
  await expect.poll(height).toBe(Math.round((await page.locator(".map-header").boundingBox()).height));
  const full = await height();
  const country = page.locator(".fm-summary .mk-country-map");
  const icon = await country.boundingBox();
  const button = await page.locator(".mk-details").boundingBox();
  expect(icon.width).toBeLessThanOrEqual(54);
  expect(icon.x + icon.width).toBeLessThan(button.x);
  expect(icon.y).toBeGreaterThan((await handle.boundingBox()).y + 24);
  await expect(country.locator(".mk-neighbors")).toBeHidden();
  for (const tab of ["Overview", "Location", "Events", "Location"]) {
    await btn(switcher, tab).tap();
    await expect(btn(switcher, tab)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".app-body")).toHaveAttribute("data-reading", "true");
    expect(await height()).toBe(full);
  }
  await page.getByRole("searchbox", { name: "Find a country" }).fill("India");
  await expect(page).toHaveURL(/q=India/);
  expect(await height()).toBe(full);
  await page.getByRole("searchbox", { name: "Find a country" }).clear();
  await page.getByLabel("Sort locations").selectOption({ index: 1 });
  expect(await height()).toBe(full);
  await swipe(page, handle, 0, 110);
  await expect(page.locator(".app-body")).not.toHaveAttribute("data-reading", "true");
  await btn(switcher, "Overview").tap();
  await expect(page.locator(".mk-rank").first()).toBeInViewport();
  await expect(page.locator(".app-body")).not.toHaveAttribute("data-reading", "true");
  await expect(btn(page, "Done")).toBeInViewport();
});

for (const [name, query] of [
  ["Perps", "space=research&studyMode=perp"],
  ["Table", "space=research&studyMode=table&group=perps&commodity=sugar"],
]) {
  test(name + " keeps price and unit together, with the return below on phones", async ({ page }) => {
    const t = Date.now();
    const q = {
      price: 4.9718,
      bid: 4.9717,
      ask: 4.9719,
      bidSize: 3,
      askSize: 4,
      bookAt: t,
      contextAt: t,
      tradeAt: t,
    };
    await page.route("**/api/pilot/board", (r) =>
      r.fulfill({
        json: {
          verified: t,
          asOf: t,
          available: {},
          quotes: { "para:10Y": q, "para:2Y": { ...q, tradeAt: t - 24 * 3600000 } },
        },
      }),
    );
    await page.route("**/api/pilot/history", (r) =>
      r.fulfill({
        json: {
          "para:10Y": {
            bars: [
              [t - 25 * 3600000, 5, 1, 1],
              [t - 3600000, 4.9718, 1, 1],
            ],
          },
        },
      }),
    );
    await page.goto(root + query);
    const table = page.locator('.mr-table[data-group="perps"]');
    const row = table.locator("tbody tr").filter({ hasText: "para:10Y" });
    await expect(row).toContainText("Recent trade");
    await expect(row.locator(".md-change")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const w of [320, 360, 375, 390, 414, 430, 480, 540, 580, 610, 680, 720, 760, 970, 992, 1024]) {
      await page.setViewportSize({ width: w, height: 840 });
      const dimensions = await row.evaluate((r) => {
        const [subject, date, price, change, status] = r.cells;
        const rect = (e) => e.getBoundingClientRect();
        const mid = (e) => rect(e).top + rect(e).height / 2;
        const wrap = r.closest(".mr-scroll-table");
        const label = status.querySelector("small");
        const inspect = r.querySelector(".fs-inspect");
        return {
          width: rect(wrap).width,
          excess: wrap.scrollWidth - wrap.clientWidth,
          stacked: getComputedStyle(r).display !== "table-row",
          height: r.offsetHeight,
          unit: Math.abs(mid(price) - mid(price.querySelector("small"))),
          first: Math.abs(mid(price) - mid(subject)),
          second: Math.abs(mid(date) - mid(change)),
          delta: mid(change) - mid(price),
          metadata: rect(label).left - rect(date).right,
          padding: inspect ? rect(inspect).left - rect(price).right : 10,
        };
      });
      expect(dimensions.excess, w + "px").toBeLessThanOrEqual(1);
      expect(dimensions.stacked).toBe(dimensions.width < 620);
      expect(dimensions.unit).toBeLessThan(3);
      if (!dimensions.stacked) continue;
      expect(dimensions.height).toBeLessThanOrEqual(72);
      expect(dimensions.first).toBeLessThan(3);
      expect(dimensions.second).toBeLessThan(3);
      expect(dimensions.delta).toBeGreaterThan(14);
      expect(dimensions.metadata).toBeGreaterThan(1);
      expect(dimensions.padding).toBeGreaterThan(1);
      await expect(table.locator("tbody tr").filter({ hasText: "para:2Y" }).locator("time")).toBeVisible();
    }
  });
}

test("Returning to portrait reserves the chart space before a replay control is tapped", async ({ page }) => {
  await page.goto(root + "event=sylhet");
  const plot = page.locator("#market-plot");
  const next = btn(page, "Next observation");
  await expect(plot).toBeInViewport();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(plot).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(plot).toBeVisible();
  const sheet = page.locator(".fm-map-sheet");
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await next.tap();
  await expect(page.getByRole("slider", { name: "Observation date" })).toHaveAttribute(
    "aria-valuetext",
    "Jul 26, 2026",
  );
});

test("A single tap on Following during momentum scroll opens it once", async ({ page }) => {
  await page.goto(root + "commodity=soybeans&space=research&studyMode=price&range=1M");
  const work = page.locator(".mr-studio");
  const follow = btn(dock(page), "Following");
  const before = page.url();
  await expect(work.locator(".mr-plot")).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  // Avoid locator auto-scrolling between the flick and the immediate dock tap.
  const pos = await follow.boundingBox();
  const len = await page.evaluate(() => history.length);
  for (let i = 0; i <= 5; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{ x: 195, y: 580 - 50 * i }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.touchscreen.tap(pos.x + pos.width / 2, pos.y + pos.height / 2);
  await cdp.detach();
  await expect(work.locator("#mr-heading")).toHaveText("Following");
  expect(await page.evaluate(() => history.length)).toBe(len + 1);
  await btn(work, "← Back to research").tap();
  await expect(page).toHaveURL(before);
  await expect.poll(() => work.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
});

test("Dock gestures cancel cleanly, and Following preserves the study across layout changes", async ({
  page,
}) => {
  const url = root + "commodity=soybeans&space=research&studyMode=price&range=1M";
  await page.goto(url);
  const work = page.locator(".mr-studio");
  await expect(work.locator(".mr-plot")).toBeVisible();
  const dockButton = btn(dock(page), "Following");
  await swipe(page, dockButton, -80, 0);
  await swipe(page, dockButton, 0, 0, true);
  await expect(page).toHaveURL(url);
  for (const [width, height] of [
    [320, 700],
    [390, 844],
    [539, 390],
    [540, 390],
    [760, 900],
    [761, 900],
    [960, 820],
    [961, 820],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const phone = width <= 539 || (width <= 760 && width <= height);
    const follow = phone ? dockButton : btn(work.locator(".mr-sections"), "Following");
    await expect(follow).toBeInViewport();
    if (width === 1440) await follow.press("Enter");
    else await follow.tap();
    await expect(work.locator("#mr-heading")).toHaveText("Following");
    await page.setViewportSize(phone ? { width: 844, height: 390 } : { width: 390, height: 844 });
    await expect(dockButton).toHaveCount(phone ? 0 : 1);
    await btn(dock(page), "Research").tap();
    await expect(page).toHaveURL(url);
    await expect(work.locator("#mr-heading")).toContainText("Chicago soybeans");
  }
});

test("Delayed hourly history and saving a monitor keep contract details in place", async ({ page }) => {
  const clock = Date.now();
  let resume;
  const delayed = new Promise((resolve) => {
    resume = resolve;
  });
  const quote = { price: 4.9718, tradeAt: clock, bookAt: clock, contextAt: clock, bid: 4.97, ask: 4.98 };
  await page.route("**/api/pilot/board", (route) =>
    route.fulfill({ json: { verified: clock, asOf: clock, available: {}, quotes: { "para:10Y": quote } } }),
  );
  await page.route("**/api/pilot/history", async (route) => {
    await delayed;
    await route.fulfill({
      json: {
        "para:10Y": {
          bars: [
            [clock - 7200000, 4.9, 1, 1],
            [clock - 3600000, 4.9718, 1, 1],
          ],
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(root + "space=research&studyMode=perp&contract=para%3A10Y");
  const book = page.locator(".mr-book");
  const save = page.locator(".mr-subject .mr-save");
  const positions = async () =>
    page.evaluate(() =>
      [".mr-subject .mr-save", ".mr-sections", ".mr-book"].map((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round);
      }),
    );
  await expect(book).toBeVisible();
  await expect(page.locator(".mr-perp .mr-chart")).toHaveAttribute("aria-busy", "true");
  await page.evaluate(() => document.fonts.ready);
  const measure = async () => {
    const result = {};
    for (const width of [350, 390, 445, 844, 1440, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      result[width] = await positions();
    }
    return result;
  };
  const before = await measure();
  resume();
  await expect(page.locator(".mr-perp .mr-plot")).toBeVisible();
  expect(await measure()).toEqual(before);
  await save.tap();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  expect(await positions()).toEqual(before[320]);
  await save.tap();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("Delayed coverage keeps subjects in place without claiming missing data", async ({ page }) => {
  let resume;
  const delayed = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route("**/markets/universe.json", async (route) => {
    await delayed;
    await route.continue();
  });
  await page.setViewportSize({ width: 345, height: 750 });
  await page.goto(root + "space=research&studyMode=table&commodity=sugar&group=commodities");
  const rows = page.locator(".mr-table tbody tr");
  const aluminum = rows.filter({ hasText: "Aluminum" });
  await expect(aluminum).toContainText("Loading…");
  await expect(aluminum).not.toContainText("Unavailable");
  await page.evaluate(() => document.fonts.ready);
  const tops = () =>
    rows.evaluateAll((els) => els.slice(0, 6).map((e) => Math.round(e.getBoundingClientRect().top)));
  const before = await tops();
  resume();
  await expect(aluminum.locator("td:nth-child(2)")).toHaveText(/\d{4}/);
  await expect(aluminum).not.toHaveAttribute("aria-busy", "true");
  expect(await tops()).toEqual(before);
});
