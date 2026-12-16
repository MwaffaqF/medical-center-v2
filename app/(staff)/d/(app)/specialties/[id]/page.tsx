import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ContentForm } from "@/components/staff/content-form";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { ContentError } from "@/server/clinics/content-fields";
import { getSpecialty } from "@/server/clinics/specialties";
import { specialtyFields } from "@/server/clinics/specialty-fields";
import { sectionPath } from "@/server/routing/urls";
import { updateSpecialtyAction } from "../../../actions";

export default async function EditSpecialtyPage({ params }: PageProps<"/d/specialties/[id]">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const { id } = await params;
  const specialty = await getSpecialty(clinic.id, id).catch((error) => {
    if (error instanceof ContentError) notFound();
    throw error;
  });
  const t = await getTranslations("staff.specialties");
  return (
    <>
      <Link href={sectionPath("staff", "/specialties")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <PageHeader title={specialty.nameAr} />
      <Card className="w-full max-w-2xl">
        <ContentForm fields={await specialtyFields(specialty)} hidden={{ id: specialty.id }} action={updateSpecialtyAction} submitLabel={t("save")} testId="specialty-form" />
      </Card>
    </>
  );
}
