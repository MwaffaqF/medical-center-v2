import "server-only";
import { cache } from "react";
import { computeSlots, sessionInstant, type SlotSession } from "@/lib/slots";
import { addDays, todayIn } from "@/lib/time";
import { BLOCKING_STATUSES } from "@/server/clinics/appointments";
import { scopedDb, unscopedDb } from "@/server/db/client";

/**
 * The website's next free times: for each shown doctor, the first time a patient could book a visit
 * (or the doctor's first offered booking type), under the clinic's public rules (minimum notice,
 * booking window). Only times and doctor ids leave this file: never patients or appointments.
 */
export type NextFreeTime = { doctorId: string; date: string; time: string; startAt: number };

export const findNextFreeTimes = cache(async (clinicId: string, now: number = Date.now()): Promise<Map<string, NextFreeTime>> => {
  const clinic = await unscopedDb.clinic.findUniqueOrThrow({
    where: { id: clinicId },
    select: { timeZone: true, slotStepMinutes: true, minLeadMinutes: true, maxAdvanceDays: true },
  });
  const db = scopedDb(clinicId);
  const today = todayIn(clinic.timeZone, now);
  const last = addDays(today, clinic.maxAdvanceDays + 1);
  const [doctors, sessions, booked] = await Promise.all([
    db.doctor.findMany({
      where: { isActive: true },
      select: { id: true, services: { where: { isActive: true }, select: { bookingType: true, durationMinutes: true } } },
    }),
    db.availabilitySession.findMany({
      where: { status: "open", date: { gte: today, lte: last } },
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
      select: { id: true, doctorId: true, date: true, startMinutes: true, endMinutes: true, status: true },
    }),
    db.appointment.findMany({
      where: {
        status: { in: [...BLOCKING_STATUSES] },
        endAt: { gt: new Date(now) },
        startAt: { lt: new Date(sessionInstant(last, 1440, clinic.timeZone)) },
      },
      select: { doctorId: true, startAt: true, endAt: true },
    }),
  ]);

  const out = new Map<string, NextFreeTime>();
  for (const doctor of doctors) {
    const service = doctor.services.find((s) => s.bookingType === "visit") ?? doctor.services[0];
    if (!service) continue;
    const own: SlotSession[] = sessions.filter((s) => s.doctorId === doctor.id);
    if (own.length === 0) continue;
    const busy = booked.filter((b) => b.doctorId === doctor.id).map((b) => ({ startAt: b.startAt.getTime(), endAt: b.endAt.getTime() }));
    const [first] = computeSlots(own, busy, {
      timeZone: clinic.timeZone,
      durationMinutes: service.durationMinutes,
      stepMinutes: clinic.slotStepMinutes,
      minLeadMinutes: clinic.minLeadMinutes,
      maxAdvanceDays: clinic.maxAdvanceDays,
      now,
    });
    if (first) out.set(doctor.id, { doctorId: doctor.id, date: first.date, time: first.time, startAt: first.startAt });
  }
  return out;
});

/**
 * A doctor's coming free times for one booking type (the visit, else the first offered type),
 * under the same public rules, at most `limit` of them. Only dates and times leave this file.
 */
export type DoctorFreeTime = { date: string; time: string; startAt: number };

export const findDoctorFreeTimes = cache(async (clinicId: string, doctorId: string, limit = 12, now: number = Date.now()): Promise<DoctorFreeTime[]> => {
  const clinic = await unscopedDb.clinic.findUniqueOrThrow({
    where: { id: clinicId },
    select: { timeZone: true, slotStepMinutes: true, minLeadMinutes: true, maxAdvanceDays: true },
  });
  const db = scopedDb(clinicId);
  const today = todayIn(clinic.timeZone, now);
  const last = addDays(today, clinic.maxAdvanceDays + 1);
  const doctor = await db.doctor.findFirst({
    where: { id: doctorId, isActive: true },
    select: { services: { where: { isActive: true }, select: { bookingType: true, durationMinutes: true } } },
  });
  const service = doctor?.services.find((s) => s.bookingType === "visit") ?? doctor?.services[0];
  if (!service) return [];
  const [sessions, booked] = await Promise.all([
    db.availabilitySession.findMany({
      where: { doctorId, status: "open", date: { gte: today, lte: last } },
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
      select: { id: true, doctorId: true, date: true, startMinutes: true, endMinutes: true, status: true },
    }),
    db.appointment.findMany({
      where: {
        doctorId,
        status: { in: [...BLOCKING_STATUSES] },
        endAt: { gt: new Date(now) },
        startAt: { lt: new Date(sessionInstant(last, 1440, clinic.timeZone)) },
      },
      select: { startAt: true, endAt: true },
    }),
  ]);
  if (sessions.length === 0) return [];
  const slots = computeSlots(
    sessions,
    booked.map((b) => ({ startAt: b.startAt.getTime(), endAt: b.endAt.getTime() })),
    {
      timeZone: clinic.timeZone,
      durationMinutes: service.durationMinutes,
      stepMinutes: clinic.slotStepMinutes,
      minLeadMinutes: clinic.minLeadMinutes,
      maxAdvanceDays: clinic.maxAdvanceDays,
      now,
    },
  );
  return slots.slice(0, limit).map((s) => ({ date: s.date, time: s.time, startAt: s.startAt }));
});
