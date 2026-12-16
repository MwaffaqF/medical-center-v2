import "server-only";
import type { AppointmentStatus } from "@/generated/prisma/client";
import { PAYMENT_NOTE_MAX, VOID_REASON_MAX, balanceDue, canTakePayment } from "@/lib/cash";
import { MAX_MINOR } from "@/lib/money";
import { isValidDate } from "@/lib/time";
import { audit } from "@/server/audit/audit";
import { scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { clinicNow } from "@/server/reception/appointments";
import { CashError, cashErrorFromDb } from "./errors";

/**
 * Payments (Plan 6, Slice 1). Cash only, taken at reception against an appointment that is checked
 * in or completed. A payment counts in the clinic's cash day it was taken on; once a manager closes
 * that day its payments are locked (the database refuses any change) until the day is reopened.
 *
 * The clinic always comes from the caller's guard.
 */

export type CashViewer = { userId: string; role: "manager" | "receptionist" };

function cleanText(value: string | null | undefined, max: number): string | null {
  const text = (value ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return null;
  if (text.length > max) throw new CashError("text_too_long");
  return text;
}

async function withDbErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof CashError) throw error;
    throw cashErrorFromDb(error) ?? error;
  }
}

async function staffNames(ids: (string | null)[]): Promise<(id: string | null) => string | null> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  // Staff names come from the platform's user table (never through the clinic scope).
  const users = unique.length ? await unscopedDb.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } }) : [];
  return (id) => (id ? (users.find((u) => u.id === id)?.name ?? null) : null);
}

export async function isCashDayClosed(clinicId: string, date: string): Promise<boolean> {
  return (await scopedDb(clinicId).cashDayClosure.count({ where: { date } })) > 0;
}

// ---------------------------------------------------------------------------
// One appointment's payments (the appointment panel)
// ---------------------------------------------------------------------------

export type AppointmentPaymentRow = {
  id: string;
  amount: number;
  cashDate: string;
  receivedAt: Date;
  receivedById: string | null;
  receivedByName: string | null;
  note: string | null;
  voidedAt: Date | null;
  voidedByName: string | null;
  voidReason: string | null;
  /** The viewer may void it now (its day is open, and a receptionist only voids their own). */
  canVoid: boolean;
};

/** What the appointment panel's payment card shows, or null when the appointment is not this clinic's. */
export async function appointmentPayments(clinicId: string, appointmentId: string, viewer: CashViewer, timeZone: string, now: number = Date.now()) {
  const db = scopedDb(clinicId);
  const appointment = await db.appointment.findFirst({ where: { id: appointmentId }, select: { id: true, status: true, priceSnapshot: true } });
  if (!appointment) return null;
  const rows = await db.payment.findMany({
    where: { appointmentId },
    orderBy: { receivedAt: "asc" },
    select: { id: true, amount: true, cashDate: true, receivedAt: true, receivedById: true, note: true, voidedAt: true, voidedById: true, voidReason: true },
  });
  const days = [...new Set(rows.map((r) => r.cashDate))];
  const today = clinicNow(timeZone, now).date;
  const closed = new Set((await db.cashDayClosure.findMany({ where: { date: { in: [...days, today] } }, select: { date: true } })).map((c) => c.date));
  const nameOf = await staffNames(rows.flatMap((r) => [r.receivedById, r.voidedById]));
  const payments: AppointmentPaymentRow[] = rows.map((r) => ({
    id: r.id,
    amount: r.amount,
    cashDate: r.cashDate,
    receivedAt: r.receivedAt,
    receivedById: r.receivedById,
    receivedByName: nameOf(r.receivedById),
    note: r.note,
    voidedAt: r.voidedAt,
    voidedByName: nameOf(r.voidedById),
    voidReason: r.voidReason,
    canVoid: !r.voidedAt && !closed.has(r.cashDate) && (viewer.role === "manager" || r.receivedById === viewer.userId),
  }));
  const paid = payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
  return {
    status: appointment.status,
    price: appointment.priceSnapshot,
    paid,
    balance: balanceDue(appointment.priceSnapshot, paid),
    payments,
    /** Payments can be taken now: the status allows it and today's cash day is open. */
    canTake: canTakePayment(appointment.status) && !closed.has(today),
    todayClosed: closed.has(today),
  };
}

export type AppointmentPayments = NonNullable<Awaited<ReturnType<typeof appointmentPayments>>>;

// ---------------------------------------------------------------------------
// Taking and voiding a payment
// ---------------------------------------------------------------------------

/**
 * Records cash taken for an appointment, counted in the clinic's current cash day. Refuses an
 * appointment that is not checked in or completed, an amount above what is still owed (when the
 * appointment has a price), and a closed day.
 */
