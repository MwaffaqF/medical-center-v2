import { test as base, type Page } from "@playwright/test";

export { expect } from "@playwright/test";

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
