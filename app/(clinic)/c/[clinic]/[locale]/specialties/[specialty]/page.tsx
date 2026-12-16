import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DoctorCard } from "@/components/site/doctor-card";
import { doctorCards } from "@/components/site/doctor-cards";
import { dayLabeller } from "@/components/site/day-label";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeading } from "@/components/site/page-heading";
import { SpecialtyIcon } from "@/components/specialty-icon";
import { isLocale } from "@/i18n/locales";
import { specialtyIcon } from "@/lib/specialty-icons";
import { findClinicBySlug, findClinicDoctors, findClinicSpecialty, localized } from "@/server/clinics/public";
import { findNextFreeTimes } from "@/server/clinics/public-times";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { breadcrumbJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/specialties/[specialty]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale, specialty: specialtySlug } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const specialty = await findClinicSpecialty(clinic.id, specialtySlug);
  if (!specialty) return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  const description = (locale === "en" ? specialty.descriptionEn || specialty.descriptionAr : specialty.descriptionAr || specialty.descriptionEn) ?? t("specialtyIntro", { clinic: localized(locale, clinic.nameAr, clinic.nameEn) });
  return clinicPageMetadata({ clinic, locale, path: `/specialties/${specialty.slug}`, title: localized(locale, specialty.nameAr, specialty.nameEn), description });
}

/** One specialty: what it covers and the doctors who practise it. */
export default async function SpecialtyPage({ params }: Props) {
  const { clinic: slug, locale, specialty: specialtySlug } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const specialty = await findClinicSpecialty(clinic.id, specialtySlug);
  if (!specialty) notFound();
  const [t, ts, allDoctors, nextTimes] = await Promise.all([getTranslations("clinic"), getTranslations("site"), findClinicDoctors(clinic.id), findNextFreeTimes(clinic.id)]);
  const page = (path: string) => clinicPath(clinic.slug, `/${locale}${path}`);
  const name = localized(locale, specialty.nameAr, specialty.nameEn);
  const description = locale === "en" ? specialty.descriptionEn || specialty.descriptionAr : specialty.descriptionAr || specialty.descriptionEn;
  const ids = new Set(specialty.doctorIds);
  const cards = doctorCards(
    allDoctors.filter((d) => ids.has(d.id)),
    nextTimes,
    {
      locale,
      currency: clinic.currency,
      dayLabel: dayLabeller(locale, clinic.timeZone, { today: t("today"), tomorrow: t("tomorrow") }),
      t: {
        price: (price) => t("visitPrice", { price }),
        experience: (count) => t("yearsExperience", { count }),
        next: (day, time) => t("nextFree", { day, time }),
      },
    },
  );
  return (
    <main className="flex flex-1 flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ts("nav.home"), url: clinicUrl(clinic.slug, `/${locale}`) },
          { name: t("specialtiesTitle"), url: clinicUrl(clinic.slug, `/${locale}/specialties`) },
          { name, url: clinicUrl(clinic.slug, `/${locale}/specialties/${specialty.slug}`) },
        ])}
      />
      <PageHeading
        label={ts("breadcrumbs")}
        crumbs={[
          { href: page(""), label: ts("nav.home") },
          { href: page("/specialties"), label: t("specialtiesTitle") },
        ]}
        title={name}
        intro={description}
        icon={
          <span aria-hidden className="flex size-16 items-center justify-center rounded-t-full rounded-b-2xl bg-band text-band-foreground">
            <SpecialtyIcon icon={specialtyIcon(specialty)} className="size-8" />
          </span>
        }
      />
      <section aria-labelledby="specialty-doctors" className="py-12 md:py-16" data-testid="specialty-doctors">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 md:px-6">
          <h2 id="specialty-doctors" className="text-3xl font-light text-wash-foreground">
            {t("specialtyDoctors", { name })}
          </h2>
          {cards.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {cards.map((d, i) => (
                <DoctorCard key={d.id} doctor={d} index={i} fluid href={page(`/doctors/${d.slug}`)} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("specialtyNoDoctors")}</p>
          )}
        </div>
      </section>
    </main>
  );
}
