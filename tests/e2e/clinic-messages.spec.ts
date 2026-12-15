import { expect, test, staffMenu } from "./support/test";
import { STAFF, createClinic, createUser } from "./support/fixtures";

test("a manager edits a WhatsApp message with a live preview, then restores the original", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(manager.email);
  await page.getByLabel("كلمة المرور").fill(manager.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();

  await (await staffMenu(page)).getByRole("link", { name: "رسائل واتساب" }).click();
  const reminder = page.getByTestId("template-reminder");
  // v1's wording, previewed with this clinic's name.
  await expect(reminder.getByTestId("template-reminder-ar-preview")).toContainText(`— ${clinic.nameAr}`);
  await expect(reminder.getByTestId("template-reminder-en-preview")).toContainText(`— ${clinic.nameEn}`);

  // The preview follows the typing; an unknown field is refused.
  const arabic = reminder.getByLabel("النص بالعربية");
  await arabic.fill("مرحباً {patient_name}، موعدك {time} {doctor}");
  await expect(reminder.getByTestId("template-reminder-ar-preview")).toHaveText("مرحباً أحمد، موعدك 10:30 ص {doctor}");
  await reminder.getByRole("button", { name: "حفظ" }).click();
  await expect(reminder.getByRole("alert")).toContainText("خانة غير معروفة");
  await expect(arabic).toHaveAttribute("aria-invalid", "true");

  await arabic.fill("مرحباً {patient_name}، نذكّرك بموعدك الساعة {time}.");
  await reminder.getByRole("button", { name: "حفظ" }).click();
  await expect(reminder.getByText("تم الحفظ.")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("template-reminder").getByLabel("النص بالعربية")).toHaveValue("مرحباً {patient_name}، نذكّرك بموعدك الساعة {time}.");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("template-reminder").getByRole("button", { name: "استعادة النص الأصلي" }).click();
  await expect(page.getByTestId("template-reminder").getByLabel("النص بالعربية")).toHaveValue(/^تذكير: موعدك مع \{doctor_name\}/);
  await expect(page.getByTestId("template-reminder").getByRole("button", { name: "استعادة النص الأصلي" })).toHaveCount(0);
});

test("receptionists cannot open the WhatsApp messages", async ({ page }) => {
  const clinic = createClinic();
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(receptionist.email);
  await page.getByLabel("كلمة المرور").fill(receptionist.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
  const menu = await staffMenu(page);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "رسائل واتساب" })).toHaveCount(0);
  expect((await page.goto(`${STAFF}/messages`))?.status()).toBe(404);
});
