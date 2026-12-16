import "server-only";
import type { Metadata } from "next";
import { LOCALES, type Locale } from "@/i18n/locales";
import type { PublicClinic } from "@/server/clinics/public";
import { localized } from "@/lib/localized";
import { clinicUrl } from "@/server/routing/urls";
import { absoluteImage, clip, pageAlternates } from "./urls";

type PageInput = {
  clinic: PublicClinic;
  locale: Locale;
  /** The page's path after the language, "" for the home page (e.g. "/doctors/dr-lama"). */
  path: string;
  /** The page's own title; the clinic's name is added by the layout's title template. Omit on the home page. */
  title?: string;
  description?: string | null;
  /** A photo for link previews; the cover photo, then the logo, by default. */
  image?: string | null;
};

const OG_LOCALE: Record<Locale, string> = { ar: "ar_SY", en: "en_US" };

/**
 * A clinic website page's title, description, canonical address, language versions (hreflang)
 * and link previews (Open Graph and X cards).
 */
export function clinicPageMetadata({ clinic, locale, path, title, description, image }: PageInput): Metadata {
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const text = clip(description || pick(clinic.taglineAr, clinic.taglineEn) || pick(clinic.aboutAr, clinic.aboutEn) || name);
  const { canonical, languages } = pageAlternates(clinic, path);
  const url = canonical[locale];
  const picture = absoluteImage(clinic.slug, image ?? clinic.coverUrl ?? clinic.logoUrl);
  const fullTitle = title ? `${title} · ${name}` : name;
  return {
    title: title ? title : { absolute: name },
    description: text,
    alternates: { canonical: url, languages },
    openGraph: {
      type: "website",
      url,
      siteName: name,
      title: fullTitle,
      description: text,
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      ...(picture ? { images: [{ url: picture, alt: title ?? name }] } : {}),
    },
    twitter: { card: picture ? "summary_large_image" : "summary", title: fullTitle, description: text, ...(picture ? { images: [picture] } : {}) },
  };
}

/** The clinic website's home address in its default language (used by the manifest and robots). */
export const clinicHomeUrl = (clinic: Pick<PublicClinic, "slug" | "defaultLocale">) => clinicUrl(clinic.slug, `/${clinic.defaultLocale}`);
