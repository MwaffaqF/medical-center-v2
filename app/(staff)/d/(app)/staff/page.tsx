import { getTranslations } from "next-intl/server";
import { AddStaffForm } from "@/components/members/add-staff-form";
import { MemberActions } from "@/components/members/member-actions";
import { Card, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { listClinicStaff } from "@/server/clinics/staff";
import { addStaffAsManagerAction, resetStaffPasswordAsManagerAction, setStaffActiveAction, setStaffRoleAction } from "../../actions";

export default async function StaffPage() {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  const members = await listClinicStaff(user.id, clinic.id);
  const t = await getTranslations("members");
  const roles = await getTranslations("staff.role");
  return (
    <>
      <PageHeader title={t("title")} description={t("managerIntro")} />
      <Card className="w-full max-w-3xl">
        <ul className="flex flex-col divide-y" data-testid="staff-list">
          {members.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 py-3" data-testid={`member-${m.email}`}>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{m.name}</span>
                <span dir="ltr" className="text-sm text-muted-foreground">
                  {m.email}
                </span>
                <span className="text-sm">{roles(m.role)}</span>
                {m.self ? <span className="text-sm text-muted-foreground">{t("you")}</span> : null}
                {!m.isActive ? <span className="text-sm text-destructive">{t("inactive")}</span> : null}
                {m.mustChangePassword ? <span className="text-sm text-muted-foreground">{t("mustChange")}</span> : null}
              </div>
              <MemberActions
                clinicId={clinic.id}
                member={{ id: m.id, role: m.role, isActive: m.isActive, name: m.name, email: m.email }}
                allowed={m.allowed}
                actions={{ setRole: setStaffRoleAction, setActive: setStaffActiveAction, resetPassword: resetStaffPasswordAsManagerAction }}
              />
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t("resetRule")}</p>
      </Card>
      <Card className="w-full max-w-lg">
        <CardTitle>{t("addTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("addIntro")}</p>
        <AddStaffForm clinicId={clinic.id} action={addStaffAsManagerAction} />
      </Card>
    </>
  );
}
