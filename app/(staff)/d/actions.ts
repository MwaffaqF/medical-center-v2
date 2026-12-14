"use server";

import { refresh } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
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
