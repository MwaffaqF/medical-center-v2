import { ArrowLeft, ArrowRight, History, Phone, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { AppointmentPayments } from "@/components/cash/appointment-payments";
import { MoveForm } from "@/components/reception/move-form";
import { NoteForm } from "@/components/reception/note-form";
import { StatusActions } from "@/components/reception/status-actions";
import { StatusBadge } from "@/components/reception/status-badge";
import { WhatsAppMessages } from "@/components/reception/whatsapp-messages";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { formatMoney } from "@/lib/money";
import { zonedParts } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { findClinicBySlug } from "@/server/clinics/public";
import { appointmentDetail } from "@/server/reception/appointments";
import { bookableDoctors } from "@/server/reception/booking";
import { appointmentMessages } from "@/server/reception/messages";
import { sectionPath } from "@/server/routing/urls";
import { changeAppointmentStatusAction, freeTimesAction, logAppointmentMessageAction, rescheduleAppointmentAction, saveAppointmentNoteAction } from "../actions";

export default async function AppointmentPage({ params }: PageProps<"/d/appointments/[id]">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const { id } = await params;
  const [detail, messages, site, doctors] = await Promise.all([
    appointmentDetail(clinic.id, id),
    appointmentMessages(clinic.id, id),
    findClinicBySlug(clinic.slug),
    bookableDoctors(clinic.id),
  ]);
  if (!detail || !messages) notFound();
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dateTime = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const timeOnly = new Intl.DateTimeFormat(tag, { hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const stamp = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const doctor = localized(locale, detail.doctor.nameAr, detail.doctor.nameEn);
  const day = zonedParts(detail.startAt.getTime(), clinic.timeZone).date;
  const back = sectionPath("staff", `/calendar?date=${day}`);
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;
  // Doctors who offer this booking type (moving keeps the type).
  const movable = doctors
    .filter((d) => d.services.some((s) => s.bookingType === detail.bookingType))
    .map((d) => ({ id: d.id, name: localized(locale, d.nameAr, d.nameEn), types: [{ bookingType: detail.bookingType, label: tb(detail.bookingType) }] }));

  const rows: [string, React.ReactNode][] = [
    [t("panel.reference"), <span key="ref" dir="ltr" className="font-mono tabular-nums" data-testid="panel-reference">{detail.referenceCode}</span>],
    [t("panel.doctor"), doctor],
    [t("panel.type"), tb(detail.bookingType)],
    [t("panel.when"), <span key="when" dir="auto">{dateTime.format(detail.startAt)} – {timeOnly.format(detail.endAt)}</span>],
    [t("panel.price"), detail.priceSnapshot === null || !site ? t("panel.noPrice") : formatMoney(detail.priceSnapshot, site.currency, locale)],
    [t("panel.source"), t(`source.${detail.source}`)],
  ];

  return (
    <>
      <Link href={back} className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground">
        <BackIcon aria-hidden className="size-4" />
        {t("panel.back")}
      </Link>
      <PageHeader
        title={t("panel.title", { name: detail.patient.fullName })}
        actions={<StatusBadge status={detail.status} label={t(`status.${detail.status}`)} className="px-3 py-1 text-sm" testId="panel-status" />}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          <section aria-labelledby="panel-patient" className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col">
                <h2 id="panel-patient" className="text-sm text-muted-foreground">
                  {t("panel.patient")}
                </h2>
                <Link href={sectionPath("staff", `/patients/${detail.patient.id}`)} className="text-lg font-medium underline-offset-4 hover:underline" data-testid="panel-patient-name">
                  {detail.patient.fullName}
                </Link>
              </div>
              <a href={`tel:${detail.patient.phone}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-medium tabular-nums hover:bg-muted" dir="ltr" aria-label={`${t("panel.call")} ${detail.patient.phone}`}>
                <Phone aria-hidden className="size-4" />
                {detail.patient.phone}
              </a>
            </div>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {rows.map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {detail.revisitFlag ? (
              <p className="flex items-start gap-2 rounded-xl bg-warning/10 p-3 text-sm text-warning" data-testid="panel-revisit-flag">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                {t("panel.revisitFlag")}
              </p>
            ) : null}
            {detail.isOverride ? <p className="rounded-xl bg-muted p-3 text-sm">{t("panel.overrideMark")}</p> : null}
            {detail.patientNote ? (
              <div className="flex flex-col gap-1">
                <p className="text-xs text-muted-foreground">{t("panel.patientNote")}</p>
                <p className="whitespace-pre-line">{detail.patientNote}</p>
              </div>
            ) : null}
            {detail.status === "cancelled" && detail.cancelReason ? (
              <div className="flex flex-col gap-1">
                <p className="text-xs text-muted-foreground">{t("panel.cancelReason")}</p>
                <p className="whitespace-pre-line" data-testid="panel-cancel-reason">
                  {detail.cancelReason}
                </p>
              </div>
            ) : null}
          </section>

          <section aria-labelledby="panel-actions" className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid="panel-actions">
            <h2 id="panel-actions" className="font-medium">
              {t("panel.actionsTitle")}
            </h2>
            <StatusActions id={detail.id} actions={detail.actions} action={changeAppointmentStatusAction} />
            {movable.length > 0 && (detail.status === "pending" || detail.status === "confirmed") ? (
              <MoveForm
                id={detail.id}
                doctors={movable}
                initial={{ doctorId: detail.doctor.id, date: day }}
                bookingType={detail.bookingType}
                actions={{ freeTimes: freeTimesAction, move: rescheduleAppointmentAction }}
              />
            ) : null}
          </section>

          <AppointmentPayments appointmentId={detail.id} />

          <section aria-labelledby="panel-whatsapp" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
            <div className="flex flex-col gap-0.5">
              <h2 id="panel-whatsapp" className="font-medium">
                {t("panel.whatsappTitle")}
              </h2>
              <p className="text-sm text-muted-foreground">{t("panel.whatsappHelp", { language: t(`language.${messages[0]?.locale ?? "ar"}`) })}</p>
            </div>
            <WhatsAppMessages id={detail.id} messages={messages.map(({ key, text, url }) => ({ key, text, url }))} action={logAppointmentMessageAction} />
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="panel-note" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
            <h2 id="panel-note" className="font-medium">
              {t("panel.noteTitle")}
            </h2>
            <NoteForm id={detail.id} note={detail.internalNote} action={saveAppointmentNoteAction} />
          </section>

          <section aria-labelledby="panel-history" className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid="panel-history">
            <h2 id="panel-history" className="flex items-center gap-2 font-medium">
              <History aria-hidden className="size-4 text-muted-foreground" />
              {t("panel.historyTitle")}
            </h2>
            <ol className="flex flex-col gap-3 border-s ps-4">
              <li className="flex flex-col text-sm">
                <span>{t("panel.history.created", { source: t(`source.${detail.source}`) })}</span>
                <span className="text-xs text-muted-foreground">
                  {stamp.format(detail.createdAt)}
                  {detail.createdByName ? ` · ${t("panel.history.by", { name: detail.createdByName })}` : ""}
                </span>
              </li>
              {detail.history.map((h, i) => (
                <li key={i} className="flex flex-col text-sm" data-testid="history-entry">
                  <span>
                    {h.kind === "message"
                      ? t("panel.history.message", { template: t(`template.${h.templateKey as "reminder"}`) })
                      : h.event === "status" && h.fromStatus && h.toStatus
                        ? t("panel.history.status", { from: t(`status.${h.fromStatus}`), to: t(`status.${h.toStatus}`) })
                        : h.fromStartAt && h.toStartAt
                          ? t("panel.history.rescheduledTo", { from: stamp.format(h.fromStartAt), to: stamp.format(h.toStartAt) })
                          : t("panel.history.rescheduled")}
                  </span>
                  {h.kind === "event" && h.reason ? <span className="text-muted-foreground">“{h.reason}”</span> : null}
                  <span className="text-xs text-muted-foreground">
                    {stamp.format(h.at)}
                    {h.actorName ? ` · ${t("panel.history.by", { name: h.actorName })}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
