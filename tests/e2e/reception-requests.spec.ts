import type { Page } from "@playwright/test";
import { addDays, zonedParts } from "@/lib/time";
import { expect, staffMenu, test } from "./support/test";
import { STAFF, createClinic, createDoctor, createRequest, createSession, createUser } from "./support/fixtures";

const tomorrow = () => addDays(zonedParts(Date.now(), "Asia/Damascus").date, 1);

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("reception works the call-back inbox: WhatsApp follow-up, decline one, book the other", async ({ page }) => {
  const clinic = createClinic();
  const rami = createDoctor(clinic.slug, { nameAr: "د. رامي" });
  const day = tomorrow();
  createSession(clinic.slug, { doctorId: rami.id, date: day, start: "09:00", end: "12:00" });
  createRequest(clinic.slug, { doctorId: rami.id, date: day, name: "نور", phone: "+963922000001", code: "REQ-001" });
  createRequest(clinic.slug, { doctorId: rami.id, date: "", name: "باسل", phone: "+963922000002", code: "REQ-002" });
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);

  await (await staffMenu(page)).getByRole("link", { name: "طلبات الاتصال" }).click();
  const nour = page.getByTestId("request-REQ-001");
  const basel = page.getByTestId("request-REQ-002");
  await expect(nour).toContainText("جديد");
  await expect(basel).toContainText("أي يوم");

  // The WhatsApp follow-up opens wa.me in a new tab and marks the request contacted.
  await expect(nour.getByTestId("request-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/963922000001\?text=/);
  const popup = page.waitForEvent("popup");
  await nour.getByTestId("request-whatsapp").click();
  await (await popup).close();
  await expect(nour).toContainText("تم التواصل");

  await basel.getByTestId("request-decline").click();
  await expect(basel).toHaveCount(0);

  // Book Nour: the form starts with her, the doctor and her day.
  await nour.getByTestId("request-book").click();
  const form = page.getByTestId("new-appointment-form");
  await expect(form.getByTestId("patient-choices").getByRole("radio", { name: /نور/ })).toBeChecked();
  await form.getByTestId("new-free-times").getByRole("button", { name: "10:00" }).click();
  await form.getByRole("button", { name: "حجز الموعد" }).click();
  await expect(page.getByTestId("panel-patient-name")).toHaveText("نور");

  await page.goto(`${STAFF}/requests?status=converted`);
  await expect(page.getByTestId("request-REQ-001").getByRole("link", { name: "فتح الموعد" })).toBeVisible();
});
