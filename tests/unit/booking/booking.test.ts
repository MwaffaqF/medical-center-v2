import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn, zonedToUtc } from "@/lib/time";
import { createWebsiteBooking, findBookingConfirmation } from "@/server/booking/book";
import { bookableDoctors } from "@/server/booking/catalog";
import { BookingError } from "@/server/booking/errors";
import { monthFreeTimes } from "@/server/booking/free-times";
import { checkPublicSubmission, MAX_PER_PHONE_PER_DAY, verifyTurnstile } from "@/server/booking/guard";
import { readVisitor } from "@/server/booking/input";
import { createCallBackRequest, newestWebsiteActivity } from "@/server/booking/requests";
import { buildIcs } from "@/server/booking/ics";
import { ClinicScopeError, lockInTransaction, scopedDb, unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor } from "@/tests/setup/factories";

beforeEach(truncateAll);

const TZ = "Asia/Damascus";
const tomorrow = () => addDays(todayIn(TZ), 1);
const at = (time: string, date = tomorrow()) => zonedToUtc(date, time, TZ);
const visitor = (fullName = "سعاد الأحمد", phone = "+963944111222") => ({ fullName, phone, note: null, locale: "ar" as const });

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const doctor = await makeDoctor(clinic.id);
  await unscopedDb.doctorService.createMany({
    data: [
      { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 30, price: 50000 },
      { clinicId: clinic.id, doctorId: doctor.id, bookingType: "revisit", durationMinutes: 20, price: null },
    ],
  });
  await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: tomorrow(), startMinutes: 600, endMinutes: 720 } });
  const book = (time: string, extra: Partial<Parameters<typeof createWebsiteBooking>[1]> = {}) =>
    createWebsiteBooking(clinic.id, { doctorId: doctor.id, bookingType: "visit", startAt: at(time), visitor: visitor(), ...extra }, "203.0.113.5");
  return { clinic, other, doctor, book };
}

describe("free times", () => {
  it("opens on the month with the first free time and lists that day's times", async () => {
    const { clinic, doctor } = await setup();
    const month = await monthFreeTimes(clinic.id, doctor.id, "visit", null);
    expect(month?.hasAny).toBe(true);
    expect(month?.month).toBe(tomorrow().slice(0, 7));
    const times = month!.days[tomorrow()]!.map((t) => t.time);
    expect(times[0]).toBe("10:00");
    expect(times.at(-1)).toBe("11:30");
  });

  it("says when a doctor has no free time, and refuses a type the doctor does not offer", async () => {
    const { clinic } = await setup();
    const idle = await makeDoctor(clinic.id);
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: idle.id, bookingType: "visit", durationMinutes: 30 } });
    expect((await monthFreeTimes(clinic.id, idle.id, "visit", null))?.hasAny).toBe(false);
    expect(await monthFreeTimes(clinic.id, idle.id, "session", null)).toBeNull();
  });

  it("does not show another clinic's doctor", async () => {
    const { other, doctor } = await setup();
    expect(await monthFreeTimes(other.id, doctor.id, "visit", null)).toBeNull();
    expect(await bookableDoctors(other.id)).toEqual([]);
  });

  it("lists bookable doctors with their types in order", async () => {
    const { clinic, doctor } = await setup();
    await makeDoctor(clinic.id); // no booking types: left out
    const doctors = await bookableDoctors(clinic.id);
    expect(doctors.map((d) => d.id)).toEqual([doctor.id]);
    expect(doctors[0]!.services.map((s) => s.bookingType)).toEqual(["visit", "revisit"]);
  });
});

