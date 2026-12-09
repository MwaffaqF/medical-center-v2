import { expect, test } from "./support/test";
import { clinicSite, createClinic, suspendClinic } from "./support/fixtures";

test("a clinic's bare address goes to its default language, and the language switch keeps the choice", async ({ page }) => {
  const clinic = createClinic();
  const site = clinicSite(clinic.slug);

  await page.goto(site);
  await expect(page).toHaveURL(`${site}/ar`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: `أهلاً بكم في ${clinic.nameAr}` })).toBeVisible();

  await page.getByTestId("locale-switch").click();
  await expect(page).toHaveURL(`${site}/en`);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { name: `Welcome to ${clinic.nameEn}` })).toBeVisible();

  // The bare address now remembers English.
  await page.goto(site);
  await expect(page).toHaveURL(`${site}/en`);
});

test("a clinic whose default language is English opens in English for a new visitor", async ({ page }) => {
  const clinic = createClinic({ defaultLocale: "en" });
  await page.goto(clinicSite(clinic.slug));
  await expect(page).toHaveURL(`${clinicSite(clinic.slug)}/en`);
});

test("unknown clinics, unknown languages and reserved addresses are not found", async ({ page }) => {
  const clinic = createClinic();
  expect((await page.goto(clinicSite("no-such-clinic")))?.status()).toBe(404);
  expect((await page.goto(`${clinicSite("no-such-clinic")}/ar`))?.status()).toBe(404);
  expect((await page.goto(`${clinicSite(clinic.slug)}/fr`))?.status()).toBe(404);
  expect((await page.goto(`${clinicSite(clinic.slug)}/ar/sitemap.xml`))?.status()).toBe(404);
});

test("a suspended clinic's website shows a neutral notice", async ({ page }) => {
  const clinic = createClinic();
  suspendClinic(clinic.slug);
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByRole("heading", { name: "الموقع غير متاح مؤقتاً" })).toBeVisible();
  await expect(page.getByText(clinic.nameAr)).toHaveCount(0);
});

test("the demo clinic from the seed is online", async ({ page }) => {
  await page.goto(`${clinicSite("dentaline")}/en`);
  await expect(page.getByRole("heading", { name: "Welcome to DentaLine Clinic" })).toBeVisible();
});
