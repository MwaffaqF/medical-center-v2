import "server-only";
import type { AppointmentStatus, BookingSource, BookingType } from "@/generated/prisma/client";
import { daysBetween, isValidDate } from "@/lib/time";
import { sessionInstant } from "@/lib/slots";
import { scopedDb } from "@/server/db/client";
import { CashError } from "./errors";

/**
 * The appointments summary for managers (Plan 6, Slice 2; v1 spec §11.11): for a range of days,
 * appointments counted by status, doctor, specialty, type and source, the no-show rate, and the
 * cash taken in the same days. Appointments count on their own day (the clinic's time zone);
 * cash counts on the day it was taken, as on the daily cash report.
 */

/** The longest range one summary covers. */
export const SUMMARY_MAX_DAYS = 366;

export const SUMMARY_STATUSES = ["pending", "confirmed", "checked_in", "completed", "no_show", "cancelled"] as const satisfies readonly AppointmentStatus[];
export const SUMMARY_TYPES = ["visit", "revisit", "session"] as const satisfies readonly BookingType[];
export const SUMMARY_SOURCES = ["website", "whatsapp", "phone", "walk_in"] as const satisfies readonly BookingSource[];

export type StatusCounts = Record<AppointmentStatus, number>;

export type SummaryRow = {
  id: string;
  nameAr: string | null;
  nameEn: string | null;
  total: number;
  counts: StatusCounts;
  /** No-shows ÷ (completed + no-shows); null when neither happened. */
  noShowRate: number | null;
  /** Cash taken in the range (doctors and specialties only). */
  cash: number;
};

export type AppointmentsSummary = {
  from: string;
  to: string;
  total: number;
  counts: StatusCounts;
  noShowRate: number | null;
  cash: number;
  byDoctor: SummaryRow[];
  /** By the doctor's main specialty (or their first one); id "none" for doctors without one. */
  bySpecialty: SummaryRow[];
  byType: { key: BookingType; total: number; counts: StatusCounts }[];
  bySource: { key: BookingSource; total: number; counts: StatusCounts }[];
};

const emptyCounts = (): StatusCounts => ({ pending: 0, confirmed: 0, checked_in: 0, completed: 0, no_show: 0, cancelled: 0 });

export function noShowRate(counts: Pick<StatusCounts, "completed" | "no_show">): number | null {
  const seen = counts.completed + counts.no_show;
  return seen === 0 ? null : counts.no_show / seen;
}

/** Checks a range: two valid days, in order, at most SUMMARY_MAX_DAYS long. */
export function checkRange(from: string, to: string): void {
  if (!isValidDate(from) || !isValidDate(to) || from > to) throw new CashError("date_invalid");
  if (daysBetween(from, to) + 1 > SUMMARY_MAX_DAYS) throw new CashError("range_too_long");
}

export async function appointmentsSummary(clinicId: string, from: string, to: string, timeZone: string): Promise<AppointmentsSummary> {
  checkRange(from, to);
  const db = scopedDb(clinicId);
  const start = new Date(sessionInstant(from, 0, timeZone));
  const end = new Date(sessionInstant(to, 1440, timeZone));
  const [appointments, payments, doctors] = await Promise.all([
    db.appointment.findMany({ where: { startAt: { gte: start, lt: end } }, select: { doctorId: true, status: true, bookingType: true, source: true } }),
    db.payment.findMany({ where: { cashDate: { gte: from, lte: to }, voidedAt: null }, select: { amount: true, appointment: { select: { doctorId: true } } } }),
    db.doctor.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        specialties: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], take: 1, select: { specialty: { select: { id: true, nameAr: true, nameEn: true } } } },
      },
    }),
  ]);

  const doctorOf = new Map(doctors.map((d) => [d.id, d]));
  const specialtyOf = (doctorId: string) => doctorOf.get(doctorId)?.specialties[0]?.specialty ?? null;

  const rows = new Map<string, SummaryRow>();
  const row = (kind: "doctor" | "specialty", id: string, nameAr: string | null, nameEn: string | null) => {
    const key = `${kind}:${id}`;
    let entry = rows.get(key);
    if (!entry) {
      entry = { id, nameAr, nameEn, total: 0, counts: emptyCounts(), noShowRate: null, cash: 0 };
      rows.set(key, entry);
    }
    return entry;
  };
  const doctorRow = (doctorId: string) => {
    const d = doctorOf.get(doctorId);
    return row("doctor", doctorId, d?.nameAr ?? null, d?.nameEn ?? null);
  };
  const specialtyRow = (doctorId: string) => {
    const s = specialtyOf(doctorId);
    return s ? row("specialty", s.id, s.nameAr, s.nameEn) : row("specialty", "none", null, null);
  };

  const counts = emptyCounts();
  const byType = new Map(SUMMARY_TYPES.map((k) => [k, { key: k, total: 0, counts: emptyCounts() }]));
  const bySource = new Map(SUMMARY_SOURCES.map((k) => [k, { key: k, total: 0, counts: emptyCounts() }]));
  for (const a of appointments) {
    counts[a.status] += 1;
    for (const r of [doctorRow(a.doctorId), specialtyRow(a.doctorId), byType.get(a.bookingType)!, bySource.get(a.source)!]) {
      r.total += 1;
      r.counts[a.status] += 1;
    }
  }
  let cash = 0;
  for (const p of payments) {
    cash += p.amount;
    doctorRow(p.appointment.doctorId).cash += p.amount;
    specialtyRow(p.appointment.doctorId).cash += p.amount;
  }

  const order = new Map(doctors.map((d, i) => [d.id, i]));
  const all = [...rows.entries()].map(([key, r]) => ({ key, r: { ...r, noShowRate: noShowRate(r.counts) } }));
  return {
    from,
    to,
    total: appointments.length,
    counts,
    noShowRate: noShowRate(counts),
    cash,
    byDoctor: all
      .filter((x) => x.key.startsWith("doctor:"))
      .map((x) => x.r)
      .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)),
    bySpecialty: all
      .filter((x) => x.key.startsWith("specialty:"))
      .map((x) => x.r)
      .sort((a, b) => (a.id === "none" ? 1 : b.id === "none" ? -1 : b.total - a.total)),
    byType: [...byType.values()].filter((r) => r.total > 0),
    bySource: [...bySource.values()].filter((r) => r.total > 0),
  };
}
