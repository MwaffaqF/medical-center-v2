import { Search } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { requireClinicAccess } from "@/server/auth/guards";
import { searchPatients } from "@/server/reception/patients";
import { sectionPath } from "@/server/routing/urls";

export default async function PatientsPage({ searchParams }: PageProps<"/d/patients">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const t = await getTranslations("reception.patients");
  const locale = (await getLocale()) as Locale;
  const patients = await searchPatients(clinic.id, q);
  const dayFmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: clinic.timeZone });

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />
      <form action={sectionPath("staff", "/patients")} method="get" role="search" className="flex gap-2">
        <label htmlFor="patient-search" className="sr-only">
          {t("search")}
        </label>
        <Input id="patient-search" name="q" type="search" defaultValue={q} placeholder={t("search")} className="max-w-md" />
        <Button type="submit" variant="outline">
          <Search aria-hidden />
          {t("searchButton")}
        </Button>
      </form>
      <section className="overflow-hidden rounded-2xl border bg-card" data-testid="patients">
        {!q && patients.length > 0 ? <h2 className="border-b px-5 py-3 text-sm text-muted-foreground">{t("newest")}</h2> : null}
        {patients.length === 0 ? (
          <p className="px-5 py-6 text-muted-foreground">{q ? t("noResults") : t("empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {patients.map((p) => (
              <li key={p.id}>
                <Link href={sectionPath("staff", `/patients/${p.id}`)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-wash">
                  <span className="font-medium">{p.fullName}</span>
                  <span className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
                    <span dir="ltr" className="tabular-nums">
                      {p.phone}
                    </span>
                    <span>{t("appointments", { count: p.appointments })}</span>
                    {p.lastVisit ? <span>{t("lastVisit", { date: dayFmt.format(p.lastVisit) })}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
