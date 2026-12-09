import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ThemeToggle } from "@/components/theme-toggle";
import { isLocale } from "@/i18n/locales";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";

/** Clinic website home (a shell until Plan 4 builds the real website). */
export default async function ClinicHome({ params }: PageProps<"/c/[clinic]/[locale]">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const t = await getTranslations();
  const other = locale === "ar" ? "en" : "ar";
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <p className="text-lg font-medium">{name}</p>
          <div className="flex items-center gap-2">
            {/* A full page load: the page language and direction live on <html>, above this page. */}
            <a
              href={clinicPath(clinic.slug, `/${other}`)}
              hrefLang={other}
              lang={other}
              data-testid="locale-switch"
              className="inline-flex h-9 items-center rounded-md border border-input bg-card px-3 text-sm hover:bg-muted"
            >
              {t("common.switchLanguageTo")}
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-10">
        <h1 className="text-3xl">{t("clinic.welcome", { name })}</h1>
        <p className="text-muted-foreground">{t("clinic.comingSoon")}</p>
      </main>
    </div>
  );
}
