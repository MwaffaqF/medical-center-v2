import "server-only";
import { formatMoney } from "@/lib/money";
import { DEFAULT_TEMPLATES, renderTemplate, whatsappMessageUrl, type Placeholder, type TemplateKey } from "@/lib/message-templates";
import arBooking from "@/messages/ar/booking.json";
import enBooking from "@/messages/en/booking.json";
import { audit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { ReceptionError } from "./errors";

/**
 * WhatsApp click-to-chat messages for an appointment (design §2: wa.me links, the Business API is
 * not available in Syria). The text uses the clinic's own wording, in the patient's language.
 */

/** The templates reception can send from the appointment panel. */
export const APPOINTMENT_TEMPLATES = ["confirmation", "reminder", "rescheduled", "cancelled"] as const satisfies readonly TemplateKey[];
export type AppointmentTemplate = (typeof APPOINTMENT_TEMPLATES)[number];

export function isAppointmentTemplate(value: unknown): value is AppointmentTemplate {
  return typeof value === "string" && (APPOINTMENT_TEMPLATES as readonly string[]).includes(value);
}

const TYPE_LABELS = { ar: arBooking.types, en: enBooking.types } as const;

export type PreparedMessage = { key: AppointmentTemplate; text: string; url: string; locale: "ar" | "en" };

/** Every appointment template, filled in for this appointment. Null when it is not this clinic's. */
export async function appointmentMessages(clinicId: string, appointmentId: string): Promise<PreparedMessage[] | null> {
  const db = scopedDb(clinicId);
  const [row, clinic, templates] = await Promise.all([
    db.appointment.findFirst({
      where: { id: appointmentId },
      select: {
        referenceCode: true,
        bookingType: true,
        startAt: true,
        priceSnapshot: true,
        patient: { select: { fullName: true, phone: true, preferredLocale: true } },
        doctor: {
          select: {
            nameAr: true,
            nameEn: true,
            specialties: { where: { isPrimary: true }, take: 1, select: { specialty: { select: { nameAr: true, nameEn: true } } } },
          },
        },
      },
    }),
    unscopedDb.clinic.findUnique({
      where: { id: clinicId },
      select: { nameAr: true, nameEn: true, addressAr: true, addressEn: true, mapUrl: true, timeZone: true, currency: { select: { code: true, decimals: true, symbolAr: true, symbolEn: true } } },
    }),
    db.messageTemplate.findMany({ select: { key: true, bodyAr: true, bodyEn: true } }),
  ]);
  if (!row || !clinic) return null;
  const locale = row.patient.preferredLocale === "en" ? "en" : "ar";
  const pick = (ar: string | null | undefined, en: string | null | undefined) => (locale === "en" ? en || ar : ar || en) ?? "";
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const specialty = row.doctor.specialties[0]?.specialty;
  const values: Partial<Record<Placeholder, string>> = {
    patient_name: row.patient.fullName,
    doctor_name: pick(row.doctor.nameAr, row.doctor.nameEn),
    specialty: specialty ? pick(specialty.nameAr, specialty.nameEn) : "",
    booking_type: TYPE_LABELS[locale][row.bookingType],
    date: new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", timeZone: clinic.timeZone }).format(row.startAt),
    time: new Intl.DateTimeFormat(tag, { hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone }).format(row.startAt),
    price: row.priceSnapshot === null ? "" : formatMoney(row.priceSnapshot, clinic.currency, locale),
    reference: row.referenceCode,
    center_name: pick(clinic.nameAr, clinic.nameEn),
    center_address: pick(clinic.addressAr, clinic.addressEn),
    map_url: clinic.mapUrl ?? "",
  };
  return APPOINTMENT_TEMPLATES.map((key) => {
    const saved = templates.find((t) => t.key === key);
    const body = locale === "en" ? (saved?.bodyEn ?? DEFAULT_TEMPLATES[key].en) : (saved?.bodyAr ?? DEFAULT_TEMPLATES[key].ar);
    const text = renderTemplate(body, values);
    return { key, text, url: whatsappMessageUrl(row.patient.phone, text), locale };
  });
}

/** Records that reception opened a WhatsApp message for an appointment (shown in its history). */
export async function logAppointmentMessage(actorId: string, clinicId: string, appointmentId: string, key: string, ip: string | null = null): Promise<void> {
  if (!isAppointmentTemplate(key)) throw new ReceptionError("invalid_input");
  const db = scopedDb(clinicId);
  const exists = await db.appointment.count({ where: { id: appointmentId } });
  if (!exists) throw new ReceptionError("not_found");
  const row = await db.messageLog.create({ data: { appointmentId, templateKey: key, sentById: actorId }, select: { id: true } });
  await audit({ actorId, clinicId, action: "appointment.whatsapp", targetType: "Appointment", targetId: appointmentId, after: { template: key, messageLogId: row.id }, ip });
}
