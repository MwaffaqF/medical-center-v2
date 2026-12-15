import type { Page } from "@playwright/test";
import sharp from "sharp";
import { expect, test, staffMenu } from "./support/test";
import { STAFF, clinicSite, createClinic, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("a manager adds a doctor with specialties and a photo, and the website shows them", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);

  // A specialty first.
  await page.goto(`${STAFF}/specialties/new`);
  const specialtyForm = page.getByTestId("specialty-form");
  await specialtyForm.getByLabel("الاسم بالعربية").fill("تقويم الأسنان");
  await specialtyForm.getByLabel("العنوان في الموقع").fill("orthodontics");
  await specialtyForm.getByRole("button", { name: "إضافة الاختصاص" }).click();
  await expect(page.getByTestId("specialty-orthodontics")).toBeVisible();

  await (await staffMenu(page)).getByRole("link", { name: "الأطباء" }).click();
  await expect(page.getByText("لا يوجد أطباء بعد.")).toBeVisible();
  await page.getByRole("link", { name: "إضافة طبيب" }).click();
  const form = page.getByTestId("doctor-form");
  await form.getByLabel("الاسم بالعربية").fill("د. رامي الحسن");
  await form.getByLabel("الاسم بالإنكليزية").fill("Dr. Rami Al-Hasan");
  await form.getByLabel("اللقب بالعربية").fill("أخصائي تقويم");
  await form.getByRole("checkbox", { name: "تقويم الأسنان" }).check();
  await form.getByLabel("الجنس").selectOption("male");
  await form.getByLabel("سنوات الخبرة").fill("12");
  await form.getByRole("checkbox", { name: "العربية" }).check();
  await form.getByRole("button", { name: "إضافة الطبيب" }).click();

  // Lands on the doctor's page, where the photo goes.
  await expect(page.getByRole("heading", { name: "د. رامي الحسن" })).toBeVisible();
  const buffer = await sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 30, g: 58, b: 95 } } }).jpeg().toBuffer();
  await page.getByTestId("image-doctor-input").setInputFiles({ name: "rami.jpg", mimeType: "image/jpeg", buffer });
  await expect(page.getByTestId("image-doctor-preview")).toBeVisible();
  await expect(page.getByTestId("doctor-form").getByRole("checkbox", { name: "تقويم الأسنان" })).toBeChecked();

  // The website.
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  const card = page.getByTestId("clinic-doctor-dr-rami-al-hasan");
  await expect(card.getByRole("heading", { name: "د. رامي الحسن" })).toBeVisible();
  await expect(card.getByText("أخصائي تقويم")).toBeVisible();
  await expect(card.getByText("تقويم الأسنان")).toBeVisible();
  await expect(card.getByText("12 سنة خبرة")).toBeVisible();
  await expect(card.locator("img")).toBeVisible();

  // Hide the doctor: gone from the website.
  await page.goto(`${STAFF}/doctors`);
  await page.getByTestId("doctor-dr-rami-al-hasan").getByRole("button", { name: "إخفاء" }).click();
  await expect(page.getByTestId("doctor-dr-rami-al-hasan").getByText("مخفي")).toBeVisible();
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("clinic-doctors")).toHaveCount(0);
});

test("receptionists cannot open doctors", async ({ page }) => {
  const clinic = createClinic();
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);
  const menu = await staffMenu(page);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "الأطباء" })).toHaveCount(0);
  expect((await page.goto(`${STAFF}/doctors`))?.status()).toBe(404);
  expect((await page.goto(`${STAFF}/doctors/new`))?.status()).toBe(404);
});
