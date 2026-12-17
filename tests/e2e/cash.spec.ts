import type { Page } from "@playwright/test";
import { zonedParts } from "@/lib/time";
import { expect, staffMenu, test } from "./support/test";
import { STAFF, createAppointment, createClinic, createDoctor, createUser } from "./support/fixtures";

const todayInDamascus = () => zonedParts(Date.now(), "Asia/Damascus").date;

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("reception takes cash after check-in; the manager sees the day, closes it and reopens it", async ({ page, browser }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const today = todayInDamascus();
  const appt = createAppointment(clinic.slug, { doctorId: rami.id, date: today, start: "10:00", end: "10:30", name: "سعاد", phone: "+963911000011", code: "CSH-001", price: "15000" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  // Before check-in there is no payment form.
  await page.goto(`${STAFF}/appointments/${appt.id}`);
  await expect(page.getByTestId("payment-unavailable")).toBeVisible();
  await page.getByTestId("status-check_in").click();

  // Part payment, then the rest (the amount starts at what is left).
  await expect(page.getByTestId("payment-amount")).toHaveValue("15000");
  await page.getByTestId("payment-amount").fill("10,000");
  await page.getByTestId("payment-submit").click();
  await expect(page.getByTestId("payment-balance")).toContainText("5,000");
  await expect(page.getByTestId("payment-amount")).toHaveValue("5000");
  await page.getByTestId("payment-amount").fill("6000");
  await page.getByTestId("payment-submit").click();
  await expect(page.getByTestId("panel-payment").getByRole("alert")).toContainText("أكبر من المتبقي");
  await page.getByTestId("payment-amount").fill("5000");
  await page.getByTestId("payment-submit").click();
  await expect(page.getByTestId("payment-balance")).toHaveText("مدفوع بالكامل");
  await expect(page.getByTestId("payment-row")).toHaveCount(2);

  // A mistake is cancelled with a reason.
  await page.getByTestId("payment-row").nth(1).getByTestId("payment-void-open").click();
  await page.getByTestId("payment-void-form").getByLabel("السبب").fill("خطأ");
  await page.getByTestId("payment-void-confirm").click();
  await expect(page.getByTestId("payment-balance")).toContainText("5,000");

  // The receptionist's own cash for the day.
  await (await staffMenu(page)).getByRole("link", { name: "الصندوق" }).click();
  await expect(page.getByTestId("cash-total")).toContainText("10,000");
  await expect(page.getByTestId("cash-payment-row")).toHaveCount(2);
  await expect(page.getByTestId("day-close")).toHaveCount(0);

  // The manager: by receptionist, CSV, close and reopen.
  const manager = createUser({ clinics: [clinic.slug] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const mpage = await context.newPage();
  await signIn(mpage, manager);
  await mpage.goto(`${STAFF}/cash`);
  await expect(mpage.getByTestId("cash-by-receiver")).toContainText(receptionist.name);
  await expect(mpage.getByTestId("cash-total")).toContainText("10,000");

  // (Playwright's request client can't resolve *.localhost, so fetch from the page.)
  const [type, body] = await mpage.evaluate(async (url) => {
    const res = await fetch(url);
    return [res.headers.get("content-type") ?? "", await res.text()];
  }, `${STAFF}/cash/export?date=${today}`);
  expect(type).toContain("text/csv");
  expect(body).toContain("CSH-001");
  expect(body).toContain("سعاد");

  await mpage.getByTestId("day-close").click();
  await mpage.getByTestId("day-confirm").click();
  await expect(mpage.getByTestId("cash-day-state")).toHaveText("مُغلق");
  await expect(mpage.getByTestId("cash-closure")).toContainText("10,000");

  // Closed: reception can no longer add or cancel.
  await page.goto(`${STAFF}/appointments/${appt.id}`);
  await expect(page.getByTestId("payment-unavailable")).toContainText("مُغلق");
  await expect(page.getByTestId("payment-void-open")).toHaveCount(0);

  await mpage.getByTestId("day-reopen").click();
  await mpage.getByTestId("day-confirm").click();
  await expect(mpage.getByTestId("cash-day-state")).toHaveText("مفتوح");
  await context.close();
});

test("the manager sees the appointments summary for a range and downloads it", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const today = todayInDamascus();
  createAppointment(clinic.slug, { doctorId: rami.id, date: today, start: "09:00", end: "09:30", name: "سعاد", phone: "+963911000021", code: "SUM-001" });
  createAppointment(clinic.slug, { doctorId: rami.id, date: today, start: "09:30", end: "10:00", name: "خالد", phone: "+963911000022", code: "SUM-002" });
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);

  await (await staffMenu(page)).getByRole("link", { name: "التقارير" }).click();
  await page.getByRole("link", { name: "اليوم" }).click();
  await expect(page.getByTestId("summary-total")).toHaveText("2");
  await expect(page.getByTestId("summary-status-confirmed")).toContainText("2");
  await expect(page.getByTestId("summary-by-doctor")).toContainText("د. رامي");

  const [type, body] = await page.evaluate(async (url) => {
    const res = await fetch(url);
    return [res.headers.get("content-type") ?? "", await res.text()];
  }, `${STAFF}/reports/export?from=${today}&to=${today}`);
  expect(type).toContain("text/csv");
  expect(body).toContain("د. رامي");

  // Receptionists don't have the reports.
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await page.context().clearCookies();
  await signIn(page, receptionist);
  await expect((await staffMenu(page)).getByRole("link", { name: "التقارير" })).toHaveCount(0);
});
