import "server-only";
import type { BookingSource, BookingType } from "@/generated/prisma/client";
import { bestNameMatch, normalizeName } from "@/lib/names";
import { normalizePhone } from "@/lib/phone";
import { computeSlots, sessionInstant, type Slot } from "@/lib/slots";
import { isValidDate, isValidTime, zonedParts, zonedToUtc } from "@/lib/time";
import { audit } from "@/server/audit/audit";
import { BLOCKING_STATUSES, referenceCode } from "@/server/clinics/appointments";
import { lockInTransaction, scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { ReceptionError } from "./errors";

/**
 * Reception books and moves appointments (Plan 5, Slice 2). Unlike the website, reception has no
 * minimum notice and no booking window, and may book outside the free times after a warning
 * ("override"): such an appointment is marked `isOverride`, may overlap others, and is logged.
 * Normal bookings go through the same per-doctor lock and database guard as the website (design §5.3).
 */

export const RECEPTION_SOURCES = ["phone", "walk_in", "whatsapp"] as const satisfies readonly BookingSource[];
export type ReceptionSource = (typeof RECEPTION_SOURCES)[number];

const NAME_MAX = 120;
const NOTE_MAX = 2000;

type ClinicRules = { timeZone: string; countryCode: string; slotStepMinutes: number };

async function clinicRules(clinicId: string): Promise<ClinicRules> {
  return unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timeZone: true, countryCode: true, slotStepMinutes: true } });
}

