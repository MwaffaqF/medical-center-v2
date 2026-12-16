import { ArrowLeft, ArrowRight, Phone, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { MergeButton } from "@/components/reception/merge-button";
import { PatientForm } from "@/components/reception/patient-form";
import { StatusBadge } from "@/components/reception/status-badge";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { requireClinicAccess } from "@/server/auth/guards";
import { patientDetail } from "@/server/reception/patients";
import { sectionPath } from "@/server/routing/urls";
import { mergePatientAction, updatePatientAction } from "../actions";

export default async function PatientPage({ params }: PageProps<"/d/patients/[id]">) {
  const { clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const { id } = await params;
  const patient = await patientDetail(clinic.id, id);
  if (!patient) notFound();
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;
  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Link href={sectionPath("staff", "/patients")} className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground">
        <BackIcon aria-hidden className="size-4" />
        {t("patient.back")}
      </Link>
      <PageHeader
        title={<span data-testid="patient-name">{patient.fullName}</span>}
        description={
          <a href={`tel:${patient.phone}`} dir="ltr" className="inline-flex items-center gap-1 tabular-nums hover:underline">
            <Phone aria-hidden className="size-3.5" />
            {patient.phone}
          </a>
        }
        actions={
          <Button asChild variant="brand">
            <Link href={sectionPath("staff", `/appointments/new?phone=${encodeURIComponent(patient.phone)}&patient=${patient.id}`)}>
              <Plus aria-hidden />
              {t("patient.newAppointment")}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          <section aria-labelledby="patient-appointments" className="overflow-hidden rounded-2xl border bg-card">
            <h2 id="patient-appointments" className="border-b px-5 py-4 font-medium">
              {t("patient.appointmentsTitle")}
            </h2>
            {patient.appointments.length === 0 ? (
              <p className="px-5 py-4 text-muted-foreground">{t("patient.noAppointments")}</p>
            ) : (
              <ul className="flex flex-col divide-y" data-testid="patient-appointments">
                {patient.appointments.map((a) => (
                  <li key={a.id}>
                    <Link href={sectionPath("staff", `/appointments/${a.id}`)} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-wash">
                      <span className="flex flex-col">
                        <span className="font-medium" dir="auto">
                          {when.format(a.startAt)}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {localized(locale, a.doctor.nameAr, a.doctor.nameEn)} · {tb(a.bookingType)}
                        </span>
                      </span>
                      <StatusBadge status={a.status} label={t(`status.${a.status}`)} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {patient.requests.length > 0 ? (
            <section aria-labelledby="patient-requests" className="overflow-hidden rounded-2xl border bg-card">
              <h2 id="patient-requests" className="border-b px-5 py-4 font-medium">
                {t("patient.requestsTitle")}
              </h2>
              <ul className="flex flex-col divide-y">
                {patient.requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                    <span>
                      {when.format(r.createdAt)} · {localized(locale, r.doctor.nameAr, r.doctor.nameEn)} · {tb(r.bookingType)}
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t(`requestStatus.${r.status}`)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="patient-details" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
            <h2 id="patient-details" className="font-medium">
              {t("patient.detailsTitle")}
            </h2>
            <PatientForm patient={patient} languages={{ ar: t("language.ar"), en: t("language.en") }} action={updatePatientAction} />
          </section>

          {patient.duplicates.length > 0 ? (
            <section aria-labelledby="patient-duplicates" className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-card p-5" data-testid="patient-duplicates">
              <div className="flex flex-col gap-1">
                <h2 id="patient-duplicates" className="font-medium">
                  {t("patient.duplicatesTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">{t("patient.duplicatesHelp")}</p>
              </div>
              <ul className="flex flex-col gap-2">
                {patient.duplicates.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
                    <Link href={sectionPath("staff", `/patients/${d.id}`)} className="flex flex-col hover:underline">
                      <span className="font-medium">{d.fullName}</span>
                      <span className="text-xs text-muted-foreground">
                        {d.samePhone ? t("patient.samePhone") : t("patient.sameName")} · <span dir="ltr">{d.phone}</span> · {t("patients.appointments", { count: d.appointments })}
                      </span>
                    </Link>
                    {member.role === "manager" ? (
                      <MergeButton keepId={patient.id} removeId={d.id} label={t("patient.merge")} confirm={t("patient.mergeConfirm", { name: d.fullName })} action={mergePatientAction} />
                    ) : null}
                  </li>
                ))}
              </ul>
              {member.role !== "manager" ? <p className="text-xs text-muted-foreground">{t("patient.managersOnly")}</p> : null}
            </section>
          ) : null}

          {patient.family.length > 0 ? (
            <section aria-labelledby="patient-family" className="flex flex-col gap-2 rounded-2xl border bg-card p-5">
              <h2 id="patient-family" className="text-sm font-medium">
                {t("patient.family")}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {patient.family.map((f) => (
                  <li key={f.id}>
                    <Link href={sectionPath("staff", `/patients/${f.id}`)} className="inline-flex min-h-11 items-center rounded-full border px-3 text-sm hover:bg-wash">
                      {f.fullName}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
