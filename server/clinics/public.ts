import "server-only";
import { cache } from "react";
import { isValidClinicSlug } from "@/lib/clinic-slug";
import type { Locale } from "@/i18n/locales";
import type { MoneyCurrency } from "@/lib/money";
import { scopedDb, unscopedDb } from "@/server/db/client";

/** What the public website may know about a clinic. Never staff or patient data. */
export type PublicClinic = {
  id: string;
  slug: string;
  status: "active" | "suspended";
  nameAr: string;
  nameEn: string | null;
  defaultLocale: Locale;
  timeZone: string;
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
  brandPrimary: string | null;
  brandSecondary: string | null;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  coverUrl: string | null;
  showNameWithLogo: boolean;
  currency: MoneyCurrency;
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
      timeZone: true,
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
      brandPrimary: true,
      brandSecondary: true,
      logoUrl: true,
      logoDarkUrl: true,
      coverUrl: true,
      showNameWithLogo: true,
      currency: { select: { code: true, decimals: true, symbolAr: true, symbolEn: true } },
    },
  });
  if (!clinic) return null;
  return { ...clinic, defaultLocale: clinic.defaultLocale === "en" ? "en" : "ar" };
});

/** The clinic's website gallery, in the manager's order. Cached per request. */
export const findClinicGallery = cache(async (clinicId: string) =>
  scopedDb(clinicId).galleryImage.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, url: true, width: true, height: true, captionAr: true, captionEn: true },
  }),
);

/** The clinic's visible specialties, in the manager's order. Cached per request. */
export const findClinicSpecialties = cache(async (clinicId: string) =>
  scopedDb(clinicId).specialty.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, slug: true, nameAr: true, nameEn: true, descriptionAr: true, descriptionEn: true, icon: true },
  }),
);

/** The clinic's shown doctors, each with their main specialty (if that specialty is shown too) and visit price. */
export const findClinicDoctors = cache(async (clinicId: string) => {
  const rows = await scopedDb(clinicId).doctor.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      titleAr: true,
      titleEn: true,
      photoUrl: true,
      yearsExperience: true,
      specialties: { where: { isPrimary: true, specialty: { isActive: true } }, select: { specialty: { select: { nameAr: true, nameEn: true } } } },
      services: { where: { bookingType: "visit", isActive: true, price: { not: null } }, select: { price: true } },
    },
  });
  return rows.map(({ specialties, services, ...d }) => ({ ...d, primarySpecialty: specialties[0]?.specialty ?? null, visitPrice: services[0]?.price ?? null }));
});

export { localized } from "@/lib/localized";
