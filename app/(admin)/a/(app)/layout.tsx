import { getTranslations } from "next-intl/server";
import type { StaffNavGroup } from "@/components/app-shell/nav";
import { AppShell, NameMark } from "@/components/app-shell/shell";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function ConsoleLayout({ children }: LayoutProps<"/a">) {
  const user = await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  const c = await getTranslations("common");
  const path = (p: string) => sectionPath("admin", p);
  const home = path("/");
  const groups: StaffNavGroup[] = [
    {
      items: [
        { href: home, label: t("nav.home"), icon: "today" },
        { href: path("/clinics"), label: t("nav.clinics"), icon: "clinics" },
        { href: path("/go-live"), label: t("nav.goLive"), icon: "goLive" },
      ],
    },
    { label: t("nav.groupSetup"), items: [{ href: path("/settings"), label: t("nav.settings"), icon: "settings" }] },
  ];
  return (
    <AppShell
      name={c("platformName")}
      subtitle={user.name}
      mark={<NameMark name={c("platformName")} />}
      groups={groups}
      home={home}
      labels={{ nav: t("nav.label"), open: t("nav.open"), close: t("nav.close") }}
      section="admin"
    >
      {children}
    </AppShell>
  );
}
