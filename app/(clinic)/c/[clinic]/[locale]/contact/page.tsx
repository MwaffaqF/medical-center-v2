import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ContactSection, hasContact } from "@/components/site/contact-section";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeading } from "@/components/site/page-heading";
import { isLocale } from "@/i18n/locales";
import { findClinicBySlug } from "@/server/clinics/public";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { breadcrumbJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/contact">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  const address = locale === "en" ? clinic.addressEn || clinic.addressAr : clinic.addressAr || clinic.addressEn;
  return clinicPageMetadata({ clinic, locale, path: "/contact", title: t("contactTitle"), description: [t("contactPageIntro"), address].filter(Boolean).join(" ") });
}

/** How to reach the clinic: call, WhatsApp, opening hours, address and map. */
export default async function ContactPage({ params }: Props) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const [t, ts] = await Promise.all([getTranslations("clinic"), getTranslations("site")]);
  const title = t("contactTitle");
  return (
    <main className="flex flex-1 flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ts("nav.home"), url: clinicUrl(clinic.slug, `/${locale}`) },
          { name: title, url: clinicUrl(clinic.slug, `/${locale}/contact`) },
        ])}
      />
      <PageHeading label={ts("breadcrumbs")} crumbs={[{ href: clinicPath(clinic.slug, `/${locale}`), label: ts("nav.home") }]} title={title} intro={t("contactPageIntro")} />
      {hasContact(clinic) ? (
        <ContactSection clinic={clinic} locale={locale} heading={false} />
      ) : (
        <p className="mx-auto w-full max-w-6xl px-4 py-12 text-muted-foreground md:px-6">{t("contactNone")}</p>
      )}
    </main>
  );
}
