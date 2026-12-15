import type { Page } from "@playwright/test";
import { zonedParts } from "@/lib/time";
import { expect, staffMenu, test } from "./support/test";
import { STAFF, createClinic, createDoctor, createSession, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("on a phone, the dashboard menu groups the pages, marks the current one and closes after a choice", async ({ page }) => {
  const clinic = createClinic();
  await signIn(page, createUser({ clinics: [clinic.slug] }));

  const menu = await staffMenu(page);
  await expect(menu).toBeVisible();
  for (const group of ["المواعيد", "العيادة", "الإدارة"]) await expect(menu.getByText(group, { exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "اليوم" })).toHaveAttribute("aria-current", "page");

  await menu.getByRole("link", { name: "الاختصاصات" }).click();
  await expect(page).toHaveURL(/\/specialties$/);
  await expect(menu).toBeHidden();
  await expect((await staffMenu(page)).getByRole("link", { name: "الاختصاصات" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "إغلاق القائمة" }).click();
  await expect(page.getByTestId("staff-menu")).toBeHidden();
});

test("the dashboard home shows who is working today, or how to add working hours", async ({ page }) => {
  const clinic = createClinic();
  const user = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, user);
  await expect(page.getByTestId("today-empty")).toBeVisible();

  const doctor = createDoctor(clinic.slug, { nameAr: "د. سلمى" });
  createSession(clinic.slug, { doctorId: doctor.id, date: zonedParts(Date.now(), "Asia/Damascus").date, start: "09:00", end: "13:00" });
  await page.reload();
  const row = page.getByTestId(`today-doctor-${doctor.id}`);
  await expect(row).toContainText("د. سلمى");
  await expect(row).toContainText("من 09:00 إلى 13:00");
  await expect(row).toContainText("لا مواعيد محجوزة بعد");
  await expect(page.getByTestId("today-working")).toHaveText("طبيب واحد يداوم اليوم");
});
