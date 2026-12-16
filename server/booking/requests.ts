import "server-only";
import type { BookingType, PreferredPeriod } from "@/generated/prisma/client";
import { addDays, todayIn } from "@/lib/time";
import { audit } from "@/server/audit/audit";
import { scopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { freeReferenceCode } from "./book";
import { BookingError } from "./errors";
import { bookingRules } from "./free-times";
import type { VisitorDetails } from "./input";
import { matchOrCreatePatient } from "./patients";

export type CallBackRequest = {
  doctorId: string;
  bookingType: BookingType;
  preferredDate: string | null;
  preferredPeriod: PreferredPeriod;
  visitor: VisitorDetails;
};

/** How far ahead a visitor may ask for a day. */
const REQUEST_HORIZON_DAYS = 365;

/** "Request a call back" (Plan 4, Slice 8): saves a `new` request that reception follows up. */
export async function createCallBackRequest(clinicId: string, input: CallBackRequest, ip: string | null, now: number = Date.now()): Promise<{ id: string; referenceCode: string }> {
  const rules = await bookingRules(clinicId);
  const today = todayIn(rules.timeZone, now);
  if (input.preferredDate && (input.preferredDate < today || input.preferredDate > addDays(today, REQUEST_HORIZON_DAYS))) {
    throw new BookingError("date_invalid", "preferredDate");
  }
  const created = await scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
    const doctor = await tx.doctor.findFirst({
      where: { id: input.doctorId, isActive: true },
      select: { services: { where: { bookingType: input.bookingType, isActive: true }, select: { id: true } } },
    });
    if (!doctor) throw new BookingError("doctor_unavailable");
    if (doctor.services.length === 0) throw new BookingError("type_unavailable");
    const patient = await matchOrCreatePatient(tx, { ...input.visitor, preferredLocale: input.visitor.locale, source: "website" });
    const code = await freeReferenceCode(async (c) => (await tx.bookingRequest.count({ where: { referenceCode: c } })) > 0);
    return tx.bookingRequest.create({
      data: {
        referenceCode: code,
        patientId: patient.id,
        doctorId: input.doctorId,
        bookingType: input.bookingType,
        preferredDate: input.preferredDate,
        preferredPeriod: input.preferredPeriod,
        patientNote: input.visitor.note,
      },
      select: { id: true, referenceCode: true },
    });
  });
  await audit({ actorId: null, clinicId, action: "booking_request.created_online", targetType: "BookingRequest", targetId: created.id, ip });
  return created;
}

export type WebsiteActivity =
  | {
      kind: "booking";
      id: string;
      createdAt: Date;
      referenceCode: string;
      patientName: string;
      patientPhone: string;
      doctor: { nameAr: string; nameEn: string | null };
      bookingType: BookingType;
      startAt: Date;
      status: string;
      revisitFlag: boolean;
    }
  | {
      kind: "request";
      id: string;
      createdAt: Date;
      referenceCode: string;
      patientName: string;
      patientPhone: string;
      doctor: { nameAr: string; nameEn: string | null };
      bookingType: BookingType;
      preferredDate: string | null;
      preferredPeriod: PreferredPeriod;
      status: string;
    };

/** The newest website bookings and call-back requests, newest first (the dashboard home). Staff only. */
export async function newestWebsiteActivity(clinicId: string, limit = 8, now: number = Date.now()): Promise<(WebsiteActivity & { ageMinutes: number })[]> {
  const db = scopedDb(clinicId);
  const doctor = { select: { nameAr: true, nameEn: true } } as const;
  const patient = { select: { fullName: true, phone: true } } as const;
  const [bookings, requests] = await Promise.all([
    db.appointment.findMany({
      where: { source: "website" },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, createdAt: true, referenceCode: true, bookingType: true, startAt: true, status: true, revisitFlag: true, patient, doctor },
    }),
    db.bookingRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, createdAt: true, referenceCode: true, bookingType: true, preferredDate: true, preferredPeriod: true, status: true, patient, doctor },
    }),
  ]);
  const items: WebsiteActivity[] = [
    ...bookings.map(({ patient: p, ...b }) => ({ kind: "booking" as const, ...b, patientName: p.fullName, patientPhone: p.phone })),
    ...requests.map(({ patient: p, ...r }) => ({ kind: "request" as const, ...r, patientName: p.fullName, patientPhone: p.phone })),
  ];
  return items
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit)
    .map((item) => ({ ...item, ageMinutes: Math.max(0, Math.round((now - item.createdAt.getTime()) / 60_000)) }));
}
