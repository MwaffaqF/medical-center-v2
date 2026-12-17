import { test as base, type Page } from "@playwright/test";

import { expect } from "@playwright/test";

export { expect };

/** Waits until the current page has hydrated (see components/providers.tsx). */
export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "1", null, { timeout: 30_000 });
}

/**
 * Playwright's `test`, with `page.goto` waiting for hydration on HTML pages: under load a click
 * or a typed value can land before React attaches and be lost.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      if (response?.headers()["content-type"]?.includes("text/html") && response.ok()) await ready(page);
      return response;
    };
    await provide(page);
  },
});

/** Clicks a plain link that loads a new page, and waits for that page to hydrate. */
export async function follow(page: Page, link: ReturnType<Page["getByRole"]>): Promise<void> {
  await page.evaluate(() => {
    delete document.documentElement.dataset.hydrated;
  });
  await link.click();
  await ready(page);
}

/** The dashboard's menu: on phones (the tests' screen size) it opens from the menu button first. */
export async function staffMenu(page: Page) {
  const open = page.getByTestId("staff-menu-open");
  // Wait for the dashboard to show one of the two before choosing.
  await page.locator('[data-testid="staff-menu-open"]:visible, [data-testid="staff-nav"]:visible').first().waitFor();
  if (await open.isVisible()) {
    await open.click();
    return page.getByTestId("staff-menu");
  }
  return page.getByTestId("staff-nav");
}

/** The console's code step after a password sign-in. */
export async function enterTwoFactorCode(page: Page, code: string): Promise<void> {
  await expect(page).toHaveURL(/\/two-factor$/);
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByRole("button", { name: "تأكيد" }).click();
}
