"use server";

import { refresh } from "next/cache";
import { isStatusAction } from "@/lib/appointments";
import type { FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { changeAppointmentStatus, saveInternalNote } from "@/server/reception/appointments";
import { logAppointmentMessage } from "@/server/reception/messages";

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
