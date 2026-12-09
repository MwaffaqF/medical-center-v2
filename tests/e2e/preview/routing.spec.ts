import { expect, test } from "../support/test";
import { ROOT } from "../support/fixtures";

// Preview path mode only (playwright.preview.config.ts): every section on one host.
test("path prefixes put every section on one host", async ({ page }) => {
  await page.goto(`${ROOT}/_admin`);
  await expect(page.getByRole("heading", { name: "لوحة المنصة" })).toBeVisible();
  await page.goto(`${ROOT}/_staff`);
  await expect(page.getByRole("heading", { name: "لوحة العيادة" })).toBeVisible();
  await page.goto(`${ROOT}/_c/dentaline`);
  await expect(page).toHaveURL(`${ROOT}/_c/dentaline/ar`);
  expect((await page.goto(`${ROOT}/_c/admin`))?.status()).toBe(404);
  expect((await page.goto(`${ROOT}/_c`))?.status()).toBe(404);
});
