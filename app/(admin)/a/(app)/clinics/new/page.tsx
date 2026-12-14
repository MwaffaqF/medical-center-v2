import { getTranslations } from "next-intl/server";
import { CreateClinicForm } from "@/components/admin/create-clinic-form";
import { Card } from "@/components/ui/card";
import { requirePlatformRole } from "@/server/auth/guards";
import { clinicDisplayHost, sectionPath } from "@/server/routing/urls";
import { createClinicAction } from "../../../actions";

export default async function NewClinicPage() {
  await requirePlatformRole("admin");
  const t = await getTranslations("admin.clinics");
  return (
    <>
      <h1 className="text-2xl">{t("newTitle")}</h1>
      <p className="text-muted-foreground">{t("newIntro")}</p>
      <Card className="w-full max-w-lg">
        <CreateClinicForm action={createClinicAction} clinicsPath={sectionPath("admin", "/clinics")} addressExample={clinicDisplayHost("al-noor")} />
      </Card>
    </>
  );
}
