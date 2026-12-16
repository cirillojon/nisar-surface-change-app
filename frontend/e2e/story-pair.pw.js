import { expect, test } from "@playwright/test";
import { readInvestigation } from "../src/workspace/investigation.js";

const july = "2026-07-14";
const november = "2026-11-11";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const julyImage = (page) => page.getByRole("button", { name: /Show Jul 14, 2026 on the map/ });
const comparison = (page) => page.getByRole("group", { name: "Map comparison" });

test("opening Sylhet from Stories and showing July keeps the July–November result when sharing", async ({ page, context }) => {
  await page.goto("/workspace?mode=stories");
  await page.getByRole("tabpanel").getByRole("button", { name: /Sylhet haor basin/ }).click();
  await expect(comparison(page)).toContainText("39.6 percentage points");
  await expect(page.getByRole("button", { name: /Show Nov 11, 2026 on the map/ })).toHaveAttribute("aria-current", "true");
  await julyImage(page).click();
  await expect(julyImage(page)).toHaveAttribute("aria-current", "true");
  await expect(comparison(page)).toContainText("39.6 percentage points");
  await button(page, "What changed?").click();
  const report = page.locator("dialog.rs-dialog");
  await expect(report.getByRole("combobox", { name: "From", exact: true })).toHaveValue(july);
  await expect(report.getByRole("combobox", { name: "To", exact: true })).toHaveValue(november);
  await expect(report.locator(".rs-number")).toContainText("-39.6");
  await page.keyboard.press("Escape");
  await button(page, "Share investigation").click();
  const url = await page.getByLabel("Investigation link").inputValue();
  expect(readInvestigation(new URL(url).hash).snapshot).toMatchObject({
    view: { from: july, to: november, previewDate: july, layer: "water" },
    evidence: { display: "-39.6 percentage points" },
  });
  const recipient = await context.newPage();
  await recipient.goto(url);
  await expect(julyImage(recipient)).toHaveAttribute("aria-current", "true");
  await expect(comparison(recipient)).toContainText("39.6 percentage points");
  await recipient.close();
});

test("a story image doesn't overwrite an explicit comparison", async ({ page }) => {
  await page.goto("/workspace?mode=stories&site=sylhet-haor-floods&compare=2026-10-18%2C2026-11-11%2Cwater");
  await julyImage(page).click();
  await expect(julyImage(page)).toHaveAttribute("aria-current", "true");
  await expect(comparison(page)).toContainText("3.5 percentage points");
  const pair = page.locator(".story-pass-pair");
  for (const part of ["time", "strong"]) {
    const labels = pair.locator(part);
    await expect(labels).toHaveCount(2);
    const [first, second] = await labels.evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().y));
    expect(Math.abs(first - second)).toBeLessThan(1);
  }
  await button(page, "Share investigation").click();
  const url = await page.getByLabel("Investigation link").inputValue();
  expect(readInvestigation(new URL(url).hash).snapshot.view).toMatchObject({
    from: "2026-10-18", to: november, previewDate: july,
  });
});
