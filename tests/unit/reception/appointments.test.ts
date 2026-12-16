import { beforeEach, describe, expect, it } from "vitest";
import { zonedToUtc } from "@/lib/time";
import { insertAppointment } from "@/server/clinics/appointments";
import { unscopedDb } from "@/server/db/client";
import { appointmentDetail, changeAppointmentStatus, dayCalendar, dayQueue, saveInternalNote } from "@/server/reception/appointments";
import { ReceptionError } from "@/server/reception/errors";
import { appointmentMessages, logAppointmentMessage } from "@/server/reception/messages";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const DAY = "2027-03-10";

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const actor = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, select: { userId: true } });
  const doctor = await makeDoctor(clinic.id);
  const patient = await makePatient(clinic.id, { fullName: "سعاد", phone: "+963911111111" });
  const book = (time: string, status: "pending" | "confirmed" | "cancelled" = "pending", doctorId = doctor.id) =>
    insertAppointment(clinic.id, {
      patientId: patient.id,
      doctorId,
      bookingType: "visit",
      startAt: new Date(zonedToUtc(DAY, time, TZ)),
      endAt: new Date(zonedToUtc(DAY, time, TZ) + 30 * 60_000),
      source: "website",
      status,
      priceSnapshot: 15000,
    });
  return { clinic, other, actorId: actor.userId, doctor, patient, book };
}

describe("changeAppointmentStatus", () => {
  it("walks the lifecycle, writing the stamps, one history row per change and the audit log", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    const t0 = zonedToUtc(DAY, "08:00", TZ);
    expect(await changeAppointmentStatus(actorId, clinic.id, id, "confirm", { now: t0 })).toBe("confirmed");
    expect(await changeAppointmentStatus(actorId, clinic.id, id, "check_in", { now: t0 + 60_000 })).toBe("checked_in");
    expect(await changeAppointmentStatus(actorId, clinic.id, id, "complete", { now: t0 + 120_000 })).toBe("completed");

    const row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("completed");
    expect(row.confirmedAt?.getTime()).toBe(t0);
    expect(row.checkedInAt?.getTime()).toBe(t0 + 60_000);
    expect(row.completedAt?.getTime()).toBe(t0 + 120_000);

    const events = await unscopedDb.appointmentEvent.findMany({ where: { appointmentId: id }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => [e.fromStatus, e.toStatus, e.actorId])).toEqual([
      ["pending", "confirmed", actorId],
      ["confirmed", "checked_in", actorId],
      ["checked_in", "completed", actorId],
    ]);
    const audits = await unscopedDb.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: "asc" } });
    expect(audits.map((a) => a.action)).toEqual(["appointment.confirm", "appointment.check_in", "appointment.complete"]);
  });

  it("refuses a transition the lifecycle does not allow", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await expect(changeAppointmentStatus(actorId, clinic.id, id, "complete")).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(changeAppointmentStatus(actorId, clinic.id, id, "reopen")).rejects.toBeInstanceOf(ReceptionError);
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("pending");
    expect(await unscopedDb.appointmentEvent.count()).toBe(0);
  });

  it("cancels with a reason and who did it; reopening clears them", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await changeAppointmentStatus(actorId, clinic.id, id, "cancel", { reason: "  مسافر  " });
    let row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "cancelled", cancelReason: "مسافر", cancelledById: actorId });
    expect(row.cancelledAt).not.toBeNull();
    expect((await unscopedDb.appointmentEvent.findFirstOrThrow({ where: { appointmentId: id } })).reason).toBe("مسافر");

    await changeAppointmentStatus(actorId, clinic.id, id, "reopen");
    row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "confirmed", cancelReason: null, cancelledById: null, cancelledAt: null });
  });

  it("refuses a too long cancel reason", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await expect(changeAppointmentStatus(actorId, clinic.id, id, "cancel", { reason: "x".repeat(501) })).rejects.toMatchObject({ code: "text_too_long" });
  });

  it("does not reopen onto a time someone else took meanwhile", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await changeAppointmentStatus(actorId, clinic.id, id, "cancel");
    await book("09:00");
    await expect(changeAppointmentStatus(actorId, clinic.id, id, "reopen")).rejects.toMatchObject({ code: "slot_taken" });
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("cancelled");
  });

  it("never touches another clinic's appointment", async () => {
    const { other, actorId, book } = await setup();
    const { id } = await book("09:00");
    await expect(changeAppointmentStatus(actorId, other.id, id, "confirm")).rejects.toMatchObject({ code: "not_found" });
    await expect(saveInternalNote(actorId, other.id, id, "x")).rejects.toMatchObject({ code: "not_found" });
    await expect(logAppointmentMessage(actorId, other.id, id, "reminder")).rejects.toMatchObject({ code: "not_found" });
    expect(await appointmentDetail(other.id, id)).toBeNull();
    expect(await appointmentMessages(other.id, id)).toBeNull();
    expect(await dayCalendar(other.id, DAY, TZ)).toEqual([]);
    expect(await dayQueue(other.id, DAY, TZ)).toEqual([]);
  });
});

