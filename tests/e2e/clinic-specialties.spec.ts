import type { Page } from "@playwright/test";
import { expect, test, staffMenu } from "./support/test";
import { STAFF, clinicSite, createClinic, createUser } from "./support/fixtures";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto(`${STAFF}/login`);
  await page.getByLabel("البريد الإلكتروني").fill(user.email);
  await page.getByLabel("كلمة المرور").fill(user.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByTestId("current-clinic")).toBeVisible();
}

test("a manager adds, edits, hides and deletes specialties, and the website follows", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await (await staffMenu(page)).getByRole("link", { name: "الاختصاصات" }).click();
  await expect(page.getByText("لا توجد اختصاصات بعد.")).toBeVisible();

  // Add one: a missing address is refused, then made from the English name.
  await page.getByRole("link", { name: "إضافة اختصاص" }).click();
  const form = page.getByTestId("specialty-form");
  await form.getByLabel("الاسم بالعربية").fill("تقويم الأسنان");
  await form.getByRole("button", { name: "إضافة الاختصاص" }).click();
  await expect(form.getByRole("alert")).toContainText("العنوان غير صالح");
  await form.getByLabel("الاسم بالإنكليزية").fill("Orthodontics");
  await form.getByLabel("الوصف بالعربية").fill("تقويم ثابت وشفاف.");
  await form.getByRole("radio", { name: "سن" }).check({ force: true });
  await form.getByRole("button", { name: "إضافة الاختصاص" }).click();
  await expect(page.getByTestId("specialty-orthodontics")).toBeVisible();

  // A second one, then edit its name.
  await page.getByRole("link", { name: "إضافة اختصاص" }).click();
  await form.getByLabel("الاسم بالعربية").fill("طب الأطفال");
  await form.getByLabel("العنوان في الموقع").fill("kids");
  await form.getByRole("button", { name: "إضافة الاختصاص" }).click();
  await page.getByTestId("specialty-kids").getByRole("link", { name: "طب الأطفال" }).click();
  await form.getByLabel("الاسم بالعربية").fill("أسنان الأطفال");
  await form.getByRole("button", { name: "حفظ" }).click();
  await expect(form.getByText("تم الحفظ.")).toBeVisible();

  // The website shows both.
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  const site = page.getByTestId("clinic-specialties");
  await expect(site.getByRole("heading", { name: "تقويم الأسنان" })).toBeVisible();
  await expect(site.getByText("تقويم ثابت وشفاف.")).toBeVisible();
  await expect(site.getByRole("heading", { name: "أسنان الأطفال" })).toBeVisible();

  // Hide one, delete the other.
  await page.goto(`${STAFF}/specialties`);
  await page.getByTestId("specialty-kids").getByRole("button", { name: "إخفاء" }).click();
  await expect(page.getByTestId("specialty-kids").getByText("مخفي")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("specialty-orthodontics").getByRole("button", { name: "حذف" }).click();
  await expect(page.getByTestId("specialty-orthodontics")).toHaveCount(0);
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("clinic-specialties")).toHaveCount(0);
});

test("receptionists cannot open specialties", async ({ page }) => {
  const clinic = createClinic();
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);
  const menu = await staffMenu(page);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "الاختصاصات" })).toHaveCount(0);
  expect((await page.goto(`${STAFF}/specialties`))?.status()).toBe(404);
  expect((await page.goto(`${STAFF}/specialties/new`))?.status()).toBe(404);
});
