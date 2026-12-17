import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { enterTwoFactorCode, expect, test } from "./support/test";
import { ADMIN, STAFF, twoFactorCode, createUser } from "./support/fixtures";

async function signIn(page: Page, origin: string, user: { email: string; password: string; totpSecret?: string }) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  if (origin === ADMIN && user.totpSecret) await enterTwoFactorCode(page, twoFactorCode(user.totpSecret));
}

test("the owner creates a clinic; its new manager signs in with the temporary password", async ({ page, browser }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  const admin = createUser({ admin: true });
  const tag = randomUUID().slice(0, 8);
  const slug = `noor-${tag}`;
  const managerEmail = `manager-${tag}@example.test`;

  await signIn(page, ADMIN, admin);
  await page.getByRole("link", { name: "العيادات" }).first().click();
  await page.getByTestId("new-clinic").click();
  await page.getByLabel("اسم العيادة بالعربية").fill(`عيادة النور ${tag}`);
  await page.getByLabel("عنوان العيادة").fill("admin");
  await page.getByLabel("اسم المدير").fill("سارة");
  await page.getByLabel("بريد المدير").fill(managerEmail);
  await page.getByRole("button", { name: "إنشاء العيادة" }).click();
  await expect(page.getByText("العنوان غير صالح")).toBeVisible();

  await page.getByLabel("عنوان العيادة").fill(slug);
  await page.getByRole("button", { name: "إنشاء العيادة" }).click();
  await expect(page.getByTestId("clinic-created")).toBeVisible();
  const temp = (await page.getByTestId("temp-password").textContent())!.trim();
  expect(temp).toHaveLength(12);

  await page.getByRole("link", { name: "فتح صفحة العيادة" }).click();
  await expect(page.getByTestId("clinic-name")).toHaveText(`عيادة النور ${tag}`);
  await expect(page.getByTestId(`member-${managerEmail}`)).toContainText("مدير");
  await expect(page.getByTestId("activity")).toContainText("إنشاء العيادة");

  // The new manager, in a separate browser: must change the temporary password first.
  const other = await browser.newContext();
  const staffPage = await other.newPage();
  await signIn(staffPage, STAFF, { email: managerEmail, password: temp });
  await expect(staffPage).toHaveURL(/\/change-password$/);
  await staffPage.getByLabel("كلمة المرور الحالية").fill(temp);
  await staffPage.getByLabel("كلمة المرور الجديدة").fill("the manager's own password");
  await staffPage.getByRole("button", { name: "حفظ كلمة المرور" }).click();
  await expect(staffPage.getByTestId("current-clinic")).toHaveText(`مدير في عيادة النور ${tag}`);

  // Suspending closes the dashboard; reactivating opens it again.
  await page.getByLabel("سبب الإيقاف (يظهر لك فقط)").fill("تجربة");
  await page.getByRole("button", { name: "إيقاف العيادة" }).click();
  await expect(page.getByTestId("clinic-status")).toContainText("موقوفة · تجربة");
  await staffPage.goto(STAFF);
  await expect(staffPage).toHaveURL(/\/unavailable$/);

  await page.getByRole("button", { name: "إعادة تفعيل العيادة" }).click();
  await expect(page.getByTestId("clinic-status")).toHaveText("نشطة");
  await staffPage.goto(STAFF);
  await expect(staffPage.getByTestId("current-clinic")).toBeVisible();

  // The list finds the clinic by its address.
  await page.goto(`${ADMIN}/clinics?q=${slug}`);
  await expect(page.getByTestId("clinic-list")).toContainText(`عيادة النور ${tag}`);
  await other.close();
});

test("the owner adds a receptionist, resets the password and deactivates them", async ({ page, browser }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  const admin = createUser({ admin: true });
  const tag = randomUUID().slice(0, 8);
  const email = `reception-${tag}@example.test`;

  await signIn(page, ADMIN, admin);
  await expect(page.getByTestId("signed-in-as")).toBeVisible();
  await page.goto(`${ADMIN}/clinics/new`);
  await page.getByLabel("اسم العيادة بالعربية").fill(`عيادة ${tag}`);
  await page.getByLabel("عنوان العيادة").fill(`c-${tag}`);
  await page.getByLabel("اسم المدير").fill("مدير");
  await page.getByLabel("بريد المدير").fill(`m-${tag}@example.test`);
  await page.getByRole("button", { name: "إنشاء العيادة" }).click();
  await page.getByRole("link", { name: "فتح صفحة العيادة" }).click();

  await page.getByLabel("الاسم", { exact: true }).fill("لينا");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(page.getByTestId("staff-added")).toBeVisible();
  const member = page.getByTestId(`member-${email}`);
  await expect(member).toContainText("موظف استقبال");

  await member.getByRole("button", { name: "كلمة مرور جديدة" }).click();
  const temp = (await member.getByTestId("temp-password").textContent())!.trim();

  const other = await browser.newContext();
  const staffPage = await other.newPage();
  await signIn(staffPage, STAFF, { email, password: temp });
  await expect(staffPage).toHaveURL(/\/change-password$/);

  await member.getByRole("button", { name: "تعطيل" }).click();
  await expect(member).toContainText("معطّل");
  // A deactivated member can no longer sign in.
  await other.close();
  const fresh = await browser.newContext();
  const freshPage = await fresh.newPage();
  await signIn(freshPage, STAFF, { email, password: temp });
  await expect(freshPage.getByText("البريد الإلكتروني أو كلمة المرور غير صحيحة.")).toBeVisible();
  await fresh.close();
});
