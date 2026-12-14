"use server";

import { refresh } from "next/cache";
import type { AccessResult, FormState, ResetResult } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { addStaffAsManager, resetPasswordAsManager, setActiveAsManager, setRoleAsManager } from "@/server/clinics/staff";
import { ClinicSettingsError, SETTINGS_SECTIONS, updateClinicSettings, type SettingsSection } from "@/server/clinics/settings";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";

/** Managers save one section of their clinic's settings. The clinic comes from the session. */
export async function saveClinicSettingsAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  const section = fd.get("section");
  if (typeof section !== "string" || !(SETTINGS_SECTIONS as readonly string[]).includes(section)) return { error: "invalid_input" };
  const raw: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value === "string" && key !== "section" && !key.startsWith("$")) raw[key] = value.slice(0, 6000);
  }
  try {
    await updateClinicSettings(user.id, clinic.id, section as SettingsSection, raw, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error), field: error instanceof ClinicSettingsError ? error.field : undefined };
  }
  refresh();
  return { ok: true };
}

// ---- Staff (managers) ----

const text = (fd: FormData, key: string, max: number) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

async function runStaffAction(fn: (actorId: string, clinicId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  try {
    await fn(user.id, clinic.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

export async function addStaffAsManagerAction(fd: FormData): Promise<AccessResult> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  try {
    const added = await addStaffAsManager(user.id, clinic.id, { name: text(fd, "name", 200), email: text(fd, "email", 300), role: text(fd, "role", 20) }, await requestClientIp());
    refresh();
    return { ok: true, email: added.email, tempPassword: added.tempPassword };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}

export async function setStaffRoleAction(fd: FormData): Promise<FormState> {
  return runStaffAction((actor, clinicId, ip) => setRoleAsManager(actor, clinicId, text(fd, "memberId", 64), text(fd, "role", 20), ip));
}

export async function setStaffActiveAction(fd: FormData): Promise<FormState> {
  return runStaffAction((actor, clinicId, ip) => setActiveAsManager(actor, clinicId, text(fd, "memberId", 64), text(fd, "active", 1) === "1", ip));
}

export async function resetStaffPasswordAsManagerAction(fd: FormData): Promise<ResetResult> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  try {
    return { ok: true, tempPassword: await resetPasswordAsManager(user.id, clinic.id, text(fd, "memberId", 64), await requestClientIp()) };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}