describe("website booking", () => {
  it("books a free time as pending, with the price, and adds the patient", async () => {
    const { clinic, book } = await setup();
    const result = await book("10:00");
    expect(result.referenceCode).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}$/);
    const row = await unscopedDb.appointment.findUniqueOrThrow({ where: { id: result.id }, include: { patient: true } });
    expect(row).toMatchObject({ clinicId: clinic.id, status: "pending", source: "website", priceSnapshot: 50000, revisitFlag: false });
    expect(row.patient).toMatchObject({ fullName: "سعاد الأحمد", phone: "+963944111222", source: "website" });
    expect(await unscopedDb.auditLog.count({ where: { action: "appointment.booked_online", targetId: result.id } })).toBe(1);
    const confirmation = await findBookingConfirmation(clinic.id, result.id);
    expect(confirmation).toMatchObject({ referenceCode: result.referenceCode, price: 50000, startAt: at("10:00") });
  });

  it("refuses a taken or overlapping time, a time off the steps and a time outside the period", async () => {
    const { book } = await setup();
    await book("10:00");
    await expect(book("10:00", { visitor: visitor("خالد") })).rejects.toMatchObject({ code: "slot_taken" });
    await expect(book("10:20")).rejects.toMatchObject({ code: "slot_taken" });
    await expect(book("10:35")).rejects.toMatchObject({ code: "slot_taken" });
    await expect(book("11:40")).rejects.toMatchObject({ code: "slot_taken" });
    await book("10:30");
  });

  it("lets only one of several simultaneous bookings of the same time through", async () => {
    const { book } = await setup();
    const results = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => book("11:00", { visitor: visitor(`مريض ${i}`, `+96394411122${i}`) })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "slot_taken" });
  });

  it("respects the minimum notice", async () => {
    const { clinic, doctor } = await setup();
    const today = todayIn(TZ);
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: today, startMinutes: 0, endMinutes: 1440 } });
    const soon = Math.ceil((Date.now() + 30 * 60_000) / 600_000) * 600_000;
    await expect(
      createWebsiteBooking(clinic.id, { doctorId: doctor.id, bookingType: "visit", startAt: soon, visitor: visitor() }, null),
    ).rejects.toMatchObject({ code: "slot_taken" });
  });

  it("joins a returning patient by phone and name, but adds a family member as a new patient", async () => {
    const { clinic, book } = await setup();
    await book("10:00", { visitor: visitor("سعاد الاحمد") });
    await book("10:30", { visitor: visitor("سعاد احمد") });
    await book("11:00", { visitor: visitor("ليلى الأحمد") });
    const patients = await unscopedDb.patient.findMany({ where: { clinicId: clinic.id }, orderBy: { createdAt: "asc" } });
    expect(patients.map((p) => p.fullName)).toEqual(["سعاد الاحمد", "ليلى الأحمد"]);
  });

  it("flags a re-visit without a completed visit with the same doctor, but books it", async () => {
    const { book } = await setup();
    const first = await book("10:00", { bookingType: "revisit" });
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: first.id } })).revisitFlag).toBe(true);
    await unscopedDb.appointment.update({ where: { id: first.id }, data: { status: "completed" } });
    const second = await book("11:00", { bookingType: "revisit" });
    expect((await unscopedDb.appointment.findUniqueOrThrow({ where: { id: second.id } })).revisitFlag).toBe(false);
  });

  it("refuses a hidden doctor, another clinic's doctor and a type not offered", async () => {
    const { clinic, other, doctor, book } = await setup();
    await expect(book("10:00", { bookingType: "session" })).rejects.toMatchObject({ code: "type_unavailable" });
    await expect(
      createWebsiteBooking(other.id, { doctorId: doctor.id, bookingType: "visit", startAt: at("10:00"), visitor: visitor() }, null),
    ).rejects.toMatchObject({ code: "doctor_unavailable" });
    await unscopedDb.doctor.update({ where: { id: doctor.id }, data: { isActive: false } });
    await expect(book("10:00")).rejects.toMatchObject({ code: "doctor_unavailable" });
    expect(await unscopedDb.appointment.count({ where: { clinicId: clinic.id } })).toBe(0);
  });

  it("does not show one clinic's booking on another clinic's confirmation page", async () => {
    const { other, book } = await setup();
    const { id } = await book("10:00");
    expect(await findBookingConfirmation(other.id, id)).toBeNull();
  });
});

describe("call-back requests", () => {
  it("saves a new request with the patient, and lists it with website bookings, newest first", async () => {
    const { clinic, doctor, book } = await setup();
    await book("10:00");
    const request = await createCallBackRequest(
      clinic.id,
      { doctorId: doctor.id, bookingType: "visit", preferredDate: addDays(todayIn(TZ), 3), preferredPeriod: "evening", visitor: visitor("كريم") },
      null,
    );
    expect(request.referenceCode).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}$/);
    const row = await unscopedDb.bookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(row).toMatchObject({ clinicId: clinic.id, status: "new", preferredPeriod: "evening" });
    const activity = await newestWebsiteActivity(clinic.id);
    expect(activity.map((a) => a.kind)).toEqual(["request", "booking"]);
    expect(activity[0]).toMatchObject({ patientName: "كريم", referenceCode: request.referenceCode });
  });

  it("refuses a day in the past and another clinic's doctor", async () => {
    const { clinic, other, doctor } = await setup();
    const base = { doctorId: doctor.id, bookingType: "visit" as const, preferredPeriod: "any" as const, visitor: visitor() };
    await expect(createCallBackRequest(clinic.id, { ...base, preferredDate: addDays(todayIn(TZ), -1) }, null)).rejects.toMatchObject({ code: "date_invalid" });
    await expect(createCallBackRequest(other.id, { ...base, preferredDate: null }, null)).rejects.toMatchObject({ code: "doctor_unavailable" });
    expect(await newestWebsiteActivity(other.id)).toEqual([]);
  });

  it("refuses a request linked to another clinic's appointment (database rule)", async () => {
    const { clinic, other, doctor, book } = await setup();
    const { id: appointmentId } = await book("10:00");
    const request = await createCallBackRequest(clinic.id, { doctorId: doctor.id, bookingType: "visit", preferredDate: null, preferredPeriod: "any", visitor: visitor() }, null);
    const otherDoctor = await makeDoctor(other.id);
    const otherPatient = await unscopedDb.patient.create({ data: { clinicId: other.id, fullName: "x", normalizedName: "x", phone: "+963944000000", source: "website" } });
    const foreign = await unscopedDb.appointment.create({
      data: { clinicId: other.id, referenceCode: "AAA-AAA", patientId: otherPatient.id, doctorId: otherDoctor.id, bookingType: "visit", startAt: new Date(at("10:00")), endAt: new Date(at("10:30")), source: "phone" },
    });
    await expect(unscopedDb.bookingRequest.update({ where: { id: request.id }, data: { appointmentId: foreign.id } })).rejects.toThrow();
    await unscopedDb.bookingRequest.update({ where: { id: request.id }, data: { appointmentId } });
  });
});

