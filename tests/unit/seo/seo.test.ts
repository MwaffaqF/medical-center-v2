import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { findClinicBySlug, type PublicClinic } from "@/server/clinics/public";
import { unscopedDb } from "@/server/db/client";
import { clinicIconPng } from "@/server/seo/icon";
import { breadcrumbJsonLd, clinicJsonLd, physicianJsonLd, serializeJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";
import { clinicManifest, clinicRobotsTxt, clinicSitemapXml, isIconSize } from "@/server/seo/site-files";
import { absoluteImage, clip } from "@/server/seo/urls";
import { truncateAll } from "@/tests/setup/db";
import { makeDoctor, makeSpecialty } from "@/tests/setup/factories";

beforeEach(truncateAll);

// Tests run in subdomain mode on mc.localhost:3000 (vitest.config.ts).
const SITE = "http://dentaline.mc.localhost:3000";

async function clinic(data: Partial<{ nameEn: string; taglineAr: string; coverUrl: string; brandPrimary: string; status: "active" | "suspended"; defaultLocale: string; addressAr: string; phone: string }> = {}): Promise<PublicClinic> {
  await unscopedDb.clinic.create({ data: { slug: "dentaline", nameAr: "عيادة دنتالاين", nameEn: "DentaLine", ...data } });
  return (await findClinicBySlug("dentaline"))!;
}

describe("clinicPageMetadata", () => {
  it("gives each page a canonical address, both language versions with x-default, and link previews", async () => {
    const c = await clinic({ taglineAr: "ابتسامة صحية", coverUrl: "https://x.public.blob.vercel-storage.com/cover.webp" });
    const meta = clinicPageMetadata({ clinic: c, locale: "en", path: "/doctors", title: "Our doctors" });
    expect(meta.title).toBe("Our doctors");
    expect(meta.alternates).toEqual({
      canonical: `${SITE}/en/doctors`,
      languages: { ar: `${SITE}/ar/doctors`, en: `${SITE}/en/doctors`, "x-default": `${SITE}/ar/doctors` },
    });
    expect(meta.description).toBe("ابتسامة صحية");
    expect(meta.openGraph).toMatchObject({ url: `${SITE}/en/doctors`, siteName: "DentaLine", title: "Our doctors · DentaLine", locale: "en_US", images: [{ url: "https://x.public.blob.vercel-storage.com/cover.webp" }] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("uses the clinic's name alone as the home page title, and a small card without a photo", async () => {
    const c = await clinic();
    const meta = clinicPageMetadata({ clinic: c, locale: "ar", path: "" });
    expect(meta.title).toEqual({ absolute: "عيادة دنتالاين" });
    expect(meta.alternates?.canonical).toBe(`${SITE}/ar`);
    expect(meta.twitter).toMatchObject({ card: "summary" });
  });
});

describe("helpers", () => {
  it("clips long descriptions at a word", () => {
    expect(clip("short  text\n here")).toBe("short text here");
    const long = clip("word ".repeat(60), 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("word…")).toBe(true);
  });

  it("makes image addresses absolute, and drops anything that is not a web address", () => {
    expect(absoluteImage("dentaline", "https://cdn.test/a.webp")).toBe("https://cdn.test/a.webp");
    expect(absoluteImage("dentaline", "/api/dev-uploads/clinics/x/logo/y.webp")).toBe(`${SITE}/api/dev-uploads/clinics/x/logo/y.webp`);
    expect(absoluteImage("dentaline", "//evil.test/a.webp")).toBeNull();
    expect(absoluteImage("dentaline", "javascript:alert(1)")).toBeNull();
    expect(absoluteImage("dentaline", null)).toBeNull();
  });
});

describe("schema.org", () => {
  it("describes the clinic and a doctor, without empty fields", async () => {
    const c = await clinic({ addressAr: "دمشق، المزة", phone: "+963111234567" });
    const org = clinicJsonLd(c, "ar");
    expect(org).toMatchObject({
      "@type": "MedicalClinic",
      "@id": `${SITE}/#clinic`,
      name: "عيادة دنتالاين",
      alternateName: "DentaLine",
      url: `${SITE}/ar`,
      telephone: "+963111234567",
      address: { "@type": "PostalAddress", streetAddress: "دمشق، المزة", addressCountry: "SY" },
    });
    expect(org).not.toHaveProperty("logo");

    const doctor = physicianJsonLd(
      { slug: "dr-lama", nameAr: "د. لمى", nameEn: "Dr. Lama", titleAr: null, titleEn: null, photoUrl: null, bioAr: null, bioEn: "Gentle care.", languages: ["ar", "fr"], specialties: [{ nameAr: "تقويم", nameEn: "Orthodontics" }] },
      c,
      "en",
    );
    expect(doctor).toMatchObject({
      "@type": "Physician",
      name: "Dr. Lama",
      url: `${SITE}/en/doctors/dr-lama`,
      description: "Gentle care.",
      knowsAbout: ["Orthodontics"],
      knowsLanguage: ["Arabic", "French"],
      parentOrganization: { "@id": `${SITE}/#clinic` },
    });
    expect(breadcrumbJsonLd([{ name: "Home", url: `${SITE}/en` }]).itemListElement).toEqual([{ "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/en` }]);
  });

  it("never lets typed text close the script tag", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>" });
  });
});

describe("sitemap and robots", () => {
  it("lists every page in both languages with hreflang links, only for shown doctors and specialties", async () => {
    const c = await clinic({ defaultLocale: "en" });
    const doctor = await makeDoctor(c.id);
    const hidden = await makeDoctor(c.id);
    await unscopedDb.doctor.update({ where: { id: hidden.id }, data: { isActive: false } });
    const specialty = await makeSpecialty(c.id);

    const xml = await clinicSitemapXml(c);
    for (const path of ["", "/specialties", "/doctors", "/contact", "/privacy", `/doctors/${doctor.slug}`, `/specialties/${specialty.slug}`]) {
      expect(xml).toContain(`<loc>${SITE}/ar${path}</loc>`);
      expect(xml).toContain(`<loc>${SITE}/en${path}</loc>`);
    }
    expect(xml).not.toContain(hidden.slug);
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/en/doctors"/>`);
    expect(xml.match(/<url>/g)).toHaveLength(14);
  });

  it("closes a suspended clinic's site to search engines", async () => {
    const c = await clinic({ status: "suspended" });
    expect(clinicRobotsTxt(c)).toBe("User-agent: *\nDisallow: /\n");
    expect(await clinicSitemapXml(c)).not.toContain("<url>");
  });

  it("points robots at the sitemap", async () => {
    const c = await clinic();
    expect(clinicRobotsTxt(c)).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  });
});

describe("home-screen install", () => {
  it("builds a manifest in the clinic's language and colours", async () => {
    const c = await clinic({ brandPrimary: "#BE185D", taglineAr: "ابتسامة صحية" });
    const manifest = clinicManifest(c);
    expect(manifest).toMatchObject({ name: "عيادة دنتالاين", short_name: "عيادة دنتالاين", lang: "ar", dir: "rtl", start_url: "/ar", scope: "/", display: "standalone", description: "ابتسامة صحية" });
    expect(manifest.theme_color).toMatch(/^#[0-9A-F]{6}$/);
    expect(manifest.icons.map((i) => `${i.src} ${i.purpose}`)).toEqual(["/icon/192 any", "/icon/512 any", "/icon/192 maskable", "/icon/512 maskable"]);
  });

  it("draws a square PNG icon of each size", async () => {
    const c = await clinic({ brandPrimary: "#2563EB" });
    for (const size of [180, 192, 512] as const) {
      const meta = await sharp(await clinicIconPng(c, size)).metadata();
      expect(meta).toMatchObject({ format: "png", width: size, height: size });
    }
    expect(isIconSize(64)).toBe(false);
  });
});
