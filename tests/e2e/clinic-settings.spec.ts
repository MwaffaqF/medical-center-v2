import type { Page } from "@playwright/test";
import { expect, test, staffMenu } from "./support/test";
import { STAFF, clinicSite, createClinic, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("a manager fills in the clinic's profile and contact details, and the website shows them", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await (await staffMenu(page)).getByRole("link", { name: "الإعدادات" }).click();

  const profile = page.getByTestId("settings-profile");
  await profile.getByLabel("الشعار بالعربية").fill("ابتسامتك أولاً");
  await profile.getByRole("button", { name: "حفظ" }).click();
  await expect(profile.getByText("تم الحفظ.")).toBeVisible();

  const contact = page.getByTestId("settings-contact");
  await contact.getByLabel("رقم واتساب").fill("0944 123");
  await contact.getByRole("button", { name: "حفظ" }).click();
  await expect(contact.getByText("رقم الهاتف غير صحيح.")).toBeVisible();
  await expect(contact.getByLabel("رقم واتساب")).toHaveAttribute("aria-invalid", "true");
  await contact.getByLabel("رقم واتساب").fill("0944 123 456");
  await contact.getByLabel("أوقات الدوام بالعربية").fill("السبت – الخميس: ١٠ – ٨\nالجمعة: مغلق");
  await contact.getByRole("button", { name: "حفظ" }).click();
  await expect(contact.getByText("تم الحفظ.")).toBeVisible();

  // The values are kept after a reload.
  await page.reload();
  await expect(page.getByTestId("settings-contact").getByLabel("رقم واتساب")).toHaveValue("+963944123456");

  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("clinic-tagline")).toHaveText("ابتسامتك أولاً");
  await expect(page.getByTestId("clinic-hours")).toContainText("الجمعة: مغلق");
  await expect(page.getByTestId("clinic-whatsapp")).toHaveAttribute("href", "https://wa.me/963944123456");
});

test("receptionists cannot open the clinic settings", async ({ page }) => {
  const clinic = createClinic();
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);
  const menu = await staffMenu(page);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "الإعدادات" })).toHaveCount(0);
  const response = await page.goto(`${STAFF}/settings`);
  expect(response?.status()).toBe(404);
});
