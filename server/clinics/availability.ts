import "server-only";
import { addDays, daysBetween, isValidDate, isValidTime, minutesToTime, timeToMinutes, todayIn, weekStart, zonedParts } from "@/lib/time";
import { type BusyRange, computeSlots, sessionInstant, type SlotSession } from "@/lib/slots";
import { audit } from "@/server/audit/audit";
import { blockingAppointments } from "@/server/clinics/appointments";
import { getDoctor } from "@/server/clinics/doctors";
import { assertStaff } from "@/server/clinics/staff";
import { scopedDb, unscopedDb } from "@/server/db/client";

/**
 * Doctors' availability sessions (dashboard → Availability). Managers and receptionists plan; the
 * clinic always comes from the caller's guard and every query goes through `scopedDb`. Dates and
 * times are the clinic's local time; the database refuses overlapping sessions of one doctor.
 */

export type AvailabilityErrorCode =
  | "date_invalid"
  | "date_in_past"
  | "time_invalid"
  | "end_before_start"
  | "time_off_step"
  | "session_overlaps"
  | "same_week"
  | "has_appointments"
  | "text_too_long"
  | "not_found";

/** A booked appointment that a change to a session would leave outside the doctor's hours. */
export type AffectedAppointment = { id: string; code: string; name: string; phone: string; time: string };

export class AvailabilityError extends Error {
  constructor(
    readonly code: AvailabilityErrorCode,
    readonly field?: string,
    readonly affected?: AffectedAppointment[],
  ) {
    super(field ? `${code}:${field}` : code);
    this.name = "AvailabilityError";
  }
}

export type SessionView = { id: string; doctorId: string; date: string; start: string; end: string; status: "open" | "closed"; note: string | null };

type Raw = Record<string, string | undefined>;

/** The clinic's planning settings: its time zone, time step and today's local date. */
export async function planningRules(clinicId: string, now = Date.now()) {
  const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timeZone: true, slotStepMinutes: true } });
  return { timeZone: clinic.timeZone, stepMinutes: clinic.slotStepMinutes, today: todayIn(clinic.timeZone, now) };
}

function view(row: { id: string; doctorId: string; date: string; startMinutes: number; endMinutes: number; status: "open" | "closed"; note: string | null }): SessionView {
  return { id: row.id, doctorId: row.doctorId, date: row.date, start: minutesToTime(row.startMinutes), end: minutesToTime(row.endMinutes % 1440), status: row.status, note: row.note };
}

const SESSION_SELECT = { id: true, doctorId: true, date: true, startMinutes: true, endMinutes: true, status: true, note: true } as const;

