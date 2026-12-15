import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Plus, Search } from "lucide-react";
import { ClinicCard } from "@/components/admin/clinic-card";
import { PageHeader } from "@/components/app-shell/page-header";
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
      <PageHeader
        title={t("title")}
        actions={
          <Button asChild>
            <Link href={sectionPath("admin", "/clinics/new")} data-testid="new-clinic">
              <Plus aria-hidden />
              {t("new")}
            </Link>
          </Button>
        }
      />
      <form role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">
          {t("search")}
        </label>
        <div className="relative max-w-sm flex-1">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="q" name="q" type="search" defaultValue={q} placeholder={t("search")} className="rounded-full ps-9" />
        </div>
        <Button type="submit" variant="outline" className="rounded-full">
          {t("searchSubmit")}
        </Button>
      </form>
      {clinics.length === 0 ? (
        <p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">{q ? t("noResults") : t("empty")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="clinic-list">
          {clinics.map((clinic, i) => (
            <ClinicCard
              key={clinic.id}
              index={i}
              clinic={{
                href: sectionPath("admin", `/clinics/${clinic.id}`),
                name: localized(locale, clinic.nameAr, clinic.nameEn),
                host: clinicDisplayHost(clinic.slug),
                status: clinic.status,
                statusLabel: t(`status.${clinic.status}`),
                staffLabel: t("staffCount", { count: clinic.staffCount }),
                createdLabel: date.format(clinic.createdAt),
                brandPrimary: clinic.brandPrimary,
                logoUrl: clinic.logoUrl,
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}
