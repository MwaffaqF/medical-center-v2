import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SectionNav } from "@/components/section-nav";
import { SectionShell } from "@/components/section-shell";
import { ClinicSwitcher } from "@/components/staff/clinic-switcher";
import { clinicBrandCss } from "@/lib/brand-colors";
import { requireClinicAccess } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function DashboardLayout({ children }: LayoutProps<"/d">) {
  const { clinic, member, memberships } = await requireClinicAccess();
  const t = await getTranslations("staff");
  const links = [
    { href: sectionPath("staff", "/"), label: t("nav.home") },
    {
      href: sectionPath("staff", "/availability"),
      label: t("nav.availability"),
    },
  ];
  if (member.role === "manager") {
    links.push(
      { href: sectionPath("staff", "/doctors"), label: t("nav.doctors") },
      {
        href: sectionPath("staff", "/specialties"),
        label: t("nav.specialties"),
      },
      { href: sectionPath("staff", "/messages"), label: t("nav.messages") },
      { href: sectionPath("staff", "/staff"), label: t("nav.staff") },
      { href: sectionPath("staff", "/branding"), label: t("nav.branding") },
      { href: sectionPath("staff", "/settings"), label: t("nav.settings") },
    );
  }
  const clinics = memberships.map((m) => ({
    id: m.clinic.id,
    nameAr: m.clinic.nameAr,
    nameEn: m.clinic.nameEn,
  }));
  // The dashboard takes the clinic's colours too (only #RRGGBB values built by clinicBrandCss).
  const brandCss = clinicBrandCss(clinic.brandPrimary, clinic.brandSecondary);
  return (
    <>
      {brandCss ? (
        <style
          data-testid="clinic-brand"
          dangerouslySetInnerHTML={{ __html: brandCss }}
        />
      ) : null}
      <SectionShell
        title={t("title")}
        actions={
          <>
            <SectionNav label={t("nav.label")} links={links} />
            <ClinicSwitcher clinics={clinics} currentId={clinic.id} />
            <SignOutButton section="staff" />
          </>
        }
      >
        {children}
      </SectionShell>
    </>
  );
}
