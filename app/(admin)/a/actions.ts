"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ErrorKey, FormState } from "@/lib/form-state";
import {
  addClinicStaff,
  createClinic,
  reactivateClinic,
  resetStaffPassword,
  setMemberActive,
  setMemberRole,
  suspendClinic,
} from "@/server/admin/clinics";
import { requirePlatformRole } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { updatePlatformSettings } from "@/server/platform/settings";

const settingsSchema = z.object({
  nameAr: z.string().max(200),
  nameEn: z.string().max(200),
  whatsappNumber: z.string().max(40),
});

export async function savePlatformSettingsAction(formData: FormData): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  const parsed = settingsSchema.safeParse({
    nameAr: formData.get("nameAr") ?? "",
    nameEn: formData.get("nameEn") ?? "",
    whatsappNumber: formData.get("whatsappNumber") ?? "",
  });
  if (!parsed.success) return { error: "invalid_input" };
  try {
    await updatePlatformSettings(admin.id, parsed.data, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

// ---- Clinics and staff ----

const text = (fd: FormData, key: string, max = 500) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

/** A new account's details, shown once in the console. `tempPassword` is null for an existing account. */
export type AccessResult = { error: ErrorKey } | { ok: true; email: string; tempPassword: string | null; clinicId?: string };

async function runClinicAction(fn: (adminId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  try {
    await fn(admin.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

export async function createClinicAction(fd: FormData): Promise<AccessResult> {
  const admin = await requirePlatformRole("admin");
  try {
    const { clinicId, manager } = await createClinic(
      admin.id,
      {
        nameAr: text(fd, "nameAr", 200),
        nameEn: text(fd, "nameEn", 200),
        slug: text(fd, "slug", 60),
        managerName: text(fd, "managerName", 200),
        managerEmail: text(fd, "managerEmail", 300),
      },
      await requestClientIp(),
    );
    return { ok: true, clinicId, email: manager.email, tempPassword: manager.tempPassword };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}

export async function addStaffAction(fd: FormData): Promise<AccessResult> {
  const admin = await requirePlatformRole("admin");
  try {
    const added = await addClinicStaff(
      admin.id,
      text(fd, "clinicId", 64),
      { name: text(fd, "name", 200), email: text(fd, "email", 300), role: text(fd, "role", 20) },
      await requestClientIp(),
    );
    refresh();
    return { ok: true, email: added.email, tempPassword: added.tempPassword };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}

export async function suspendClinicAction(fd: FormData): Promise<FormState> {
  return runClinicAction((id, ip) => suspendClinic(id, text(fd, "clinicId", 64), text(fd, "reason"), ip));
}

export async function reactivateClinicAction(fd: FormData): Promise<FormState> {
  return runClinicAction((id, ip) => reactivateClinic(id, text(fd, "clinicId", 64), ip));
}

export async function setMemberRoleAction(fd: FormData): Promise<FormState> {
  return runClinicAction((id, ip) => setMemberRole(id, text(fd, "clinicId", 64), text(fd, "memberId", 64), text(fd, "role", 20), ip));
}

export async function setMemberActiveAction(fd: FormData): Promise<FormState> {
  return runClinicAction((id, ip) => setMemberActive(id, text(fd, "clinicId", 64), text(fd, "memberId", 64), text(fd, "active", 1) === "1", ip));
}

/** The new temporary password is returned once, for the owner to pass on. */
export async function resetStaffPasswordAction(fd: FormData): Promise<{ error: ErrorKey } | { ok: true; tempPassword: string }> {
  const admin = await requirePlatformRole("admin");
  try {
    return { ok: true, tempPassword: await resetStaffPassword(admin.id, text(fd, "clinicId", 64), text(fd, "memberId", 64), await requestClientIp()) };
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}
