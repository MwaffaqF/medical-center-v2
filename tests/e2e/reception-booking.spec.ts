import type { Page } from "@playwright/test";
import { addDays, zonedParts } from "@/lib/time";
import { expect, test } from "./support/test";
import { STAFF, createClinic, createDoctor, createSession, createUser } from "./support/fixtures";

const tomorrow = () => addDays(zonedParts(Date.now(), "Asia/Damascus").date, 1);

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("reception books a phone caller into a free time, moves it, and books another time anyway as an override", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const day = tomorrow();
  createSession(clinic.slug, { doctorId: rami.id, date: day, start: "09:00", end: "12:00" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  // From the calendar's doctor column.
  await page.goto(`${STAFF}/calendar?date=${day}`);
  await page.getByRole("link", { name: "موعد جديد مع د. رامي" }).click();
  const form = page.getByTestId("new-appointment-form");
  await form.getByLabel("رقم الهاتف").fill("0944 123 456");
  await form.getByTestId("find-patient").click();
  await expect(form.getByTestId("patient-choices")).toContainText("لا يوجد مريض بهذا الرقم بعد");
  await form.getByLabel("الاسم الكامل").fill("منى الخطيب");
  await form.getByTestId("new-free-times").getByRole("button", { name: "10:00" }).click();
  await form.getByRole("button", { name: "حجز الموعد" }).click();

  await expect(page.getByTestId("panel-patient-name")).toHaveText("منى الخطيب");
  await expect(page.getByTestId("panel-status")).toHaveText("مؤكد");

  // Move it to 11:00.
  await page.getByTestId("move-open").click();
  await page.getByTestId("move-free-times").getByRole("button", { name: "11:00" }).click();
  await page.getByTestId("move-save").click();
  await expect(page.getByRole("status").filter({ hasText: "نُقل الموعد" })).toBeVisible();
  await expect(page.getByTestId("panel-history")).toContainText("نُقل من");

  // The same caller again: found by phone; 11:00 is taken now, so it needs "Book anyway".
  await page.goto(`${STAFF}/appointments/new?doctor=${rami.id}&date=${day}`);
  await form.getByLabel("رقم الهاتف").fill("+963944123456");
  await form.getByTestId("find-patient").click();
  await expect(form.getByTestId("patient-choices")).toContainText("منى الخطيب");
  await expect(form.getByTestId("new-free-times").getByRole("button", { name: "11:00" })).toHaveCount(0);
  await form.getByLabel("وقت آخر").first().check();
  await form.getByTestId("new-other-time").fill("11:00");
  await form.getByRole("button", { name: "حجز الموعد" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "غير متاح" })).toBeVisible();
  await form.getByLabel("احجز رغم ذلك (استثناء)").check();
  await form.getByRole("button", { name: "حجز الموعد" }).click();
  await expect(page.getByText("حُجز خارج الأوقات المتاحة (استثناء)")).toBeVisible();
});
