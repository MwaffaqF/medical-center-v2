"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { AccessResult, ErrorKey, FormState, ResetResult } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import {
  BrandingError,
  addGalleryImage,
  isClinicImageKind,
  moveGalleryImage,
  removeClinicImage,
  removeGalleryImage,
  saveBrandColors,
  setClinicImage,
  updateGalleryCaptions,
} from "@/server/clinics/branding";
import { type AffectedAppointment, AvailabilityError, type CopyPlan, copyWeek, createSession, deleteSession, setSessionStatus, updateSession } from "@/server/clinics/availability";
import { ContentError } from "@/server/clinics/content-fields";
import {
  createDoctor,
  deleteDoctor,
  moveDoctor,
  removeDoctorPhoto,
  setDoctorActive,
  setDoctorPhoto,
  updateDoctor,
  type DoctorInput,
} from "@/server/clinics/doctors";
import { saveDoctorServices } from "@/server/clinics/services";
import { resetTemplate, saveTemplate } from "@/server/clinics/templates";
import { createSpecialty, deleteSpecialty, moveSpecialty, setSpecialtyActive, updateSpecialty } from "@/server/clinics/specialties";
import { MAX_UPLOAD_BYTES } from "@/server/images/process";
import { sectionPath } from "@/server/routing/urls";
import { takeRateLimit } from "@/server/lib/rate-limit";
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

// ---- Branding (managers) ----

/** The uploaded file as bytes, or an error key. Size is checked before the file is read. */
async function uploadedFile(fd: FormData): Promise<Buffer | "image_invalid" | "image_too_large"> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return "image_invalid";
  if (file.size > MAX_UPLOAD_BYTES) return "image_too_large";
  return Buffer.from(await file.arrayBuffer());
}

export async function saveBrandColorsAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  try {
    await saveBrandColors(
      user.id,
      clinic.id,
      { brandPrimary: text(fd, "brandPrimary", 20), brandSecondary: text(fd, "brandSecondary", 20), showNameWithLogo: fd.get("showNameWithLogo") === "on" },
      await requestClientIp(),
    );
  } catch (error) {
    return { error: errorKeyFor(error), field: error instanceof BrandingError ? error.field : undefined };
  }
  refresh();
  return { ok: true };
}

export async function uploadClinicImageAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  const kind = fd.get("kind");
  if (!isClinicImageKind(kind)) return { error: "invalid_input" };
  if (!(await takeRateLimit(`upload:${user.id}`, 60, 60 * 60))) return { error: "upload_limited" };
  const file = await uploadedFile(fd);
  if (typeof file === "string") return { error: file };
  try {
    await setClinicImage(user.id, clinic.id, kind, file, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

export async function removeClinicImageAction(fd: FormData): Promise<FormState> {
  const kind = fd.get("kind");
  if (!isClinicImageKind(kind)) return { error: "invalid_input" };
  return runStaffAction((actor, clinicId, ip) => removeClinicImage(actor, clinicId, kind, ip));
}

export async function addGalleryImageAction(fd: FormData): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  if (!(await takeRateLimit(`upload:${user.id}`, 60, 60 * 60))) return { error: "upload_limited" };
  const file = await uploadedFile(fd);
  if (typeof file === "string") return { error: file };
  try {
    await addGalleryImage(user.id, clinic.id, file, { captionAr: text(fd, "captionAr", 300), captionEn: text(fd, "captionEn", 300) }, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error), field: error instanceof BrandingError ? error.field : undefined };
  }
  refresh();
  return { ok: true };
}

export async function updateGalleryCaptionsAction(fd: FormData): Promise<FormState> {
  return runStaffAction((actor, clinicId, ip) =>
    updateGalleryCaptions(actor, clinicId, text(fd, "imageId", 64), { captionAr: text(fd, "captionAr", 300), captionEn: text(fd, "captionEn", 300) }, ip),
  );
}

export async function removeGalleryImageAction(fd: FormData): Promise<FormState> {
  return runStaffAction((actor, clinicId, ip) => removeGalleryImage(actor, clinicId, text(fd, "imageId", 64), ip));
}

export async function moveGalleryImageAction(fd: FormData): Promise<FormState> {
  const direction = fd.get("direction") === "up" ? "up" : "down";
  return runStaffAction((actor, clinicId, ip) => moveGalleryImage(actor, clinicId, text(fd, "imageId", 64), direction, ip));
}

// ---- Content: specialties (and later doctors) ----

/** The form's text values (inputs whose name starts with "$" are React's own). */
function formRaw(fd: FormData): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const [key, value] of fd.entries()) if (typeof value === "string" && !key.startsWith("$")) raw[key] = value.slice(0, 6000);
  return raw;
}

async function runContent(fn: (actorId: string, clinicId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager"] });
  try {
    await fn(user.id, clinic.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error), field: error instanceof ContentError ? error.field : undefined };
  }
  refresh();
  return { ok: true };
}

export async function createSpecialtyAction(fd: FormData): Promise<FormState> {
  const result = await runContent((actor, clinicId, ip) => createSpecialty(actor, clinicId, formRaw(fd), ip));
  if (result?.ok) redirect(sectionPath("staff", "/specialties"));
  return result;
}

export async function updateSpecialtyAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => updateSpecialty(actor, clinicId, text(fd, "id", 64), formRaw(fd), ip));
}

