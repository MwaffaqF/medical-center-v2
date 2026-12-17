import type { Page } from "@playwright/test";
import { enterTwoFactorCode, expect, staffMenu, test } from "./support/test";
import { ADMIN, createClinic, createUser, twoFactorCode, type TestUser } from "./support/fixtures";

async function signInAdmin(page: Page, admin: TestUser) {
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(admin.email);
  await page.getByLabel("كلمة المرور").fill(admin.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await enterTwoFactorCode(page, twoFactorCode(admin.totpSecret!));
}

test("the owner sees what is left before a clinic goes live", async ({ page }) => {
  const admin = createUser({ admin: true });
  const clinic = createClinic();
  createUser({ clinics: [clinic.slug], role: "manager" });

  await signInAdmin(page, admin);
  await (await staffMenu(page)).getByRole("link", { name: "الإطلاق" }).click();
  await expect(page.getByRole("heading", { name: "قبل الإطلاق", level: 1 })).toBeVisible();

  // Two-step sign-in is on (the tests set SECRETS_KEY) and this admin has an app.
  const platform = page.getByTestId("go-live-platform");
  await expect(platform.getByTestId("check-twoFactorOn")).toHaveAttribute("data-ok", "1");
  await expect(platform.getByTestId("check-twoFactorSetUp")).toHaveAttribute("data-ok", "1");

  // The new clinic has a manager but nothing else yet: each open line says where to fix it.
  const card = page.getByTestId(`go-live-clinic-${clinic.slug}`);
  await expect(card.getByRole("heading", { name: clinic.nameAr })).toBeVisible();
  await expect(card.getByTestId("check-staff")).toHaveAttribute("data-ok", "0");
  await expect(card.getByTestId("check-availability")).toContainText("لوحة العيادة ← أوقات الدوام");
  await expect(card.getByText("0 من 7 جاهزة")).toBeVisible();

  await expect(page.getByTestId("go-live-decisions")).toContainText("خطة Vercel");
  await card.getByRole("link", { name: "صفحة العيادة" }).click();
  await expect(page.getByRole("heading", { name: clinic.nameAr })).toBeVisible();
});
