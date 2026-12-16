import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeading } from "@/components/site/page-heading";
import { SpecialtyTile } from "@/components/site/specialty-tile";
import { isLocale } from "@/i18n/locales";
import { specialtyIcon } from "@/lib/specialty-icons";
import { findClinicBySlug, findClinicSpecialties, localized } from "@/server/clinics/public";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { breadcrumbJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/specialties">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  const specialties = await findClinicSpecialties(clinic.id);
  const names = specialties.map((s) => localized(locale, s.nameAr, s.nameEn)).join(locale === "ar" ? "، " : ", ");
  return clinicPageMetadata({ clinic, locale, path: "/specialties", title: t("specialtiesTitle"), description: names ? `${t("specialtiesIntro")} ${names}` : null });
}

/** Every specialty the clinic shows, each opening its own page. */
export default async function SpecialtiesPage({ params }: Props) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const [t, ts, specialties] = await Promise.all([getTranslations("clinic"), getTranslations("site"), findClinicSpecialties(clinic.id)]);
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const page = (path: string) => clinicPath(clinic.slug, `/${locale}${path}`);
  const title = t("specialtiesTitle");
  return (
    <main className="flex flex-1 flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ts("nav.home"), url: clinicUrl(clinic.slug, `/${locale}`) },
          { name: title, url: clinicUrl(clinic.slug, `/${locale}/specialties`) },
        ])}
      />
      <PageHeading label={ts("breadcrumbs")} crumbs={[{ href: page(""), label: ts("nav.home") }]} title={title} intro={t("specialtiesIntro")} />
      <section className="py-12 md:py-16" data-testid="specialties-list">
        <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
          {specialties.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {specialties.map((s, i) => (
                <SpecialtyTile
                  key={s.id}
                  index={i}
                  tone="page"
                  name={localized(locale, s.nameAr, s.nameEn)}
                  description={pick(s.descriptionAr, s.descriptionEn)}
                  icon={specialtyIcon(s)}
                  href={page(`/specialties/${s.slug}`)}
                  testId={`specialty-${s.slug}`}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("noSpecialties")}</p>
          )}
        </div>
      </section>
    </main>
  );
}
