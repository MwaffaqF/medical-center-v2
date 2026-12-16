import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { moneyInputValue } from "@/lib/money";
import { ImageSlot } from "@/components/staff/branding/image-slot";
import { ContentForm } from "@/components/staff/content-form";
import { ServicesForm } from "@/components/staff/services-form";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { ContentError } from "@/server/clinics/content-fields";
import { doctorFields } from "@/server/clinics/doctor-fields";
import { getDoctor } from "@/server/clinics/doctors";
import { getClinicCurrency, getDoctorServices } from "@/server/clinics/services";
import { listSpecialties } from "@/server/clinics/specialties";
import { sectionPath } from "@/server/routing/urls";
import { removeDoctorPhotoAction, saveDoctorServicesAction, updateDoctorAction, uploadDoctorPhotoAction } from "../../../actions";

export default async function EditDoctorPage({ params }: PageProps<"/d/doctors/[id]">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const { id } = await params;
  const doctor = await getDoctor(clinic.id, id).catch((error) => {
    if (error instanceof ContentError) notFound();
    throw error;
  });
  const [specialties, services, currency, locale] = await Promise.all([listSpecialties(clinic.id), getDoctorServices(clinic.id, id), getClinicCurrency(clinic.id), getLocale()]);
  const t = await getTranslations("staff.doctors");
  const s = await getTranslations("staff.services");
  const currencyName = locale === "en" ? currency.nameEn : currency.nameAr;
  return (
    <>
      <Link href={sectionPath("staff", "/doctors")} className="text-sm text-link underline-offset-4 hover:underline">
        {t("back")}
      </Link>
      <PageHeader title={doctor.nameAr} />
      <Card className="w-full max-w-2xl">
        <ImageSlot kind="doctor" url={doctor.photoUrl} upload={uploadDoctorPhotoAction} remove={removeDoctorPhotoAction} extra={{ doctorId: doctor.id }} />
      </Card>
      <Card className="w-full max-w-2xl">
        <h2 className="text-lg">{s("title")}</h2>
        <p className="text-sm text-muted-foreground">{s("intro", { currency: currencyName })}</p>
        <ServicesForm
          doctorId={doctor.id}
          rows={services.map((row) => ({ ...row, price: moneyInputValue(row.price, currency.decimals) }))}
          currencySymbol={locale === "en" ? currency.symbolEn : currency.symbolAr}
          action={saveDoctorServicesAction}
        />
      </Card>
      <Card className="w-full max-w-2xl">
        <ContentForm fields={await doctorFields(specialties, doctor)} hidden={{ id: doctor.id }} action={updateDoctorAction} submitLabel={t("save")} testId="doctor-form" />
      </Card>
    </>
  );
}
