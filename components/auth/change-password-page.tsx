import { getTranslations } from "next-intl/server";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SectionShell } from "@/components/section-shell";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { changeAdminPasswordAction, changeStaffPasswordAction } from "@/app/session-actions";
import { requireUser } from "@/server/auth/guards";
import { MIN_PASSWORD_LENGTH } from "@/server/auth/password";

/** Change-password screen shared by the console and the clinic dashboard. */
export async function ChangePasswordPage({ section }: { section: "admin" | "staff" }) {
  const user = await requireUser(section, { allowMustChange: true });
  const t = await getTranslations();
  return (
    <SectionShell title={t(section === "admin" ? "admin.title" : "staff.title")} actions={<SignOutButton section={section} />}>
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-bold leading-snug">{t("auth.changePasswordTitle")}</h1>
          {user.mustChangePassword ? <CardDescription>{t("auth.changePasswordForced")}</CardDescription> : null}
        </CardHeader>
        <ChangePasswordForm
          action={section === "admin" ? changeAdminPasswordAction : changeStaffPasswordAction}
          minLength={MIN_PASSWORD_LENGTH}
        />
      </Card>
    </SectionShell>
  );
}