describe("internal note", () => {
  it("saves, trims and clears the note, auditing each real change", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await saveInternalNote(actorId, clinic.id, id, "  يأتي مع والدته ");
    await saveInternalNote(actorId, clinic.id, id, "يأتي مع والدته");
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id } })).internalNote).toBe("يأتي مع والدته");
    await saveInternalNote(actorId, clinic.id, id, "");
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id } })).internalNote).toBeNull();
    expect(await unscopedDb.auditLog.count({ where: { targetId: id, action: "appointment.note" } })).toBe(2);
  });
});

describe("dayCalendar and dayQueue", () => {
  it("places the day's appointments under their doctors, in minutes from local midnight", async () => {
    const { clinic, doctor, book } = await setup();
    const idle = await makeDoctor(clinic.id);
    const offToday = await makeDoctor(clinic.id);
    await unscopedDb.availabilitySession.createMany({
      data: [
        { clinicId: clinic.id, doctorId: doctor.id, date: DAY, startMinutes: 540, endMinutes: 720 },
        { clinicId: clinic.id, doctorId: idle.id, date: DAY, startMinutes: 600, endMinutes: 660 },
        { clinicId: clinic.id, doctorId: offToday.id, date: DAY, startMinutes: 600, endMinutes: 660, status: "closed" },
      ],
    });
    await book("09:00");
    await book("10:00", "cancelled");
    const columns = await dayCalendar(clinic.id, DAY, TZ);
    expect(columns.map((c) => c.id).sort()).toEqual([doctor.id, idle.id].sort());
    const col = columns.find((c) => c.id === doctor.id)!;
    expect(col.periods).toEqual([{ startMinutes: 540, endMinutes: 720, status: "open" }]);
    expect(col.appointments.map((a) => [a.startMinutes, a.endMinutes, a.status])).toEqual([
      [540, 570, "pending"],
      [600, 630, "cancelled"],
    ]);

    const queue = await dayQueue(clinic.id, DAY, TZ);
    expect(queue.map((q) => [q.time, q.status, q.patientName])).toEqual([
      ["09:00", "pending", "سعاد"],
      ["10:00", "cancelled", "سعاد"],
    ]);
  });
});

describe("appointment panel", () => {
  it("shows the actions, and a history of changes and messages with who did them", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await changeAppointmentStatus(actorId, clinic.id, id, "confirm");
    await logAppointmentMessage(actorId, clinic.id, id, "confirmation");
    const detail = (await appointmentDetail(clinic.id, id))!;
    expect(detail.status).toBe("confirmed");
    expect(detail.actions).toEqual(["check_in", "complete", "no_show", "cancel"]);
    expect(detail.history.map((h) => h.kind)).toEqual(["event", "message"]);
    expect(detail.history.every((h) => h.actorName?.startsWith("Manager"))).toBe(true);
  });

  it("refuses an unknown template", async () => {
    const { clinic, actorId, book } = await setup();
    const { id } = await book("09:00");
    await expect(logAppointmentMessage(actorId, clinic.id, id, "request_followup")).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("fills the WhatsApp messages in the patient's language with the clinic's wording", async () => {
    const { clinic, patient, book } = await setup();
    const { id, referenceCode } = await book("09:00");
    await unscopedDb.messageTemplate.create({ data: { clinicId: clinic.id, key: "reminder", bodyAr: "تذكير {patient_name} {time} {reference}", bodyEn: "Reminder {patient_name}" } });
    let messages = (await appointmentMessages(clinic.id, id))!;
    expect(messages.map((m) => m.key)).toEqual(["confirmation", "reminder", "rescheduled", "cancelled"]);
    const reminder = messages.find((m) => m.key === "reminder")!;
    expect(reminder.text.startsWith("تذكير سعاد 9:00")).toBe(true);
    expect(reminder.text.endsWith(referenceCode)).toBe(true);
    expect(reminder.url.startsWith("https://wa.me/963911111111?text=")).toBe(true);
    expect(messages.find((m) => m.key === "confirmation")!.text).toContain("معاينة");

    await unscopedDb.patient.update({ where: { id: patient.id }, data: { preferredLocale: "en" } });
    messages = (await appointmentMessages(clinic.id, id))!;
    expect(messages.find((m) => m.key === "reminder")!.text).toBe("Reminder سعاد");
    expect(messages.find((m) => m.key === "confirmation")!.text).toContain("Visit");
  });
});
