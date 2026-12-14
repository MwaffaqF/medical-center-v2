import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SectionNav } from "@/components/section-nav";
import { SectionShell } from "@/components/section-shell";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function ConsoleLayout({ children }: LayoutProps<"/a">) {
  await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  const links = [
    { href: sectionPath("admin", "/"), label: t("nav.home") },
    { href: sectionPath("admin", "/clinics"), label: t("nav.clinics") },
    { href: sectionPath("admin", "/settings"), label: t("nav.settings") },
  ];
  return (
    <SectionShell
      title={t("title")}
      actions={
        <>
          <SectionNav label={t("nav.label")} links={links} />
          <SignOutButton section="admin" />
        </>
      }
    >
      {children}
    </SectionShell>
  );
}
