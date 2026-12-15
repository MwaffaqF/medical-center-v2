import type { Page } from "@playwright/test";
import { expect, test, staffMenu } from "./support/test";
import { STAFF, createAppointment, createClinic, createDoctor, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("a receptionist plans a doctor's week: add, refuse an overlap, edit, close and delete", async ({ page }) => {
  const clinic = createClinic();
  createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const lama = createDoctor(clinic.slug, { nameAr: "د. لمى" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  await (await staffMenu(page)).getByRole("link", { name: "أوقات الدوام" }).click();
  await expect(page.getByTestId("planner").locator("section")).toHaveCount(7);
  // Plan next week, so every day is in the future.
  const thisWeek = await page.getByTestId("planner-week").textContent();
  await page.getByRole("link", { name: "الأسبوع التالي" }).click();
  await expect(page.getByTestId("planner-week")).not.toHaveText(thisWeek ?? "");
  await page.getByTestId("planner-doctor").selectOption(lama.id);
  await expect(page).toHaveURL(new RegExp(`doctor=${lama.id}.*week=`));
  await expect(page.getByTestId("planner-week")).not.toHaveText(thisWeek ?? "");
  const day = page.getByTestId("planner").locator("section").first();

  await day.getByRole("button", { name: "إضافة فترة" }).click();
  await day.getByTestId("session-form").getByLabel("من").fill("10:00");
  await day.getByTestId("session-form").getByLabel("إلى").fill("14:00");
  await day.getByLabel("ملاحظة (اختياري)").fill("عيادة الصباح");
  await day.getByRole("button", { name: "حفظ" }).click();
  await expect(day.getByTestId("session-10:00")).toContainText("10:00 – 14:00");
  await expect(day.getByText("عيادة الصباح")).toBeVisible();

  // Overlapping time is refused with a clear message.
  await day.getByRole("button", { name: "إضافة فترة" }).click();
  await day.getByTestId("session-form").getByLabel("من").fill("13:00");
  await day.getByTestId("session-form").getByLabel("إلى").fill("16:00");
  await day.getByRole("button", { name: "حفظ" }).click();
  await expect(day.getByRole("alert")).toContainText("يتداخل مع فترة أخرى");
  await day.getByTestId("session-form").getByLabel("من").fill("14:00");
  await day.getByRole("button", { name: "حفظ" }).click();
  await expect(day.getByTestId("session-14:00")).toBeVisible();

  // Edit, close, delete.
  const morning = day.getByTestId("session-10:00");
  await morning.getByRole("button", { name: "تعديل" }).click();
  await day.getByTestId("session-form").getByLabel("إلى").fill("12:00");
  await day.getByRole("button", { name: "حفظ" }).click();
  await expect(day.getByTestId("session-10:00")).toContainText("10:00 – 12:00");

  // Free times for a 30-minute visit, then for a 20-minute revisit.
  const free = day.getByTestId(/^free-/);
  await expect(free.locator("summary")).toHaveText("20 وقتاً متاحاً");
  await free.locator("summary").click();
  await expect(free.getByRole("listitem").first()).toHaveText("10:00");
  await expect(free.getByRole("listitem").last()).toHaveText("15:30");
  await expect(page.getByTestId("planner-type").locator("option")).toHaveText(["زيارة", "مراجعة"]);
  await page.getByTestId("planner-type").selectOption("revisit");
  await expect(page).toHaveURL(/type=revisit/);
  await expect(day.getByTestId(/^free-/).locator("summary")).toHaveText("22 وقتاً متاحاً");
  await day.getByTestId("session-14:00").getByRole("button", { name: "إغلاق" }).click();
  await expect(day.getByTestId("session-14:00").getByText("مغلقة")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await day.getByTestId("session-10:00").getByRole("button", { name: "حذف" }).click();
  await expect(day.getByTestId("session-10:00")).toHaveCount(0);

  // The other doctor's week is untouched.
  await page.getByTestId("planner-doctor").selectOption({ label: "د. رامي" });
  await expect(page.getByTestId("planner").getByText("لا دوام")).toHaveCount(7);
});

test("copying the previous week shows a review first, then copies", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug, { nameAr: "د. سامر" });
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await page.goto(`${STAFF}/availability`);
  const weekLabel = page.getByTestId("planner-week");
  const go = async () => {
    const before = await weekLabel.textContent();
    await page.getByRole("link", { name: "الأسبوع التالي" }).click();
    await expect(weekLabel).not.toHaveText(before ?? "");
  };
  const firstDay = () => page.getByTestId("planner").locator("section").first();
  const addSession = async (start: string, end: string) => {
    const day = firstDay();
    await day.getByRole("button", { name: "إضافة فترة" }).click();
    await day.getByTestId("session-form").getByLabel("من").fill(start);
    await day.getByTestId("session-form").getByLabel("إلى").fill(end);
    await day.getByRole("button", { name: "حفظ" }).click();
    await expect(day.getByTestId(`session-${start}`)).toBeVisible();
  };

  // Next week: two sessions on Saturday. The week after: one that clashes with the second.
  await go();
  await addSession("10:00", "12:00");
  await addSession("16:00", "18:00");
  await go();
  await expect(page).toHaveURL(new RegExp(`doctor=${doctor.id}`));
  await addSession("17:00", "19:00");

  await page.getByRole("button", { name: "نسخ الأسبوع السابق" }).click();
  const panel = page.getByTestId("copy-week");
  await panel.getByRole("button", { name: "عرض ما سيُنسخ" }).click();
  await expect(panel.getByTestId("copy-planned").getByRole("listitem")).toHaveCount(1);
  await expect(panel.getByTestId("copy-planned")).toContainText("د. سامر");
  await expect(panel.getByTestId("copy-planned")).toContainText("10:00 – 12:00");
  await expect(panel.getByTestId("copy-skipped")).toContainText("يتداخل مع فترة موجودة");
  // Nothing is saved before the second button.
  await expect(firstDay().getByTestId("session-10:00")).toHaveCount(0);
  await panel.getByRole("button", { name: "نسخ فترة واحدة" }).click();
  // (The dev server shows its own "Rendering…" status too.)
  await expect(page.getByRole("status").filter({ hasText: "تم النسخ" })).toContainText("تم النسخ: فترة واحدة.");
  await expect(firstDay().getByTestId("session-10:00")).toBeVisible();
  await expect(firstDay().getByTestId("session-17:00")).toBeVisible();
  await expect(firstDay().getByTestId("session-16:00")).toHaveCount(0);
});

test("booked times are left out, and closing a session with patients warns first", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug, { nameAr: "د. نور" });
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await page.goto(`${STAFF}/availability`);
  const before = await page.getByTestId("planner-week").textContent();
  await page.getByRole("link", { name: "الأسبوع التالي" }).click();
  await expect(page.getByTestId("planner-week")).not.toHaveText(before ?? "");
  const day = page.getByTestId("planner").locator("section").first();
  const date = (await day.getAttribute("data-testid"))!.replace("day-", "");
  await day.getByRole("button", { name: "إضافة فترة" }).click();
  await day.getByTestId("session-form").getByLabel("من").fill("10:00");
  await day.getByTestId("session-form").getByLabel("إلى").fill("12:00");
  await day.getByRole("button", { name: "حفظ" }).click();
  await expect(day.getByTestId("session-10:00")).toBeVisible();

  createAppointment(clinic.slug, { doctorId: doctor.id, date, start: "11:00", end: "11:30", name: "هالة", phone: "+963933333333", code: "K7M-4QX" });
  await page.reload();
  // 30-minute visits from 10:00 to 11:30, less the five that would overlap the booking.
  await expect(day.getByTestId(/^free-/).locator("summary")).toHaveText("5 أوقات متاحة");

  await day.getByTestId("session-10:00").getByRole("button", { name: "إغلاق" }).click();
  const warning = day.getByTestId("affected");
  await expect(warning).toContainText("هالة");
  await expect(warning).toContainText("+963933333333");
  await expect(warning).toContainText("K7M-4QX");
  await expect(day.getByTestId("session-10:00").getByText("مغلقة")).toHaveCount(0);
  await warning.getByRole("button", { name: "متابعة التغيير" }).click();
  await expect(day.getByTestId("session-10:00").getByText("مغلقة")).toBeVisible();
  await expect(day.getByTestId("affected")).toHaveCount(0);
});

test("a clinic without doctors is told to add one first", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await page.goto(`${STAFF}/availability`);
  await expect(page.getByText("لا يوجد أطباء بعد.")).toBeVisible();
  await expect(page.getByRole("link", { name: "إضافة طبيب" })).toBeVisible();
});
