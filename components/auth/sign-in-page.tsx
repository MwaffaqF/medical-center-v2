import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LoginForm } from "@/components/auth/login-form";
import { SectionShell } from "@/components/section-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { adminSignInAction, staffSignInAction } from "@/app/session-actions";
import { getCurrentSession } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

/** Sign-in screen shared by the console and the clinic dashboard. Public by design. */
export async function SignInPage({ section }: { section: "admin" | "staff" }) {
  if (await getCurrentSession(section)) redirect(sectionPath(section, "/"));
  const t = await getTranslations();
  return (
    <SectionShell title={t(section === "admin" ? "admin.title" : "staff.title")}>
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-bold leading-snug">{t(section === "admin" ? "auth.adminSignInTitle" : "auth.staffSignInTitle")}</h1>
        </CardHeader>
        <LoginForm action={section === "admin" ? adminSignInAction : staffSignInAction} />
      </Card>
    </SectionShell>
  );
}
