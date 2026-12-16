import "server-only";
import type { AppointmentStatus, BookingSource, BookingType, Prisma } from "@/generated/prisma/client";
import { CANCEL_REASON_MAX, INTERNAL_NOTE_MAX, availableActions, nextStatus, type StatusAction } from "@/lib/appointments";
import { sessionInstant } from "@/lib/slots";
import { timeToMinutes, zonedParts } from "@/lib/time";
import { audit } from "@/server/audit/audit";
import { scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { ReceptionError } from "./errors";

/**
 * Reception's appointment work (Plan 5, Slice 1): the day calendar, the appointment panel and
 * every status change. The clinic always comes from the caller's guard.
 *
 * Status changes are the contract Plan 6 (cash and reports) builds on: each one writes its stamp
 * on the appointment, one AppointmentEvent row and one audit entry, in one transaction.
 */

/** The clinic's current day and minute of the day. */
export function clinicNow(timeZone: string, now: number = Date.now()): { date: string; minutes: number } {
  const p = zonedParts(now, timeZone);
  return { date: p.date, minutes: timeToMinutes(p.time) };
}

function isDoubleBooking(error: unknown): boolean {
  const text = `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
  return text.includes("Appointment_no_double_booking") || text.includes("23P01");
}

/** The stamps an action writes (and, for reopen, clears). */
function stampsFor(action: StatusAction, actorId: string, reason: string | null, at: Date): Prisma.AppointmentUpdateManyMutationInput & { cancelledById?: string | null } {
  switch (action) {
    case "confirm":
      return { confirmedAt: at };
    case "check_in":
      return { checkedInAt: at };
    case "complete":
      return { completedAt: at };
    case "no_show":
      return { noShowAt: at };
    case "cancel":
      return { cancelledAt: at, cancelledById: actorId, cancelReason: reason };
    case "reopen":
      return { cancelledAt: null, cancelledById: null, cancelReason: null, noShowAt: null, confirmedAt: at };
  }
}

function cleanText(value: string | null | undefined, max: number): string | null {
  const text = (value ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return null;
  if (text.length > max) throw new ReceptionError("text_too_long");
  return text;
}

/**
 * Moves an appointment to the status `action` leads to. Refuses a transition the lifecycle does not
 * allow (`invalid_transition`), and a reopen onto a time that is taken meanwhile (`slot_taken`).
 */
export async function changeAppointmentStatus(
  actorId: string,
  clinicId: string,
  appointmentId: string,
  action: StatusAction,
  opts: { reason?: string | null; ip?: string | null; now?: number } = {},
): Promise<AppointmentStatus> {
  const reason = action === "cancel" ? cleanText(opts.reason, CANCEL_REASON_MAX) : null;
  const at = new Date(opts.now ?? Date.now());
  let from: AppointmentStatus;
  let to: AppointmentStatus;
  try {
    ({ from, to } = await scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
      const row = await tx.appointment.findFirst({ where: { id: appointmentId }, select: { status: true } });
      if (!row) throw new ReceptionError("not_found");
      const next = nextStatus(row.status, action);
      if (!next) throw new ReceptionError("invalid_transition");
      // Only change the row if nobody changed its status meanwhile (two receptionists, one patient).
      const { count } = await tx.appointment.updateMany({
        where: { id: appointmentId, status: row.status },
        data: { status: next, ...stampsFor(action, actorId, reason, at) },
      });
      if (count !== 1) throw new ReceptionError("invalid_transition");
      await tx.appointmentEvent.create({
        data: { appointmentId, kind: "status", fromStatus: row.status, toStatus: next, reason, actorId, createdAt: at },
      });
      return { from: row.status, to: next };
    }));
  } catch (error) {
    if (error instanceof ReceptionError) throw error;
    if (isDoubleBooking(error)) throw new ReceptionError("slot_taken");
    throw error;
  }
  await audit({
    actorId,
    clinicId,
    action: `appointment.${action}`,
    targetType: "Appointment",
    targetId: appointmentId,
    before: { status: from },
    after: reason ? { status: to, reason } : { status: to },
    ip: opts.ip ?? null,
  });
  return to;
}

/** Saves reception's own note on an appointment (administrative only, never medical). */
export async function saveInternalNote(actorId: string, clinicId: string, appointmentId: string, note: string, ip: string | null = null): Promise<void> {
  const value = cleanText(note, INTERNAL_NOTE_MAX);
  const db = scopedDb(clinicId);
  const row = await db.appointment.findFirst({ where: { id: appointmentId }, select: { internalNote: true } });
  if (!row) throw new ReceptionError("not_found");
  if (row.internalNote === value) return;
  await db.appointment.updateMany({ where: { id: appointmentId }, data: { internalNote: value } });
  await audit({ actorId, clinicId, action: "appointment.note", targetType: "Appointment", targetId: appointmentId, before: { internalNote: row.internalNote }, after: { internalNote: value }, ip });
}

// ---------------------------------------------------------------------------
// Day calendar
// ---------------------------------------------------------------------------

export type CalendarAppointment = {
  id: string;
  referenceCode: string;
  doctorId: string;
  patientName: string;
  bookingType: BookingType;
  status: AppointmentStatus;
  source: BookingSource;
  revisitFlag: boolean;
  isOverride: boolean;
  /** Minutes since the day's local midnight (may run past 1440 for a late appointment). */
  startMinutes: number;
  endMinutes: number;
  startAt: Date;
};

export type CalendarDoctor = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  photoUrl: string | null;
  periods: { startMinutes: number; endMinutes: number; status: "open" | "closed" }[];
  appointments: CalendarAppointment[];
};

/**
 * One day for the calendar: every doctor who works that day or has an appointment that day (active
 * doctors first, in the clinic's order), with their periods and all their appointments of the day.
 */
export async function dayCalendar(clinicId: string, date: string, timeZone: string): Promise<CalendarDoctor[]> {
  const db = scopedDb(clinicId);
  const dayStart = sessionInstant(date, 0, timeZone);
  const dayEnd = sessionInstant(date, 1440, timeZone);
  const [doctors, sessions, appointments] = await Promise.all([
    db.doctor.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, nameAr: true, nameEn: true, photoUrl: true, isActive: true } }),
    db.availabilitySession.findMany({ where: { date }, orderBy: { startMinutes: "asc" }, select: { doctorId: true, startMinutes: true, endMinutes: true, status: true } }),
    db.appointment.findMany({
      where: { startAt: { gte: new Date(dayStart), lt: new Date(dayEnd) } },
      orderBy: { startAt: "asc" },
      select: {
        id: true,
        referenceCode: true,
        doctorId: true,
        bookingType: true,
        status: true,
        source: true,
        revisitFlag: true,
        isOverride: true,
        startAt: true,
        endAt: true,
        patient: { select: { fullName: true } },
      },
    }),
  ]);
  const minutes = (at: Date) => Math.round((at.getTime() - dayStart) / 60_000);
  const columns = new Map<string, CalendarDoctor>();
  const column = (doctorId: string) => {
    let entry = columns.get(doctorId);
    if (!entry) {
      const d = doctors.find((x) => x.id === doctorId)!;
      entry = { id: d.id, nameAr: d.nameAr, nameEn: d.nameEn, photoUrl: d.photoUrl, periods: [], appointments: [] };
      columns.set(doctorId, entry);
    }
    return entry;
  };
  for (const s of sessions) {
    if (s.status === "closed" && !appointments.some((a) => a.doctorId === s.doctorId)) continue;
    column(s.doctorId).periods.push({ startMinutes: s.startMinutes, endMinutes: s.endMinutes, status: s.status });
  }
  for (const a of appointments) {
    column(a.doctorId).appointments.push({
      id: a.id,
      referenceCode: a.referenceCode,
      doctorId: a.doctorId,
      patientName: a.patient.fullName,
      bookingType: a.bookingType,
      status: a.status,
      source: a.source,
      revisitFlag: a.revisitFlag,
      isOverride: a.isOverride,
      startMinutes: minutes(a.startAt),
      endMinutes: minutes(a.endAt),
      startAt: a.startAt,
    });
  }
  const order = new Map(doctors.map((d, i) => [d.id, (d.isActive ? 0 : 10_000) + i]));
  return [...columns.values()].sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

export type QueueItem = {
  id: string;
  referenceCode: string;
  time: string;
  patientName: string;
  patientPhone: string;
  doctor: { nameAr: string; nameEn: string | null };
  bookingType: BookingType;
  status: AppointmentStatus;
  revisitFlag: boolean;
};

/** Today's queue on the dashboard home: every appointment of the day, by time. */
export async function dayQueue(clinicId: string, date: string, timeZone: string): Promise<QueueItem[]> {
  const rows = await scopedDb(clinicId).appointment.findMany({
    where: { startAt: { gte: new Date(sessionInstant(date, 0, timeZone)), lt: new Date(sessionInstant(date, 1440, timeZone)) } },
    orderBy: [{ startAt: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      referenceCode: true,
      startAt: true,
      bookingType: true,
      status: true,
      revisitFlag: true,
      patient: { select: { fullName: true, phone: true } },
      doctor: { select: { nameAr: true, nameEn: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    referenceCode: r.referenceCode,
    time: zonedParts(r.startAt.getTime(), timeZone).time,
    patientName: r.patient.fullName,
    patientPhone: r.patient.phone,
    doctor: r.doctor,
    bookingType: r.bookingType,
    status: r.status,
    revisitFlag: r.revisitFlag,
  }));
}

// ---------------------------------------------------------------------------
// Appointment panel
// ---------------------------------------------------------------------------

export type HistoryEntry =
  | { kind: "event"; at: Date; actorName: string | null; event: "created" | "status" | "rescheduled"; fromStatus: AppointmentStatus | null; toStatus: AppointmentStatus | null; fromStartAt: Date | null; toStartAt: Date | null; reason: string | null }
  | { kind: "message"; at: Date; actorName: string | null; templateKey: string };

/** Everything the appointment panel shows, or null when the appointment is not this clinic's. */
export async function appointmentDetail(clinicId: string, appointmentId: string) {
  const db = scopedDb(clinicId);
  const row = await db.appointment.findFirst({
    where: { id: appointmentId },
    select: {
      id: true,
      referenceCode: true,
      bookingType: true,
      startAt: true,
      endAt: true,
      status: true,
      source: true,
      priceSnapshot: true,
      revisitFlag: true,
      isOverride: true,
      patientNote: true,
      internalNote: true,
      cancelReason: true,
      createdAt: true,
      createdById: true,
      patient: { select: { id: true, fullName: true, phone: true, preferredLocale: true } },
      doctor: { select: { id: true, nameAr: true, nameEn: true, photoUrl: true } },
      events: { orderBy: { createdAt: "asc" }, select: { kind: true, fromStatus: true, toStatus: true, fromStartAt: true, toStartAt: true, reason: true, actorId: true, createdAt: true } },
      messages: { orderBy: { sentAt: "asc" }, select: { templateKey: true, sentById: true, sentAt: true } },
    },
  });
  if (!row) return null;
  // Staff names come from the platform's user table (never through the clinic scope).
  const ids = [...new Set([row.createdById, ...row.events.map((e) => e.actorId), ...row.messages.map((m) => m.sentById)].filter((x): x is string => Boolean(x)))];
  const users = ids.length ? await unscopedDb.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = (id: string | null) => (id ? (users.find((u) => u.id === id)?.name ?? null) : null);
  const history: HistoryEntry[] = [
    ...row.events.map((e) => ({
      kind: "event" as const,
      at: e.createdAt,
      actorName: nameOf(e.actorId),
      event: e.kind,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      fromStartAt: e.fromStartAt,
      toStartAt: e.toStartAt,
      reason: e.reason,
    })),
    ...row.messages.map((m) => ({ kind: "message" as const, at: m.sentAt, actorName: nameOf(m.sentById), templateKey: m.templateKey })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const { events: _events, messages: _messages, ...appointment } = row;
  void _events;
  void _messages;
  return { ...appointment, createdByName: nameOf(row.createdById), actions: availableActions(row.status), history };
}

export type AppointmentDetail = NonNullable<Awaited<ReturnType<typeof appointmentDetail>>>;
