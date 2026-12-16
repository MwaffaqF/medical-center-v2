import type { Locale } from "@/i18n/locales";
import { formatMoney, type MoneyCurrency } from "@/lib/money";
import { localized } from "@/lib/localized";
import type { DoctorCardData } from "./doctor-card";

type Doctor = {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  titleAr: string | null;
  titleEn: string | null;
  photoUrl: string | null;
  yearsExperience: number | null;
  primarySpecialty: { nameAr: string; nameEn: string | null } | null;
  visitPrice: number | null;
};

type Texts = {
  price: (price: string) => string;
  experience: (count: number) => string;
  next: (day: string, time: string) => string;
};

/** The doctor cards' ready-made lines, in the page's language. */
export function doctorCards(
  doctors: Doctor[],
  nextTimes: Map<string, { date: string; time: string }>,
  opts: { locale: Locale; currency: MoneyCurrency; dayLabel: (date: string) => string; t: Texts },
): DoctorCardData[] {
  const { locale, currency, dayLabel, t } = opts;
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  return doctors.map((d) => {
    const next = nextTimes.get(d.id);
    return {
      id: d.id,
      slug: d.slug,
      name: localized(locale, d.nameAr, d.nameEn),
      title: pick(d.titleAr, d.titleEn),
      specialty: d.primarySpecialty ? localized(locale, d.primarySpecialty.nameAr, d.primarySpecialty.nameEn) : null,
      photoUrl: d.photoUrl,
      price: d.visitPrice !== null ? t.price(formatMoney(d.visitPrice, currency, locale)) : null,
      experience: d.yearsExperience ? t.experience(d.yearsExperience) : null,
      next: next ? t.next(dayLabel(next.date), next.time) : null,
    };
  });
}
