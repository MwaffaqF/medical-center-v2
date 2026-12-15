import { beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn, weekStart, zonedToUtc } from "@/lib/time";
import { copyWeek, createSession, deleteSession, freeTimes, listWeek, setSessionStatus, updateSession } from "@/server/clinics/availability";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor } from "@/tests/setup/factories";

beforeEach(truncateAll);

const today = () => todayIn("Asia/Damascus");

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const actor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } })).userId;
  const otherActor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } })).userId;
  const doctor = await makeDoctor(clinic.id);
  return { clinic, other, actor, otherActor, doctor: doctor.id };
}

describe("availability sessions", () => {
  it("adds sessions and lists the week from Saturday", async () => {
    const { clinic, actor, doctor } = await setup();
    const day = addDays(today(), 1);
    await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "16:00", end: "20:00" }, null);
    await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "13:00", note: " morning  only " }, null);
    const week = await listWeek(clinic.id, doctor, day);
    expect(week).toHaveLength(7);
    expect(new Date(`${week[0].date}T00:00:00Z`).getUTCDay()).toBe(6);
    const sessions = week.find((d) => d.date === day)!.sessions;
    expect(sessions.map((s) => [s.start, s.end, s.status, s.note])).toEqual([
      ["10:00", "13:00", "open", "morning only"],
      ["16:00", "20:00", "open", null],
    ]);
    expect(await unscopedDb.auditLog.count({ where: { action: "availability.created" } })).toBe(2);
  });

  it("refuses bad dates and times, past days and overlaps (touching ends are fine)", async () => {
    const { clinic, actor, doctor } = await setup();
    const day = addDays(today(), 2);
    const add = (raw: Record<string, string>) => createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "12:00", ...raw }, null);
    await expect(add({ date: "2026-02-30" })).rejects.toMatchObject({ code: "date_invalid" });
    await expect(add({ date: addDays(today(), -1) })).rejects.toMatchObject({ code: "date_in_past" });
    await expect(add({ start: "9:00" })).rejects.toMatchObject({ code: "time_invalid", field: "start" });
    await expect(add({ end: "09:00" })).rejects.toMatchObject({ code: "end_before_start" });
    await expect(add({ start: "10:05" })).rejects.toMatchObject({ code: "time_off_step" });
    await expect(add({ note: "x".repeat(301) })).rejects.toMatchObject({ code: "text_too_long" });
    await add({});
    await expect(add({ start: "11:00", end: "13:00" })).rejects.toMatchObject({ code: "session_overlaps" });
    await expect(add({ start: "12:00", end: "14:00" })).resolves.toBeTruthy();
    // Today is allowed.
    await expect(add({ date: today(), start: "22:00", end: "23:00" })).resolves.toBeTruthy();
  });

  it("the database itself refuses overlapping sessions of one doctor", async () => {
    const { clinic, doctor } = await setup();
    const row = { clinicId: clinic.id, doctorId: doctor, date: addDays(today(), 3) };
    await unscopedDb.availabilitySession.create({ data: { ...row, startMinutes: 600, endMinutes: 720 } });
    await expect(unscopedDb.availabilitySession.create({ data: { ...row, startMinutes: 700, endMinutes: 800 } })).rejects.toThrow();
    await expect(unscopedDb.availabilitySession.create({ data: { ...row, startMinutes: 720, endMinutes: 800 } })).resolves.toBeTruthy();
    // Another doctor at the same time is fine.
    const second = await makeDoctor(clinic.id);
    await expect(unscopedDb.availabilitySession.create({ data: { ...row, doctorId: second.id, startMinutes: 600, endMinutes: 720 } })).resolves.toBeTruthy();
    await expect(unscopedDb.availabilitySession.create({ data: { ...row, date: "tomorrow", startMinutes: 0, endMinutes: 60 } })).rejects.toThrow();
  });

  it("two people adding the same time at once: one wins, the other gets the overlap message", async () => {
    const { clinic, actor, doctor } = await setup();
    const day = addDays(today(), 4);
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "12:00" }, null)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "session_overlaps" });
  });

  it("edits, closes, reopens and deletes; a past day cannot change", async () => {
    const { clinic, actor, doctor } = await setup();
    const day = addDays(today(), 1);
    const a = await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "12:00" }, null);
    const b = await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "14:00", end: "16:00" }, null);
    await expect(updateSession(actor, clinic.id, a, { start: "10:00", end: "15:00" }, null)).rejects.toMatchObject({ code: "session_overlaps" });
    await updateSession(actor, clinic.id, a, { start: "09:00", end: "13:00" }, null);
    await setSessionStatus(actor, clinic.id, b, "closed", null);
    let sessions = (await listWeek(clinic.id, doctor, day)).find((d) => d.date === day)!.sessions;
    expect(sessions.map((s) => [s.start, s.end, s.status])).toEqual([
      ["09:00", "13:00", "open"],
      ["14:00", "16:00", "closed"],
    ]);
    await setSessionStatus(actor, clinic.id, b, "open", null);
    await deleteSession(actor, clinic.id, a, null);
    sessions = (await listWeek(clinic.id, doctor, day)).find((d) => d.date === day)!.sessions;
    expect(sessions.map((s) => s.id)).toEqual([b]);
    const past = await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor, date: addDays(today(), -2), startMinutes: 600, endMinutes: 660 } });
    await expect(deleteSession(actor, clinic.id, past.id, null)).rejects.toMatchObject({ code: "date_in_past" });
    await expect(updateSession(actor, clinic.id, past.id, { start: "10:00", end: "12:00" }, null)).rejects.toMatchObject({ code: "date_in_past" });
  });

  it("receptionists plan too; other clinics never see or change a session", async () => {
    const { clinic, other, otherActor, doctor } = await setup();
    const receptionist = await unscopedDb.user.create({ data: { name: "R", email: "r@example.test", passwordHash: "x" } });
    await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: receptionist.id, role: "receptionist" } });
    const day = addDays(today(), 1);
    const id = await createSession(receptionist.id, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "12:00" }, null);
    await expect(createSession(otherActor, clinic.id, { doctorId: doctor, date: day, start: "13:00", end: "14:00" }, null)).rejects.toMatchObject({ code: "forbidden" });
    const otherDoctor = await makeDoctor(other.id);
    await expect(createSession(receptionist.id, clinic.id, { doctorId: otherDoctor.id, date: day, start: "13:00", end: "14:00" }, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteSession(otherActor, other.id, id, null)).rejects.toMatchObject({ code: "not_found" });
    expect((await listWeek(other.id, doctor, day)).every((d) => d.sessions.length === 0)).toBe(true);
  });

  it("lists free start times per day for a booking length, skipping closed sessions and past times", async () => {
    const { clinic, actor, doctor } = await setup();
    const day = addDays(today(), 1);
    await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "10:00", end: "11:00" }, null);
    const closed = await createSession(actor, clinic.id, { doctorId: doctor, date: day, start: "12:00", end: "13:00" }, null);
    await setSessionStatus(actor, clinic.id, closed, "closed", null);
    const days = await listWeek(clinic.id, doctor, day);
    const all = { ...(await freeTimes(clinic.id, doctor, days, 30)) };
    expect(all[day]).toEqual(["10:00", "10:10", "10:20", "10:30"]);
    // Times that have already started are not offered.
    const now = zonedToUtc(day, "10:15", "Asia/Damascus");
    expect((await freeTimes(clinic.id, doctor, days, 30, now))[day]).toEqual(["10:20", "10:30"]);
  });

  it("copies a week after a review, skipping overlaps, hidden doctors and past days", async () => {
    const { clinic, other, actor, otherActor, doctor } = await setup();
    const hidden = await makeDoctor(clinic.id);
    const from = addDays(weekStart(today()), 7);
    const to = addDays(from, 7);
    const add = (doctorId: string, date: string, start: number, end: number, status: "open" | "closed" = "open") =>
      unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId, date, startMinutes: start * 60, endMinutes: end * 60, status } });
    await add(doctor, from, 10, 14);
    await add(doctor, addDays(from, 1), 10, 14);
    await add(doctor, addDays(from, 2), 10, 14, "closed"); // closed sessions are not copied
    await add(hidden.id, from, 10, 14);
    await add(doctor, addDays(to, 1), 13, 15); // already planned: clashes with the copy
    await unscopedDb.doctor.update({ where: { id: hidden.id }, data: { isActive: false } });

    const review = await copyWeek(actor, clinic.id, { fromWeek: from, toWeek: addDays(to, 3), dryRun: true }, null);
    expect(review.toWeek).toBe(to);
    expect(review.planned).toEqual([{ doctorId: doctor, date: to, start: "10:00", end: "14:00", note: null }]);
    expect(review.skipped.map((x) => [x.date, x.reason]).sort()).toEqual(
      [
        [addDays(to, 1), "session_overlaps"],
        [to, "doctor_inactive"],
      ].sort(),
    );
    expect(await unscopedDb.availabilitySession.count({ where: { date: to } })).toBe(0);

    const copied = await copyWeek(actor, clinic.id, { fromWeek: from, toWeek: to, doctorId: doctor, dryRun: false }, null);
    expect(copied.planned).toHaveLength(1);
    expect(await unscopedDb.availabilitySession.count({ where: { date: to, doctorId: doctor } })).toBe(1);
    expect(await unscopedDb.auditLog.count({ where: { action: "availability.week_copied" } })).toBe(1);
    // Copying again adds nothing: everything now overlaps.
    const again = await copyWeek(actor, clinic.id, { fromWeek: from, toWeek: to, doctorId: doctor, dryRun: false }, null);
    expect(again.planned).toEqual([]);

    // Past days, the same week, and other clinics are refused or skipped.
    const lastWeek = addDays(weekStart(today()), -7);
    await add(doctor, addDays(lastWeek, -7), 10, 14);
    const past = await copyWeek(actor, clinic.id, { fromWeek: addDays(lastWeek, -7), toWeek: lastWeek, dryRun: true }, null);
    expect(past.skipped.map((x) => x.reason)).toEqual(["date_in_past"]);
    await expect(copyWeek(actor, clinic.id, { fromWeek: from, toWeek: addDays(from, 2), dryRun: true }, null)).rejects.toMatchObject({ code: "same_week" });
    await expect(copyWeek(otherActor, clinic.id, { fromWeek: from, toWeek: to, dryRun: true }, null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(copyWeek(otherActor, other.id, { fromWeek: from, toWeek: to, doctorId: doctor, dryRun: true }, null)).rejects.toMatchObject({ code: "not_found" });
  });
});
