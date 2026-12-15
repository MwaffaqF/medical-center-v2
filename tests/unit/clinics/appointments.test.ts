import { beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn, zonedToUtc } from "@/lib/time";
import { insertAppointment, referenceCode } from "@/server/clinics/appointments";
import { createSession, deleteSession, freeTimes, listWeek, setSessionStatus, updateSession } from "@/server/clinics/availability";
import { deleteDoctor } from "@/server/clinics/doctors";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const day = () => addDays(todayIn(TZ), 1);
const at = (time: string) => new Date(zonedToUtc(day(), time, TZ));

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const actor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } })).userId;
  const doctor = await makeDoctor(clinic.id);
  const patient = await makePatient(clinic.id, { fullName: "سعاد", phone: "+963911111111" });
  const book = (start: string, end: string, extra: Record<string, unknown> = {}) =>
    insertAppointment(clinic.id, { patientId: patient.id, doctorId: doctor.id, bookingType: "visit", startAt: at(start), endAt: at(end), source: "phone", ...extra });
  return { clinic, other, actor, doctor: doctor.id, patient, book };
}

describe("double-booking guard", () => {
  it("refuses an overlapping booking of the same doctor, but not touching, cancelled or override ones", async () => {
    const { book } = await setup();
    const first = await book("10:00", "10:30");
    expect(first.referenceCode).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);
    await expect(book("10:20", "10:50")).rejects.toMatchObject({ code: "slot_taken" });
    await book("10:30", "11:00"); // touching ends
    await book("10:00", "10:30", { isOverride: true });
    await book("11:00", "11:30", { status: "cancelled" });
    await book("11:00", "11:30");
  });

  it("lets only one of several simultaneous bookings of the same time succeed", async () => {
    const { book } = await setup();
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => book("12:00", "12:30")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "slot_taken" });
  });

  it("refuses links to another clinic's doctor or patient", async () => {
    const { clinic, other, patient } = await setup();
    const foreignDoctor = await makeDoctor(other.id);
    await expect(
      insertAppointment(clinic.id, { patientId: patient.id, doctorId: foreignDoctor.id, bookingType: "visit", startAt: at("10:00"), endAt: at("10:30"), source: "phone" }),
    ).rejects.toThrow();
    expect(await unscopedDb.appointment.count()).toBe(0);
  });

  it("makes readable codes", () => {
    const codes = new Set(Array.from({ length: 200 }, referenceCode));
    expect(codes.size).toBeGreaterThan(195);
    for (const code of codes) expect(code).not.toMatch(/[01OI]/);
  });
});

describe("planner and appointments", () => {
  it("leaves booked times out of the free times", async () => {
    const { clinic, actor, doctor, book } = await setup();
    await createSession(actor, clinic.id, { doctorId: doctor, date: day(), start: "10:00", end: "11:00" }, null);
    await book("10:20", "10:40");
    const week = await listWeek(clinic.id, doctor, day());
    expect((await freeTimes(clinic.id, doctor, week, 20))[day()]).toEqual(["10:00", "10:40"]);
  });

  it("warns before closing, shortening or deleting a session with booked patients, then records them", async () => {
    const { clinic, actor, doctor, book } = await setup();
    const id = await createSession(actor, clinic.id, { doctorId: doctor, date: day(), start: "10:00", end: "12:00" }, null);
    const appt = await book("11:30", "12:00");
    await book("10:00", "10:30", { status: "cancelled" }); // cancelled: not affected

    const warned = await setSessionStatus(actor, clinic.id, id, "closed", null).catch((e) => e);
    expect(warned).toMatchObject({ code: "has_appointments" });
    expect(warned.affected).toEqual([{ id: appt.id, code: appt.referenceCode, name: "سعاد", phone: "+963911111111", time: "11:30" }]);
    expect((await unscopedDb.availabilitySession.findUniqueOrThrow({ where: { id } })).status).toBe("open");

    // Shortening that keeps the appointment inside needs no warning; cutting it out does.
    await updateSession(actor, clinic.id, id, { start: "10:30", end: "12:00" }, null);
    await expect(updateSession(actor, clinic.id, id, { start: "10:30", end: "11:30" }, null)).rejects.toMatchObject({ code: "has_appointments" });
    await updateSession(actor, clinic.id, id, { start: "10:30", end: "11:30" }, null, true);
    await expect(deleteSession(actor, clinic.id, id, null)).resolves.toBeUndefined(); // nothing booked inside any more

    const id2 = await createSession(actor, clinic.id, { doctorId: doctor, date: day(), start: "11:30", end: "13:00" }, null);
    await expect(deleteSession(actor, clinic.id, id2, null)).rejects.toMatchObject({ code: "has_appointments" });
    await setSessionStatus(actor, clinic.id, id2, "closed", null, true);
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "availability.closed" } });
    expect(log.after).toEqual({ affectedAppointmentIds: [appt.id] });
    const updated = await unscopedDb.auditLog.findMany({ where: { action: "availability.updated" }, orderBy: { createdAt: "asc" } });
    expect(updated.at(-1)!.after).toMatchObject({ affectedAppointmentIds: [appt.id] });
    // A closed session holds nobody: deleting it needs no warning.
    await deleteSession(actor, clinic.id, id2, null);
  });

  it("keeps a doctor with appointments: they can only be hidden", async () => {
    const { clinic, actor, doctor, book } = await setup();
    await book("10:00", "10:30", { status: "completed" });
    await expect(deleteDoctor(actor, clinic.id, doctor, null)).rejects.toMatchObject({ code: "doctor_has_appointments" });
  });
});
