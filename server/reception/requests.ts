import "server-only";
import type { BookingRequestStatus } from "@/generated/prisma/client";
import { DEFAULT_TEMPLATES, renderTemplate, whatsappMessageUrl } from "@/lib/message-templates";
import arBooking from "@/messages/ar/booking.json";
import enBooking from "@/messages/en/booking.json";
import { audit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { ReceptionError } from "./errors";

/**
 * The requests inbox (Plan 5, Slice 4): call-back requests from the website (workstream B's
 * BookingRequest table). Reception follows each one up: a WhatsApp message, marked contacted or
 * declined, or booked into an appointment (`converted`, done by createReceptionAppointment).
 */

export const REQUEST_FILTERS = ["open", "new", "contacted", "converted", "declined", "all"] as const;
export type RequestFilter = (typeof REQUEST_FILTERS)[number];

/** Statuses reception sets by hand; `converted` comes only from booking the request. */
export const MANUAL_REQUEST_STATUSES = ["new", "contacted", "declined"] as const satisfies readonly BookingRequestStatus[];
export type ManualRequestStatus = (typeof MANUAL_REQUEST_STATUSES)[number];

const TYPE_LABELS = { ar: arBooking.types, en: enBooking.types } as const;

function statusFilter(filter: RequestFilter): BookingRequestStatus[] | undefined {
  if (filter === "all") return undefined;
  if (filter === "open") return ["new", "contacted"];
  return [filter];
}

/** Requests for the inbox, newest first, with their patient, doctor and follow-up so far. */
export async function listRequests(clinicId: string, filter: RequestFilter = "open", limit = 100) {
  const status = statusFilter(filter);
  const db = scopedDb(clinicId);
  const [rows, counts] = await Promise.all([
    db.bookingRequest.findMany({
      where: status ? { status: { in: status } } : {},
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        referenceCode: true,
        createdAt: true,
        updatedAt: true,
        status: true,
        bookingType: true,
        preferredDate: true,
        preferredPeriod: true,
        patientNote: true,
        appointmentId: true,
        handledById: true,
        patient: { select: { id: true, fullName: true, phone: true } },
        doctor: { select: { id: true, nameAr: true, nameEn: true } },
        _count: { select: { messages: true } },
      },
    }),
    db.bookingRequest.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const ids = [...new Set(rows.map((r) => r.handledById).filter((x): x is string => Boolean(x)))];
  const users = ids.length ? await unscopedDb.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const count = (s: BookingRequestStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
  return {
    requests: rows.map(({ _count, handledById, ...r }) => ({ ...r, messages: _count.messages, handledByName: users.find((u) => u.id === handledById)?.name ?? null })),
    counts: { new: count("new"), contacted: count("contacted"), converted: count("converted"), declined: count("declined") },
  };
}

/** Reception marks a request contacted or declined (or back to new). A booked request stays booked. */
export async function setRequestStatus(actorId: string, clinicId: string, requestId: string, status: string, ip: string | null = null): Promise<void> {
  if (!(MANUAL_REQUEST_STATUSES as readonly string[]).includes(status)) throw new ReceptionError("invalid_input");
  const db = scopedDb(clinicId);
  const row = await db.bookingRequest.findFirst({ where: { id: requestId }, select: { status: true } });
  if (!row) throw new ReceptionError("not_found");
  if (row.status === "converted") throw new ReceptionError("invalid_transition");
  if (row.status === status) return;
  const { count } = await db.bookingRequest.updateMany({ where: { id: requestId, status: row.status }, data: { status: status as ManualRequestStatus, handledById: actorId } });
  if (count !== 1) throw new ReceptionError("invalid_transition");
  await audit({ actorId, clinicId, action: `booking_request.${status}`, targetType: "BookingRequest", targetId: requestId, before: { status: row.status }, after: { status }, ip });
}

/** The "request follow-up" WhatsApp message for a request, in the patient's language. */
export async function requestFollowupMessage(clinicId: string, requestId: string): Promise<{ text: string; url: string } | null> {
  const db = scopedDb(clinicId);
  const [row, clinic, template] = await Promise.all([
    db.bookingRequest.findFirst({
      where: { id: requestId },
      select: {
        bookingType: true,
        referenceCode: true,
        patient: { select: { fullName: true, phone: true, preferredLocale: true } },
        doctor: { select: { nameAr: true, nameEn: true } },
      },
    }),
    unscopedDb.clinic.findUnique({ where: { id: clinicId }, select: { nameAr: true, nameEn: true, addressAr: true, addressEn: true, mapUrl: true } }),
    db.messageTemplate.findFirst({ where: { key: "request_followup" }, select: { bodyAr: true, bodyEn: true } }),
  ]);
  if (!row || !clinic) return null;
  const locale = row.patient.preferredLocale === "en" ? "en" : "ar";
  const pick = (ar: string | null | undefined, en: string | null | undefined) => (locale === "en" ? en || ar : ar || en) ?? "";
  const body = locale === "en" ? (template?.bodyEn ?? DEFAULT_TEMPLATES.request_followup.en) : (template?.bodyAr ?? DEFAULT_TEMPLATES.request_followup.ar);
  const text = renderTemplate(body, {
    patient_name: row.patient.fullName,
    doctor_name: pick(row.doctor.nameAr, row.doctor.nameEn),
    booking_type: TYPE_LABELS[locale][row.bookingType],
    reference: row.referenceCode,
    center_name: pick(clinic.nameAr, clinic.nameEn),
    center_address: pick(clinic.addressAr, clinic.addressEn),
    map_url: clinic.mapUrl ?? "",
  });
  return { text, url: whatsappMessageUrl(row.patient.phone, text) };
}

/** Records the follow-up message; a new request becomes `contacted`. */
export async function logRequestMessage(actorId: string, clinicId: string, requestId: string, ip: string | null = null): Promise<void> {
  const db = scopedDb(clinicId);
  const row = await db.bookingRequest.findFirst({ where: { id: requestId }, select: { status: true } });
  if (!row) throw new ReceptionError("not_found");
  await db.messageLog.create({ data: { requestId, templateKey: "request_followup", sentById: actorId } });
  if (row.status === "new") await db.bookingRequest.updateMany({ where: { id: requestId, status: "new" }, data: { status: "contacted", handledById: actorId } });
  await audit({ actorId, clinicId, action: "booking_request.whatsapp", targetType: "BookingRequest", targetId: requestId, after: row.status === "new" ? { status: "contacted" } : undefined, ip });
}

/** What the new-appointment form starts with when booking a request. Null if not open or not this clinic's. */
export async function requestForBooking(clinicId: string, requestId: string) {
  const row = await scopedDb(clinicId).bookingRequest.findFirst({
    where: { id: requestId, status: { in: ["new", "contacted"] } },
    select: { id: true, referenceCode: true, doctorId: true, bookingType: true, preferredDate: true, preferredPeriod: true, patient: { select: { id: true, fullName: true, phone: true } } },
  });
  return row;
}
