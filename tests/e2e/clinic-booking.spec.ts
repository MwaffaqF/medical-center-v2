import type { Page } from "@playwright/test";
import { addDays, zonedParts } from "@/lib/time";
import { expect, follow, test } from "./support/test";
import { STAFF, clinicSite, createAppointment, createClinic, createDoctor, createSession, createUser } from "./support/fixtures";

const tomorrow = () => addDays(zonedParts(Date.now(), "Asia/Damascus").date, 1);

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

async function fillDetails(page: Page, name = "سعاد الأحمد", phone = "0944 123 456") {
  const form = page.getByTestId("booking-details");
  await form.getByLabel("الاسم الكامل").fill(name);
  await form.getByLabel("رقم الهاتف").fill(phone);
  await form.getByRole("checkbox").check();
  await page.getByTestId("details-next").click();
}

test("a visitor books a free time in a few steps, gets a code, and reception sees it on the dashboard home", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug);
  createSession(clinic.slug, { doctorId: doctor.id, date: tomorrow(), start: "10:00", end: "12:00" });
  const manager = createUser({ clinics: [clinic.slug] });

  // The site's main Book button opens the booking steps.
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await follow(page, page.getByTestId("booking-bar").getByRole("link", { name: "احجز موعداً" }));
  await expect(page).toHaveURL(/\/ar\/book$/);

  // One doctor: the steps start at the booking type.
  const flow = page.getByTestId("booking-flow");
  await expect(flow).toHaveAttribute("data-step", "type");
  await page.getByTestId("pick-type-visit").click();
  await page.getByTestId(`day-${tomorrow()}`).click();
  await expect(page.getByTestId("time-10:00")).toBeVisible();
  await expect(page.getByTestId("time-11:30")).toBeVisible();
  await page.getByTestId("time-10:30").click();
  await fillDetails(page);

  const review = page.getByTestId("booking-review");
  await expect(review).toContainText(doctor.nameAr);
  await expect(review).toContainText("10:30");
  await page.getByTestId("booking-confirm").click();

  await expect(page).toHaveURL(/\/ar\/book\/done$/);
  const done = page.getByTestId("booking-done");
  await expect(done).toContainText("تم استلام حجزك");
  await expect(page.getByTestId("booking-when")).toContainText("10:30");
  const code = (await page.getByTestId("booking-code").textContent())!.trim();
  expect(code).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}$/);

  // "Add to calendar" gives an .ics file for this booking.
  const href = (await page.getByTestId("booking-ics").getAttribute("href"))!;
  const ics = await page.evaluate(async (url) => {
    const res = await fetch(url);
    return { type: res.headers.get("content-type") ?? "", body: await res.text() };
  }, href);
  expect(ics.type).toContain("text/calendar");
  expect(ics.body).toContain(`رقم الحجز: ${code}`);

  // The time is gone for the next visitor.
  await page.goto(`${clinicSite(clinic.slug)}/ar/book`);
  await page.getByTestId("pick-type-visit").click();
  await page.getByTestId(`day-${tomorrow()}`).click();
  await expect(page.getByTestId("time-10:00")).toBeVisible();
  await expect(page.getByTestId("time-10:30")).toHaveCount(0);

  await signIn(page, manager);
  const list = page.getByTestId("new-bookings");
  await expect(list.getByTestId(`new-booking-${code}`)).toContainText("سعاد الأحمد");
  await expect(list.getByTestId(`new-booking-${code}`)).toContainText("+963944123456");
});

