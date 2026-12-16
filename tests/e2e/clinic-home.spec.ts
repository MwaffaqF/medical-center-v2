import { addDays, zonedParts } from "@/lib/time";
import { expect, test } from "./support/test";
import { clinicSite, createClinic, createDoctor, createSession } from "./support/fixtures";

const todayInDamascus = () => zonedParts(Date.now(), "Asia/Damascus").date;

test("on a phone, the menu opens, lists the sections and closes", async ({ page }) => {
  const clinic = createClinic();
  await page.goto(`${clinicSite(clinic.slug)}/ar`);

  const menu = page.getByTestId("site-menu");
  await expect(menu).toBeHidden();
  await page.getByTestId("menu-open").click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "الأطباء" })).toBeVisible();
  await menu.getByRole("button", { name: "إغلاق القائمة" }).click();
  await expect(menu).toBeHidden();

  await page.getByTestId("menu-open").click();
  await menu.getByRole("link", { name: "التواصل" }).click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/\/ar\/contact$/);
});

test("on a phone, the booking bar stays at the bottom of the page", async ({ page }) => {
  const clinic = createClinic();
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  const bar = page.getByTestId("booking-bar");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link", { name: "احجز موعداً" })).toBeVisible();
});

test("the home page shows each doctor's next free time", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug);
  createSession(clinic.slug, { doctorId: doctor.id, date: addDays(todayInDamascus(), 1), start: "10:00", end: "12:00" });

  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  const next = page.getByTestId("next-times");
  await expect(next).toContainText(doctor.nameAr);
  await expect(next).toContainText("غداً");
  await expect(next).toContainText("10:00");
  await expect(page.getByTestId(`clinic-doctor-${doctor.slug}`).getByTestId("clinic-doctor-next")).toContainText("10:00");
});

test("with no working periods, the home page says so instead of showing times", async ({ page }) => {
  const clinic = createClinic();
  createDoctor(clinic.slug);
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("next-times")).toContainText("اتصل بنا لنحدد لك موعداً.");
  await expect(page.getByTestId("next-times").getByRole("link")).toHaveCount(0);
});
