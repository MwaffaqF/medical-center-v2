import type { Page } from "@playwright/test";
import { expect, test } from "./support/test";
import { ADMIN, STAFF, createClinic, createUser, suspendClinic, type TestUser } from "./support/fixtures";

async function signIn(page: Page, origin: string, user: { email: string; password: string }) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
}

const WRONG = "البريد الإلكتروني أو كلمة المرور غير صحيحة.";

test("the super admin signs in, must replace a temporary password, and signs out", async ({ page }) => {
  const admin = createUser({ admin: true, mustChange: true });

  await signIn(page, ADMIN, { ...admin, password: "wrong-password" });
  await expect(page.getByText(WRONG)).toBeVisible();

  await signIn(page, ADMIN, admin);
  await expect(page).toHaveURL(/\/change-password$/);
  await expect(page.getByText("هذه كلمة مرور مؤقتة")).toBeVisible();
  // The console stays closed until the password is changed.
  await page.goto(ADMIN);
  await expect(page).toHaveURL(/\/change-password$/);

  await page.getByLabel("كلمة المرور الحالية").fill(admin.password);
  await page.getByLabel("كلمة المرور الجديدة").fill("short");
  await page.getByRole("button", { name: "حفظ كلمة المرور" }).click();
  await expect(page.getByText("كلمة المرور قصيرة جداً.")).toBeVisible();

  const fresh = "a fresh admin password";
  await page.getByLabel("كلمة المرور الجديدة").fill(fresh);
  await page.getByRole("button", { name: "حفظ كلمة المرور" }).click();
  await expect(page.getByTestId("signed-in-as")).toContainText(admin.name);

  await page.getByTestId("sign-out").click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(ADMIN);
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, ADMIN, { ...admin, password: fresh });
  await expect(page.getByTestId("signed-in-as")).toContainText(admin.name);
});

test("clinic staff sign in to their own clinic and switch between clinics", async ({ page }) => {
  const first = createClinic();
  const second = createClinic();
  const manager = createUser({ clinics: [first.slug, second.slug] });

  await signIn(page, STAFF, manager);
  await expect(page.getByRole("heading", { name: `أهلاً ${manager.name}` })).toBeVisible();
  await expect(page.getByTestId("current-clinic")).toHaveText(`مدير في ${first.nameAr}`);

  await page.getByTestId("clinic-switch").selectOption({ label: second.nameAr });
  await page.getByRole("button", { name: "انتقال" }).click();
  await expect(page.getByTestId("current-clinic")).toHaveText(`مدير في ${second.nameAr}`);
  await page.reload();
  await expect(page.getByTestId("current-clinic")).toHaveText(`مدير في ${second.nameAr}`);
});

test("the console and the dashboard keep separate sign-ins", async ({ page }) => {
  const clinic = createClinic();
  const staff: TestUser = createUser({ clinics: [clinic.slug], role: "receptionist" });
  const admin = createUser({ admin: true });

  // Clinic staff cannot use the console.
  await signIn(page, ADMIN, staff);
  await expect(page.getByText(WRONG)).toBeVisible();

  await signIn(page, STAFF, staff);
  await expect(page.getByTestId("current-clinic")).toHaveText(`موظف استقبال في ${clinic.nameAr}`);
  await page.goto(ADMIN);
  await expect(page).toHaveURL(/\/login$/);

  // A console sign-in does not open the dashboard (and signing out of one keeps the other).
  await signIn(page, ADMIN, admin);
  await expect(page.getByTestId("signed-in-as")).toBeVisible();
  await page.getByTestId("sign-out").click();
  await page.goto(STAFF);
  await expect(page.getByTestId("current-clinic")).toBeVisible();
});

test("staff of a suspended clinic see a notice instead of the dashboard", async ({ page }) => {
  const clinic = createClinic();
  const staff = createUser({ clinics: [clinic.slug] });
  suspendClinic(clinic.slug);

  await signIn(page, STAFF, staff);
  await expect(page).toHaveURL(/\/unavailable$/);
  await expect(page.getByRole("heading", { name: `لوحة ${clinic.nameAr} غير متاحة` })).toBeVisible();
  await page.goto(STAFF);
  await expect(page).toHaveURL(/\/unavailable$/);
});
