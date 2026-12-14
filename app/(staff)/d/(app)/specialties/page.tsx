import { Plus } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SpecialtyIcon } from "@/components/specialty-icon";
import { RowActions } from "@/components/staff/row-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { specialtyIcon } from "@/lib/specialty-icons";
import { requireClinicAccess } from "@/server/auth/guards";
import { listSpecialties } from "@/server/clinics/specialties";
import { sectionPath } from "@/server/routing/urls";
import { deleteSpecialtyAction, moveSpecialtyAction, setSpecialtyActiveAction } from "../../actions";

export default async function SpecialtiesPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const list = await listSpecialties(clinic.id);
  const t = await getTranslations("staff.specialties");
  const c = await getTranslations("staff.content");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{t("title")}</h1>
        <Button asChild>
          <Link href={sectionPath("staff", "/specialties/new")}>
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
          <ol className="flex flex-col divide-y" data-testid="specialty-list">
            {list.map((s, i) => (
              <li key={s.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`specialty-${s.slug}`}>
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-link">
                    <SpecialtyIcon icon={specialtyIcon(s)} className="size-5" />
                  </span>
                  <div className="flex flex-col">
                    <Link href={sectionPath("staff", `/specialties/${s.id}`)} className="font-medium text-link underline-offset-4 hover:underline">
                      {s.nameAr}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {s.nameEn ? <span dir="ltr">{s.nameEn} · </span> : null}
                      {c("doctorCount", { count: s.doctorCount })}
                      {!s.isActive ? <span className="text-destructive"> · {c("hidden")}</span> : null}
                    </span>
                  </div>
                </div>
                <RowActions
                  id={s.id}
                  label={s.nameAr}
                  first={i === 0}
                  last={i === list.length - 1}
                  active={s.isActive}
                  confirmDelete={t("confirmDelete")}
                  actions={{ move: moveSpecialtyAction, setActive: setSpecialtyActiveAction, remove: s.doctorCount === 0 ? deleteSpecialtyAction : undefined }}
                />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