describe("visitor details", () => {
  it("reads a local number, Arabic digits and the consent", () => {
    expect(readVisitor({ fullName: "  سعاد   أحمد ", phone: "٠٩٤٤ ١١١ ٢٢٢", consent: "on", locale: "en" }, "SY")).toEqual({
      fullName: "سعاد أحمد",
      phone: "+963944111222",
      note: null,
      locale: "en",
    });
    const fail = (raw: Record<string, string>) => {
      try {
        readVisitor({ fullName: "سعاد", phone: "0944111222", consent: "on", ...raw }, "SY");
      } catch (e) {
        return (e as BookingError).code;
      }
      return "ok";
    };
    expect(fail({ fullName: "x" })).toBe("name_invalid");
    expect(fail({ fullName: "12345" })).toBe("name_invalid");
    expect(fail({ phone: "123" })).toBe("phone_invalid");
    expect(fail({ note: "a".repeat(501) })).toBe("note_too_long");
    expect(fail({ consent: "" })).toBe("consent_required");
  });
});

describe("abuse limits", () => {
  const saved = { site: env.TURNSTILE_SITE_KEY, secret: env.TURNSTILE_SECRET_KEY };
  afterEach(() => {
    env.TURNSTILE_SITE_KEY = saved.site;
    env.TURNSTILE_SECRET_KEY = saved.secret;
  });

  it("refuses the honeypot, then limits per phone", async () => {
    const [clinic] = await makeClinics(1);
    const check = { clinicId: clinic.id, phone: "+963944111222", ip: null, honeypot: null, turnstileToken: null };
    await expect(checkPublicSubmission({ ...check, honeypot: "spam" })).rejects.toMatchObject({ code: "bot_check_failed" });
    for (let i = 0; i < MAX_PER_PHONE_PER_DAY; i++) await checkPublicSubmission(check);
    await expect(checkPublicSubmission(check)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("checks Turnstile only when both keys are set", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls++;
      return new Response(JSON.stringify({ success: calls > 1 }));
    }) as typeof fetch;
    await verifyTurnstile(null, null, fetcher); // off
    env.TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
    env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";
    await expect(verifyTurnstile(null, null, fetcher)).rejects.toMatchObject({ code: "bot_check_failed" });
    await expect(verifyTurnstile("token", null, fetcher)).rejects.toMatchObject({ code: "bot_check_failed" });
    await verifyTurnstile("token", "203.0.113.5", fetcher);
    expect(calls).toBe(2);
  });
});

describe("the doctor lock", () => {
  it("is the only raw statement scopedDb allows, and only for its own clinic", async () => {
    const [a, b] = await makeClinics(2);
    await scopedDb(a.id).$transaction(async (tx) => lockInTransaction(tx, a.id, "doctor:x"));
    await expect(scopedDb(a.id).$transaction(async (tx) => lockInTransaction(tx, b.id, "doctor:x"))).rejects.toBeInstanceOf(ClinicScopeError);
    const raw = scopedDb(a.id) as unknown as { $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number> };
    await expect(raw.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${a.id}:x`}, 1))`).rejects.toBeInstanceOf(ClinicScopeError);
    await expect(raw.$executeRaw`DELETE FROM "Doctor" WHERE "clinicId" = ${a.id}`).rejects.toBeInstanceOf(ClinicScopeError);
  });
});

describe("calendar file", () => {
  it("holds the event, escapes text and folds long lines", () => {
    const ics = buildIcs({ uid: "K7M-4QX@clinic", startAt: Date.UTC(2026, 11, 20, 7, 0), endAt: Date.UTC(2026, 11, 20, 7, 30), title: "Visit, Dr. Lama; DentaLine", description: "Reference K7M-4QX\nBring your ID ".repeat(4), now: 0 });
    expect(ics).toContain("DTSTART:20261220T070000Z");
    expect(ics).toContain("DTEND:20261220T073000Z");
    expect(ics).toContain("SUMMARY:Visit\\, Dr. Lama\\; DentaLine");
    expect(ics).toContain("TRIGGER:-PT2H");
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
