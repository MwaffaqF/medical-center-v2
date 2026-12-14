import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ImageSlot } from "@/components/staff/branding/image-slot";
import { ContentForm } from "@/components/staff/content-form";
import { Card } from "@/components/ui/card";
import { requireClinicAccess } from "@/server/auth/guards";
import { ContentError } from "@/server/clinics/content-fields";
import { doctorFields } from "@/server/clinics/doctor-fields";
import { getDoctor } from "@/server/clinics/doctors";
import { listSpecialties } from "@/server/clinics/specialties";
import { sectionPath } from "@/server/routing/urls";
import { removeDoctorPhotoAction, updateDoctorAction, uploadDoctorPhotoAction } from "../../../actions";

export default async function EditDoctorPage({ params }: PageProps<"/d/doctors/[id]">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const { id } = await params;
  const doctor = await getDoctor(clinic.id, id).catch((error) => {
    if (error instanceof ContentError) notFound();
    throw error;
  });
  const specialties = await listSpecialties(clinic.id);
  const t = await getTranslations("staff.doctors");
  return (
    <>
      <Link href={sectionPath("staff", "/doctors")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <h1 className="text-2xl">{doctor.nameAr}</h1>
      <Card className="w-full max-w-2xl">
        <ImageSlot kind="doctor" url={doctor.photoUrl} upload={uploadDoctorPhotoAction} remove={removeDoctorPhotoAction} extra={{ doctorId: doctor.id }} />
      </Card>
      <Card className="w-full max-w-2xl">
        <ContentForm fields={await doctorFields(specialties, doctor)} hidden={{ id: doctor.id }} action={updateDoctorAction} submitLabel={t("save")} testId="doctor-form" />
      </Card>
    </>
  );
}
