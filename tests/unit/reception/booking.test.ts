import { beforeEach, describe, expect, it } from "vitest";
import { zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { unscopedDb } from "@/server/db/client";
import { changeAppointmentStatus } from "@/server/reception/appointments";
import { bookableDoctors, createReceptionAppointment, findPatientsByPhone, freeTimesForDay, rescheduleAppointment } from "@/server/reception/booking";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const DAY = "2027-03-10";
// The morning before the day: no minimum notice applies to reception.
const NOW = zonedToUtc(DAY, "08:00", TZ);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const { userId: actorId } = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, select: { userId: true } });
  const doctor = await makeDoctor(clinic.id);
  await unscopedDb.doctorService.createMany({
    data: [
      { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 30, price: 15000 },
      { clinicId: clinic.id, doctorId: doctor.id, bookingType: "revisit", durationMinutes: 20, price: 5000 },
    ],
  });
  await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: DAY, startMinutes: 540, endMinutes: 660 } });
  return { clinic, other, actorId, doctor };
}

const base = (doctorId: string) => ({ doctorId, bookingType: "visit" as const, date: DAY, source: "phone" as const, override: false });

describe("freeTimesForDay", () => {
  it("lists the day's free times without the website's minimum notice, skipping taken ones", async () => {
    const { clinic, doctor } = await setup();
    const patient = await makePatient(clinic.id);
    await insertAppointment(clinic.id, { patientId: patient.id, doctorId: doctor.id, bookingType: "visit", startAt: new Date(zonedToUtc(DAY, "09:00", TZ)), endAt: new Date(zonedToUtc(DAY, "09:30", TZ)), source: "phone" });
    const free = await freeTimesForDay(clinic.id, { doctorId: doctor.id, bookingType: "visit", date: DAY }, NOW);
    expect(free.durationMinutes).toBe(30);
    expect(free.times[0]).toBe("09:30");
    expect(free.times).not.toContain("09:00");
    expect(free.times.at(-1)).toBe("10:30");
  });

  it("refuses a type the doctor does not offer", async () => {
    const { clinic, doctor } = await setup();
    await expect(freeTimesForDay(clinic.id, { doctorId: doctor.id, bookingType: "session", date: DAY }, NOW)).rejects.toMatchObject({ code: "service_unavailable" });
  });
});

describe("createReceptionAppointment", () => {
  it("books a free time as confirmed, adds the patient, writes history and audit", async () => {
    const { clinic, actorId, doctor } = await setup();
    const made = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:30", fullName: "سعاد  أحمد", phone: "0933 111 222" }, null, NOW);
    expect(made.isOverride).toBe(false);
    const row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id: made.id }, include: { patient: true } });
    expect(row).toMatchObject({ status: "confirmed", source: "phone", priceSnapshot: 15000, createdById: actorId, isOverride: false });
    expect(row.endAt.getTime() - row.startAt.getTime()).toBe(30 * 60_000);
    expect(row.patient).toMatchObject({ fullName: "سعاد أحمد", phone: "+963933111222" });
    expect(await unscopedDb.appointmentEvent.count({ where: { appointmentId: made.id, kind: "created" } })).toBe(1);
    expect((await unscopedDb.auditLog.findFirstOrThrow({ where: { targetId: made.id } })).action).toBe("appointment.created");
  });

  it("reuses the patient with the same phone and a close name; a different name is a family member", async () => {
    const { clinic, actorId, doctor } = await setup();
    const known = await makePatient(clinic.id, { fullName: "سعاد احمد", phone: "+963933111222" });
    const a = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", fullName: "سعاد أحمد", phone: "+963933111222" }, null, NOW);
    const b = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "10:00", fullName: "ليلى", phone: "+963933111222" }, null, NOW);
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: a.id } })).patientId).toBe(known.id);
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: b.id } })).patientId).not.toBe(known.id);
    const found = await findPatientsByPhone(clinic.id, "0933111222");
    expect(found?.patients.map((p) => p.fullName)).toEqual(["سعاد احمد", "ليلى"]);
    expect(await findPatientsByPhone(clinic.id, "12")).toBeNull();
  });

  it("refuses a time that is not free, unless reception overrides; the override may overlap", async () => {
    const { clinic, actorId, doctor } = await setup();
    const patient = await makePatient(clinic.id);
    await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id }, null, NOW);
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id }, null, NOW)).rejects.toMatchObject({ code: "time_not_free" });
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "18:00", patientId: patient.id }, null, NOW)).rejects.toMatchObject({ code: "time_not_free" });
    const forced = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id, override: true }, null, NOW);
    expect(forced.isOverride).toBe(true);
    expect((await unscopedDb.auditLog.findFirstOrThrow({ where: { targetId: forced.id } })).action).toBe("appointment.created_override");
  });

  it("flags a re-visit without a completed visit with the doctor", async () => {
    const { clinic, actorId, doctor } = await setup();
    const patient = await makePatient(clinic.id);
    const first = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), bookingType: "revisit", time: "09:00", patientId: patient.id }, null, NOW);
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: first.id } })).revisitFlag).toBe(true);
    await changeAppointmentStatus(actorId, clinic.id, first.id, "complete");
    const second = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), bookingType: "revisit", time: "10:00", patientId: patient.id }, null, NOW);
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: second.id } })).revisitFlag).toBe(false);
  });

  it("checks the input and stays inside the clinic", async () => {
    const { clinic, other, actorId, doctor } = await setup();
    const elsewhere = await makePatient(other.id);
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "9:00", fullName: "سعاد", phone: "0933111222" }, null, NOW)).rejects.toMatchObject({ code: "time_invalid" });
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", fullName: "س", phone: "0933111222" }, null, NOW)).rejects.toMatchObject({ code: "name_missing" });
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", fullName: "سعاد", phone: "123" }, null, NOW)).rejects.toMatchObject({ code: "phone_invalid" });
    await expect(createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: elsewhere.id }, null, NOW)).rejects.toMatchObject({ code: "not_found" });
    await expect(createReceptionAppointment(actorId, other.id, { ...base(doctor.id), time: "09:00", fullName: "سعاد", phone: "0933111222" }, null, NOW)).rejects.toMatchObject({ code: "not_found" });
    expect(await unscopedDb.appointment.count()).toBe(0);
  });
});

