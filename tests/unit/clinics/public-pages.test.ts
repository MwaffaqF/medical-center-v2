import { beforeEach, describe, expect, it } from "vitest";
import { addDays, zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { findClinicDoctor, findClinicSitemapEntries, findClinicSpecialty } from "@/server/clinics/public";
import { findDoctorFreeTimes } from "@/server/clinics/public-times";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient, makeSpecialty } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const DAY = "2027-03-10";
const NOW = zonedToUtc(DAY, "08:00", TZ);

describe("findClinicSpecialty", () => {
  it("finds a shown specialty with only its shown doctors, and never another clinic's", async () => {
    const [clinic, other] = await makeClinics(2);
    const specialty = await makeSpecialty(clinic.id);
    const [shown, hidden] = await Promise.all([makeDoctor(clinic.id), makeDoctor(clinic.id)]);
    await unscopedDb.doctor.update({ where: { id: hidden.id }, data: { isActive: false } });
    await unscopedDb.doctorSpecialty.createMany({
      data: [
        { clinicId: clinic.id, doctorId: shown.id, specialtyId: specialty.id, isPrimary: true },
        { clinicId: clinic.id, doctorId: hidden.id, specialtyId: specialty.id },
      ],
    });

    const found = await findClinicSpecialty(clinic.id, specialty.slug.toUpperCase());
    expect(found).toMatchObject({ id: specialty.id, slug: specialty.slug, doctorIds: [shown.id] });
    expect(await findClinicSpecialty(other.id, specialty.slug)).toBeNull();

    await unscopedDb.specialty.update({ where: { id: specialty.id }, data: { isActive: false } });
    expect(await findClinicSpecialty(clinic.id, specialty.slug)).toBeNull();
  });
});

describe("findClinicDoctor", () => {
  it("returns a shown doctor's profile with shown specialties (main first) and offered booking types in order", async () => {
    const [clinic] = await makeClinics(1);
    const doctor = await makeDoctor(clinic.id);
    await unscopedDb.doctor.update({
      where: { id: doctor.id },
      data: { bioAr: "نبذة", qualificationsAr: "بكالوريوس\nماجستير", languages: ["ar", "en"], yearsExperience: 9 },
    });
    const [a, b, hiddenSpecialty] = await Promise.all([makeSpecialty(clinic.id), makeSpecialty(clinic.id), makeSpecialty(clinic.id)]);
    await unscopedDb.specialty.update({ where: { id: hiddenSpecialty.id }, data: { isActive: false } });
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: clinic.id, doctorId: doctor.id, specialtyId: a.id } });
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: clinic.id, doctorId: doctor.id, specialtyId: b.id, isPrimary: true } });
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: clinic.id, doctorId: doctor.id, specialtyId: hiddenSpecialty.id } });
    await unscopedDb.doctorService.createMany({
      data: [
        { clinicId: clinic.id, doctorId: doctor.id, bookingType: "session", durationMinutes: 60, price: 5000 },
        { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 20, price: null },
        { clinicId: clinic.id, doctorId: doctor.id, bookingType: "revisit", durationMinutes: 15, price: 1000, isActive: false },
      ],
    });

    const profile = await findClinicDoctor(clinic.id, doctor.slug);
    expect(profile).toMatchObject({ id: doctor.id, bioAr: "نبذة", qualificationsAr: "بكالوريوس\nماجستير", languages: ["ar", "en"], yearsExperience: 9 });
    expect(profile?.specialties.map((s) => s.id)).toEqual([b.id, a.id]);
    expect(profile?.services).toEqual([
      { bookingType: "visit", durationMinutes: 20, price: null },
      { bookingType: "session", durationMinutes: 60, price: 5000 },
    ]);
    // Never staff links.
    expect(profile).not.toHaveProperty("memberId");
  });

  it("hides doctors that are not shown, and other clinics' doctors", async () => {
    const [clinic, other] = await makeClinics(2);
    const doctor = await makeDoctor(clinic.id);
    expect(await findClinicDoctor(other.id, doctor.slug)).toBeNull();
    await unscopedDb.doctor.update({ where: { id: doctor.id }, data: { isActive: false } });
    expect(await findClinicDoctor(clinic.id, doctor.slug)).toBeNull();
  });
});

describe("findClinicSitemapEntries", () => {
  it("lists only shown specialties and doctors", async () => {
    const [clinic] = await makeClinics(1);
    const [shown, hidden] = await Promise.all([makeDoctor(clinic.id), makeDoctor(clinic.id)]);
    await unscopedDb.doctor.update({ where: { id: hidden.id }, data: { isActive: false } });
    const specialty = await makeSpecialty(clinic.id);
    const entries = await findClinicSitemapEntries(clinic.id);
    expect(entries.doctors.map((d) => d.slug)).toEqual([shown.slug]);
    expect(entries.specialties.map((s) => s.slug)).toEqual([specialty.slug]);
  });
});

describe("findDoctorFreeTimes", () => {
  it("lists the doctor's coming visit times under the public rules, skipping booked times", async () => {
    const [clinic] = await makeClinics(1);
    const doctor = await makeDoctor(clinic.id);
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 20 } });
    // Today 09:00–10:00 is inside the 2 hours' notice; tomorrow 10:00–11:00 is open.
    await unscopedDb.availabilitySession.createMany({
      data: [
        { clinicId: clinic.id, doctorId: doctor.id, date: DAY, startMinutes: 540, endMinutes: 600 },
        { clinicId: clinic.id, doctorId: doctor.id, date: addDays(DAY, 1), startMinutes: 600, endMinutes: 660 },
      ],
    });
    const patient = await makePatient(clinic.id);
    await insertAppointment(clinic.id, {
      patientId: patient.id,
      doctorId: doctor.id,
      bookingType: "visit",
      startAt: new Date(zonedToUtc(addDays(DAY, 1), "10:00", TZ)),
      endAt: new Date(zonedToUtc(addDays(DAY, 1), "10:20", TZ)),
      source: "phone",
      status: "confirmed",
    });

    const times = await findDoctorFreeTimes(clinic.id, doctor.id, 3, NOW);
    expect(times.map((t) => `${t.date} ${t.time}`)).toEqual([`${addDays(DAY, 1)} 10:20`, `${addDays(DAY, 1)} 10:30`, `${addDays(DAY, 1)} 10:40`]);
  });

  it("is empty for a doctor with no booking types, a hidden doctor, or another clinic's doctor", async () => {
    const [clinic, other] = await makeClinics(2);
    const doctor = await makeDoctor(clinic.id);
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: addDays(DAY, 1), startMinutes: 600, endMinutes: 660 } });
    expect(await findDoctorFreeTimes(clinic.id, doctor.id, 5, NOW)).toEqual([]);
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 20 } });
    expect(await findDoctorFreeTimes(other.id, doctor.id, 5, NOW)).toEqual([]);
    await unscopedDb.doctor.update({ where: { id: doctor.id }, data: { isActive: false } });
    expect(await findDoctorFreeTimes(clinic.id, doctor.id, 5, NOW)).toEqual([]);
  });
});
