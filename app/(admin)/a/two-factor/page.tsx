import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { renderSVG } from "uqr";
import { AuthLayout } from "@/components/auth/auth-layout";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { verifyAdminTwoFactorAction } from "@/app/session-actions";
import { getCurrentSession, requireUser } from "@/server/auth/guards";
import { groupSecret } from "@/server/auth/totp";
import { needsTwoFactor, pendingTwoFactorSetup } from "@/server/auth/two-factor";
import { sectionPath } from "@/server/routing/urls";

// The console's code step (Plan 7 Slice 1): set-up the first time, then a code at every sign-in.
export default async function Page() {
  const user = await requireUser("admin", { allowPendingTwoFactor: true });
  const current = await getCurrentSession("admin");
  if (!current || !needsTwoFactor("admin", current.session)) redirect(sectionPath("admin", "/"));
  const setup = await pendingTwoFactorSetup(user);
  const t = await getTranslations();
  return (
    <AuthLayout
      platform={t("common.platformName")}
      title={t("auth.panelAdminTitle")}
      body={t("auth.panelAdminBody")}
      actions={<SignOutButton section="admin" compact />}
    >
      <div className="mb-6 flex flex-col gap-2">
        <h1 className="text-2xl font-medium leading-snug">{t(setup ? "auth.twoFactor.setupTitle" : "auth.twoFactor.title")}</h1>
        <p className="text-sm text-muted-foreground">{t(setup ? "auth.twoFactor.setupIntro" : "auth.twoFactor.intro")}</p>
      </div>
      {setup ? (
        <ol className="mb-6 flex list-decimal flex-col gap-4 ps-5 text-sm">
          <li>{t("auth.twoFactor.stepApp")}</li>
          <li className="flex flex-col gap-3">
            <span>{t("auth.twoFactor.stepScan")}</span>
            <span
              data-testid="two-factor-qr"
              role="img"
              aria-label={t("auth.twoFactor.qrLabel")}
              className="block size-48 rounded-xl bg-white p-2 [&_svg]:size-full"
              dangerouslySetInnerHTML={{ __html: renderSVG(setup.uri, { border: 1 }) }}
            />
            <span className="text-muted-foreground">{t("auth.twoFactor.manualKey")}</span>
            <code dir="ltr" data-testid="two-factor-key" className="w-fit rounded-lg bg-muted px-3 py-2 font-mono text-sm tracking-wider select-all">
              {groupSecret(setup.secret)}
            </code>
          </li>
          <li>{t("auth.twoFactor.stepCode")}</li>
        </ol>
      ) : null}
      <TwoFactorForm action={verifyAdminTwoFactorAction} />
    </AuthLayout>
  );
}