describe("rescheduleAppointment", () => {
  it("moves to another free time (its own old time counts as free) and records from and to", async () => {
    const { clinic, actorId, doctor } = await setup();
    const patient = await makePatient(clinic.id);
    const made = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id }, null, NOW);
    await rescheduleAppointment(actorId, clinic.id, made.id, { doctorId: doctor.id, date: DAY, time: "09:10", override: false }, null, NOW);
    const row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id: made.id } });
    expect(row.startAt.getTime()).toBe(zonedToUtc(DAY, "09:10", TZ));
    const event = await unscopedDb.appointmentEvent.findFirstOrThrow({ where: { appointmentId: made.id, kind: "rescheduled" } });
    expect(event.fromStartAt?.getTime()).toBe(zonedToUtc(DAY, "09:00", TZ));
    expect(event.toStartAt?.getTime()).toBe(zonedToUtc(DAY, "09:10", TZ));
  });

  it("moves to another doctor with that doctor's duration and price", async () => {
    const { clinic, actorId, doctor } = await setup();
    const second = await makeDoctor(clinic.id);
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: second.id, bookingType: "visit", durationMinutes: 45, price: 20000 } });
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: second.id, date: DAY, startMinutes: 600, endMinutes: 720 } });
    const patient = await makePatient(clinic.id);
    const made = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id }, null, NOW);
    await rescheduleAppointment(actorId, clinic.id, made.id, { doctorId: second.id, date: DAY, time: "10:00", override: false }, null, NOW);
    const row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id: made.id } });
    expect(row).toMatchObject({ doctorId: second.id, priceSnapshot: 20000 });
    expect(row.endAt.getTime() - row.startAt.getTime()).toBe(45 * 60_000);
    expect((await bookableDoctors(clinic.id)).map((d) => d.id).sort()).toEqual([doctor.id, second.id].sort());
  });

  it("refuses a taken time without override, and moving a visit that is under way or over", async () => {
    const { clinic, actorId, doctor } = await setup();
    const patient = await makePatient(clinic.id);
    const a = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "09:00", patientId: patient.id }, null, NOW);
    const b = await createReceptionAppointment(actorId, clinic.id, { ...base(doctor.id), time: "10:00", patientId: patient.id }, null, NOW);
    await expect(rescheduleAppointment(actorId, clinic.id, b.id, { doctorId: doctor.id, date: DAY, time: "09:00", override: false }, null, NOW)).rejects.toMatchObject({ code: "time_not_free" });
    expect((await rescheduleAppointment(actorId, clinic.id, b.id, { doctorId: doctor.id, date: DAY, time: "09:00", override: true }, null, NOW)).isOverride).toBe(true);
    await changeAppointmentStatus(actorId, clinic.id, a.id, "check_in");
    await expect(rescheduleAppointment(actorId, clinic.id, a.id, { doctorId: doctor.id, date: DAY, time: "10:30", override: false }, null, NOW)).rejects.toMatchObject({ code: "invalid_transition" });
  });
});
