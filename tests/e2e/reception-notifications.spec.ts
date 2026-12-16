import type { Page } from "@playwright/test";
import { addDays, zonedParts } from "@/lib/time";
import { expect, test } from "./support/test";
import { STAFF, createClinic, createDoctor, createRequest, createUser } from "./support/fixtures";

const tomorrow = () => addDays(zonedParts(Date.now(), "Asia/Damascus").date, 1);

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("the bell counts new website requests, clears per member, and picks up new ones", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  createRequest(clinic.slug, { doctorId: rami.id, date: tomorrow(), name: "نور", phone: "+963922000001", code: "NTF-001" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  const bell = page.getByTestId("notification-bell");
  await expect(bell.getByTestId("notification-count")).toHaveText("1");
  await expect(page).toHaveTitle(/^\(1\) /);

  await bell.click();
  const item = page.getByTestId("notification-NTF-001");
  await expect(item).toContainText("نور");
  await expect(item).toContainText("طلب اتصال");
  await expect(item).toHaveAttribute("data-unread", "true");

  await page.getByTestId("mark-all-read").click();
  await expect(item).not.toHaveAttribute("data-unread");
  await expect(bell.getByTestId("notification-count")).toBeHidden();
  await expect(page).not.toHaveTitle(/^\(\d+\) /);

  // A new request arrives; the bell's next check (here: coming back to the tab) shows it.
  createRequest(clinic.slug, { doctorId: rami.id, date: "", name: "باسل", phone: "+963922000002", code: "NTF-002" });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(bell.getByTestId("notification-count")).toHaveText("1");
  await expect(page).toHaveTitle(/^\(1\) /);

  // The chime switch is remembered by this browser.
  const chime = page.getByTestId("chime-switch");
  await expect(chime).toBeChecked();
  await chime.uncheck();
  await page.reload();
  await expect(page.getByTestId("chime-switch")).not.toBeChecked();

  // Clicking an item opens the requests inbox.
  await page.getByTestId("notification-NTF-002").click();
  await expect(page.getByTestId("request-NTF-002")).toBeVisible();
});

test("doctors have no bell and cannot open notifications", async ({ page }) => {
  const clinic = createClinic();
  const doctorUser = createUser({ clinics: [clinic.slug], role: "doctor" });
  await signIn(page, doctorUser);
  await expect(page.getByTestId("notification-bell")).toHaveCount(0);
  const response = await page.goto(`${STAFF}/notifications`);
  expect(response?.status()).toBe(404);
});
