import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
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
          <nav aria-label={t("nav.label")}>
            <ul className="flex gap-1">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="flex min-h-11 items-center rounded-md px-3 text-sm hover:bg-muted">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <SignOutButton section="admin" />
        </>
      }
    >
      {children}
    </SectionShell>
  );
}
