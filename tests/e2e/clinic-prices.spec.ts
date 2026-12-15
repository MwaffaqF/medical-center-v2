import { expect, test } from "./support/test";
import { STAFF, clinicSite, createClinic, createUser } from "./support/fixtures";

test("a manager sets a doctor's booking types and prices, and the website shows the visit price", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(manager.email);
  await page.getByLabel("كلمة المرور").fill(manager.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();

  await page.goto(`${STAFF}/doctors/new`);
  const doctorForm = page.getByTestId("doctor-form");
  await doctorForm.getByLabel("الاسم بالعربية").fill("د. لمى الأحمد");
  await doctorForm.getByLabel("العنوان في الموقع").fill("lama");
  await doctorForm.getByRole("button", { name: "إضافة الطبيب" }).click();

  // Defaults from v1: 30, 20 and 60 minutes; the session is off.
  const form = page.getByTestId("services-form");
  const visit = form.getByRole("group", { name: "زيارة" });
  const session = form.getByRole("group", { name: "جلسة" });
  await expect(visit.getByLabel("المدة (دقيقة)")).toHaveValue("30");
  await expect(session.getByRole("checkbox", { name: "متاح للحجز" })).not.toBeChecked();

  // A bad price is refused and marked; then Arabic digits with a separator are fine.
  await visit.getByLabel("السعر").fill("abc");
  await form.getByRole("button", { name: "حفظ الأسعار" }).click();
  await expect(form.getByRole("alert")).toContainText("السعر غير صالح");
  await expect(visit.getByLabel("السعر")).toHaveAttribute("aria-invalid", "true");
  await visit.getByLabel("السعر").fill("١٬٥٠٠");
  await session.getByRole("checkbox", { name: "متاح للحجز" }).check();
  await session.getByLabel("السعر").fill("4500");
  await form.getByRole("button", { name: "حفظ الأسعار" }).click();
  await expect(form.getByText("تم الحفظ.")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("services-form").getByRole("group", { name: "زيارة" }).getByLabel("السعر")).toHaveValue("1500");

  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("clinic-doctor-lama").getByTestId("clinic-doctor-price")).toHaveText("الزيارة: 1,500 ل.س");
  await page.goto(`${clinicSite(clinic.slug)}/en`);
  await expect(page.getByTestId("clinic-doctor-lama").getByTestId("clinic-doctor-price")).toHaveText("Visit: 1,500 SYP");
});
