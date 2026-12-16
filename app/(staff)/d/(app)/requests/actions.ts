"use server";

import { refresh } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { logRequestMessage, setRequestStatus } from "@/server/reception/requests";

/** The requests inbox (Plan 5, Slice 4). The clinic comes from the session. */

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

export async function setRequestStatusAction(fd: FormData): Promise<FormState> {
  return run((actor, clinicId, ip) => setRequestStatus(actor, clinicId, text(fd, "id", 64), text(fd, "status", 20), ip));
}

export async function logRequestMessageAction(fd: FormData): Promise<FormState> {
  return run((actor, clinicId, ip) => logRequestMessage(actor, clinicId, text(fd, "id", 64), ip));
}
