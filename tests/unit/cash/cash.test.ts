import { beforeEach, describe, expect, it } from "vitest";
import { balanceDue, canTakePayment } from "@/lib/cash";
import { zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { csvField, csvFileName, toCsv } from "@/server/cash/csv";
import { appointmentPayments, closeCashDay, recordPayment, reopenCashDay, voidPayment } from "@/server/cash/payments";
import { cashDayReport, unclosedCashDays } from "@/server/cash/report";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const DAY = "2027-03-10";
/** 10:00 on DAY in the clinic. */
const AT = zonedToUtc(DAY, "10:00", TZ);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, select: { userId: true } });
  const desk = await unscopedDb.user.create({ data: { name: "Rana", email: `rana-${clinic.id}@example.test`, passwordHash: "x" } });
  await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: desk.id, role: "receptionist" } });
  const desk2 = await unscopedDb.user.create({ data: { name: "Omar", email: `omar-${clinic.id}@example.test`, passwordHash: "x" } });
  await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: desk2.id, role: "receptionist" } });
  const doctor = await makeDoctor(clinic.id);
  const doctor2 = await makeDoctor(clinic.id);
  const patient = await makePatient(clinic.id, { fullName: "سعاد" });
  const book = async (time: string, status: "pending" | "checked_in" | "completed" = "checked_in", opts: { price?: number | null; doctorId?: string } = {}) =>
    insertAppointment(clinic.id, {
      patientId: patient.id,
      doctorId: opts.doctorId ?? doctor.id,
      bookingType: "visit",
      startAt: new Date(zonedToUtc(DAY, time, TZ)),
      endAt: new Date(zonedToUtc(DAY, time, TZ) + 30 * 60_000),
      source: "phone",
      status,
      priceSnapshot: opts.price === undefined ? 15000 : opts.price,
    });
  return {
    clinic,
    other,
    managerId: manager.userId,
    deskId: desk.id,
    desk2Id: desk2.id,
    doctor,
    doctor2,
    book,
    asManager: { userId: manager.userId, role: "manager" as const },
    asDesk: { userId: desk.id, role: "receptionist" as const },
    asDesk2: { userId: desk2.id, role: "receptionist" as const },
  };
}

const pay = (actorId: string, clinicId: string, id: string, amount: number, note?: string, now = AT) => recordPayment(actorId, clinicId, id, { amount, note }, { timeZone: TZ, now });

describe("lib/cash", () => {
  it("takes payments only from checked-in or completed appointments", () => {
    expect(canTakePayment("checked_in")).toBe(true);
    expect(canTakePayment("completed")).toBe(true);
    for (const s of ["pending", "confirmed", "no_show", "cancelled"]) expect(canTakePayment(s)).toBe(false);
  });
  it("computes what is left to pay", () => {
    expect(balanceDue(15000, 5000)).toBe(10000);
    expect(balanceDue(15000, 20000)).toBe(0);
    expect(balanceDue(null, 5000)).toBeNull();
  });
});

describe("recordPayment", () => {
  it("records cash in the clinic's day, audited, and shows it on the appointment", async () => {
    const { clinic, deskId, asDesk, book } = await setup();
    const { id } = await book("09:00");
    // 23:30 UTC on the 9th is already the 10th in Damascus (UTC+3).
    const lateUtc = Date.UTC(2027, 2, 9, 23, 30);
    const paymentId = await pay(deskId, clinic.id, id, 10000, "  خصم للعائلة ", lateUtc);
    const row = await unscopedDb.payment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(row).toMatchObject({ amount: 10000, cashDate: DAY, receivedById: deskId, note: "خصم للعائلة", method: "cash" });
    expect(await unscopedDb.auditLog.count({ where: { targetId: paymentId, action: "payment.record" } })).toBe(1);

    const panel = await appointmentPayments(clinic.id, id, asDesk, TZ, AT);
    expect(panel).toMatchObject({ price: 15000, paid: 10000, balance: 5000, canTake: true });
    expect(panel!.payments[0]).toMatchObject({ amount: 10000, receivedByName: "Rana", canVoid: true });
  });

  it("refuses appointments that are not checked in or completed", async () => {
    const { clinic, deskId, book } = await setup();
    const { id } = await book("09:00", "pending");
    await expect(pay(deskId, clinic.id, id, 1000)).rejects.toMatchObject({ code: "payment_not_allowed" });
  });

  it("refuses a bad amount or more than what is left to pay", async () => {
    const { clinic, deskId, book } = await setup();
    const { id } = await book("09:00");
    await expect(pay(deskId, clinic.id, id, 0)).rejects.toMatchObject({ code: "amount_invalid" });
    await expect(pay(deskId, clinic.id, id, 1.5)).rejects.toMatchObject({ code: "amount_invalid" });
    await pay(deskId, clinic.id, id, 10000);
    await expect(pay(deskId, clinic.id, id, 5001)).rejects.toMatchObject({ code: "amount_over_balance" });
    await pay(deskId, clinic.id, id, 5000);
    // No price: any amount.
    const free = await book("10:00", "completed", { price: null });
    await pay(deskId, clinic.id, free.id, 999999);
  });

  it("never touches another clinic's appointment", async () => {
    const { clinic, other, deskId, asDesk, book } = await setup();
    const { id } = await book("09:00");
    await expect(pay(deskId, other.id, id, 1000)).rejects.toMatchObject({ code: "not_found" });
    expect(await appointmentPayments(other.id, id, asDesk, TZ)).toBeNull();
    const paymentId = await pay(deskId, clinic.id, id, 1000);
    await expect(voidPayment({ userId: deskId, role: "manager" }, other.id, paymentId, "x")).rejects.toMatchObject({ code: "not_found" });
    expect((await cashDayReport(other.id, DAY, { userId: deskId, role: "manager" }, TZ)).payments).toEqual([]);
  });
});

