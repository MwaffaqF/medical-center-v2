import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ContentForm } from "@/components/staff/content-form";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { specialtyFields } from "@/server/clinics/specialty-fields";
import { sectionPath } from "@/server/routing/urls";
import { createSpecialtyAction } from "../../../actions";

export default async function NewSpecialtyPage() {
  await requireClinicAccess({ roles: ["manager"] });
  const t = await getTranslations("staff.specialties");
  return (
    <>
      <Link href={sectionPath("staff", "/specialties")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <PageHeader title={t("newTitle")} />
      <Card className="w-full max-w-2xl">
        <ContentForm fields={await specialtyFields()} action={createSpecialtyAction} submitLabel={t("create")} testId="specialty-form" />
      </Card>
    </>
  );
}
