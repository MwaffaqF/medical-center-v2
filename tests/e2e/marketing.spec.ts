import { enterTwoFactorCode, expect, follow, test, staffMenu } from "./support/test";
import { ADMIN, ROOT, createUser, twoFactorCode } from "./support/fixtures";

test("the platform home page lists the features, opens the demo clinic and stays out of search engines", async ({ page }) => {
  await page.goto(ROOT);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  for (const heading of ["ما تحصل عليه العيادة", "كيف يحجز المريض", "للاستقبال والإدارة", "الأمان والخصوصية", "أسئلة شائعة"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  // Questions open on demand.
  const answer = page.getByText("لا. يحجزون من المتصفح على أي هاتف.");
  await expect(answer).toBeHidden();
  await page.getByText("هل يحتاج المرضى إلى تطبيق؟").click();
  await expect(answer).toBeVisible();

  await follow(page, page.getByTestId("demo-link"));
  await expect(page.getByRole("heading", { name: "عيادة دنتالاين", level: 1 })).toBeVisible();
});

test("the WhatsApp button appears once the super admin saves a contact number", async ({ page }) => {
  const admin = createUser({ admin: true });
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(admin.email);
  await page.getByLabel("كلمة المرور").fill(admin.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await enterTwoFactorCode(page, twoFactorCode(admin.totpSecret!));
  await (await staffMenu(page)).getByRole("link", { name: "الإعدادات" }).click();
  await page.getByLabel("رقم واتساب للتواصل").fill("12");
  await page.getByRole("button", { name: "حفظ الإعدادات" }).click();
  await expect(page.getByText("رقم الهاتف غير صحيح.")).toBeVisible();
  await page.getByLabel("رقم واتساب للتواصل").fill("0944 123 456");
  await page.getByRole("button", { name: "حفظ الإعدادات" }).click();
  await expect(page.getByText("تم حفظ الإعدادات.")).toBeVisible();

  await page.goto(ROOT);
  await expect(page.getByTestId("whatsapp-contact").first()).toHaveAttribute("href", /^https:\/\/wa\.me\/963944123456\?text=/);
});
