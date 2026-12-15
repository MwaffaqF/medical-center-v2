import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test, staffMenu } from "./support/test";
import { STAFF, createClinic, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
}

test("a manager adds a receptionist, gives a new password and deactivates them", async ({ page, browser }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  const email = `reception-${randomUUID().slice(0, 8)}@example.test`;

  await signIn(page, manager);
  await (await staffMenu(page)).getByRole("link", { name: "الموظفون" }).click();
  // No controls on the manager's own row.
  const self = page.getByTestId(`member-${manager.email}`);
  await expect(self).toContainText("(أنت)");
  await expect(self.getByRole("button")).toHaveCount(0);

  await page.getByLabel("الاسم", { exact: true }).fill("لينا");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  const first = (await page.getByTestId("staff-added").getByTestId("temp-password").textContent())!.trim();
  expect(first).toHaveLength(12);

  const row = page.getByTestId(`member-${email}`);
  await expect(row).toContainText("موظف استقبال");
  await row.getByRole("button", { name: "كلمة مرور جديدة" }).click();
  const temp = (await row.getByTestId("temp-password").textContent())!.trim();
  expect(temp).not.toBe(first);

  const other = await browser.newContext();
  const receptionPage = await other.newPage();
  await signIn(receptionPage, { email, password: temp });
  await expect(receptionPage).toHaveURL(/\/change-password$/);
  await receptionPage.getByLabel("كلمة المرور الحالية").fill(temp);
  await receptionPage.getByLabel("كلمة المرور الجديدة").fill("reception's own password");
  await receptionPage.getByRole("button", { name: "حفظ كلمة المرور" }).click();
  await expect(receptionPage.getByTestId("current-clinic")).toContainText("موظف استقبال");
  // Receptionists have no Staff page.
  const menu = await staffMenu(receptionPage);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "الموظفون" })).toHaveCount(0);
  expect((await receptionPage.goto(`${STAFF}/staff`))?.status()).toBe(404);

  // Deactivated: the dashboard closes for them at once.
  await row.getByRole("button", { name: "تعطيل" }).click();
  await expect(row).toContainText("معطّل");
  await receptionPage.goto(STAFF);
  await expect(receptionPage).toHaveURL(/\/unavailable$/);
  await other.close();
});
