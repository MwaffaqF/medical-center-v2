import { beforeEach, describe, expect, it } from "vitest";
import { zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { unscopedDb } from "@/server/db/client";
import { mergePatients, patientDetail, searchPatients, updatePatient } from "@/server/reception/patients";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const { userId: managerId } = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, select: { userId: true } });
  const doctor = await makeDoctor(clinic.id);
  const book = (patientId: string, time: string) =>
    insertAppointment(clinic.id, {
      patientId,
      doctorId: doctor.id,
      bookingType: "visit",
      startAt: new Date(zonedToUtc("2027-03-10", time, TZ)),
      endAt: new Date(zonedToUtc("2027-03-10", time, TZ) + 1_800_000),
      source: "phone",
    });
  return { clinic, other, managerId, doctor, book };
}

const named = async (clinicId: string, fullName: string, phone: string) => {
  const p = await makePatient(clinicId, { fullName, phone });
  await unscopedDb.patient.update({ where: { id: p.id }, data: { normalizedName: (await import("@/lib/names")).normalizeName(fullName) } });
  return p;
};

describe("searchPatients", () => {
  it("finds by local or international phone digits, and by name with Arabic letter forms unified", async () => {
    const { clinic, other } = await setup();
    await named(clinic.id, "أحمد علي", "+963944111222");
    await named(clinic.id, "ليلى حسن", "+963933000000");
    await named(other.id, "أحمد علي", "+963944111222");
    expect((await searchPatients(clinic.id, "0944111222")).map((p) => p.fullName)).toEqual(["أحمد علي"]);
    expect((await searchPatients(clinic.id, "944 111")).map((p) => p.fullName)).toEqual(["أحمد علي"]);
    expect((await searchPatients(clinic.id, "احمد")).map((p) => p.fullName)).toEqual(["أحمد علي"]);
    expect(await searchPatients(clinic.id, "")).toHaveLength(2);
  });
});

describe("patientDetail", () => {
  it("lists appointments, and tells duplicates (close name, or same name elsewhere) from family on the same phone", async () => {
    const { clinic, other, book } = await setup();
    const main = await named(clinic.id, "أحمد علي حسن", "+963944111222");
    const typo = await named(clinic.id, "احمد على حسن", "+963944111222");
    const child = await named(clinic.id, "سارة علي", "+963944111222");
    const otherPhone = await named(clinic.id, "أحمد علي حسن", "+963955000000");
    await book(main.id, "09:00");
    const detail = (await patientDetail(clinic.id, main.id))!;
    expect(detail.appointments).toHaveLength(1);
    expect(detail.duplicates.map((d) => d.id).sort()).toEqual([typo.id, otherPhone.id].sort());
    expect(detail.family.map((f) => f.id)).toEqual([child.id]);
    expect(await patientDetail(other.id, main.id)).toBeNull();
  });
});

describe("updatePatient", () => {
  it("saves corrected details and notes, audited; refuses bad input and other clinics", async () => {
    const { clinic, other, managerId } = await setup();
    const p = await named(clinic.id, "احمد", "+963944111222");
    await updatePatient(managerId, clinic.id, p.id, { fullName: " أحمد  علي ", phone: "0955 000 111", preferredLocale: "en", notes: "يفضّل المواعيد الصباحية" });
    const row = await unscopedDb.patient.findUniqueOrThrow({ where: { id: p.id } });
    expect(row).toMatchObject({ fullName: "أحمد علي", normalizedName: "احمد علي", phone: "+963955000111", preferredLocale: "en", notes: "يفضّل المواعيد الصباحية" });
    expect(await unscopedDb.auditLog.count({ where: { targetId: p.id, action: "patient.updated" } })).toBe(1);
    await expect(updatePatient(managerId, clinic.id, p.id, { fullName: "أحمد", phone: "12" })).rejects.toMatchObject({ code: "phone_invalid" });
    await expect(updatePatient(managerId, other.id, p.id, { fullName: "أحمد", phone: "0955000111" })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("mergePatients", () => {
  it("moves the duplicate's appointments and requests to the kept patient, joins notes, and deletes it", async () => {
    const { clinic, managerId, doctor, book } = await setup();
    const keep = await named(clinic.id, "أحمد علي", "+963944111222");
    const dup = await named(clinic.id, "احمد على", "+963944111222");
    await unscopedDb.patient.update({ where: { id: dup.id }, data: { notes: "يصل متأخراً" } });
    await book(keep.id, "09:00");
    await book(dup.id, "10:00");
    await unscopedDb.bookingRequest.create({ data: { clinicId: clinic.id, referenceCode: "REQ-001", patientId: dup.id, doctorId: doctor.id, bookingType: "visit" } });
    await mergePatients(managerId, clinic.id, keep.id, dup.id);
    expect(await unscopedDb.patient.findUnique({ where: { id: dup.id } })).toBeNull();
    expect(await unscopedDb.appointment.count({ where: { patientId: keep.id } })).toBe(2);
    expect(await unscopedDb.bookingRequest.count({ where: { patientId: keep.id } })).toBe(1);
    expect((await unscopedDb.patient.findUniqueOrThrow({ where: { id: keep.id } })).notes).toBe("يصل متأخراً");
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "patient.merged" } });
    expect(log.after).toEqual({ appointmentsMoved: 1, requestsMoved: 1 });
  });

  it("is for managers only, inside one clinic", async () => {
    const { clinic, other, managerId } = await setup();
    const receptionist = await unscopedDb.user.create({ data: { name: "R", email: "r@example.test", passwordHash: "x" } });
    await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: receptionist.id, role: "receptionist" } });
    const a = await named(clinic.id, "أحمد", "+963944111222");
    const b = await named(clinic.id, "احمد", "+963944111222");
    const elsewhere = await named(other.id, "أحمد", "+963944111222");
    await expect(mergePatients(receptionist.id, clinic.id, a.id, b.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(mergePatients(managerId, clinic.id, a.id, elsewhere.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(mergePatients(managerId, clinic.id, a.id, a.id)).rejects.toMatchObject({ code: "invalid_input" });
    expect(await unscopedDb.patient.count({ where: { clinicId: clinic.id } })).toBe(2);
  });
});
