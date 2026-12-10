import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SectionShell } from "@/components/section-shell";
import { requirePlatformRole } from "@/server/auth/guards";

// Layouts do not protect a page's data on their own: every page under (app) also calls its guard.
export default async function ConsoleLayout({ children }: LayoutProps<"/a">) {
  await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  return (
    <SectionShell title={t("title")} actions={<SignOutButton section="admin" />}>
      {children}
    </SectionShell>
  );
}
