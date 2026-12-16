import "server-only";
import type { BookingType } from "@/generated/prisma/client";
import { addDays } from "@/lib/time";
import { zonedParts } from "@/lib/time";
import { scopedDb, unscopedDb } from "@/server/db/client";
import type { CashViewer } from "./payments";

/**
 * The daily cash report (Plan 6, Slice 1; v1 spec §11.11): the cash taken on one day, by
 * receptionist and by doctor, with the list of payments. Managers see everyone's payments;
 * a receptionist sees only the payments they took.
 */

export type CashReportPayment = {
  id: string;
  appointmentId: string;
  referenceCode: string;
  /** HH:MM in the clinic's time zone. */
  time: string;
  receivedAt: Date;
  patientName: string;
  doctor: { id: string; nameAr: string; nameEn: string | null };
  bookingType: BookingType;
  amount: number;
  receivedById: string | null;
  receivedByName: string | null;
  note: string | null;
  voided: boolean;
  voidReason: string | null;
};

export type CashGroup = { id: string; total: number; count: number };

export type CashDayReport = {
  date: string;
  /** Only the viewer's own payments (a receptionist). */
  ownOnly: boolean;
  closure: { total: number; paymentCount: number; closedAt: Date; closedByName: string | null } | null;
  payments: CashReportPayment[];
  /** Voided payments are listed but never counted. */
  total: number;
  count: number;
  byReceiver: (CashGroup & { name: string | null })[];
  byDoctor: (CashGroup & { nameAr: string; nameEn: string | null })[];
};

function group<T extends { id: string }>(items: { key: T; amount: number }[]): (T & { total: number; count: number })[] {
  const map = new Map<string, T & { total: number; count: number }>();
  for (const { key, amount } of items) {
    const entry = map.get(key.id) ?? { ...key, total: 0, count: 0 };
    entry.total += amount;
    entry.count += 1;
    map.set(key.id, entry);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export async function cashDayReport(clinicId: string, date: string, viewer: CashViewer, timeZone: string): Promise<CashDayReport> {
  const db = scopedDb(clinicId);
  const ownOnly = viewer.role !== "manager";
  const [rows, closure] = await Promise.all([
    db.payment.findMany({
      where: { cashDate: date, ...(ownOnly ? { receivedById: viewer.userId } : {}) },
      orderBy: [{ receivedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        appointmentId: true,
        amount: true,
        receivedAt: true,
        receivedById: true,
        note: true,
        voidedAt: true,
        voidReason: true,
        appointment: {
          select: {
            referenceCode: true,
            bookingType: true,
            patient: { select: { fullName: true } },
            doctor: { select: { id: true, nameAr: true, nameEn: true } },
          },
        },
      },
    }),
    db.cashDayClosure.findFirst({ where: { date }, select: { total: true, paymentCount: true, closedAt: true, closedById: true } }),
  ]);
  const ids = [...new Set([...rows.map((r) => r.receivedById), closure?.closedById ?? null].filter((x): x is string => Boolean(x)))];
  const users = ids.length ? await unscopedDb.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = (id: string | null) => (id ? (users.find((u) => u.id === id)?.name ?? null) : null);

  const payments: CashReportPayment[] = rows.map((r) => ({
    id: r.id,
    appointmentId: r.appointmentId,
    referenceCode: r.appointment.referenceCode,
    time: zonedParts(r.receivedAt.getTime(), timeZone).time,
    receivedAt: r.receivedAt,
    patientName: r.appointment.patient.fullName,
    doctor: r.appointment.doctor,
    bookingType: r.appointment.bookingType,
    amount: r.amount,
    receivedById: r.receivedById,
    receivedByName: nameOf(r.receivedById),
    note: r.note,
    voided: r.voidedAt !== null,
    voidReason: r.voidReason,
  }));
  const counted = payments.filter((p) => !p.voided);
  return {
    date,
    ownOnly,
    closure: closure ? { total: closure.total, paymentCount: closure.paymentCount, closedAt: closure.closedAt, closedByName: nameOf(closure.closedById) } : null,
    payments,
    total: counted.reduce((sum, p) => sum + p.amount, 0),
    count: counted.length,
    byReceiver: group(counted.map((p) => ({ key: { id: p.receivedById ?? "-", name: p.receivedByName }, amount: p.amount }))),
    byDoctor: group(counted.map((p) => ({ key: { id: p.doctor.id, nameAr: p.doctor.nameAr, nameEn: p.doctor.nameEn }, amount: p.amount }))),
  };
}

/**
 * Days before `today` (within `days` days back) that have payments but were never closed, newest
 * first: a reminder for managers.
 */
export async function unclosedCashDays(clinicId: string, today: string, days = 31): Promise<string[]> {
  const db = scopedDb(clinicId);
  const from = addDays(today, -days);
  const [withPayments, closed] = await Promise.all([
    db.payment.groupBy({ by: ["cashDate"], where: { cashDate: { gte: from, lt: today }, voidedAt: null } }),
    db.cashDayClosure.findMany({ where: { date: { gte: from, lt: today } }, select: { date: true } }),
  ]);
  const closedSet = new Set(closed.map((c) => c.date));
  return withPayments
    .map((g) => g.cashDate)
    .filter((d) => !closedSet.has(d))
    .sort()
    .reverse();
}