function isDoubleBooking(error: unknown): boolean {
  const text = `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
  return text.includes("Appointment_no_double_booking") || text.includes("23P01");
}

async function freeReferenceCode(tx: ScopedTransactionClient): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = referenceCode();
    if ((await tx.appointment.count({ where: { referenceCode: code } })) === 0) return code;
  }
  throw new Error("could not find a free reference code");
}

export type BookableDoctor = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  services: { bookingType: BookingType; durationMinutes: number; price: number | null }[];
};

/** Active doctors with at least one active booking type, in the clinic's order (the forms' choices). */
export async function bookableDoctors(clinicId: string): Promise<BookableDoctor[]> {
  const rows = await scopedDb(clinicId).doctor.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, nameAr: true, nameEn: true, services: { where: { isActive: true }, select: { bookingType: true, durationMinutes: true, price: true } } },
  });
  const order: BookingType[] = ["visit", "revisit", "session"];
  return rows
    .filter((d) => d.services.length > 0)
    .map((d) => ({ ...d, services: [...d.services].sort((a, b) => order.indexOf(a.bookingType) - order.indexOf(b.bookingType)) }));
}

type SlotDb = Pick<ScopedTransactionClient, "availabilitySession" | "appointment" | "doctor">;

/**
 * The doctor's free times on one day for reception: no minimum notice, no booking window, times in
 * the past left out. `excludeId` is an appointment being moved (its own time counts as free).
 */
async function receptionSlots(
  db: SlotDb,
  rules: ClinicRules,
  doctorId: string,
  bookingType: BookingType,
  date: string,
  now: number,
  excludeId?: string,
): Promise<{ durationMinutes: number; price: number | null; slots: Slot[] }> {
  const doctor = await db.doctor.findFirst({
    where: { id: doctorId, isActive: true },
    select: { services: { where: { bookingType, isActive: true }, select: { durationMinutes: true, price: true } } },
  });
  if (!doctor) throw new ReceptionError("not_found");
  const service = doctor.services[0];
  if (!service) throw new ReceptionError("service_unavailable");
  const [sessions, booked] = await Promise.all([
    db.availabilitySession.findMany({ where: { doctorId, date, status: "open" }, orderBy: { startMinutes: "asc" }, select: { id: true, date: true, startMinutes: true, endMinutes: true, status: true } }),
    db.appointment.findMany({
      where: {
        doctorId,
        status: { in: [...BLOCKING_STATUSES] },
        endAt: { gt: new Date(sessionInstant(date, 0, rules.timeZone)) },
        startAt: { lt: new Date(sessionInstant(date, 1440, rules.timeZone)) },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { startAt: true, endAt: true },
    }),
  ]);
  const slots = computeSlots(
    sessions,
    booked.map((b) => ({ startAt: b.startAt.getTime(), endAt: b.endAt.getTime() })),
    { timeZone: rules.timeZone, durationMinutes: service.durationMinutes, stepMinutes: rules.slotStepMinutes, minLeadMinutes: 0, maxAdvanceDays: null, now },
  );
  return { durationMinutes: service.durationMinutes, price: service.price, slots };
}

/** Free times ("HH:MM") of one doctor, type and day, for the new-appointment and move forms. */
export async function freeTimesForDay(
  clinicId: string,
  input: { doctorId: string; bookingType: BookingType; date: string; excludeId?: string },
  now: number = Date.now(),
): Promise<{ durationMinutes: number; times: string[] }> {
  if (!isValidDate(input.date)) throw new ReceptionError("date_invalid");
  const rules = await clinicRules(clinicId);
  const free = await receptionSlots(scopedDb(clinicId), rules, input.doctorId, input.bookingType, input.date, now, input.excludeId);
  return { durationMinutes: free.durationMinutes, times: free.slots.map((s) => s.time) };
}

export type PatientMatch = { id: string; fullName: string; phone: string; lastVisit: Date | null };

/** Patients with this phone (a family can share one), newest visit first. Null when the phone is not valid. */
export async function findPatientsByPhone(clinicId: string, rawPhone: string): Promise<{ phone: string; patients: PatientMatch[] } | null> {
  const rules = await clinicRules(clinicId);
  const phone = normalizePhone(rawPhone, rules.countryCode);
  if (!phone) return null;
  const rows = await scopedDb(clinicId).patient.findMany({
    where: { phone },
    orderBy: { createdAt: "asc" },
    select: { id: true, fullName: true, phone: true, appointments: { orderBy: { startAt: "desc" }, take: 1, select: { startAt: true } } },
  });
  return { phone, patients: rows.map((r) => ({ id: r.id, fullName: r.fullName, phone: r.phone, lastVisit: r.appointments[0]?.startAt ?? null })) };
}

export type NewReceptionAppointment = {
  /** An existing patient, or a name and phone (matched like the website: same phone and a close name). */
  patientId?: string | null;
  fullName?: string;
  phone?: string;
  doctorId: string;
  bookingType: BookingType;
  date: string;
  time: string;
  source: ReceptionSource;
  /** Book even when the time is not free (after the warning). */
  override: boolean;
  note?: string | null;
  /** A call-back request this appointment answers: it becomes `converted` and links the appointment. */
  requestId?: string | null;
};

function readWhen(date: string, time: string, timeZone: string): number {
  if (!isValidDate(date)) throw new ReceptionError("date_invalid");
  if (!isValidTime(time)) throw new ReceptionError("time_invalid");
  return zonedToUtc(date, time, timeZone);
}

function readNote(note: string | null | undefined): string | null {
  const value = (note ?? "").replace(/\r\n?/g, "\n").trim();
  if (value.length > NOTE_MAX) throw new ReceptionError("text_too_long");
  return value || null;
}

/** Is `startAt` one of the free times? Otherwise an override is needed. */
function pickSlot(slots: Slot[], startAt: number): Slot | undefined {
  return slots.find((s) => s.startAt === startAt);
}

/**
 * Reception books an appointment. It starts `confirmed` (reception spoke with the patient). A time
 * outside the free times is refused with `time_not_free` unless `override` is set.
 */
export async function createReceptionAppointment(
  actorId: string,
  clinicId: string,
  input: NewReceptionAppointment,
  ip: string | null = null,
  now: number = Date.now(),
): Promise<{ id: string; referenceCode: string; isOverride: boolean }> {
  const rules = await clinicRules(clinicId);
  const startAt = readWhen(input.date, input.time, rules.timeZone);
  if (!(RECEPTION_SOURCES as readonly string[]).includes(input.source)) throw new ReceptionError("invalid_input");
  const note = readNote(input.note);
  let newPatient: { fullName: string; phone: string } | null = null;
  if (!input.patientId) {
    const fullName = (input.fullName ?? "").replace(/\s+/g, " ").trim();
    if (fullName.length < 2 || fullName.length > NAME_MAX || !/\p{L}/u.test(fullName)) throw new ReceptionError("name_missing");
    const phone = normalizePhone(input.phone ?? "", rules.countryCode);
    if (!phone) throw new ReceptionError("phone_invalid");
    newPatient = { fullName, phone };
  }

  let created: { id: string; referenceCode: string; isOverride: boolean; patientId: string; revisitFlag: boolean };
  try {
    created = await scopedDb(clinicId).$transaction(
      async (tx: ScopedTransactionClient) => {
        await lockInTransaction(tx, clinicId, `doctor:${input.doctorId}`);
        const free = await receptionSlots(tx, rules, input.doctorId, input.bookingType, input.date, now);
        const slot = pickSlot(free.slots, startAt);
        if (!slot && !input.override) throw new ReceptionError("time_not_free");
        let patientId: string;
        if (input.patientId) {
          const found = await tx.patient.findFirst({ where: { id: input.patientId }, select: { id: true } });
          if (!found) throw new ReceptionError("not_found");
          patientId = found.id;
        } else {
          const candidates = await tx.patient.findMany({ where: { phone: newPatient!.phone }, orderBy: { createdAt: "asc" }, select: { id: true, fullName: true } });
          const match = bestNameMatch(candidates, newPatient!.fullName);
          patientId =
            match?.id ??
            (
              await tx.patient.create({
                data: { fullName: newPatient!.fullName, normalizedName: normalizeName(newPatient!.fullName), phone: newPatient!.phone, source: input.source },
                select: { id: true },
              })
            ).id;
        }
        const revisitFlag =
          input.bookingType === "revisit" && (await tx.appointment.count({ where: { patientId, doctorId: input.doctorId, status: "completed" } })) === 0;
        if (input.requestId) {
          const request = await tx.bookingRequest.findFirst({ where: { id: input.requestId }, select: { status: true } });
          if (!request) throw new ReceptionError("not_found");
          if (request.status === "converted" || request.status === "declined") throw new ReceptionError("invalid_transition");
        }
        const code = await freeReferenceCode(tx);
        const at = new Date(now);
        const row = await tx.appointment.create({
          data: {
            referenceCode: code,
            patientId,
            doctorId: input.doctorId,
            bookingType: input.bookingType,
            startAt: new Date(startAt),
            endAt: new Date(startAt + free.durationMinutes * 60_000),
            status: "confirmed",
            confirmedAt: at,
            source: input.source,
            priceSnapshot: free.price,
            revisitFlag,
            isOverride: !slot,
            internalNote: note,
            createdById: actorId,
          },
          select: { id: true, referenceCode: true, isOverride: true },
        });
        await tx.appointmentEvent.create({
          data: { appointmentId: row.id, kind: "created", toStatus: "confirmed", toStartAt: new Date(startAt), toDoctorId: input.doctorId, actorId, createdAt: at },
        });
        if (input.requestId) {
          const { count } = await tx.bookingRequest.updateMany({
            where: { id: input.requestId, status: { in: ["new", "contacted"] } },
            data: { status: "converted", appointmentId: row.id, handledById: actorId },
          });
          if (count !== 1) throw new ReceptionError("invalid_transition");
        }
        return { ...row, patientId, revisitFlag };
      },
      { timeout: 15_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (error instanceof ReceptionError) throw error;
    if (isDoubleBooking(error)) throw new ReceptionError("slot_taken");
    throw error;
  }
  await audit({
    actorId,
    clinicId,
    action: created.isOverride ? "appointment.created_override" : "appointment.created",
    targetType: "Appointment",
    targetId: created.id,
    after: {
      patientId: created.patientId,
      doctorId: input.doctorId,
      bookingType: input.bookingType,
      startAt: new Date(startAt).toISOString(),
      source: input.source,
      isOverride: created.isOverride,
      revisitFlag: created.revisitFlag,
      ...(input.requestId ? { requestId: input.requestId } : {}),
    },
    ip,
  });
  return { id: created.id, referenceCode: created.referenceCode, isOverride: created.isOverride };
}

/**
 * Moves a pending or confirmed appointment to another day, time or doctor (same booking type). The
 * duration and price follow the new doctor's service; the re-visit flag is checked again.
 */
export async function rescheduleAppointment(
  actorId: string,
  clinicId: string,
  appointmentId: string,
  input: { doctorId: string; date: string; time: string; override: boolean },
  ip: string | null = null,
  now: number = Date.now(),
): Promise<{ isOverride: boolean }> {
  const rules = await clinicRules(clinicId);
  const startAt = readWhen(input.date, input.time, rules.timeZone);
  let result: { before: { doctorId: string; startAt: Date }; isOverride: boolean; revisitFlag: boolean };
  try {
    result = await scopedDb(clinicId).$transaction(
      async (tx: ScopedTransactionClient) => {
        await lockInTransaction(tx, clinicId, `doctor:${input.doctorId}`);
        const row = await tx.appointment.findFirst({ where: { id: appointmentId }, select: { status: true, doctorId: true, startAt: true, bookingType: true, patientId: true } });
        if (!row) throw new ReceptionError("not_found");
        if (row.status !== "pending" && row.status !== "confirmed") throw new ReceptionError("invalid_transition");
        if (row.doctorId === input.doctorId && row.startAt.getTime() === startAt) throw new ReceptionError("invalid_input");
        const free = await receptionSlots(tx, rules, input.doctorId, row.bookingType, input.date, now, appointmentId);
        const slot = pickSlot(free.slots, startAt);
        if (!slot && !input.override) throw new ReceptionError("time_not_free");
        const revisitFlag =
          row.bookingType === "revisit" &&
          (await tx.appointment.count({ where: { patientId: row.patientId, doctorId: input.doctorId, status: "completed", id: { not: appointmentId } } })) === 0;
        const { count } = await tx.appointment.updateMany({
          where: { id: appointmentId, status: row.status, startAt: row.startAt, doctorId: row.doctorId },
          data: {
            doctorId: input.doctorId,
            startAt: new Date(startAt),
            endAt: new Date(startAt + free.durationMinutes * 60_000),
            priceSnapshot: free.price,
            isOverride: !slot,
            revisitFlag,
          },
        });
        if (count !== 1) throw new ReceptionError("invalid_transition");
        await tx.appointmentEvent.create({
          data: {
            appointmentId,
            kind: "rescheduled",
            fromStartAt: row.startAt,
            toStartAt: new Date(startAt),
            fromDoctorId: row.doctorId,
            toDoctorId: input.doctorId,
            actorId,
            createdAt: new Date(now),
          },
        });
        return { before: { doctorId: row.doctorId, startAt: row.startAt }, isOverride: !slot, revisitFlag };
      },
      { timeout: 15_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (error instanceof ReceptionError) throw error;
    if (isDoubleBooking(error)) throw new ReceptionError("slot_taken");
    throw error;
  }
  await audit({
    actorId,
    clinicId,
    action: result.isOverride ? "appointment.rescheduled_override" : "appointment.rescheduled",
    targetType: "Appointment",
    targetId: appointmentId,
    before: { doctorId: result.before.doctorId, startAt: result.before.startAt.toISOString() },
    after: { doctorId: input.doctorId, startAt: new Date(startAt).toISOString(), isOverride: result.isOverride, revisitFlag: result.revisitFlag },
    ip,
  });
  return { isOverride: result.isOverride };
}

/** The clinic's date and time now, to start the forms on (e.g. a walk-in). */
export function nowInClinic(timeZone: string, now: number = Date.now()) {
  return zonedParts(now, timeZone);
}
