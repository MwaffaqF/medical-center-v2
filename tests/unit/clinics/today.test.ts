import { beforeEach, describe, expect, it } from "vitest";
import { addDays, zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { todayOverview } from "@/server/clinics/today";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const DAY = "2027-03-10";
const NOW = zonedToUtc(DAY, "12:00", TZ);

describe("todayOverview", () => {
  it("lists only this clinic's doctors working today, with their open periods and today's booked count", async () => {
    const [clinic, other] = await makeClinics(2);
    const [a, b, c, inactive] = await Promise.all([makeDoctor(clinic.id), makeDoctor(clinic.id), makeDoctor(clinic.id), makeDoctor(clinic.id)]);
    await unscopedDb.doctor.update({ where: { id: inactive.id }, data: { isActive: false } });
    const elsewhere = await makeDoctor(other.id);
    const session = (clinicId: string, doctorId: string, date: string, start: number, end: number, status: "open" | "closed" = "open") =>
      unscopedDb.availabilitySession.create({ data: { clinicId, doctorId, date, startMinutes: start, endMinutes: end, status } });
    await session(clinic.id, a.id, DAY, 960, 1080); // afternoon first, to check the order
    await session(clinic.id, a.id, DAY, 540, 720);
    await session(clinic.id, b.id, DAY, 600, 660, "closed");
    await session(clinic.id, c.id, addDays(DAY, 1), 600, 660);
    await session(clinic.id, inactive.id, DAY, 600, 660);
    await session(other.id, elsewhere.id, DAY, 600, 660);

    const patient = await makePatient(clinic.id, { fullName: "سعاد", phone: "+963911111111" });
    const book = (start: string, end: string, date = DAY, status: "confirmed" | "cancelled" = "confirmed") =>
      insertAppointment(clinic.id, {
        patientId: patient.id,
        doctorId: a.id,
        bookingType: "visit",
        startAt: new Date(zonedToUtc(date, start, TZ)),
        endAt: new Date(zonedToUtc(date, end, TZ)),
        source: "phone",
        status,
      });
    await book("09:00", "09:30");
    await book("16:00", "16:30");
    await book("10:00", "10:30", DAY, "cancelled");
    await book("09:00", "09:30", addDays(DAY, 1));

    const today = await todayOverview(clinic.id, TZ, NOW);
    expect(today.date).toBe(DAY);
    expect(today.doctors.map((d) => d.id)).toEqual([a.id]);
    expect(today.doctors[0]?.periods).toEqual([
      { startMinutes: 540, endMinutes: 720 },
      { startMinutes: 960, endMinutes: 1080 },
    ]);
    expect(today.doctors[0]?.booked).toBe(2);
    expect(today.bookedTotal).toBe(2);
  });
});
