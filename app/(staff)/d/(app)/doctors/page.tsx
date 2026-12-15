import { Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { RowActions } from "@/components/staff/row-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireClinicAccess } from "@/server/auth/guards";
import { listDoctors } from "@/server/clinics/doctors";
import { sectionPath } from "@/server/routing/urls";
import { deleteDoctorAction, moveDoctorAction, setDoctorActiveAction } from "../../actions";

export default async function DoctorsPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const list = await listDoctors(clinic.id);
  const t = await getTranslations("staff.doctors");
  const c = await getTranslations("staff.content");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{t("title")}</h1>
        <Button asChild>
          <Link href={sectionPath("staff", "/doctors/new")}>
            <Plus aria-hidden />
            {t("add")}
          </Link>
        </Button>
      </div>
      <p className="text-muted-foreground">{t("intro")}</p>
      <Card className="w-full max-w-3xl">
        {list.length === 0 ? (
          <p className="text-muted-foreground">{t("empty")}</p>
        ) : (
          <ol className="flex flex-col divide-y" data-testid="doctor-list">
            {list.map((d, i) => (
              <li key={d.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`doctor-${d.slug}`}>
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground">
                    {d.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                      <img src={d.photoUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <UserRound aria-hidden className="size-6" />
                    )}
                  </span>
                  <div className="flex flex-col">
                    <Link href={sectionPath("staff", `/doctors/${d.id}`)} className="font-medium text-link underline-offset-4 hover:underline">
                      {d.nameAr}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {d.specialties.length > 0 ? d.specialties.map((s) => s.nameAr).join("، ") : t("noSpecialty")}
                      {!d.isActive ? <span className="text-destructive"> · {c("hidden")}</span> : null}
                    </span>
                  </div>
                </div>
                <RowActions
                  id={d.id}
                  label={d.nameAr}
                  first={i === 0}
                  last={i === list.length - 1}
                  active={d.isActive}
                  confirmDelete={t("confirmDelete")}
                  actions={{ move: moveDoctorAction, setActive: setDoctorActiveAction, remove: deleteDoctorAction }}
                />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