describe("voidPayment", () => {
  it("voids with a reason, frees the balance, and a receptionist voids only their own", async () => {
    const { clinic, deskId, desk2Id, asDesk, asDesk2, asManager, book } = await setup();
    const { id } = await book("09:00");
    const p1 = await pay(deskId, clinic.id, id, 15000);
    await expect(voidPayment(asDesk, clinic.id, p1, "  ")).rejects.toMatchObject({ code: "void_reason_required" });
    await expect(voidPayment(asDesk2, clinic.id, p1, "خطأ")).rejects.toMatchObject({ code: "forbidden" });
    await voidPayment(asDesk, clinic.id, p1, "خطأ في المبلغ");
    await expect(voidPayment(asManager, clinic.id, p1, "again")).rejects.toMatchObject({ code: "invalid_transition" });
    const row = await unscopedDb.payment.findUniqueOrThrow({ where: { id: p1 } });
    expect(row).toMatchObject({ voidedById: deskId, voidReason: "خطأ في المبلغ" });
    expect(row.voidedAt).not.toBeNull();
    // The full price can be taken again; the manager can void anyone's payment.
    const p2 = await pay(desk2Id, clinic.id, id, 15000);
    await voidPayment(asManager, clinic.id, p2, "تصحيح");
    expect((await appointmentPayments(clinic.id, id, asDesk, TZ, AT))!.paid).toBe(0);
  });

  it("the database refuses changing a payment's amount, or a voided payment", async () => {
    const { clinic, deskId, asDesk, book } = await setup();
    const { id } = await book("09:00");
    const p = await pay(deskId, clinic.id, id, 1000);
    await expect(unscopedDb.payment.update({ where: { id: p }, data: { amount: 2000 } })).rejects.toThrow(/payment_locked/);
    await voidPayment(asDesk, clinic.id, p, "x");
    await expect(unscopedDb.payment.update({ where: { id: p }, data: { voidReason: "y" } })).rejects.toThrow(/payment_locked/);
  });
});

