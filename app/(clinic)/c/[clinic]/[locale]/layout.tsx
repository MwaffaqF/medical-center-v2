import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/locales";
import { RevealObserver } from "@/components/reveal-observer";
import { BookingBar } from "@/components/site/booking-bar";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { clinicBrandCss } from "@/lib/brand-colors";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";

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
  const t = await getTranslations("site");
  const home = clinicPath(clinic.slug, `/${locale}`);
  const other = locale === "ar" ? "en" : "ar";
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  const tagline = locale === "en" ? clinic.taglineEn || clinic.taglineAr : clinic.taglineAr || clinic.taglineEn;
  // Until Part B adds their own pages, the links point at the home page's sections.
  const links = [
    { href: `${home}#specialties`, label: t("nav.specialties") },
    { href: `${home}#doctors`, label: t("nav.doctors") },
    { href: `${home}#contact`, label: t("nav.contact") },
  ];
  // Online booking arrives in Part B; until then "Book" leads to the call and WhatsApp buttons.
  const bookHref = `${home}#contact`;
  return (
    <>
      {brandCss ? <style data-testid="clinic-brand" dangerouslySetInnerHTML={{ __html: brandCss }} /> : null}
      <div className="flex min-h-full flex-1 flex-col">
        <RevealObserver />
        <SiteHeader
          homeHref={home}
          name={name}
          showName={clinic.showNameWithLogo || !clinic.logoUrl}
          logoUrl={clinic.logoUrl}
          logoDarkUrl={clinic.logoDarkUrl}
          links={links}
          bookHref={bookHref}
          localeHref={clinicPath(clinic.slug, `/${other}`)}
          otherLocale={other}
        />
        {children}
        <SiteFooter name={name} tagline={tagline} links={links} phone={clinic.phone} whatsappPhone={clinic.whatsappPhone} mapUrl={clinic.mapUrl} />
        <BookingBar bookHref={bookHref} phone={clinic.phone} />
      </div>
    </>
  );
}
