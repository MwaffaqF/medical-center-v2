import { PageHeader } from "@/components/app-shell/page-header";
import { NameMark } from "@/components/app-shell/shell";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AddStaffForm } from "@/components/members/add-staff-form";
import { ClinicStatusForm } from "@/components/admin/clinic-status-form";
import { MemberActions } from "@/components/members/member-actions";
import { Card, CardTitle } from "@/components/ui/card";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { getAdminClinic } from "@/server/admin/clinics";
import { requirePlatformRole } from "@/server/auth/guards";
import { clinicDisplayHost, clinicUrl, sectionPath } from "@/server/routing/urls";
import {
  addStaffAction,
  reactivateClinicAction,
  resetStaffPasswordAction,
  setMemberActiveAction,
  setMemberRoleAction,
  suspendClinicAction,
} from "../../../actions";

export default async function ClinicPage({ params }: PageProps<"/a/clinics/[id]">) {
  await requirePlatformRole("admin");
  const { id } = await params;
  const data = await getAdminClinic(id.slice(0, 64));
  if (!data) notFound();
  const { clinic, members, activity } = data;
  const t = await getTranslations("admin.clinic");
  const ts = await getTranslations("members");
  const roles = await getTranslations("staff.role");
  const tl = await getTranslations("admin.clinics");
  const ta = await getTranslations("admin.activity");
  const locale = (await getLocale()) as Locale;
  const dateTime = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: clinic.timeZone });
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  return (
    <>
      <Link href={sectionPath("admin", "/clinics")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <div className="flex items-center gap-4">
        <NameMark name={name} logoUrl={clinic.logoUrl} />
        <div className="min-w-0 flex-1">
          <PageHeader
            title={<span data-testid="clinic-name">{name}</span>}
            description={
              <a href={clinicUrl(clinic.slug)} dir="ltr" className="text-link underline-offset-4 hover:underline">
                {clinicDisplayHost(clinic.slug)}
              </a>
            }
          />
        </div>
      </div>

      <Card className="w-full max-w-3xl">
        <CardTitle>{t("statusTitle")}</CardTitle>
        <p data-testid="clinic-status">
          {tl(`status.${clinic.status}`)}
          {clinic.suspendedReason ? ` · ${clinic.suspendedReason}` : null}
        </p>
        <p className="text-sm text-muted-foreground">{clinic.status === "active" ? t("suspendHint") : t("reactivateHint")}</p>
        <ClinicStatusForm key={clinic.status} clinicId={clinic.id} status={clinic.status} suspend={suspendClinicAction} reactivate={reactivateClinicAction} />
      </Card>

      <Card className="w-full max-w-3xl">
        <CardTitle>{ts("title")}</CardTitle>
        <ul className="flex flex-col divide-y" data-testid="staff-list">
          {members.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 py-3" data-testid={`member-${m.user.email}`}>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{m.user.name}</span>
                <span dir="ltr" className="text-sm text-muted-foreground">
                  {m.user.email}
                </span>
                <span className="text-sm">{roles(m.role)}</span>
                {!m.isActive ? <span className="text-sm text-destructive">{ts("inactive")}</span> : null}
                {m.user.mustChangePassword ? <span className="text-sm text-muted-foreground">{ts("mustChange")}</span> : null}
              </div>
              <MemberActions
                clinicId={clinic.id}
                member={{ id: m.id, role: m.role, isActive: m.isActive, name: m.user.name, email: m.user.email }}
                actions={{ setRole: setMemberRoleAction, setActive: setMemberActiveAction, resetPassword: resetStaffPasswordAction }}
              />
            </li>
          ))}
        </ul>
      </Card>

      <Card className="w-full max-w-lg">
        <CardTitle>{ts("addTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{ts("addIntro")}</p>
        <AddStaffForm clinicId={clinic.id} action={addStaffAction} />
      </Card>

      <Card className="w-full max-w-3xl">
        <CardTitle>{ta("title")}</CardTitle>
        {activity.length === 0 ? (
          <p className="text-muted-foreground">{ta("empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm" data-testid="activity">
            {activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-x-3">
                <span className="text-muted-foreground">{dateTime.format(entry.createdAt)}</span>
                <span>{ta.has(`actions.${entry.action.replace(".", "_")}`) ? ta(`actions.${entry.action.replace(".", "_")}`) : entry.action}</span>
                {entry.actor ? <span className="text-muted-foreground">{entry.actor.name}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