describe("cash day report and closing", () => {
  it("adds up the day by receptionist and by doctor, leaving voided payments out", async () => {
    const { clinic, deskId, desk2Id, asManager, asDesk, doctor, doctor2, book } = await setup();
    const a = await book("09:00");
    const b = await book("09:30", "completed", { doctorId: doctor2.id });
    const c = await book("10:00");
    await pay(deskId, clinic.id, a.id, 15000);
    await pay(desk2Id, clinic.id, b.id, 10000);
    const voided = await pay(deskId, clinic.id, c.id, 5000);
    await voidPayment(asDesk, clinic.id, voided, "خطأ");

    const report = await cashDayReport(clinic.id, DAY, asManager, TZ);
    expect(report).toMatchObject({ total: 25000, count: 2, ownOnly: false, closure: null });
    expect(report.payments).toHaveLength(3);
    expect(report.payments[0]).toMatchObject({ time: "10:00", patientName: "سعاد", amount: 15000, receivedByName: "Rana" });
    expect(report.byReceiver.map((g) => [g.name, g.total, g.count])).toEqual([
      ["Rana", 15000, 1],
      ["Omar", 10000, 1],
    ]);
    expect(report.byDoctor.map((g) => [g.id, g.total])).toEqual([
      [doctor.id, 15000],
      [doctor2.id, 10000],
    ]);

    // A receptionist sees only their own payments.
    const own = await cashDayReport(clinic.id, DAY, asDesk, TZ);
    expect(own).toMatchObject({ ownOnly: true, total: 15000, count: 1 });
    expect(own.payments.every((p) => p.receivedById === deskId)).toBe(true);
  });

  it("closing locks the day's payments until a manager reopens it", async () => {
    const { clinic, managerId, deskId, asDesk, book } = await setup();
    const a = await book("09:00");
    const b = await book("09:30");
    const p = await pay(deskId, clinic.id, a.id, 15000);
    const later = AT + 8 * 3600_000;

    await expect(closeCashDay(managerId, clinic.id, "2027-03-11", { timeZone: TZ, now: later })).rejects.toMatchObject({ code: "day_in_future" });
    expect(await closeCashDay(managerId, clinic.id, DAY, { timeZone: TZ, now: later })).toEqual({ total: 15000, paymentCount: 1 });
    await expect(closeCashDay(managerId, clinic.id, DAY, { timeZone: TZ, now: later })).rejects.toMatchObject({ code: "day_closed" });
    expect(await unscopedDb.cashDayClosure.findFirstOrThrow({ where: { clinicId: clinic.id, date: DAY } })).toMatchObject({ total: 15000, paymentCount: 1, closedById: managerId });

    await expect(pay(deskId, clinic.id, b.id, 1000, undefined, later)).rejects.toMatchObject({ code: "day_closed" });
    await expect(voidPayment(asDesk, clinic.id, p, "x")).rejects.toMatchObject({ code: "day_closed" });
    const panel = await appointmentPayments(clinic.id, b.id, asDesk, TZ, later);
    expect(panel).toMatchObject({ canTake: false, todayClosed: true });
    expect((await appointmentPayments(clinic.id, a.id, asDesk, TZ, later))!.payments[0].canVoid).toBe(false);
    expect((await cashDayReport(clinic.id, DAY, asDesk, TZ)).closure).toMatchObject({ total: 15000 });

    await reopenCashDay(managerId, clinic.id, DAY);
    await expect(reopenCashDay(managerId, clinic.id, DAY)).rejects.toMatchObject({ code: "day_not_closed" });
    await voidPayment(asDesk, clinic.id, p, "تصحيح");
    expect(await unscopedDb.auditLog.count({ where: { clinicId: clinic.id, action: { in: ["cash.close_day", "cash.reopen_day"] } } })).toBe(2);
  });

  it("a payment and a closing of the same day never cross: the total always matches", async () => {
    const { clinic, managerId, deskId, book } = await setup();
    const appts = await Promise.all(["09:00", "09:30", "10:00", "10:30"].map((t) => book(t, "checked_in", { price: null })));
    const later = AT + 3600_000;
    const results = await Promise.allSettled([
      ...appts.map((a) => pay(deskId, clinic.id, a.id, 1000, undefined, later)),
      closeCashDay(managerId, clinic.id, DAY, { timeZone: TZ, now: later }),
    ]);
    const closing = await unscopedDb.cashDayClosure.findFirstOrThrow({ where: { clinicId: clinic.id, date: DAY } });
    const counted = await unscopedDb.payment.aggregate({ where: { clinicId: clinic.id, cashDate: DAY, voidedAt: null }, _sum: { amount: true }, _count: { _all: true } });
    expect(closing.total).toBe(counted._sum.amount ?? 0);
    expect(closing.paymentCount).toBe(counted._count._all);
    for (const r of results.slice(0, 4)) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "day_closed" });
  });

  it("lists past days with payments that were never closed", async () => {
    const { clinic, managerId, deskId, book } = await setup();
    const a = await book("09:00");
    const b = await book("09:30");
    await pay(deskId, clinic.id, a.id, 1000, undefined, AT);
    await pay(deskId, clinic.id, b.id, 1000, undefined, AT - 86_400_000);
    expect(await unclosedCashDays(clinic.id, "2027-03-12")).toEqual([DAY, "2027-03-09"]);
    expect(await unclosedCashDays(clinic.id, DAY)).toEqual(["2027-03-09"]);
    await closeCashDay(managerId, clinic.id, "2027-03-09", { timeZone: TZ, now: AT });
    expect(await unclosedCashDays(clinic.id, "2027-03-12")).toEqual([DAY]);
  });
});

describe("csv", () => {
  it("quotes, escapes and defuses formulas, with a BOM and CRLF", () => {
    expect(csvField('a "b", c')).toBe('"a ""b"", c"');
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField("-5")).toBe("'-5");
    expect(csvField(-5)).toBe("-5");
    expect(csvField(null)).toBe("");
    expect(toCsv(["الاسم", "المبلغ"], [["سعاد", "1500"]])).toBe("﻿الاسم,المبلغ\r\nسعاد,1500\r\n");
    expect(csvFileName("cash", "2027-03-10")).toBe("cash-2027-03-10.csv");
  });
});
