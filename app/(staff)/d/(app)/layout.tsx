import { getLocale, getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { ClinicSwitcher } from "@/components/staff/clinic-switcher";
import { StaffMenuButton, StaffSidebarNav, type StaffNavGroup } from "@/components/staff/staff-nav";
import type { Locale } from "@/i18n/locales";
import { clinicBrandCss } from "@/lib/brand-colors";
import { localized } from "@/lib/localized";
import { requireClinicAccess } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function DashboardLayout({ children }: LayoutProps<"/d">) {
  const { clinic, member, memberships } = await requireClinicAccess();
  const t = await getTranslations("staff");
  const locale = (await getLocale()) as Locale;
  const path = (p: string) => sectionPath("staff", p);
  const home = path("/");

  const groups: StaffNavGroup[] = [
    { items: [{ href: home, label: t("nav.home"), icon: "today" }] },
    { label: t("nav.groupSchedule"), items: [{ href: path("/availability"), label: t("nav.availability"), icon: "availability" }] },
  ];
  // Only managers see (and may open) the clinic's content and setup pages.
  if (member.role === "manager") {
    groups.push(
      {
        label: t("nav.groupClinic"),
        items: [
          { href: path("/doctors"), label: t("nav.doctors"), icon: "doctors" },
          { href: path("/specialties"), label: t("nav.specialties"), icon: "specialties" },
          { href: path("/messages"), label: t("nav.messages"), icon: "messages" },
        ],
      },
      {
        label: t("nav.groupSetup"),
        items: [
          { href: path("/staff"), label: t("nav.staff"), icon: "staff" },
          { href: path("/branding"), label: t("nav.branding"), icon: "branding" },
          { href: path("/settings"), label: t("nav.settings"), icon: "settings" },
        ],
      },
    );
  }
  const clinics = memberships.map((m) => ({ id: m.clinic.id, nameAr: m.clinic.nameAr, nameEn: m.clinic.nameEn }));
  const clinicName = localized(locale, clinic.nameAr, clinic.nameEn);
  // The dashboard takes the clinic's colours too (only #RRGGBB values built by clinicBrandCss).
  const brandCss = clinicBrandCss(clinic.brandPrimary, clinic.brandSecondary);

  const clinicMark = (
    <span className="flex min-w-0 items-center gap-3">
      {clinic.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- the clinic's own uploaded logo
        <img src={clinic.logoUrl} alt="" className="size-9 shrink-0 rounded-xl object-contain" />
      ) : (
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-base font-medium text-primary-foreground">
          {clinicName.trim().charAt(0)}
        </span>
      )}
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate font-medium">{clinicName}</span>
        <span className="truncate text-xs text-muted-foreground">{t("title")}</span>
      </span>
    </span>
  );

  return (
    <>
      {brandCss ? <style data-testid="clinic-brand" dangerouslySetInnerHTML={{ __html: brandCss }} /> : null}
      <div className="flex min-h-full flex-1">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 overflow-y-auto border-e bg-card px-3 py-5 lg:flex">
          <div className="px-2">{clinicMark}</div>
          <StaffSidebarNav groups={groups} home={home} label={t("nav.label")} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-md">
            <div className="flex h-16 items-center gap-2 px-4 lg:px-8">
              <StaffMenuButton
                groups={groups}
                home={home}
                clinicName={clinicName}
                labels={{ nav: t("nav.label"), open: t("nav.open"), close: t("nav.close") }}
              />
              <div className="min-w-0 flex-1 lg:hidden">{clinicMark}</div>
              <div className="hidden flex-1 lg:block" />
              <div className="flex items-center gap-2">
                <LocaleSwitch compact />
                <ThemeToggle />
                <SignOutButton section="staff" compact />
              </div>
            </div>
            {clinics.length > 1 ? (
              <div className="border-t px-4 py-2 lg:px-8">
                <ClinicSwitcher clinics={clinics} currentId={clinic.id} />
              </div>
            ) : null}
          </header>
          <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 lg:px-8">{children}</main>
        </div>
      </div>
    </>
  );
}
