import "server-only";
import type { BookingType } from "@/generated/prisma/client";
import { zonedParts } from "@/lib/time";
import { referenceCode } from "@/server/clinics/appointments";
import { lockInTransaction, scopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { audit } from "@/server/audit/audit";
import { BookingError } from "./errors";
import { bookingRules, doctorSlots } from "./free-times";
import { matchOrCreatePatient } from "./patients";
import type { VisitorDetails } from "./input";

export type WebsiteBooking = { doctorId: string; bookingType: BookingType; startAt: number; visitor: VisitorDetails };

/** A reference code not used yet in this clinic (checked inside the transaction). */
export async function freeReferenceCode(exists: (code: string) => Promise<boolean>): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = referenceCode();
    if (!(await exists(code))) return code;
  }
  throw new Error("could not find a free reference code");
}

function isDoubleBooking(error: unknown): boolean {
  const text = `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
  return text.includes("Appointment_no_double_booking") || text.includes("23P01");
}

/**
 * Books a website visitor (design §5.3). In one transaction:
 *   1. take the doctor's lock, so two bookings of one doctor run one after the other;
 *   2. re-run the slot engine for that exact time;
 *   3. find or add the patient (phone plus a close name);
 *   4. save the appointment as `pending` (reception confirms it).
 * The database's exclusion constraint is the last guard. A taken time gives `slot_taken`.
 * A re-visit without a completed visit with the same doctor is flagged, not refused (v1 rule).
 */
export async function createWebsiteBooking(
  clinicId: string,
  input: WebsiteBooking,
  ip: string | null,
  now: number = Date.now(),
): Promise<{ id: string; referenceCode: string }> {
  const rules = await bookingRules(clinicId);
  const date = zonedParts(input.startAt, rules.timeZone).date;
  let created: { id: string; referenceCode: string; revisitFlag: boolean; patientId: string };
  try {
    created = await scopedDb(clinicId).$transaction(
      async (tx: ScopedTransactionClient) => {
        await lockInTransaction(tx, clinicId, `doctor:${input.doctorId}`);
        const free = await doctorSlots(tx, rules, input.doctorId, input.bookingType, date, date, now);
        if (!free) {
          const doctor = await tx.doctor.findFirst({ where: { id: input.doctorId, isActive: true }, select: { id: true } });
          throw new BookingError(doctor ? "type_unavailable" : "doctor_unavailable");
        }
        const slot = free.slots.find((s) => s.startAt === input.startAt);
        if (!slot) throw new BookingError("slot_taken");
        const patient = await matchOrCreatePatient(tx, { ...input.visitor, preferredLocale: input.visitor.locale, source: "website" });
        const revisitFlag =
          input.bookingType === "revisit" && (await tx.appointment.count({ where: { patientId: patient.id, doctorId: input.doctorId, status: "completed" } })) === 0;
        const code = await freeReferenceCode(async (c) => (await tx.appointment.count({ where: { referenceCode: c } })) > 0);
        const row = await tx.appointment.create({
          data: {
            referenceCode: code,
            patientId: patient.id,
            doctorId: input.doctorId,
            bookingType: input.bookingType,
            startAt: new Date(slot.startAt),
            endAt: new Date(slot.endAt),
            status: "pending",
            source: "website",
            priceSnapshot: free.price,
            revisitFlag,
            patientNote: input.visitor.note,
          },
          select: { id: true, referenceCode: true },
        });
        return { ...row, revisitFlag, patientId: patient.id };
      },
      { timeout: 15_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (error instanceof BookingError) throw error;
    if (isDoubleBooking(error)) throw new BookingError("slot_taken");
    throw error;
  }
  await audit({
    actorId: null,
    clinicId,
    action: "appointment.booked_online",
    targetType: "Appointment",
    targetId: created.id,
    after: { doctorId: input.doctorId, bookingType: input.bookingType, startAt: new Date(input.startAt).toISOString(), revisitFlag: created.revisitFlag },
    ip,
  });
  return { id: created.id, referenceCode: created.referenceCode };
}

export type BookingConfirmation = {
  referenceCode: string;
  bookingType: BookingType;
  startAt: number;
  endAt: number;
  price: number | null;
  patientName: string;
  doctor: { nameAr: string; nameEn: string | null };
};

/** What the confirmation page shows for an appointment this browser just booked. */
export async function findBookingConfirmation(clinicId: string, appointmentId: string): Promise<BookingConfirmation | null> {
  const row = await scopedDb(clinicId).appointment.findFirst({
    where: { id: appointmentId, source: "website" },
    select: {
      referenceCode: true,
      bookingType: true,
      startAt: true,
      endAt: true,
      priceSnapshot: true,
      patient: { select: { fullName: true } },
      doctor: { select: { nameAr: true, nameEn: true } },
    },
  });
  if (!row) return null;
  return {
    referenceCode: row.referenceCode,
    bookingType: row.bookingType,
    startAt: row.startAt.getTime(),
    endAt: row.endAt.getTime(),
    price: row.priceSnapshot,
    patientName: row.patient.fullName,
    doctor: row.doctor,
  };
}
