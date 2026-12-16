import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DoctorCard } from "@/components/site/doctor-card";
import { doctorCards } from "@/components/site/doctor-cards";
import { dayLabeller } from "@/components/site/day-label";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeading } from "@/components/site/page-heading";
import { isLocale } from "@/i18n/locales";
import { findClinicBySlug, findClinicDoctors, localized } from "@/server/clinics/public";
import { findNextFreeTimes } from "@/server/clinics/public-times";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { breadcrumbJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/doctors">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  const doctors = await findClinicDoctors(clinic.id);
  const names = doctors.map((d) => localized(locale, d.nameAr, d.nameEn)).join(locale === "ar" ? "، " : ", ");
  return clinicPageMetadata({ clinic, locale, path: "/doctors", title: t("doctorsTitle"), description: names ? `${t("doctorsIntro")} ${names}` : null });
}

/** Every doctor the clinic shows, with their next free time; each card opens the doctor's profile. */
export default async function DoctorsPage({ params }: Props) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const [t, ts, doctors, nextTimes] = await Promise.all([getTranslations("clinic"), getTranslations("site"), findClinicDoctors(clinic.id), findNextFreeTimes(clinic.id)]);
  const page = (path: string) => clinicPath(clinic.slug, `/${locale}${path}`);
  const title = t("doctorsTitle");
  const cards = doctorCards(doctors, nextTimes, {
    locale,
    currency: clinic.currency,
    dayLabel: dayLabeller(locale, clinic.timeZone, { today: t("today"), tomorrow: t("tomorrow") }),
    t: {
      price: (price) => t("visitPrice", { price }),
      experience: (count) => t("yearsExperience", { count }),
      next: (day, time) => t("nextFree", { day, time }),
    },
  });
  return (
    <main className="flex flex-1 flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ts("nav.home"), url: clinicUrl(clinic.slug, `/${locale}`) },
          { name: title, url: clinicUrl(clinic.slug, `/${locale}/doctors`) },
        ])}
      />
      <PageHeading label={ts("breadcrumbs")} crumbs={[{ href: page(""), label: ts("nav.home") }]} title={title} intro={t("doctorsIntro")} />
      <section className="py-12 md:py-16" data-testid="clinic-doctors">
        <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
          {cards.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {cards.map((d, i) => (
                <DoctorCard key={d.id} doctor={d} index={i} fluid href={page(`/doctors/${d.slug}`)} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("noDoctors")}</p>
          )}
        </div>
      </section>
    </main>
  );
}
