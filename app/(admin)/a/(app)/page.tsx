import { Building2, CirclePause, CircleCheck } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ClinicCard } from "@/components/admin/clinic-card";
import { PageHeader } from "@/components/app-shell/page-header";
import { StatCard } from "@/components/app-shell/stat-card";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { clinicCounts, listClinics } from "@/server/admin/clinics";
import { requirePlatformRole } from "@/server/auth/guards";
import { clinicDisplayHost, sectionPath } from "@/server/routing/urls";

export default async function ConsoleHome() {
  const user = await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  const locale = (await getLocale()) as Locale;
  const [counts, clinics] = await Promise.all([clinicCounts(), listClinics()]);
  const newest = clinics.slice(0, 3);
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { dateStyle: "medium" });
  return (
    <>
      <PageHeader title={t("title")} description={<span data-testid="signed-in-as">{t("signedInAs", { name: user.name })}</span>} />
      <div className="grid grid-cols-3 gap-3 sm:gap-4" data-testid="clinic-counts">
        <StatCard icon={Building2} tone="band" value={counts.active + counts.suspended} label={t("home.statAll")} locale={locale} />
        <StatCard icon={CircleCheck} tone="soft" value={counts.active} label={t("clinics.status.active")} locale={locale} index={1} />
        <StatCard icon={CirclePause} tone="outline" value={counts.suspended} label={t("clinics.status.suspended")} locale={locale} index={2} />
      </div>
      {newest.length > 0 ? (
        <section aria-labelledby="newest-title" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="newest-title" className="text-lg font-medium">
              {t("home.newest")}
            </h2>
            <Link href={sectionPath("admin", "/clinics")} className="text-sm font-medium text-link underline-offset-4 hover:underline">
              {t("home.manageClinics")}
            </Link>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {newest.map((clinic, i) => (
              <ClinicCard
                key={clinic.id}
                index={i}
                clinic={{
                  href: sectionPath("admin", `/clinics/${clinic.id}`),
                  name: localized(locale, clinic.nameAr, clinic.nameEn),
                  host: clinicDisplayHost(clinic.slug),
                  status: clinic.status,
                  statusLabel: t(`clinics.status.${clinic.status}`),
                  staffLabel: t("clinics.staffCount", { count: clinic.staffCount }),
                  createdLabel: date.format(clinic.createdAt),
                  brandPrimary: clinic.brandPrimary,
                  logoUrl: clinic.logoUrl,
                }}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
