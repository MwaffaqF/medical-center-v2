import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ContentForm } from "@/components/staff/content-form";
import { Card } from "@/components/ui/card";
import { requireClinicAccess } from "@/server/auth/guards";
import { doctorFields } from "@/server/clinics/doctor-fields";
import { listSpecialties } from "@/server/clinics/specialties";
import { sectionPath } from "@/server/routing/urls";
import { createDoctorAction } from "../../../actions";

export default async function NewDoctorPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const specialties = await listSpecialties(clinic.id);
  const t = await getTranslations("staff.doctors");
  return (
    <>
      <Link href={sectionPath("staff", "/doctors")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <h1 className="text-2xl">{t("newTitle")}</h1>
      <p className="text-muted-foreground">{t("photoAfterCreate")}</p>
      <Card className="w-full max-w-2xl">
        <ContentForm fields={await doctorFields(specialties)} action={createDoctorAction} submitLabel={t("create")} testId="doctor-form" />
      </Card>
    </>
  );
}
