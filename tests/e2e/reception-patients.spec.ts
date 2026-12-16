import type { Page } from "@playwright/test";
import { addDays, zonedParts } from "@/lib/time";
import { expect, staffMenu, test } from "./support/test";
import { STAFF, createAppointment, createClinic, createDoctor, createSession, createUser } from "./support/fixtures";

const tomorrow = () => addDays(zonedParts(Date.now(), "Asia/Damascus").date, 1);

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("a manager finds a patient by phone, fixes their details, and merges a duplicate", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const day = tomorrow();
  createSession(clinic.slug, { doctorId: rami.id, date: day, start: "09:00", end: "13:00" });
  createAppointment(clinic.slug, { doctorId: rami.id, date: day, start: "09:00", end: "09:30", name: "أحمد علي", phone: "+963911222333", code: "AHM-001" });
  createAppointment(clinic.slug, { doctorId: rami.id, date: day, start: "10:00", end: "10:30", name: "احمد على", phone: "+963911222333", code: "AHM-002" });
  createAppointment(clinic.slug, { doctorId: rami.id, date: day, start: "11:00", end: "11:30", name: "سارة علي", phone: "+963911222333", code: "SAR-003" });
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);

  await (await staffMenu(page)).getByRole("link", { name: "المرضى" }).click();
  await page.getByRole("searchbox").fill("0911 222 333");
  await page.getByRole("button", { name: "بحث" }).click();
  await expect(page.getByTestId("patients").getByRole("link")).toHaveCount(3);
  await page.getByTestId("patients").getByRole("link", { name: /^أحمد علي/ }).click();

  // The typo is a possible duplicate; Sara is family on the same number.
  const duplicates = page.getByTestId("patient-duplicates");
  await expect(duplicates).toContainText("احمد على");
  await expect(duplicates).not.toContainText("سارة علي");
  await expect(page.getByRole("link", { name: "سارة علي" })).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await duplicates.getByRole("button", { name: "دمج في هذا المريض" }).click();
  await expect(page.getByTestId("patient-duplicates")).toHaveCount(0);
  await expect(page.getByTestId("patient-appointments").getByRole("link")).toHaveCount(2);

  // Administrative notes.
  await page.getByLabel("ملاحظات إدارية").fill("يفضّل الاتصال بعد الظهر");
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(page.getByTestId("patient-form").getByRole("status")).toBeVisible();

  // A new appointment from the patient's page starts with this patient chosen.
  await page.getByRole("link", { name: "موعد جديد" }).click();
  await expect(page.getByTestId("patient-choices").getByRole("radio", { name: /أحمد علي/ })).toBeChecked();
});