export async function recordPayment(
  actorId: string,
  clinicId: string,
  appointmentId: string,
  input: { amount: number; note?: string | null },
  opts: { timeZone: string; ip?: string | null; now?: number },
): Promise<string> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_MINOR) throw new CashError("amount_invalid");
  const note = cleanText(input.note, PAYMENT_NOTE_MAX);
  const now = opts.now ?? Date.now();
  const cashDate = clinicNow(opts.timeZone, now).date;
  const { id, status } = await withDbErrors(() =>
    scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
      const appointment = await tx.appointment.findFirst({ where: { id: appointmentId }, select: { status: true, priceSnapshot: true } });
      if (!appointment) throw new CashError("not_found");
      if (!canTakePayment(appointment.status)) throw new CashError("payment_not_allowed");
      if (appointment.priceSnapshot !== null) {
        const { _sum } = await tx.payment.aggregate({ where: { appointmentId, voidedAt: null }, _sum: { amount: true } });
        if (input.amount > (balanceDue(appointment.priceSnapshot, _sum.amount ?? 0) ?? 0)) throw new CashError("amount_over_balance");
      }
      const row = await tx.payment.create({
        data: { appointmentId, amount: input.amount, method: "cash", cashDate, receivedById: actorId, receivedAt: new Date(now), note },
        select: { id: true },
      });
      return { id: row.id, status: appointment.status as AppointmentStatus };
    }),
  );
  await audit({ actorId, clinicId, action: "payment.record", targetType: "Payment", targetId: id, after: { appointmentId, amount: input.amount, cashDate, note, status }, ip: opts.ip ?? null });
  return id;
}

/** Voids a payment of an open cash day. A receptionist voids only the payments they took. */
export async function voidPayment(viewer: CashViewer, clinicId: string, paymentId: string, reasonText: string, opts: { ip?: string | null; now?: number } = {}): Promise<void> {
  const reason = cleanText(reasonText, VOID_REASON_MAX);
  if (!reason) throw new CashError("void_reason_required");
  const at = new Date(opts.now ?? Date.now());
  const row = await withDbErrors(() =>
    scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
      const payment = await tx.payment.findFirst({ where: { id: paymentId }, select: { amount: true, appointmentId: true, cashDate: true, receivedById: true, voidedAt: true } });
      if (!payment) throw new CashError("not_found");
      if (payment.voidedAt) throw new CashError("invalid_transition");
      if (viewer.role !== "manager" && payment.receivedById !== viewer.userId) throw new CashError("forbidden");
      const { count } = await tx.payment.updateMany({ where: { id: paymentId, voidedAt: null }, data: { voidedAt: at, voidedById: viewer.userId, voidReason: reason } });
      if (count !== 1) throw new CashError("invalid_transition");
      return payment;
    }),
  );
  await audit({
    actorId: viewer.userId,
    clinicId,
    action: "payment.void",
    targetType: "Payment",
    targetId: paymentId,
    before: { amount: row.amount, appointmentId: row.appointmentId, cashDate: row.cashDate },
    after: { voided: true, reason },
    ip: opts.ip ?? null,
  });
}

// ---------------------------------------------------------------------------
// Closing and reopening a cash day (managers)
// ---------------------------------------------------------------------------

/**
 * Closes a cash day: its payments are locked and the day's total is kept. Today can be closed (at
 * the end of the day); a day that has not started cannot.
 */
export async function closeCashDay(actorId: string, clinicId: string, date: string, opts: { timeZone: string; ip?: string | null; now?: number }): Promise<{ total: number; paymentCount: number }> {
  if (!isValidDate(date)) throw new CashError("date_invalid");
  const now = opts.now ?? Date.now();
  if (date > clinicNow(opts.timeZone, now).date) throw new CashError("day_in_future");
  const result = await withDbErrors(() =>
    scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
      if (await tx.cashDayClosure.count({ where: { date } })) throw new CashError("day_closed");
      // The insert takes the day's lock first, so the sum below sees every payment of the day.
      const closure = await tx.cashDayClosure.create({ data: { date, total: 0, paymentCount: 0, closedById: actorId, closedAt: new Date(now) }, select: { id: true } });
      const { _sum, _count } = await tx.payment.aggregate({ where: { cashDate: date, voidedAt: null }, _sum: { amount: true }, _count: { _all: true } });
      const totals = { total: _sum.amount ?? 0, paymentCount: _count._all };
      await tx.cashDayClosure.updateMany({ where: { id: closure.id }, data: totals });
      return totals;
    }),
  );
  await audit({ actorId, clinicId, action: "cash.close_day", targetType: "CashDayClosure", targetId: date, after: result, ip: opts.ip ?? null });
  return result;
}

/** Reopens a closed cash day so its payments can be corrected. Logged with the closing it undoes. */
export async function reopenCashDay(actorId: string, clinicId: string, date: string, opts: { ip?: string | null } = {}): Promise<void> {
  if (!isValidDate(date)) throw new CashError("date_invalid");
  const db = scopedDb(clinicId);
  const closure = await db.cashDayClosure.findFirst({ where: { date }, select: { id: true, total: true, paymentCount: true, closedById: true, closedAt: true } });
  if (!closure) throw new CashError("day_not_closed");
  const { count } = await db.cashDayClosure.deleteMany({ where: { id: closure.id } });
  if (count !== 1) throw new CashError("day_not_closed");
  await audit({
    actorId,
    clinicId,
    action: "cash.reopen_day",
    targetType: "CashDayClosure",
    targetId: date,
    before: { total: closure.total, paymentCount: closure.paymentCount, closedById: closure.closedById, closedAt: closure.closedAt.toISOString() },
    ip: opts.ip ?? null,
  });
}
