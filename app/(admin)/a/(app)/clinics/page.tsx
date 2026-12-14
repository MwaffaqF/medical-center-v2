import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { listClinics } from "@/server/admin/clinics";
import { requirePlatformRole } from "@/server/auth/guards";
import { clinicDisplayHost, sectionPath } from "@/server/routing/urls";

export default async function ClinicsPage({ searchParams }: PageProps<"/a/clinics">) {
  await requirePlatformRole("admin");
  const t = await getTranslations("admin.clinics");
  const locale = (await getLocale()) as Locale;
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.slice(0, 100) : "";
  const clinics = await listClinics({ q });
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { dateStyle: "medium" });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{t("title")}</h1>
        <Button asChild>
          <Link href={sectionPath("admin", "/clinics/new")} data-testid="new-clinic">
            <Plus aria-hidden />
            {t("new")}
          </Link>
        </Button>
      </div>
      <form role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">
          {t("search")}
        </label>
        <Input id="q" name="q" type="search" defaultValue={q} placeholder={t("search")} className="max-w-sm" />
        <Button type="submit" variant="outline">
          {t("searchSubmit")}
        </Button>
      </form>
      {clinics.length === 0 ? (
        <p className="text-muted-foreground">{q ? t("noResults") : t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card" data-testid="clinic-list">
          {clinics.map((clinic) => (
            <li key={clinic.id}>
              <Link href={sectionPath("admin", `/clinics/${clinic.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-muted">
                <span className="font-medium">{localized(locale, clinic.nameAr, clinic.nameEn)}</span>
                <span dir="ltr" className="text-sm text-muted-foreground">
                  {clinicDisplayHost(clinic.slug)}
                </span>
                <span className={clinic.status === "active" ? "text-sm text-link" : "text-sm text-destructive"}>{t(`status.${clinic.status}`)}</span>
                <span className="ms-auto text-sm text-muted-foreground">
                  {t("staffCount", { count: clinic.staffCount })} · {date.format(clinic.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
