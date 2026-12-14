import "server-only";
import { cache } from "react";
import { isValidClinicSlug } from "@/lib/clinic-slug";
import type { Locale } from "@/i18n/locales";
import { unscopedDb } from "@/server/db/client";

/** What the public website may know about a clinic. Never staff or patient data. */
export type PublicClinic = {
  id: string;
  slug: string;
  status: "active" | "suspended";
  nameAr: string;
  nameEn: string | null;
  defaultLocale: Locale;
  taglineAr: string | null;
  taglineEn: string | null;
  aboutAr: string | null;
  aboutEn: string | null;
  phone: string | null;
  whatsappPhone: string | null;
  addressAr: string | null;
  addressEn: string | null;
  mapUrl: string | null;
  openingHoursAr: string | null;
  openingHoursEn: string | null;
  statsYears: number | null;
  statsPatients: number | null;
};

/** The clinic at an address, or null. Cached per request. */
export const findClinicBySlug = cache(async (slug: string): Promise<PublicClinic | null> => {
  const normalized = slug.toLowerCase();
  if (!isValidClinicSlug(normalized)) return null;
  const clinic = await unscopedDb.clinic.findUnique({
    where: { slug: normalized },
    select: {
      id: true,
      slug: true,
      status: true,
      nameAr: true,
      nameEn: true,
      defaultLocale: true,
      taglineAr: true,
      taglineEn: true,
      aboutAr: true,
      aboutEn: true,
      phone: true,
      whatsappPhone: true,
      addressAr: true,
      addressEn: true,
      mapUrl: true,
      openingHoursAr: true,
      openingHoursEn: true,
      statsYears: true,
      statsPatients: true,
    },
  });
  if (!clinic) return null;
  return { ...clinic, defaultLocale: clinic.defaultLocale === "en" ? "en" : "ar" };
});

export { localized } from "@/lib/localized";
