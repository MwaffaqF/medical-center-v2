import { addDays, zonedParts } from "@/lib/time";
import { expect, follow, test } from "./support/test";
import { PREVIEW, clinicSite, createClinic, createDoctor, createDoctorProfile, createSession, suspendClinic } from "./support/fixtures";

const todayInDamascus = () => zonedParts(Date.now(), "Asia/Damascus").date;

/** A clinic with one doctor who has a full profile, a specialty and free times tomorrow. */
function clinicWithDoctor() {
  const clinic = createClinic();
  const doctor = createDoctor(clinic.slug, { nameAr: "د. لمى الأحمد", nameEn: "Dr. Lama Al-Ahmad" });
  createSession(clinic.slug, { doctorId: doctor.id, date: addDays(todayInDamascus(), 1), start: "10:00", end: "11:00" });
  createDoctorProfile(clinic.slug, {
    doctorId: doctor.id,
    bioAr: "طبيبة أسنان تهتم بالأطفال.",
    qualificationsAr: "بكالوريوس طب الأسنان\nماجستير تقويم",
    visitPrice: 25000,
    specialtySlug: "orthodontics",
    specialtyNameAr: "تقويم الأسنان",
    specialtyDescriptionAr: "تقويم ثابت وشفاف.",
  });
  return { clinic, doctor };
}

test("from the home page, a visitor opens a specialty, then its doctor's profile with prices and free times", async ({ page }) => {
  const { clinic, doctor } = clinicWithDoctor();
  const site = clinicSite(clinic.slug);

  await page.goto(`${site}/ar`);
  await follow(page, page.getByTestId("clinic-specialties").getByRole("link", { name: "تقويم الأسنان" }));
  await expect(page).toHaveURL(`${site}/ar/specialties/orthodontics`);
  await expect(page.getByRole("heading", { level: 1, name: "تقويم الأسنان" })).toBeVisible();
  await expect(page.getByText("تقويم ثابت وشفاف.")).toBeVisible();
  await expect(page).toHaveTitle(`تقويم الأسنان · ${clinic.nameAr}`);

  await follow(page, page.getByTestId("specialty-doctors").getByRole("link", { name: doctor.nameAr }));
  await expect(page).toHaveURL(`${site}/ar/doctors/${doctor.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: doctor.nameAr })).toBeVisible();
  await expect(page.getByTestId("doctor-bio")).toContainText("طبيبة أسنان تهتم بالأطفال.");
  await expect(page.getByTestId("doctor-qualifications").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByTestId("doctor-languages")).toContainText("العربية");
  const types = page.getByTestId("doctor-types");
  await expect(types).toContainText("زيارة");
  await expect(types).toContainText("20 دقيقة");
  await expect(types).toContainText("جلسة");
  await expect(types).toContainText("اسأل العيادة عن السعر");
  const times = page.getByTestId("doctor-times");
  await expect(times).toContainText("غداً");
  await expect(times).toContainText("10:00");
  await expect(page.getByTestId("doctor-book")).toHaveAttribute("href", new RegExp(`/ar/book\\?doctor=${doctor.id}$`));

  // The breadcrumbs lead back to all doctors.
  await follow(page, page.getByRole("navigation", { name: "أنت هنا" }).getByRole("link", { name: "أطباؤنا" }));
  await expect(page).toHaveURL(`${site}/ar/doctors`);
  await expect(page.getByTestId(`clinic-doctor-${doctor.slug}`)).toContainText("10:00");
});

test("the menu opens the website's pages, and the language switch keeps the page", async ({ page }) => {
  const { clinic } = clinicWithDoctor();
  const site = clinicSite(clinic.slug);
  await page.goto(`${site}/ar`);
  await page.getByTestId("menu-open").click();
  await follow(page, page.getByTestId("site-menu").getByRole("link", { name: "الاختصاصات" }));
  await expect(page).toHaveURL(`${site}/ar/specialties`);
  await expect(page.getByTestId("specialty-orthodontics")).toBeVisible();

  await follow(page, page.getByTestId("locale-switch"));
  await expect(page).toHaveURL(`${site}/en/specialties`);
  await expect(page.getByRole("heading", { level: 1, name: "Our specialties" })).toBeVisible();
});

test("the contact and privacy pages open from the footer", async ({ page }) => {
  const clinic = createClinic();
  const site = clinicSite(clinic.slug);
  await page.goto(`${site}/en`);
  await follow(page, page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }));
  await expect(page).toHaveURL(`${site}/en/privacy`);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByTestId("privacy")).toContainText("Only the clinic's team sees your information.");

  await follow(page, page.getByRole("contentinfo").getByRole("link", { name: "Contact" }));
  await expect(page).toHaveURL(`${site}/en/contact`);
  await expect(page.getByRole("heading", { level: 1, name: "Contact and visit" })).toBeVisible();
});

test("hidden or unknown doctors and specialties are not found", async ({ page }) => {
  const clinic = createClinic();
  const site = clinicSite(clinic.slug);
  expect((await page.goto(`${site}/ar/doctors/nobody`))?.status()).toBe(404);
  expect((await page.goto(`${site}/ar/specialties/nothing`))?.status()).toBe(404);
});

test("pages tell search engines their language versions and describe the clinic and doctor", async ({ page }) => {
  const { clinic, doctor } = clinicWithDoctor();
  const site = clinicSite(clinic.slug);
  await page.goto(`${site}/en/doctors/${doctor.slug}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${site}/en/doctors/${doctor.slug}`);
  await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute("href", `${site}/ar/doctors/${doctor.slug}`);
  await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", `${site}/ar/doctors/${doctor.slug}`);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", `Dr. Lama Al-Ahmad · ${clinic.nameEn}`);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest$/);

  const types = await page.locator('script[type="application/ld+json"]').evaluateAll((nodes) => nodes.flatMap((n) => [JSON.parse(n.textContent ?? "null")].flat().map((x) => x["@type"])));
  expect(types).toEqual(expect.arrayContaining(["MedicalClinic", "Physician", "BreadcrumbList"]));
});

// Fetched through the browser: it resolves *.localhost, Node's request client does not.
test("the sitemap, robots, manifest and icons are served for each clinic", async ({ page }) => {
  const { clinic, doctor } = clinicWithDoctor();
  const site = clinicSite(clinic.slug);

  const sitemap = (await page.goto(`${site}/sitemap.xml`))!;
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toContain("xml");
  const xml = await sitemap.text();
  expect(xml).toContain(`<loc>${site}/ar/doctors/${doctor.slug}</loc>`);
  expect(xml).toContain(`<loc>${site}/en/specialties/orthodontics</loc>`);

  const robots = (await page.goto(`${site}/robots.txt`))!;
  expect(await robots.text()).toContain(`Sitemap: ${site}/sitemap.xml`);

  const manifest = (await page.goto(`${site}/manifest.webmanifest`))!;
  expect(manifest.headers()["content-type"]).toContain("application/manifest+json");
  const body = await manifest.json();
  expect(body).toMatchObject({ name: clinic.nameAr, display: "standalone", start_url: PREVIEW ? `/_c/${clinic.slug}/ar` : "/ar" });

  const icon = (await page.goto(`${site}/icon/192`))!;
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toBe("image/png");
  expect((await page.goto(`${site}/icon/64`))?.status()).toBe(404);
});

test("a suspended clinic's robots file closes the site", async ({ page }) => {
  const clinic = createClinic();
  suspendClinic(clinic.slug);
  expect(await (await page.goto(`${clinicSite(clinic.slug)}/robots.txt`))!.text()).toContain("Disallow: /");
});
