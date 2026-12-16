import { beforeEach, describe, expect, it } from "vitest";
import { percent, summaryRanges } from "@/lib/cash";
import { zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { recordPayment } from "@/server/cash/payments";
import { appointmentsSummary, noShowRate } from "@/server/cash/summary";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient, makeSpecialty } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";

describe("summary helpers", () => {
  it("computes the no-show rate from completed visits and no-shows only", () => {
    expect(noShowRate({ completed: 3, no_show: 1 })).toBe(0.25);
    expect(noShowRate({ completed: 0, no_show: 0 })).toBeNull();
    expect(percent(0.125)).toBe("13%");
    expect(percent(null)).toBeNull();
  });

  it("builds the quick ranges from the clinic's today", () => {
    expect(summaryRanges("2027-03-10")).toEqual({
      today: { from: "2027-03-10", to: "2027-03-10" },
      last7: { from: "2027-03-04", to: "2027-03-10" },
      thisMonth: { from: "2027-03-01", to: "2027-03-10" },
      lastMonth: { from: "2027-02-01", to: "2027-02-28" },
    });
    expect(summaryRanges("2027-01-15").lastMonth).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("appointmentsSummary", () => {
  async function setup() {
    const [clinic, other] = await makeClinics(2);
    const managerId = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } })).userId;
    const derma = await makeSpecialty(clinic.id);
    const peds = await makeSpecialty(clinic.id);
    const rami = await makeDoctor(clinic.id);
    const lama = await makeDoctor(clinic.id);
    const solo = await makeDoctor(clinic.id);
    await unscopedDb.doctorSpecialty.createMany({
      data: [
        { clinicId: clinic.id, doctorId: rami.id, specialtyId: peds.id },
        { clinicId: clinic.id, doctorId: rami.id, specialtyId: derma.id, isPrimary: true },
        { clinicId: clinic.id, doctorId: lama.id, specialtyId: peds.id, isPrimary: true },
      ],
    });
    const patient = await makePatient(clinic.id);
    const book = (doctorId: string, date: string, time: string, status: "completed" | "no_show" | "cancelled" | "confirmed" | "checked_in", extra: { source?: "website" | "phone" | "walk_in"; type?: "visit" | "revisit" } = {}) =>
      insertAppointment(clinic.id, {
        patientId: patient.id,
        doctorId,
        bookingType: extra.type ?? "visit",
        startAt: new Date(zonedToUtc(date, time, TZ)),
        endAt: new Date(zonedToUtc(date, time, TZ) + 20 * 60_000),
        source: extra.source ?? "phone",
        status,
        priceSnapshot: 10000,
      });
    return { clinic, other, managerId, derma, peds, rami, lama, solo, book };
  }

  it("counts by status, doctor, main specialty, type and source, with the no-show rate and cash", async () => {
    const { clinic, other, managerId, derma, peds, rami, lama, solo, book } = await setup();
    const a = await book(rami.id, "2027-03-10", "09:00", "completed", { source: "website" });
    await book(rami.id, "2027-03-10", "09:30", "no_show");
    await book(rami.id, "2027-03-11", "09:00", "completed", { type: "revisit" });
    const b = await book(lama.id, "2027-03-11", "10:00", "checked_in", { source: "walk_in" });
    await book(lama.id, "2027-03-11", "10:30", "cancelled");
    await book(solo.id, "2027-03-11", "11:00", "confirmed");
    // Outside the range: 00:30 on the 12th (still the 11th in UTC) and the 9th.
    await book(rami.id, "2027-03-12", "00:30", "completed");
    await book(rami.id, "2027-03-09", "23:30", "completed");

    await recordPayment(managerId, clinic.id, a.id, { amount: 10000 }, { timeZone: TZ, now: zonedToUtc("2027-03-10", "12:00", TZ) });
    await recordPayment(managerId, clinic.id, b.id, { amount: 4000 }, { timeZone: TZ, now: zonedToUtc("2027-03-11", "12:00", TZ) });

    const s = await appointmentsSummary(clinic.id, "2027-03-10", "2027-03-11", TZ);
    expect(s.total).toBe(6);
    expect(s.counts).toEqual({ pending: 0, confirmed: 1, checked_in: 1, completed: 2, no_show: 1, cancelled: 1 });
    expect(s.noShowRate).toBeCloseTo(1 / 3);
    expect(s.cash).toBe(14000);

    expect(s.byDoctor.map((r) => [r.id, r.total, r.counts.completed, r.counts.no_show, r.cash])).toEqual([
      [rami.id, 3, 2, 1, 10000],
      [lama.id, 2, 0, 0, 4000],
      [solo.id, 1, 0, 0, 0],
    ]);
    expect(s.bySpecialty.map((r) => [r.id, r.total, r.cash])).toEqual([
      [derma.id, 3, 10000],
      [peds.id, 2, 4000],
      ["none", 1, 0],
    ]);
    expect(s.byType.map((r) => [r.key, r.total])).toEqual([
      ["visit", 5],
      ["revisit", 1],
    ]);
    expect(s.bySource.map((r) => [r.key, r.total])).toEqual([
      ["website", 1],
      ["phone", 4],
      ["walk_in", 1],
    ]);

    const empty = await appointmentsSummary(other.id, "2027-03-10", "2027-03-11", TZ);
    expect(empty).toMatchObject({ total: 0, cash: 0, noShowRate: null, byDoctor: [] });
  });

  it("refuses a bad or too long range", async () => {
    const { clinic } = await setup();
    await expect(appointmentsSummary(clinic.id, "2027-03-11", "2027-03-10", TZ)).rejects.toMatchObject({ code: "date_invalid" });
    await expect(appointmentsSummary(clinic.id, "nope", "2027-03-10", TZ)).rejects.toMatchObject({ code: "date_invalid" });
    await expect(appointmentsSummary(clinic.id, "2026-01-01", "2027-03-10", TZ)).rejects.toMatchObject({ code: "range_too_long" });
    await expect(appointmentsSummary(clinic.id, "2026-03-11", "2027-03-11", TZ)).resolves.toMatchObject({ total: 0 });
  });
});
