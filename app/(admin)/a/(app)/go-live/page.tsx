import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { GoLiveList } from "@/components/admin/go-live-list";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { clinicReadiness, platformChecks } from "@/server/admin/go-live";
import { requirePlatformRole } from "@/server/auth/guards";
import { clinicDisplayHost, sectionPath } from "@/server/routing/urls";

/** Plan 7 Slice 2: what must be true before a real clinic takes real patients. */
export default async function GoLivePage() {
  const admin = await requirePlatformRole("admin");
  const t = await getTranslations("admin.goLive");
  const locale = (await getLocale()) as Locale;
  const [platform, clinics] = await Promise.all([platformChecks(admin.id), clinicReadiness()]);
  const item = (check: { key: string; ok: boolean }) => ({ ...check, title: t(`checks.${check.key}.title`), hint: t(`checks.${check.key}.hint`) });
  const labels = { doneLabel: t("done"), todoLabel: t("todo") };
  const decisions = ["vercelPlan", "legal", "domainBuy"].map((key) => ({ key, ok: false, title: t(`decisions.${key}.title`), hint: t(`decisions.${key}.hint`) }));
  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />
      <Card data-testid="go-live-platform">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-lg font-medium">{t("platformTitle")}</CardTitle>
          <CardDescription>{t("progress", { done: platform.filter((c) => c.ok).length, total: platform.length })}</CardDescription>
        </div>
        <GoLiveList items={platform.map(item)} {...labels} />
      </Card>

      <section aria-labelledby="clinics-title" className="flex flex-col gap-4">
        <h2 id="clinics-title" className="text-lg font-medium">
          {t("clinicsTitle")}
        </h2>
        {clinics.length === 0 ? (
          <Card data-testid="go-live-no-clinic">
            <p>{t("noClinic")}</p>
            <Link href={sectionPath("admin", "/clinics/new")} className="text-sm font-medium text-link underline-offset-4 hover:underline">
              {t("createClinic")}
            </Link>
          </Card>
        ) : (
          clinics.map((clinic) => (
            <Card key={clinic.id} data-testid={`go-live-clinic-${clinic.slug}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle className="text-lg font-medium">{localized(locale, clinic.nameAr, clinic.nameEn)}</CardTitle>
                  <CardDescription>
                    <span dir="ltr">{clinicDisplayHost(clinic.slug)}</span> · {t("progress", { done: clinic.checks.filter((c) => c.ok).length, total: clinic.checks.length })}
                  </CardDescription>
                </div>
                <Link href={sectionPath("admin", `/clinics/${clinic.id}`)} className="text-sm font-medium text-link underline-offset-4 hover:underline">
                  {t("openClinic")}
                </Link>
              </div>
              <p className="text-sm text-muted-foreground">{t("clinicHint")}</p>
              <GoLiveList items={clinic.checks.map(item)} {...labels} />
            </Card>
          ))
        )}
      </section>

      <Card data-testid="go-live-decisions">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-lg font-medium">{t("decisionsTitle")}</CardTitle>
          <CardDescription>{t("decisionsIntro")}</CardDescription>
        </div>
        <ul className="flex flex-col divide-y">
          {decisions.map((d) => (
            <li key={d.key} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="font-medium">{d.title}</p>
              <p className="text-sm text-muted-foreground">{d.hint}</p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
