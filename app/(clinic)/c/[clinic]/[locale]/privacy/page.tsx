import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/site/page-heading";
import { isLocale } from "@/i18n/locales";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/privacy">;

const SECTIONS = ["collect", "use", "share", "cookies", "rights"] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  return clinicPageMetadata({ clinic, locale, path: "/privacy", title: t("privacy.title"), description: t("privacy.intro", { name: localized(locale, clinic.nameAr, clinic.nameEn) }) });
}

/** What the website collects, why, who sees it, cookies, and the visitor's choices. */
export default async function PrivacyPage({ params }: Props) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const [t, ts] = await Promise.all([getTranslations("clinic"), getTranslations("site")]);
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  return (
    <main className="flex flex-1 flex-col">
      <PageHeading label={ts("breadcrumbs")} crumbs={[{ href: clinicPath(clinic.slug, `/${locale}`), label: ts("nav.home") }]} title={t("privacy.title")} intro={t("privacy.intro", { name })} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-12 md:px-6 md:py-16" data-testid="privacy">
        {SECTIONS.map((key) => (
          <section key={key} aria-labelledby={`privacy-${key}`} className="flex flex-col gap-3">
            <h2 id={`privacy-${key}`} className="text-2xl font-light text-wash-foreground">
              {t(`privacy.${key}Title`)}
            </h2>
            <p className="text-lg leading-loose">{t(`privacy.${key}Body`)}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
