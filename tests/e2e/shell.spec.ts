import { expect, test } from "./support/test";
import { ADMIN, ROOT, STAFF } from "./support/fixtures";

test("the platform home page opens in Arabic, right to left, and switches to English", async ({ page }) => {
  await page.goto(ROOT);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "موقع وحجز مواعيد لعيادتك، في مكان واحد" })).toBeVisible();

  await page.getByTestId("locale-switch").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { name: "A website and online booking for your clinic, in one place" })).toBeVisible();

  // Remembered on the next visit.
  await page.goto(ROOT);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the theme switch turns dark mode on and off", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(ROOT);
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await page.getByRole("menuitem", { name: "داكن" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await page.getByRole("menuitem", { name: "فاتح" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("the console and the clinic dashboard ask for sign-in and are hidden from search engines", async ({ page }) => {
  await page.goto(ADMIN);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "دخول لوحة المنصة" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await page.goto(STAFF);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "دخول لوحة العيادة" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("internal prefixes cannot be requested directly", async ({ page }) => {
  for (const internal of ["/a", "/d", "/c/dentaline", "/c/dentaline/ar", "/m"]) {
    expect((await page.goto(`${ROOT}${internal}`))?.status(), internal).toBe(404);
  }
});
