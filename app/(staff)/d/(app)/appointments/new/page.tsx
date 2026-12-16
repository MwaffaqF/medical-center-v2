import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { NewAppointmentForm } from "@/components/reception/new-appointment-form";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { isValidDate, isValidTime } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { RECEPTION_SOURCES, bookableDoctors } from "@/server/reception/booking";
import { clinicNow } from "@/server/reception/appointments";
import { requestForBooking } from "@/server/reception/requests";
import { sectionPath } from "@/server/routing/urls";
import { createAppointmentAction, findPatientsAction, freeTimesAction } from "../actions";

export default async function NewAppointmentPage({ searchParams }: PageProps<"/d/appointments/new">) {
  const { clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;
  const doctors = await bookableDoctors(clinic.id);

  if (doctors.length === 0) {
    return (
      <>
        <PageHeader title={t("new.title")} description={t("new.noDoctors")} />
        {member.role === "manager" ? (
          <Button asChild className="self-start">
            <Link href={sectionPath("staff", "/doctors")}>{(await getTranslations("staff"))("nav.doctors")}</Link>
          </Button>
        ) : null}
      </>
    );
  }

  const today = clinicNow(clinic.timeZone).date;
  // Booking a call-back request starts with its patient, doctor, type and wished-for day.
  const request = typeof params.request === "string" ? await requestForBooking(clinic.id, params.request.slice(0, 64)) : null;
  const wantedDate = request?.preferredDate ?? (typeof params.date === "string" ? params.date : "");
  const date = isValidDate(wantedDate) && wantedDate >= today ? wantedDate : today;
  const time = typeof params.time === "string" && isValidTime(params.time) ? params.time : undefined;
  const doctorId = request?.doctorId ?? (typeof params.doctor === "string" ? params.doctor : undefined);
  const phone = request?.patient.phone ?? (typeof params.phone === "string" ? params.phone.slice(0, 40) : "");
  const patientId = request?.patient.id ?? (typeof params.patient === "string" ? params.patient.slice(0, 64) : undefined);

  return (
    <>
      <PageHeader title={t("new.title")} description={request ? t("new.fromRequest", { code: request.referenceCode }) : t("new.intro")} />
      <NewAppointmentForm
        doctors={doctors.map((d) => ({ id: d.id, name: localized(locale, d.nameAr, d.nameEn), types: d.services.map((s) => ({ bookingType: s.bookingType, label: tb(s.bookingType) })) }))}
        initial={{ doctorId, bookingType: request?.bookingType, date, time, phone, patientId, requestId: request?.id }}
        sources={RECEPTION_SOURCES.map((s) => ({ value: s, label: t(`source.${s}`) }))}
        locale={locale}
        actions={{ find: findPatientsAction, freeTimes: freeTimesAction, create: createAppointmentAction }}
      />
    </>
  );
}
