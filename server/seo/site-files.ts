import "server-only";
import { deriveClinicPalette } from "@/lib/brand-colors";
import { localized } from "@/lib/localized";
import { LOCALES } from "@/i18n/locales";
import type { PublicClinic } from "@/server/clinics/public";
import { findClinicSitemapEntries } from "@/server/clinics/public";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { pageAlternates } from "./urls";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Every page of a clinic website, in both languages, with its language versions (hreflang). */
export async function clinicSitemapXml(clinic: PublicClinic): Promise<string> {
  const rows: { path: string; lastModified?: Date }[] = [{ path: "" }, { path: "/specialties" }, { path: "/doctors" }, { path: "/contact" }, { path: "/privacy" }];
  if (clinic.status === "active") {
    const { specialties, doctors } = await findClinicSitemapEntries(clinic.id);
    rows.push(...specialties.map((s) => ({ path: `/specialties/${s.slug}`, lastModified: s.updatedAt })));
    rows.push(...doctors.map((d) => ({ path: `/doctors/${d.slug}`, lastModified: d.updatedAt })));
  }
  const entries = clinic.status === "active" ? rows : [];
  const body = entries.flatMap(({ path, lastModified }) => {
    const { canonical, languages } = pageAlternates(clinic, path);
    const links = Object.entries(languages)
      .map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${xml(href)}"/>`)
      .join("");
    const mod = lastModified ? `<lastmod>${lastModified.toISOString()}</lastmod>` : "";
    return LOCALES.map((l) => `<url><loc>${xml(canonical[l])}</loc>${mod}${links}</url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body.join("\n")}\n</urlset>\n`;
}

/** robots.txt: everything open with the sitemap's address, or everything closed while suspended. */
export function clinicRobotsTxt(clinic: PublicClinic): string {
  if (clinic.status !== "active") return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\n\nSitemap: ${clinicUrl(clinic.slug, "/sitemap.xml")}\n`;
}

/** Sizes of the home-screen icons (`/icon/{size}`). 180 is the iPhone's, 192 and 512 Android's. */
export const ICON_SIZES = [180, 192, 512] as const;
export type IconSize = (typeof ICON_SIZES)[number];
export const isIconSize = (value: number): value is IconSize => (ICON_SIZES as readonly number[]).includes(value);

/** The clinic's colours for the icon and the phone's top bar. */
export function clinicAppColors(clinic: Pick<PublicClinic, "brandPrimary" | "brandSecondary">) {
  const palette = deriveClinicPalette(clinic.brandPrimary ?? "#0F766E", clinic.brandSecondary);
  return { light: palette.light, dark: palette.dark };
}

/** The web app manifest: installs the clinic's website to a phone's home screen, in its colours. */
export function clinicManifest(clinic: PublicClinic) {
  const locale = clinic.defaultLocale;
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  const { light } = clinicAppColors(clinic);
  const start = clinicPath(clinic.slug, `/${locale}`);
  const icon = (size: IconSize, purpose: "any" | "maskable") => ({ src: clinicPath(clinic.slug, `/icon/${size}`), sizes: `${size}x${size}`, type: "image/png", purpose });
  return {
    id: start,
    name,
    short_name: name.length > 14 ? name.replace(/^(عيادة|مركز|Clinic)\s+/i, "").slice(0, 14).trim() : name,
    description: (locale === "en" ? clinic.taglineEn || clinic.taglineAr : clinic.taglineAr || clinic.taglineEn) ?? undefined,
    lang: locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    start_url: start,
    scope: clinicPath(clinic.slug, "/"),
    display: "standalone",
    background_color: light.background,
    theme_color: light.band,
    icons: [icon(192, "any"), icon(512, "any"), icon(192, "maskable"), icon(512, "maskable")],
  };
}
