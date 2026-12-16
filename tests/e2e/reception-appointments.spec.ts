import type { Page } from "@playwright/test";
import { zonedParts } from "@/lib/time";
import { expect, staffMenu, test } from "./support/test";
import { STAFF, createAppointment, createClinic, createDoctor, createSession, createUser } from "./support/fixtures";

const todayInDamascus = () => zonedParts(Date.now(), "Asia/Damascus").date;

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("reception sees the day by doctor, checks a patient in and completes the visit, with history", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const lama = createDoctor(clinic.slug, { nameAr: "د. لمى" });
  const today = todayInDamascus();
  createSession(clinic.slug, { doctorId: rami.id, date: today, start: "09:00", end: "13:00" });
  createSession(clinic.slug, { doctorId: lama.id, date: today, start: "16:00", end: "18:00" });
  createAppointment(clinic.slug, { doctorId: rami.id, date: today, start: "10:00", end: "10:30", name: "سعاد", phone: "+963911000001", code: "SUA-001" });
  createAppointment(clinic.slug, { doctorId: lama.id, date: today, start: "16:30", end: "17:00", name: "خالد", phone: "+963911000002", code: "KHA-002" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  // Dashboard home: today's queue, by time.
  const queue = page.getByTestId("today-queue");
  await expect(queue.getByTestId("queue-SUA-001")).toContainText("10:00");
  await expect(queue.getByTestId("queue-SUA-001")).toContainText("مؤكد");

  // Calendar: one column per doctor.
  await (await staffMenu(page)).getByRole("link", { name: "التقويم" }).click();
  await expect(page.getByTestId(`calendar-doctor-${rami.id}`).getByTestId("calendar-appointment-SUA-001")).toBeVisible();
  await expect(page.getByTestId(`calendar-doctor-${lama.id}`).getByTestId("calendar-appointment-KHA-002")).toBeVisible();

  // The appointment panel: check in, then complete.
  await page.getByTestId("calendar-appointment-SUA-001").click();
  await expect(page.getByTestId("panel-reference")).toHaveText("SUA-001");
  await expect(page.getByTestId("whatsapp-reminder")).toHaveAttribute("href", /^https:\/\/wa\.me\/963911000001\?text=/);
  await page.getByTestId("status-check_in").click();
  await expect(page.getByTestId("panel-status")).toHaveText("حضر");
  await page.getByTestId("status-complete").click();
  await expect(page.getByTestId("panel-actions")).toContainText("انتهت هذه الزيارة");
  await expect(page.getByTestId("history-entry")).toHaveCount(2);
  await expect(page.getByTestId("panel-history")).toContainText(receptionist.name);

  // A note for reception.
  await page.getByRole("textbox", { name: "ملاحظة الاستقبال" }).fill("يدفع عند الخروج");
  await page.getByRole("button", { name: "حفظ الملاحظة" }).click();
  await expect(page.getByTestId("note-form").getByRole("status")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "ملاحظة الاستقبال" })).toHaveValue("يدفع عند الخروج");
});

test("reception cancels with a reason, reopens, and uses the queue's one-tap step", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const today = todayInDamascus();
  createAppointment(clinic.slug, { doctorId: rami.id, date: today, start: "11:00", end: "11:30", name: "هالة", phone: "+963911000003", code: "HAL-003" });
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);

  // One tap in the queue checks the patient in.
  await page.getByTestId("queue-HAL-003").getByTestId("queue-check_in").click();
  await expect(page.getByTestId("queue-HAL-003")).toContainText("حضر");

  await page.getByRole("link", { name: "فتح موعد هالة" }).click();
  await page.getByTestId("status-cancel").click();
  await page.getByTestId("cancel-form").getByLabel("السبب (اختياري)").fill("اعتذر هاتفياً");
  await page.getByTestId("cancel-confirm").click();
  await expect(page.getByTestId("panel-cancel-reason")).toHaveText("اعتذر هاتفياً");
  await expect(page.getByTestId("panel-history")).toContainText("“اعتذر هاتفياً”");

  await page.getByTestId("status-reopen").click();
  await expect(page.getByTestId("status-check_in")).toBeVisible();
  await expect(page.getByTestId("history-entry")).toHaveCount(3);
});
