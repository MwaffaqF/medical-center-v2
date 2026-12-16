"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { mergePatients, updatePatient } from "@/server/reception/patients";
import { sectionPath } from "@/server/routing/urls";

/** Patients (Plan 5, Slice 3). The clinic comes from the session. */

const text = (fd: FormData, key: string, max: number) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

export async function updatePatientAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  try {
    await updatePatient(
      user.id,
      clinic.id,
      text(fd, "id", 64),
      { fullName: text(fd, "fullName", 200), phone: text(fd, "phone", 40), preferredLocale: text(fd, "preferredLocale", 2), notes: text(fd, "notes", 2100) },
      await requestClientIp(),
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

export async function mergePatientAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  const keepId = text(fd, "keepId", 64);
  try {
    await mergePatients(user.id, clinic.id, keepId, text(fd, "removeId", 64), await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath("staff", `/patients/${keepId}`));
}
