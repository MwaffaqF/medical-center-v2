import { getTranslations } from "next-intl/server";
import { AuthLayout } from "@/components/auth/auth-layout";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { changeAdminPasswordAction, changeStaffPasswordAction } from "@/app/session-actions";
import { requireUser } from "@/server/auth/guards";
import { MIN_PASSWORD_LENGTH } from "@/server/auth/password";

/** Change-password screen shared by the console and the clinic dashboard. */
export async function ChangePasswordPage({ section }: { section: "admin" | "staff" }) {
  const user = await requireUser(section, { allowMustChange: true });
  const t = await getTranslations();
  return (
    <AuthLayout
      platform={t("common.platformName")}
      title={t(section === "admin" ? "auth.panelAdminTitle" : "auth.panelStaffTitle")}
      body={t(section === "admin" ? "auth.panelAdminBody" : "auth.panelStaffBody")}
      actions={<SignOutButton section={section} compact />}
    >
      <div className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-medium leading-snug">{t("auth.changePasswordTitle")}</h1>
        {user.mustChangePassword ? <p className="text-sm text-muted-foreground">{t("auth.changePasswordForced")}</p> : null}
      </div>
      <ChangePasswordForm action={section === "admin" ? changeAdminPasswordAction : changeStaffPasswordAction} minLength={MIN_PASSWORD_LENGTH} />
    </AuthLayout>
  );
}