/** The seven days (Saturday first) of the week that contains `date`, with each day's sessions. */
export async function listWeek(clinicId: string, doctorId: string, date: string) {
  const first = weekStart(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const rows = await scopedDb(clinicId).availabilitySession.findMany({
    where: { doctorId, date: { gte: days[0], lte: days[6] } },
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
    select: SESSION_SELECT,
  });
  return days.map((day) => ({ date: day, sessions: rows.filter((r) => r.date === day).map(view) }));
}

async function getSession(clinicId: string, id: string) {
  const row = await scopedDb(clinicId).availabilitySession.findFirst({ where: { id }, select: SESSION_SELECT });
  if (!row) throw new AvailabilityError("not_found");
  return row;
}

function parseTimes(raw: Raw, stepMinutes: number) {
  const start = (raw.start ?? "").trim();
  const end = (raw.end ?? "").trim();
  if (!isValidTime(start)) throw new AvailabilityError("time_invalid", "start");
  if (!isValidTime(end)) throw new AvailabilityError("time_invalid", "end");
  const startMinutes = timeToMinutes(start);
  const endMinutes = timeToMinutes(end);
  if (endMinutes <= startMinutes) throw new AvailabilityError("end_before_start", "end");
  if (startMinutes % stepMinutes !== 0) throw new AvailabilityError("time_off_step", "start");
  if (endMinutes % stepMinutes !== 0) throw new AvailabilityError("time_off_step", "end");
  const note = (raw.note ?? "").trim().replace(/\s+/g, " ");
  if (note.length > 300) throw new AvailabilityError("text_too_long", "note");
  return { startMinutes, endMinutes, note: note || null };
}

/** Postgres refused the row because it overlaps another session (exclusion constraint). */
function isOverlap(error: unknown): boolean {
  const text = `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
  return text.includes("AvailabilitySession_no_overlap") || text.includes("23P01");
}

async function assertNoOverlap(clinicId: string, doctorId: string, date: string, startMinutes: number, endMinutes: number, exceptId?: string) {
  const clash = await scopedDb(clinicId).availabilitySession.findFirst({
    where: { doctorId, date, startMinutes: { lt: endMinutes }, endMinutes: { gt: startMinutes }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new AvailabilityError("session_overlaps", "start");
}

async function saveRow<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    // Two people adding the same time at once: the database refuses the second.
    if (isOverlap(error)) throw new AvailabilityError("session_overlaps", "start");
    throw error;
  }
}

export async function createSession(actorId: string, clinicId: string, raw: Raw, ip: string | null): Promise<string> {
  await assertStaff(actorId, clinicId);
  const rules = await planningRules(clinicId);
  const doctorId = (raw.doctorId ?? "").trim();
  await getDoctor(clinicId, doctorId).catch(() => {
    throw new AvailabilityError("not_found", "doctorId");
  });
  const date = (raw.date ?? "").trim();
  if (!isValidDate(date)) throw new AvailabilityError("date_invalid", "date");
  if (date < rules.today) throw new AvailabilityError("date_in_past", "date");
  const times = parseTimes(raw, rules.stepMinutes);
  await assertNoOverlap(clinicId, doctorId, date, times.startMinutes, times.endMinutes);
  const { id } = await saveRow(() => scopedDb(clinicId).availabilitySession.create({ data: { doctorId, date, ...times }, select: { id: true } }));
  await audit({ actorId, clinicId, action: "availability.created", targetType: "AvailabilitySession", targetId: id, after: { doctorId, date, start: raw.start, end: raw.end, note: times.note }, ip });
  return id;
}

/** Sessions on past dates are history: they cannot be changed or deleted. */
async function getChangeable(clinicId: string, id: string) {
  const [row, rules] = await Promise.all([getSession(clinicId, id), planningRules(clinicId)]);
  if (row.date < rules.today) throw new AvailabilityError("date_in_past");
  return { row, rules };
}

/**
 * Booked appointments inside the session that would fall outside it after the change: all of them
 * when the session is closed or deleted, or those outside `keep` when its times change. Unless the
 * planner has confirmed, the change is refused with the list so they can warn the patients first.
 */
async function checkAffected(
  clinicId: string,
  row: { doctorId: string; date: string; startMinutes: number; endMinutes: number },
  timeZone: string,
  confirmed: boolean,
  keep?: { startMinutes: number; endMinutes: number },
): Promise<string[]> {
  const from = sessionInstant(row.date, row.startMinutes, timeZone);
  const to = sessionInstant(row.date, row.endMinutes, timeZone);
  const booked = await blockingAppointments(clinicId, row.doctorId, new Date(from), new Date(to));
  const outside = keep
    ? booked.filter((a) => a.startAt.getTime() < sessionInstant(row.date, keep.startMinutes, timeZone) || a.endAt.getTime() > sessionInstant(row.date, keep.endMinutes, timeZone))
    : booked;
  if (outside.length > 0 && !confirmed) {
    throw new AvailabilityError(
      "has_appointments",
      undefined,
      outside.map((a) => ({ id: a.id, code: a.referenceCode, name: a.patientName, phone: a.patientPhone, time: zonedParts(a.startAt.getTime(), timeZone).time })),
    );
  }
  return outside.map((a) => a.id);
}

export async function updateSession(actorId: string, clinicId: string, id: string, raw: Raw, ip: string | null, confirmed = false): Promise<void> {
  await assertStaff(actorId, clinicId);
  const { row, rules } = await getChangeable(clinicId, id);
  const times = parseTimes(raw, rules.stepMinutes);
  if (times.startMinutes === row.startMinutes && times.endMinutes === row.endMinutes && times.note === row.note) return;
  await assertNoOverlap(clinicId, row.doctorId, row.date, times.startMinutes, times.endMinutes, id);
  const affected = row.status === "open" ? await checkAffected(clinicId, row, rules.timeZone, confirmed, times) : [];
  await saveRow(() => scopedDb(clinicId).availabilitySession.update({ where: { id }, data: times }));
  await audit({
    actorId,
    clinicId,
    action: "availability.updated",
    targetType: "AvailabilitySession",
    targetId: id,
    before: { start: minutesToTime(row.startMinutes), end: minutesToTime(row.endMinutes % 1440), note: row.note },
    after: { start: raw.start, end: raw.end, note: times.note, ...(affected.length ? { affectedAppointmentIds: affected } : {}) },
    ip,
  });
}

export async function setSessionStatus(actorId: string, clinicId: string, id: string, status: "open" | "closed", ip: string | null, confirmed = false): Promise<void> {
  await assertStaff(actorId, clinicId);
  const { row, rules } = await getChangeable(clinicId, id);
  if (row.status === status) return;
  const affected = status === "closed" ? await checkAffected(clinicId, row, rules.timeZone, confirmed) : [];
  await scopedDb(clinicId).availabilitySession.update({ where: { id }, data: { status } });
  await audit({
    actorId,
    clinicId,
    action: status === "closed" ? "availability.closed" : "availability.reopened",
    targetType: "AvailabilitySession",
    targetId: id,
    ...(affected.length ? { after: { affectedAppointmentIds: affected } } : {}),
    ip,
  });
}

export async function deleteSession(actorId: string, clinicId: string, id: string, ip: string | null, confirmed = false): Promise<void> {
  await assertStaff(actorId, clinicId);
  const { row, rules } = await getChangeable(clinicId, id);
  const affected = row.status === "open" ? await checkAffected(clinicId, row, rules.timeZone, confirmed) : [];
  await scopedDb(clinicId).availabilitySession.delete({ where: { id } });
  await audit({
    actorId,
    clinicId,
    action: "availability.deleted",
    targetType: "AvailabilitySession",
    targetId: id,
    before: { doctorId: row.doctorId, date: row.date, start: minutesToTime(row.startMinutes), end: minutesToTime(row.endMinutes % 1440) },
    ...(affected.length ? { after: { affectedAppointmentIds: affected } } : {}),
    ip,
  });
}

/**
 * Free start times for one booking type, per day, as reception sees them: from now on, with no
 * booking window, leaving out the doctor's booked times.
 */
export async function freeTimes(
  clinicId: string,
  doctorId: string,
  days: { date: string; sessions: SessionView[] }[],
  durationMinutes: number,
  now = Date.now(),
): Promise<Record<string, string[]>> {
  const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timeZone: true, slotStepMinutes: true } });
  const sessions: SlotSession[] = days.flatMap((d) =>
    d.sessions.map((s) => ({ id: s.id, date: s.date, startMinutes: timeToMinutes(s.start), endMinutes: s.end === "00:00" ? 1440 : timeToMinutes(s.end), status: s.status })),
  );
  const busy: BusyRange[] =
    days.length === 0
      ? []
      : (
          await blockingAppointments(
            clinicId,
            doctorId,
            new Date(sessionInstant(days[0].date, 0, clinic.timeZone)),
            new Date(sessionInstant(days[days.length - 1].date, 1440, clinic.timeZone)),
          )
        ).map((a) => ({ startAt: a.startAt.getTime(), endAt: a.endAt.getTime() }));
  const slots = computeSlots(sessions, busy, {
    timeZone: clinic.timeZone,
    durationMinutes,
    stepMinutes: clinic.slotStepMinutes,
    minLeadMinutes: 0,
    maxAdvanceDays: null,
    now,
  });
  const out: Record<string, string[]> = Object.fromEntries(days.map((d) => [d.date, []]));
  for (const slot of slots) out[slot.date]?.push(slot.time);
  return out;
}


export type CopySkipReason = "date_in_past" | "session_overlaps" | "doctor_inactive";
export type CopyItem = { doctorId: string; date: string; start: string; end: string; note: string | null };
export type CopyPlan = { fromWeek: string; toWeek: string; planned: CopyItem[]; skipped: (CopyItem & { reason: CopySkipReason })[] };

/**
 * Copies the open sessions of one week into another, for one doctor or every doctor. With
 * `dryRun` nothing is saved: the planner reviews the list first, then copies. Sessions on past
 * days, that overlap existing ones, or of hidden doctors are skipped, each with its reason.
 */
export async function copyWeek(
  actorId: string,
  clinicId: string,
  input: { fromWeek: string; toWeek: string; doctorId?: string; dryRun: boolean },
  ip: string | null,
): Promise<CopyPlan> {
  await assertStaff(actorId, clinicId);
  if (!isValidDate(input.fromWeek)) throw new AvailabilityError("date_invalid", "fromWeek");
  if (!isValidDate(input.toWeek)) throw new AvailabilityError("date_invalid", "toWeek");
  const fromWeek = weekStart(input.fromWeek);
  const toWeek = weekStart(input.toWeek);
  if (fromWeek === toWeek) throw new AvailabilityError("same_week", "toWeek");
  const shift = daysBetween(fromWeek, toWeek);
  const db = scopedDb(clinicId);
  if (input.doctorId) {
    await getDoctor(clinicId, input.doctorId).catch(() => {
      throw new AvailabilityError("not_found", "doctorId");
    });
  }
  const scope = input.doctorId ? { doctorId: input.doctorId } : {};
  const [rules, source, existing, doctors] = await Promise.all([
    planningRules(clinicId),
    db.availabilitySession.findMany({
      where: { ...scope, status: "open", date: { gte: fromWeek, lte: addDays(fromWeek, 6) } },
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
      select: SESSION_SELECT,
    }),
    db.availabilitySession.findMany({ where: { ...scope, date: { gte: toWeek, lte: addDays(toWeek, 6) } }, select: SESSION_SELECT }),
    db.doctor.findMany({ where: { isActive: true }, select: { id: true } }),
  ]);
  const active = new Set(doctors.map((d) => d.id));

  type Row = { doctorId: string; date: string; startMinutes: number; endMinutes: number; note: string | null };
  const taken: Row[] = [...existing];
  const toCreate: Row[] = [];
  const plan: CopyPlan = { fromWeek, toWeek, planned: [], skipped: [] };
  for (const s of source) {
    const row: Row = { doctorId: s.doctorId, date: addDays(s.date, shift), startMinutes: s.startMinutes, endMinutes: s.endMinutes, note: s.note };
    const item: CopyItem = { doctorId: row.doctorId, date: row.date, start: minutesToTime(row.startMinutes), end: minutesToTime(row.endMinutes % 1440), note: row.note };
    const clash = taken.some((e) => e.doctorId === row.doctorId && e.date === row.date && e.startMinutes < row.endMinutes && row.startMinutes < e.endMinutes);
    if (!active.has(row.doctorId)) plan.skipped.push({ ...item, reason: "doctor_inactive" });
    else if (row.date < rules.today) plan.skipped.push({ ...item, reason: "date_in_past" });
    else if (clash) plan.skipped.push({ ...item, reason: "session_overlaps" });
    else {
      plan.planned.push(item);
      toCreate.push(row);
      taken.push(row);
    }
  }

  if (!input.dryRun && toCreate.length > 0) {
    // One statement: if someone added a clashing session meanwhile, nothing is copied.
    await saveRow(() => db.availabilitySession.createMany({ data: toCreate }));
    await audit({
      actorId,
      clinicId,
      action: "availability.week_copied",
      targetType: "AvailabilitySession",
      targetId: input.doctorId ?? null,
      after: { fromWeek, toWeek, doctorId: input.doctorId ?? null, created: toCreate.length, skipped: plan.skipped.length },
      ip,
    });
  }
  return plan;
}
