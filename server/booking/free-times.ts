import "server-only";
import type { BookingType } from "@/generated/prisma/client";
import { computeSlots, sessionInstant, type Slot } from "@/lib/slots";
import { addDays, isValidDate, todayIn } from "@/lib/time";
import { BLOCKING_STATUSES } from "@/server/clinics/appointments";
import { scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";

/**
 * Free times for the website's booking steps, under the clinic's public rules (minimum notice and
 * booking window). The same function re-checks a time inside the booking transaction (design §5.3).
 */

export type BookingRules = { timeZone: string; countryCode: string; slotStepMinutes: number; minLeadMinutes: number; maxAdvanceDays: number };

export async function bookingRules(clinicId: string): Promise<BookingRules> {
  return unscopedDb.clinic.findUniqueOrThrow({
    where: { id: clinicId },
    select: { timeZone: true, countryCode: true, slotStepMinutes: true, minLeadMinutes: true, maxAdvanceDays: true },
  });
}

type SlotDb = Pick<ScopedTransactionClient, "availabilitySession" | "appointment" | "doctorService" | "doctor">;

export type DoctorSlots = { durationMinutes: number; price: number | null; slots: Slot[] };

/**
 * The doctor's free times for one booking type from `from` to `to` (clinic dates, inclusive), or
 * null when the doctor is hidden or does not offer the type.
 */
export async function doctorSlots(
  db: SlotDb,
  rules: BookingRules,
  doctorId: string,
  bookingType: BookingType,
  from: string,
  to: string,
  now: number,
): Promise<DoctorSlots | null> {
  const doctor = await db.doctor.findFirst({
    where: { id: doctorId, isActive: true },
    select: { services: { where: { bookingType, isActive: true }, select: { durationMinutes: true, price: true } } },
  });
  const service = doctor?.services[0];
  if (!service) return null;
  const [sessions, booked] = await Promise.all([
    db.availabilitySession.findMany({
      where: { doctorId, status: "open", date: { gte: from, lte: to } },
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
      select: { id: true, date: true, startMinutes: true, endMinutes: true, status: true },
    }),
    db.appointment.findMany({
      where: {
        doctorId,
        status: { in: [...BLOCKING_STATUSES] },
        endAt: { gt: new Date(sessionInstant(from, 0, rules.timeZone)) },
        startAt: { lt: new Date(sessionInstant(to, 1440, rules.timeZone)) },
      },
      select: { startAt: true, endAt: true },
    }),
  ]);
  const slots = computeSlots(
    sessions,
    booked.map((b) => ({ startAt: b.startAt.getTime(), endAt: b.endAt.getTime() })),
    {
      timeZone: rules.timeZone,
      durationMinutes: service.durationMinutes,
      stepMinutes: rules.slotStepMinutes,
      minLeadMinutes: rules.minLeadMinutes,
      maxAdvanceDays: rules.maxAdvanceDays,
      now,
    },
  );
  return { durationMinutes: service.durationMinutes, price: service.price, slots };
}

export type FreeTime = { time: string; startAt: number };

export type MonthFreeTimes = {
  /** "YYYY-MM" shown. */
  month: string;
  /** The first and last months a visitor can move to (the booking window). */
  firstMonth: string;
  lastMonth: string;
  /** Clinic dates with at least one free time, each with its times in order. */
  days: Record<string, FreeTime[]>;
  /** False when the doctor has no free time at all in the booking window: offer a call-back request. */
  hasAny: boolean;
};

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * One month of the doctor's free times. With no month (or one outside the window) it opens on the
 * month of the first free time, so a visitor never lands on an empty month first.
 */
export async function monthFreeTimes(
  clinicId: string,
  doctorId: string,
  bookingType: BookingType,
  month: string | null,
  now: number = Date.now(),
): Promise<MonthFreeTimes | null> {
  const rules = await bookingRules(clinicId);
  const today = todayIn(rules.timeZone, now);
  const last = addDays(today, rules.maxAdvanceDays);
  const firstMonth = today.slice(0, 7);
  const lastMonth = last.slice(0, 7);
  const all = await doctorSlots(scopedDb(clinicId), rules, doctorId, bookingType, today, last, now);
  if (!all) return null;
  const firstSlot = all.slots[0];
  let shown = month && MONTH_RE.test(month) && month >= firstMonth && month <= lastMonth ? month : (firstSlot?.date.slice(0, 7) ?? firstMonth);
  if (!isValidDate(`${shown}-01`)) shown = firstMonth;
  const end = monthEnd(shown);
  const days: Record<string, FreeTime[]> = {};
  for (const slot of all.slots) {
    if (slot.date < `${shown}-01` || slot.date > end) continue;
    (days[slot.date] ??= []).push({ time: slot.time, startAt: slot.startAt });
  }
  return { month: shown, firstMonth, lastMonth, days, hasAny: all.slots.length > 0 };
}
