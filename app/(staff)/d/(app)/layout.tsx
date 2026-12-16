import { getLocale, getTranslations } from "next-intl/server";
import { AppShell, NameMark } from "@/components/app-shell/shell";
import { NotificationBell } from "@/components/notifications/bell";
import { ClinicSwitcher } from "@/components/staff/clinic-switcher";
import type { StaffNavGroup } from "@/components/app-shell/nav";
import type { Locale } from "@/i18n/locales";
import { clinicBrandCss } from "@/lib/brand-colors";
import { localized } from "@/lib/localized";
import { requireClinicAccess } from "@/server/auth/guards";
import { unreadSummary } from "@/server/notifications/feed";
import { sectionPath } from "@/server/routing/urls";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function DashboardLayout({ children }: LayoutProps<"/d">) {
  const { clinic, member, memberships } = await requireClinicAccess();
  const t = await getTranslations("staff");
  const tr = await getTranslations("reception");
  const locale = (await getLocale()) as Locale;
  const path = (p: string) => sectionPath("staff", p);
  const home = path("/");

  const groups: StaffNavGroup[] = [
    { items: [{ href: home, label: t("nav.home"), icon: "today" }] },
    {
      label: t("nav.groupSchedule"),
      items: [
        ...(member.role !== "doctor"
          ? [
              { href: path("/calendar"), label: tr("nav.calendar"), icon: "calendar" as const },
              { href: path("/patients"), label: tr("nav.patients"), icon: "patients" as const },
              { href: path("/requests"), label: tr("nav.requests"), icon: "requests" as const },
            ]
          : []),
        { href: path("/availability"), label: t("nav.availability"), icon: "availability" },
        ...(member.role !== "doctor" ? [{ href: path("/cash"), label: (await getTranslations("cash"))("nav.cash"), icon: "cash" as const }] : []),
        ...(member.role === "manager" ? [{ href: path("/reports"), label: (await getTranslations("cash"))("nav.reports"), icon: "reports" as const }] : []),
      ],
    },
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
  // Managers and reception get the bell (doctors do not handle website bookings).
  // Keyed by the count, so a server refresh (e.g. "Mark all as read") restarts it with fresh numbers.
  const unread = member.role !== "doctor" ? await unreadSummary(clinic.id, member.id) : null;
  const bell = unread ? <NotificationBell key={`${unread.count}-${unread.latest}`} href={path("/notifications")} initial={unread} /> : undefined;
  const brandCss = clinicBrandCss(clinic.brandPrimary, clinic.brandSecondary);

  return (
    <>
      {brandCss ? <style data-testid="clinic-brand" dangerouslySetInnerHTML={{ __html: brandCss }} /> : null}
      <AppShell
        name={clinicName}
        subtitle={t("title")}
        mark={<NameMark name={clinicName} logoUrl={clinic.logoUrl} />}
        groups={groups}
        home={home}
        labels={{ nav: t("nav.label"), open: t("nav.open"), close: t("nav.close") }}
        section="staff"
        actions={bell}
        below={clinics.length > 1 ? <ClinicSwitcher clinics={clinics} currentId={clinic.id} /> : undefined}
      >
        {children}
      </AppShell>
    </>
  );
}
