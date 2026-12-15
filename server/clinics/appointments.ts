import "server-only";
import { randomInt } from "node:crypto";
import type { AppointmentStatus, BookingSource, BookingType } from "@/generated/prisma/client";
import { scopedDb } from "@/server/db/client";

/**
 * Appointments: the double-booking guard and the lookups the planner needs. The booking screens
 * (website and reception) come in Plans 4 and 5 and create appointments through `insertAppointment`.
 */

/** Statuses that occupy the doctor's time. */
export const BLOCKING_STATUSES = ["pending", "confirmed", "checked_in"] as const satisfies readonly AppointmentStatus[];

export class AppointmentError extends Error {
  constructor(readonly code: "slot_taken") {
    super(code);
    this.name = "AppointmentError";
  }
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I

/** Short reference code shown to the patient, e.g. "K7M-4QX". */
export function referenceCode(): string {
  const chars = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]);
  return `${chars.slice(0, 3).join("")}-${chars.slice(3).join("")}`;
}

export type NewAppointment = {
  patientId: string;
  doctorId: string;
  bookingType: BookingType;
  startAt: Date;
  endAt: Date;
  status?: AppointmentStatus;
  source: BookingSource;
  priceSnapshot?: number | null;
  isOverride?: boolean;
  patientNote?: string | null;
  createdById?: string | null;
};

function errorText(error: unknown): string {
  return `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
}

/**
 * Saves an appointment. The database refuses it when the doctor already has a blocking
 * appointment at an overlapping time (unless this one is an override): "This time was just taken".
 */
export async function insertAppointment(clinicId: string, data: NewAppointment): Promise<{ id: string; referenceCode: string }> {
  for (let attempt = 0; ; attempt++) {
    const code = referenceCode();
    try {
      return await scopedDb(clinicId).appointment.create({ data: { ...data, referenceCode: code }, select: { id: true, referenceCode: true } });
    } catch (error) {
      const text = errorText(error);
      if (text.includes("Appointment_no_double_booking") || text.includes("23P01")) throw new AppointmentError("slot_taken");
      // A clash of reference codes (very rare): try another code.
      if (attempt < 3 && text.includes("referenceCode")) continue;
      throw error;
    }
  }
}

export type BookedAppointment = { id: string; referenceCode: string; startAt: Date; endAt: Date; patientName: string; patientPhone: string };

/** The doctor's blocking appointments that overlap [from, to). */
export async function blockingAppointments(clinicId: string, doctorId: string, from: Date, to: Date): Promise<BookedAppointment[]> {
  const rows = await scopedDb(clinicId).appointment.findMany({
    where: { doctorId, status: { in: [...BLOCKING_STATUSES] }, startAt: { lt: to }, endAt: { gt: from } },
    orderBy: { startAt: "asc" },
    select: { id: true, referenceCode: true, startAt: true, endAt: true, patient: { select: { fullName: true, phone: true } } },
  });
  return rows.map((r) => ({ id: r.id, referenceCode: r.referenceCode, startAt: r.startAt, endAt: r.endAt, patientName: r.patient.fullName, patientPhone: r.patient.phone }));
}
