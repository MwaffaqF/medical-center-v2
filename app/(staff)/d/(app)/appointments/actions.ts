"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isStatusAction } from "@/lib/appointments";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { changeAppointmentStatus, saveInternalNote } from "@/server/reception/appointments";
import { createReceptionAppointment, findPatientsByPhone, freeTimesForDay, rescheduleAppointment, type ReceptionSource } from "@/server/reception/booking";
import { logAppointmentMessage } from "@/server/reception/messages";
import { sectionPath } from "@/server/routing/urls";

/** Reception's appointment actions (Plan 5). Managers and receptionists; the clinic comes from the session. */

const text = (fd: FormData, key: string, max: number) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

async function run(fn: (actorId: string, clinicId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  try {
    await fn(user.id, clinic.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

export async function changeAppointmentStatusAction(fd: FormData): Promise<FormState> {
  const action = text(fd, "action", 20);
  if (!isStatusAction(action)) return { error: "invalid_input" };
  return run((actor, clinicId, ip) => changeAppointmentStatus(actor, clinicId, text(fd, "id", 64), action, { reason: text(fd, "reason", 600), ip }));
}

export async function saveAppointmentNoteAction(fd: FormData): Promise<FormState> {
  return run((actor, clinicId, ip) => saveInternalNote(actor, clinicId, text(fd, "id", 64), text(fd, "note", 2100), ip));
}

export async function logAppointmentMessageAction(fd: FormData): Promise<FormState> {
  return run((actor, clinicId, ip) => logAppointmentMessage(actor, clinicId, text(fd, "id", 64), text(fd, "template", 40), ip));
}

// ---- New appointment and move (Slice 2) ----

const BOOKING_TYPES = ["visit", "revisit", "session"] as const;
const bookingType = (fd: FormData) => {
  const v = text(fd, "bookingType", 20);
  return (BOOKING_TYPES as readonly string[]).includes(v) ? (v as (typeof BOOKING_TYPES)[number]) : null;
};

export type PatientSearch = { error: ErrorKey } | { ok: true; phone: string; patients: { id: string; fullName: string; lastVisit: string | null }[] };

export async function findPatientsAction(fd: FormData): Promise<PatientSearch> {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const found = await findPatientsByPhone(clinic.id, text(fd, "phone", 40));
  if (!found) return { error: "phone_invalid" };
  return { ok: true, phone: found.phone, patients: found.patients.map((p) => ({ id: p.id, fullName: p.fullName, lastVisit: p.lastVisit?.toISOString() ?? null })) };
}

export type FreeTimesResult = { error: ErrorKey } | { ok: true; durationMinutes: number; times: string[] };

export async function freeTimesAction(fd: FormData): Promise<FreeTimesResult> {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const type = bookingType(fd);
  if (!type) return { error: "invalid_input" };
  try {
    const free = await freeTimesForDay(clinic.id, { doctorId: text(fd, "doctorId", 64), bookingType: type, date: text(fd, "date", 10), excludeId: text(fd, "excludeId", 64) || undefined });
    return { ok: true, ...free };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}

export async function createAppointmentAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const type = bookingType(fd);
  if (!type) return { error: "invalid_input" };
  let id: string;
  try {
    ({ id } = await createReceptionAppointment(
      user.id,
      clinic.id,
      {
        patientId: text(fd, "patientId", 64) || null,
        fullName: text(fd, "fullName", 200),
        phone: text(fd, "phone", 40),
        doctorId: text(fd, "doctorId", 64),
        bookingType: type,
        date: text(fd, "date", 10),
        time: text(fd, "time", 5),
        source: text(fd, "source", 20) as ReceptionSource,
        override: text(fd, "override", 3) === "on",
        note: text(fd, "note", 2100),
        requestId: text(fd, "requestId", 64) || null,
      },
      await requestClientIp(),
    ));
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath("staff", `/appointments/${id}`));
}

export async function rescheduleAppointmentAction(fd: FormData): Promise<FormState> {
  return run((actor, clinicId, ip) =>
    rescheduleAppointment(actor, clinicId, text(fd, "id", 64), { doctorId: text(fd, "doctorId", 64), date: text(fd, "date", 10), time: text(fd, "time", 5), override: text(fd, "override", 3) === "on" }, ip),
  );
}