test("a doctor chosen from a link starts the steps with that doctor; a time taken meanwhile is refused kindly", async ({ page }) => {
  const clinic = createClinic();
  const first = createDoctor(clinic.slug);
  const second = createDoctor(clinic.slug);
  createSession(clinic.slug, { doctorId: first.id, date: tomorrow(), start: "10:00", end: "12:00" });
  createSession(clinic.slug, { doctorId: second.id, date: tomorrow(), start: "10:00", end: "12:00" });

  await page.goto(`${clinicSite(clinic.slug)}/ar/book?doctor=${second.id}`);
  await expect(page.getByTestId("booking-flow")).toHaveAttribute("data-step", "type");
  await expect(page.getByTestId("booking-chosen")).toContainText(second.nameAr);
  await page.getByTestId("pick-type-visit").click();
  await page.getByTestId(`day-${tomorrow()}`).click();
  await page.getByTestId("time-11:00").click();
  await fillDetails(page);

  // Someone else books 11:00 by phone before this visitor confirms.
  createAppointment(clinic.slug, { doctorId: second.id, date: tomorrow(), start: "11:00", end: "11:30", name: "خالد", phone: "+963944000001", code: "TKN-222" });
  await page.getByTestId("booking-confirm").click();
  await expect(page.getByTestId("booking-error")).toContainText("حُجز هذا الوقت للتو. اختر وقتاً آخر من فضلك.");
  await expect(page.getByTestId("booking-flow")).toHaveAttribute("data-step", "time");
  await expect(page.getByTestId("time-11:00")).toHaveCount(0);

  // Pick another time: the details are kept.
  await page.getByTestId("time-10:00").click();
  await expect(page.getByTestId("booking-details").getByLabel("الاسم الكامل")).toHaveValue("سعاد الأحمد");
  await page.getByTestId("details-next").click();
  await page.getByTestId("booking-confirm").click();
  await expect(page.getByTestId("booking-done")).toBeVisible();
});

test("a doctor with no free time offers a call-back request instead, which reaches the dashboard", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug);
  // Booking types, but the only period has passed.
  createSession(clinic.slug, { doctorId: doctor.id, date: addDays(tomorrow(), -3), start: "10:00", end: "12:00" });
  const manager = createUser({ clinics: [clinic.slug] });

  await page.goto(`${clinicSite(clinic.slug)}/ar/book`);
  await page.getByTestId("pick-type-revisit").click();
  await expect(page.getByTestId("booking-flow")).toHaveAttribute("data-step", "request");
  await expect(page.getByTestId("booking-no-times")).toContainText(doctor.nameAr);

  await page.getByRole("radio", { name: "مساءً" }).check({ force: true });
  const form = page.getByTestId("booking-details");
  await form.getByLabel("الاسم الكامل").fill("كريم");
  await form.getByLabel("رقم الهاتف").fill("0944 555 666");
  await form.getByRole("checkbox").check();
  await page.getByTestId("details-next").click();
  await expect(page.getByTestId("request-done")).toContainText("وصل طلبك");

  await signIn(page, manager);
  await expect(page.getByTestId("new-bookings")).toContainText("كريم");
  await expect(page.getByTestId("new-bookings")).toContainText("طلب اتصال");
});

test("in English, the steps read left to right and refuse a wrong phone number", async ({ page }) => {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug);
  createSession(clinic.slug, { doctorId: doctor.id, date: tomorrow(), start: "16:00", end: "17:00" });
  await page.goto(`${clinicSite(clinic.slug)}/en/book`);
  await expect(page.getByRole("heading", { name: "Book a visit" })).toBeVisible();
  await page.getByTestId("pick-type-visit").click();
  await page.getByTestId(`day-${tomorrow()}`).click();
  await expect(page.getByText("Afternoon")).toBeVisible();
  await page.getByTestId("time-16:00").click();
  const form = page.getByTestId("booking-details");
  await form.getByLabel("Full name").fill("Suad Ahmad");
  await form.getByLabel("Phone number").fill("12");
  await form.getByRole("checkbox").check();
  await page.getByTestId("details-next").click();
  await page.getByTestId("booking-confirm").click();
  await expect(page.getByTestId("booking-error")).toContainText("The phone number is not valid.");
  await expect(page.getByTestId("booking-flow")).toHaveAttribute("data-step", "details");
});
