import { PageHeader } from "@/components/app-shell/page-header";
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
      <PageHeader title={t("newTitle")} description={t("newIntro")} />
      <Card className="w-full max-w-lg">
        <CreateClinicForm action={createClinicAction} clinicsPath={sectionPath("admin", "/clinics")} addressExample={clinicDisplayHost("al-noor")} />
      </Card>
    </>
  );
}
