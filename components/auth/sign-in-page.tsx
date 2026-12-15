import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/components/auth/login-form";
import { adminSignInAction, staffSignInAction } from "@/app/session-actions";
import { getCurrentSession } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

/** Sign-in screen shared by the console and the clinic dashboard. Public by design. */
export async function SignInPage({ section }: { section: "admin" | "staff" }) {
  if (await getCurrentSession(section)) redirect(sectionPath(section, "/"));
  const t = await getTranslations();
  return (
    <AuthLayout
      platform={t("common.platformName")}
      title={t(section === "admin" ? "auth.panelAdminTitle" : "auth.panelStaffTitle")}
      body={t(section === "admin" ? "auth.panelAdminBody" : "auth.panelStaffBody")}
    >
      <h1 className="mb-6 text-2xl font-medium leading-snug">{t(section === "admin" ? "auth.adminSignInTitle" : "auth.staffSignInTitle")}</h1>
      <LoginForm action={section === "admin" ? adminSignInAction : staffSignInAction} />
    </AuthLayout>
  );
}
