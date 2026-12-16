import "server-only";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import type { PublicClinic } from "@/server/clinics/public";
import { clinicUrl } from "@/server/routing/urls";
import { absoluteImage, clip } from "./urls";

type Thing = Record<string, unknown>;

const LANGUAGE_NAMES: Record<string, string> = { ar: "Arabic", en: "English", fr: "French", de: "German", tr: "Turkish", ru: "Russian", ku: "Kurdish", hy: "Armenian" };

/** Drops empty values, so the markup never carries nulls or empty lists. */
function compact(thing: Thing): Thing {
  return Object.fromEntries(Object.entries(thing).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));
}

const clinicId = (slug: string) => `${clinicUrl(slug, "/")}/#clinic`;

/** schema.org MedicalClinic for the clinic itself (on every page, so each page names its clinic). */
export function clinicJsonLd(clinic: PublicClinic, locale: Locale): Thing {
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const address = pick(clinic.addressAr, clinic.addressEn);
  const about = pick(clinic.aboutAr, clinic.aboutEn) ?? pick(clinic.taglineAr, clinic.taglineEn);
  return compact({
    "@context": "https://schema.org",
    "@type": "MedicalClinic",
    "@id": clinicId(clinic.slug),
    name: localized(locale, clinic.nameAr, clinic.nameEn),
    alternateName: locale === "en" ? clinic.nameAr : clinic.nameEn,
    url: clinicUrl(clinic.slug, `/${locale}`),
    description: about ? clip(about, 300) : null,
    logo: absoluteImage(clinic.slug, clinic.logoUrl),
    image: absoluteImage(clinic.slug, clinic.coverUrl ?? clinic.logoUrl),
    telephone: clinic.phone,
    address: address ? { "@type": "PostalAddress", streetAddress: address, addressCountry: "SY" } : null,
    hasMap: clinic.mapUrl,
    currenciesAccepted: clinic.currency.code,
  });
}

type DoctorInput = {
  slug: string;
  nameAr: string;
  nameEn: string | null;
  titleAr: string | null;
  titleEn: string | null;
  photoUrl: string | null;
  bioAr: string | null;
  bioEn: string | null;
  languages: string[];
  specialties: { nameAr: string; nameEn: string | null }[];
};

/** schema.org Physician for a doctor's profile page, tied to the clinic. */
export function physicianJsonLd(doctor: DoctorInput, clinic: PublicClinic, locale: Locale): Thing {
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const bio = pick(doctor.bioAr, doctor.bioEn) ?? pick(doctor.titleAr, doctor.titleEn);
  const address = pick(clinic.addressAr, clinic.addressEn);
  return compact({
    "@context": "https://schema.org",
    "@type": "Physician",
    "@id": `${clinicUrl(clinic.slug, `/${locale}/doctors/${doctor.slug}`)}#physician`,
    name: localized(locale, doctor.nameAr, doctor.nameEn),
    url: clinicUrl(clinic.slug, `/${locale}/doctors/${doctor.slug}`),
    image: absoluteImage(clinic.slug, doctor.photoUrl),
    description: bio ? clip(bio, 300) : null,
    knowsAbout: doctor.specialties.map((s) => localized(locale, s.nameAr, s.nameEn)),
    knowsLanguage: doctor.languages.map((code) => LANGUAGE_NAMES[code] ?? code),
    telephone: clinic.phone,
    address: address ? { "@type": "PostalAddress", streetAddress: address, addressCountry: "SY" } : null,
    parentOrganization: { "@id": clinicId(clinic.slug) },
  });
}

/** schema.org BreadcrumbList: home, then each step to the page. */
export function breadcrumbJsonLd(items: { name: string; url: string }[]): Thing {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url })),
  };
}

/** JSON for a <script type="application/ld+json">: "<" is escaped, so typed text can never close the tag. */
export function serializeJsonLd(data: Thing | Thing[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
