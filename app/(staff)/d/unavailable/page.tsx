import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SectionShell } from "@/components/section-shell";
import { ClinicSwitcher } from "@/components/staff/clinic-switcher";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { CURRENT_CLINIC_COOKIE, requireUser, resolveClinicAccess } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

/** Where staff land when they have no clinic, or their current clinic is suspended. Shows no clinic data. */
export default async function UnavailablePage() {
  const user = await requireUser("staff");
  const access = await resolveClinicAccess(user.id, (await cookies()).get(CURRENT_CLINIC_COOKIE)?.value);
  if (access.kind === "ok" || access.kind === "forbidden_role") redirect(sectionPath("staff", "/"));
  const t = await getTranslations("staff");
  const locale = (await getLocale()) as Locale;
  const others = access.kind === "suspended" ? access.memberships.map((m) => ({ id: m.clinic.id, nameAr: m.clinic.nameAr, nameEn: m.clinic.nameEn })) : [];
  return (
    <SectionShell title={t("title")} actions={<SignOutButton section="staff" />}>
      {access.kind === "suspended" ? (
        <>
          <h1 className="text-2xl">{t("suspendedTitle", { clinic: localized(locale, access.clinic.nameAr, access.clinic.nameEn) })}</h1>
          <p className="text-muted-foreground">{t("suspendedBody")}</p>
          {others.length > 1 ? (
            <div className="flex flex-col gap-2">
              <p>{t("otherClinics")}</p>
              <ClinicSwitcher clinics={others} currentId={access.clinic.id} />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <h1 className="text-2xl">{t("noClinicTitle")}</h1>
          <p className="text-muted-foreground">{t("noClinicBody")}</p>
        </>
      )}
    </SectionShell>
  );
}
