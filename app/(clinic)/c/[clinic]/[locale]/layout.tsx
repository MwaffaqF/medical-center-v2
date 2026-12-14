import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/locales";
import { clinicBrandCss } from "@/lib/brand-colors";
import { findClinicBySlug, localized } from "@/server/clinics/public";

export async function generateMetadata({ params }: LayoutProps<"/c/[clinic]/[locale]">): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) return {};
  return { title: localized(locale, clinic.nameAr, clinic.nameEn) };
}

/** Every clinic website page: a known clinic, a known language, its colours, and a neutral page while suspended. */
export default async function ClinicLayout({ children, params }: LayoutProps<"/c/[clinic]/[locale]">) {
  const { clinic: slug, locale } = await params;
  if (!isLocale(locale)) notFound();
  const clinic = await findClinicBySlug(slug);
  if (!clinic) notFound();
  if (clinic.status === "suspended") {
    const t = await getTranslations("clinic");
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <h1 className="text-2xl">{t("unavailableTitle")}</h1>
        <p className="text-muted-foreground">{t("unavailableBody")}</p>
      </main>
    );
  }
  // Only #RRGGBB values built by clinicBrandCss reach this style sheet (the database also refuses anything else).
  const brandCss = clinicBrandCss(clinic.brandPrimary, clinic.brandSecondary);
  return (
    <>
      {brandCss ? <style data-testid="clinic-brand" dangerouslySetInnerHTML={{ __html: brandCss }} /> : null}
      {children}
    </>
  );
}
