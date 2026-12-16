import { beforeEach, describe, expect, it } from "vitest";
import { zonedToUtc } from "@/lib/time";
import { unscopedDb } from "@/server/db/client";
import { createReceptionAppointment } from "@/server/reception/booking";
import { listRequests, logRequestMessage, requestFollowupMessage, requestForBooking, setRequestStatus } from "@/server/reception/requests";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const DAY = "2027-03-10";
const NOW = zonedToUtc(DAY, "08:00", "Asia/Damascus");

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const { userId: actorId } = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, select: { userId: true } });
  const doctor = await makeDoctor(clinic.id);
  await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 30, price: 1000 } });
  await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: DAY, startMinutes: 540, endMinutes: 660 } });
  const patient = await makePatient(clinic.id, { fullName: "سعاد", phone: "+963911111111" });
  const request = (code: string, status: "new" | "contacted" | "declined" = "new") =>
    unscopedDb.bookingRequest.create({ data: { clinicId: clinic.id, referenceCode: code, patientId: patient.id, doctorId: doctor.id, bookingType: "visit", preferredDate: DAY, status } });
  return { clinic, other, actorId, doctor, patient, request };
}

describe("requests inbox", () => {
  it("lists open requests by default with counts per status", async () => {
    const { clinic, request } = await setup();
    await request("AAA-001");
    await request("BBB-002", "contacted");
    await request("CCC-003", "declined");
    const open = await listRequests(clinic.id);
    expect(open.requests.map((r) => r.referenceCode).sort()).toEqual(["AAA-001", "BBB-002"]);
    expect(open.counts).toEqual({ new: 1, contacted: 1, converted: 0, declined: 1 });
    expect((await listRequests(clinic.id, "declined")).requests.map((r) => r.referenceCode)).toEqual(["CCC-003"]);
  });

  it("marks contacted or declined with who did it; a booked request cannot change", async () => {
    const { clinic, actorId, request } = await setup();
    const r = await request("AAA-001");
    await setRequestStatus(actorId, clinic.id, r.id, "contacted");
    expect(await unscopedDb.bookingRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "contacted", handledById: actorId });
    await expect(setRequestStatus(actorId, clinic.id, r.id, "converted")).rejects.toMatchObject({ code: "invalid_input" });
    await unscopedDb.bookingRequest.update({ where: { id: r.id }, data: { status: "converted" } });
    await expect(setRequestStatus(actorId, clinic.id, r.id, "declined")).rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("fills the follow-up message, logs it, and a new request becomes contacted", async () => {
    const { clinic, actorId, request } = await setup();
    const r = await request("AAA-001");
    const message = (await requestFollowupMessage(clinic.id, r.id))!;
    expect(message.text).toContain("سعاد");
    expect(message.url.startsWith("https://wa.me/963911111111?text=")).toBe(true);
    await logRequestMessage(actorId, clinic.id, r.id);
    expect((await unscopedDb.bookingRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("contacted");
    expect(await unscopedDb.messageLog.count({ where: { requestId: r.id } })).toBe(1);
    expect((await listRequests(clinic.id)).requests[0]?.messages).toBe(1);
  });

  it("booking a request converts it and links the appointment", async () => {
    const { clinic, actorId, doctor, patient, request } = await setup();
    const r = await request("AAA-001");
    expect((await requestForBooking(clinic.id, r.id))?.patient.id).toBe(patient.id);
    const made = await createReceptionAppointment(
      actorId,
      clinic.id,
      { patientId: patient.id, doctorId: doctor.id, bookingType: "visit", date: DAY, time: "09:00", source: "phone", override: false, requestId: r.id },
      null,
      NOW,
    );
    expect(await unscopedDb.bookingRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "converted", appointmentId: made.id, handledById: actorId });
    expect(await requestForBooking(clinic.id, r.id)).toBeNull();
    await expect(
      createReceptionAppointment(actorId, clinic.id, { patientId: patient.id, doctorId: doctor.id, bookingType: "visit", date: DAY, time: "10:00", source: "phone", override: false, requestId: r.id }, null, NOW),
    ).rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("stays inside the clinic", async () => {
    const { other, actorId, request } = await setup();
    const r = await request("AAA-001");
    expect((await listRequests(other.id)).requests).toEqual([]);
    await expect(setRequestStatus(actorId, other.id, r.id, "declined")).rejects.toMatchObject({ code: "not_found" });
    await expect(logRequestMessage(actorId, other.id, r.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await requestFollowupMessage(other.id, r.id)).toBeNull();
    expect(await requestForBooking(other.id, r.id)).toBeNull();
  });
});
