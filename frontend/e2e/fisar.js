import { expect } from "@playwright/test";

export async function fisarMenu(page) {
  const menu = page.locator("#mr-product-menu");
  if (!(await menu.isVisible())) await page.getByRole("button", { name: "FISAR menu" }).click();
  await expect(menu).toBeVisible();
  return menu;
}

export async function switchWorkspace(page, name) {
  const menu = await fisarMenu(page);
  await menu.getByRole("link", { name }).click();
}

export async function saveMarket(page) {
  const menu = await fisarMenu(page);
  await menu.getByRole("button", { name: "Save market view" }).click();
  await expect(menu).toBeHidden();
  await expect(menu.locator(".mr-save-view")).toHaveAttribute("aria-pressed", "true");
}
