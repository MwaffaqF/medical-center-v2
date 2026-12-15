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

const png = async (width: number, height: number) => ({
  name: "photo.png",
  mimeType: "image/png",
  buffer: await sharp({ create: { width, height, channels: 3, background: { r: 30, g: 58, b: 95 } } }).png().toBuffer(),
});

test("a manager brands the clinic, and the website shows its colours, logo and gallery", async ({ page }) => {
  const clinic = createClinic();
  const manager = createUser({ clinics: [clinic.slug] });
  await signIn(page, manager);
  await (await staffMenu(page)).getByRole("link", { name: "الهوية والصور" }).click();
  await expect(page.getByRole("heading", { name: "الهوية والصور", level: 1 })).toBeVisible();

  // Colours: a wrong value is refused, a right one is saved.
  const colors = page.getByTestId("branding-colors");
  await colors.getByRole("textbox", { name: "اللون الرئيسي" }).fill("blue");
  await colors.getByRole("button", { name: "حفظ الألوان" }).click();
  await expect(colors.getByRole("alert")).toContainText("#RRGGBB");
  await colors.getByRole("button", { name: "اللون #1E3A5F" }).click();
  await expect(colors.getByRole("textbox", { name: "اللون الرئيسي" })).toHaveValue("#1E3A5F");
  await colors.getByRole("button", { name: "حفظ الألوان" }).click();
  await expect(colors.getByText("تم حفظ الألوان.")).toBeVisible();

  // Logo: uploaded, re-encoded, shown.
  const logo = page.getByTestId("image-logo");
  await logo.getByTestId("image-logo-input").setInputFiles(await png(400, 200));
  await expect(logo.getByText("تم حفظ الصورة.")).toBeVisible();
  await expect(logo.getByTestId("image-logo-preview")).toHaveAttribute("src", /\.webp$/);

  // A file that is not an image is refused.
  await page.getByTestId("image-cover-input").setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await expect(page.getByTestId("image-cover").getByRole("alert")).toContainText("تعذّر قراءة الصورة");

  // Gallery: one photo with a caption.
  const add = page.getByTestId("gallery-add");
  await add.getByLabel("الصورة").setInputFiles(await png(800, 600));
  await add.getByLabel("الوصف (عربي)").fill("غرفة الانتظار");
  await add.getByRole("button", { name: "إضافة إلى المعرض" }).click();
  await expect(page.getByTestId("gallery-item")).toHaveCount(1);

  // The website.
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.locator("style[data-testid=clinic-brand]")).toHaveCount(1);
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  expect(accent).toBe("#1E3A5F");
  const logoImg = page.getByTestId("clinic-logo");
  await expect(logoImg).toBeVisible();
  expect(await logoImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.getByTestId("clinic-gallery").getByText("غرفة الانتظار")).toBeVisible();

  // Removing the photo takes it off the website.
  await page.goto(`${STAFF}/branding`);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("gallery-item").getByRole("button", { name: "حذف الصورة" }).click();
  await expect(page.getByTestId("gallery-item")).toHaveCount(0);
  await page.goto(`${clinicSite(clinic.slug)}/ar`);
  await expect(page.getByTestId("clinic-gallery")).toHaveCount(0);
});

test("receptionists cannot open branding", async ({ page }) => {
  const clinic = createClinic();
  const receptionist = createUser({ clinics: [clinic.slug], role: "receptionist" });
  await signIn(page, receptionist);
  const menu = await staffMenu(page);
  await expect(menu.getByRole("link", { name: "أوقات الدوام" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "الهوية والصور" })).toHaveCount(0);
  const response = await page.goto(`${STAFF}/branding`);
  expect(response?.status()).toBe(404);
});