export async function setSpecialtyActiveAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => setSpecialtyActive(actor, clinicId, text(fd, "id", 64), text(fd, "active", 1) === "1", ip));
}

export async function moveSpecialtyAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => moveSpecialty(actor, clinicId, text(fd, "id", 64), fd.get("direction") === "up" ? "up" : "down", ip));
}

export async function deleteSpecialtyAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => deleteSpecialty(actor, clinicId, text(fd, "id", 64), ip));
}

// ---- Content: doctors ----

function doctorInput(fd: FormData): DoctorInput {
  const many = (name: string) => fd.getAll(name).filter((v): v is string => typeof v === "string").slice(0, 50).map((v) => v.slice(0, 64));
  return { raw: formRaw(fd), specialtyIds: many("specialtyIds"), languages: many("languages") };
}

export async function createDoctorAction(fd: FormData): Promise<FormState> {
  let id = "";
  const result = await runContent(async (actor, clinicId, ip) => {
    id = await createDoctor(actor, clinicId, doctorInput(fd), ip);
  });
  // Straight to the doctor's page, where the photo can be added.
  if (result?.ok) redirect(sectionPath("staff", `/doctors/${id}`));
  return result;
}

export async function updateDoctorAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => updateDoctor(actor, clinicId, text(fd, "id", 64), doctorInput(fd), ip));
}

export async function setDoctorActiveAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => setDoctorActive(actor, clinicId, text(fd, "id", 64), text(fd, "active", 1) === "1", ip));
}

export async function moveDoctorAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => moveDoctor(actor, clinicId, text(fd, "id", 64), fd.get("direction") === "up" ? "up" : "down", ip));
}

export async function deleteDoctorAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => deleteDoctor(actor, clinicId, text(fd, "id", 64), ip));
}

export async function uploadDoctorPhotoAction(fd: FormData): Promise<FormState> {
  const { user } = await requireClinicAccess({ roles: ["manager"] });
  if (!(await takeRateLimit(`upload:${user.id}`, 60, 60 * 60))) return { error: "upload_limited" };
  const file = await uploadedFile(fd);
  if (typeof file === "string") return { error: file };
  return runContent((actor, clinicId, ip) => setDoctorPhoto(actor, clinicId, text(fd, "doctorId", 64), file, ip));
}

export async function removeDoctorPhotoAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => removeDoctorPhoto(actor, clinicId, text(fd, "doctorId", 64), ip));
}

export async function saveDoctorServicesAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => saveDoctorServices(actor, clinicId, text(fd, "doctorId", 64), formRaw(fd), ip));
}

// ---- WhatsApp templates ----

export async function saveTemplateAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => saveTemplate(actor, clinicId, text(fd, "key", 40), formRaw(fd), ip));
}

export async function resetTemplateAction(fd: FormData): Promise<FormState> {
  return runContent((actor, clinicId, ip) => resetTemplate(actor, clinicId, text(fd, "key", 40), ip));
}

// ---- Availability (managers and receptionists) ----

/** A planner change; `affected` lists booked patients when the change needs a second confirmation. */
export type PlannerState = { error?: ErrorKey; field?: string; ok?: boolean; affected?: AffectedAppointment[] };

async function runPlanner(fn: (actorId: string, clinicId: string, ip: string | null) => Promise<unknown>): Promise<PlannerState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  try {
    await fn(user.id, clinic.id, await requestClientIp());
  } catch (error) {
    if (error instanceof AvailabilityError) return { error: errorKeyFor(error), field: error.field, affected: error.affected };
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

const confirmed = (fd: FormData) => fd.get("confirm") === "1";

export async function createSessionAction(fd: FormData): Promise<PlannerState> {
  return runPlanner((actor, clinicId, ip) => createSession(actor, clinicId, formRaw(fd), ip));
}

export async function updateSessionAction(fd: FormData): Promise<PlannerState> {
  return runPlanner((actor, clinicId, ip) => updateSession(actor, clinicId, text(fd, "id", 64), formRaw(fd), ip, confirmed(fd)));
}

export async function setSessionStatusAction(fd: FormData): Promise<PlannerState> {
  return runPlanner((actor, clinicId, ip) => setSessionStatus(actor, clinicId, text(fd, "id", 64), fd.get("status") === "closed" ? "closed" : "open", ip, confirmed(fd)));
}

export async function deleteSessionAction(fd: FormData): Promise<PlannerState> {
  return runPlanner((actor, clinicId, ip) => deleteSession(actor, clinicId, text(fd, "id", 64), ip, confirmed(fd)));
}

export type CopyWeekState = { error?: ErrorKey; field?: string; ok?: boolean; plan?: CopyPlan };

/** Copy a week of sessions: `dryRun` returns the review list only; otherwise it copies. */
export async function copyWeekAction(fd: FormData): Promise<CopyWeekState> {
  const { user, clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const doctorId = text(fd, "doctorId", 64);
  const dryRun = fd.get("dryRun") !== "false";
  try {
    const plan = await copyWeek(user.id, clinic.id, { fromWeek: text(fd, "fromWeek", 10), toWeek: text(fd, "toWeek", 10), doctorId: doctorId || undefined, dryRun }, await requestClientIp());
    if (!dryRun) refresh();
    return { ok: true, plan };
  } catch (error) {
    return { error: errorKeyFor(error), field: error instanceof AvailabilityError ? error.field : undefined };
  }
}
