import "server-only";
import { randomBytes } from "node:crypto";
import { isDoctorLanguage } from "@/lib/doctor-languages";
import { isValidPageSlug, slugify } from "@/lib/slug";
import { audit } from "@/server/audit/audit";
import { ContentError, changes, isUniqueViolation, line, optionalWholeNumber, paragraph, type Raw } from "@/server/clinics/content-fields";
import { createDefaultServices } from "@/server/clinics/services";
import { assertManager } from "@/server/clinics/staff";
import { scopedDb } from "@/server/db/client";
import { processImage } from "@/server/images/process";
import { deleteObjectQuietly, imageKey, putObject } from "@/server/storage/storage";

/**
 * A clinic's doctors (dashboard → Doctors). Managers only; the clinic id always comes from the
 * caller's guard and every query goes through `scopedDb`. A doctor's specialties are links to the
 * same clinic's specialties (the database refuses any other), with at most one marked primary.
 */

export type DoctorInput = { raw: Raw; specialtyIds: string[]; languages: string[] };

const SELECT = {
  id: true,
  slug: true,
  nameAr: true,
  nameEn: true,
  titleAr: true,
  titleEn: true,
  photoUrl: true,
  bioAr: true,
  bioEn: true,
  qualificationsAr: true,
  qualificationsEn: true,
  languages: true,
  gender: true,
  yearsExperience: true,
  sortOrder: true,
  isActive: true,
} as const;

export async function listDoctors(clinicId: string) {
  const rows = await scopedDb(clinicId).doctor.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...SELECT, specialties: { select: { isPrimary: true, specialty: { select: { id: true, nameAr: true, nameEn: true } } } } },
  });
  return rows.map(({ specialties, ...d }) => ({
    ...d,
    specialties: specialties.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)).map((s) => ({ ...s.specialty, isPrimary: s.isPrimary })),
  }));
}

export async function getDoctor(clinicId: string, id: string) {
  const row = await scopedDb(clinicId).doctor.findFirst({
    where: { id },
    select: { ...SELECT, specialties: { select: { specialtyId: true, isPrimary: true } } },
  });
  if (!row) throw new ContentError("not_found");
  const { specialties, ...doctor } = row;
  return { ...doctor, specialtyIds: specialties.map((s) => s.specialtyId), primarySpecialtyId: specialties.find((s) => s.isPrimary)?.specialtyId ?? null };
}

async function parse(clinicId: string, input: DoctorInput) {
  const { raw } = input;
  const nameAr = line(raw, "nameAr", 120);
  if (!nameAr) throw new ContentError("name_missing", "nameAr");
  const nameEn = line(raw, "nameEn", 120);
  const slug = (raw.slug ?? "").trim().toLowerCase() || slugify(nameEn ?? "");
  if (!isValidPageSlug(slug)) throw new ContentError("page_slug_invalid", "slug");
  const typedGender = (raw.gender ?? "").trim();
  if (typedGender && typedGender !== "male" && typedGender !== "female") throw new ContentError("invalid_input", "gender");
  const gender: "male" | "female" | null = typedGender === "male" || typedGender === "female" ? typedGender : null;
  const languages = [...new Set(input.languages)];
  if (!languages.every(isDoctorLanguage)) throw new ContentError("invalid_input", "languages");

  const specialtyIds = [...new Set(input.specialtyIds)];
  if (specialtyIds.length > 0) {
    const found = await scopedDb(clinicId).specialty.count({ where: { id: { in: specialtyIds } } });
    if (found !== specialtyIds.length) throw new ContentError("invalid_input", "specialtyIds");
  }
  const primary = (raw.primarySpecialtyId ?? "").trim();
  if (primary && !specialtyIds.includes(primary)) throw new ContentError("primary_not_chosen", "primarySpecialtyId");

  return {
    fields: {
      nameAr,
      nameEn,
      slug,
      titleAr: line(raw, "titleAr", 120),
      titleEn: line(raw, "titleEn", 120),
      bioAr: paragraph(raw, "bioAr", 3000),
      bioEn: paragraph(raw, "bioEn", 3000),
      qualificationsAr: paragraph(raw, "qualificationsAr", 2000),
      qualificationsEn: paragraph(raw, "qualificationsEn", 2000),
      languages,
      gender,
      yearsExperience: optionalWholeNumber(raw, "yearsExperience", 0, 70),
    },
    specialtyIds,
    // With specialties but none marked primary, the first one is primary.
    primarySpecialtyId: primary || specialtyIds[0] || null,
  };
}

async function saveSpecialtyLinks(clinicId: string, doctorId: string, specialtyIds: string[], primary: string | null) {
  await scopedDb(clinicId).$transaction(async (tx) => {
    await tx.doctorSpecialty.deleteMany({ where: { doctorId } });
    if (specialtyIds.length > 0) {
      await tx.doctorSpecialty.createMany({ data: specialtyIds.map((specialtyId) => ({ doctorId, specialtyId, isPrimary: specialtyId === primary })) });
    }
  });
}

export async function createDoctor(actorId: string, clinicId: string, input: DoctorInput, ip: string | null): Promise<string> {
  await assertManager(actorId, clinicId);
  const { fields, specialtyIds, primarySpecialtyId } = await parse(clinicId, input);
  const db = scopedDb(clinicId);
  const last = await db.doctor.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  let id: string;
  try {
    ({ id } = await db.doctor.create({ data: { ...fields, sortOrder: (last?.sortOrder ?? -1) + 1 }, select: { id: true } }));
  } catch (error) {
    if (isUniqueViolation(error)) throw new ContentError("page_slug_taken", "slug");
    throw error;
  }
  await saveSpecialtyLinks(clinicId, id, specialtyIds, primarySpecialtyId);
  await createDefaultServices(clinicId, id);
  await audit({ actorId, clinicId, action: "doctor.created", targetType: "Doctor", targetId: id, after: { ...fields, specialtyIds, primarySpecialtyId }, ip });
  return id;
}

export async function updateDoctor(actorId: string, clinicId: string, id: string, input: DoctorInput, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getDoctor(clinicId, id);
  const { fields, specialtyIds, primarySpecialtyId } = await parse(clinicId, input);
  const diff = changes(
    { ...current, specialtyIds: [...current.specialtyIds].sort(), primarySpecialtyId: current.primarySpecialtyId },
    { ...fields, specialtyIds: [...specialtyIds].sort(), primarySpecialtyId },
  );
  if (!diff.changed) return;
  try {
    await scopedDb(clinicId).doctor.update({ where: { id }, data: fields });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ContentError("page_slug_taken", "slug");
    throw error;
  }
  await saveSpecialtyLinks(clinicId, id, specialtyIds, primarySpecialtyId);
  await audit({ actorId, clinicId, action: "doctor.updated", targetType: "Doctor", targetId: id, before: diff.before, after: diff.after, ip });
}

export async function setDoctorActive(actorId: string, clinicId: string, id: string, active: boolean, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getDoctor(clinicId, id);
  if (current.isActive === active) return;
  await scopedDb(clinicId).doctor.update({ where: { id }, data: { isActive: active } });
  await audit({ actorId, clinicId, action: active ? "doctor.activated" : "doctor.deactivated", targetType: "Doctor", targetId: id, ip });
}

/** Deletes a doctor and their photo. A doctor with appointments can only be hidden. */
export async function deleteDoctor(actorId: string, clinicId: string, id: string, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getDoctor(clinicId, id);
  const db = scopedDb(clinicId);
  // Website call-back requests keep the doctor too (Plan 4, Slice 8).
  const [appointments, requests] = await Promise.all([db.appointment.count({ where: { doctorId: id } }), db.bookingRequest.count({ where: { doctorId: id } })]);
  if (appointments + requests > 0) throw new ContentError("doctor_has_appointments");
  await scopedDb(clinicId).doctor.delete({ where: { id } });
  await audit({ actorId, clinicId, action: "doctor.deleted", targetType: "Doctor", targetId: id, before: { nameAr: current.nameAr, slug: current.slug }, ip });
  await deleteObjectQuietly(current.photoUrl);
}

export async function moveDoctor(actorId: string, clinicId: string, id: string, direction: "up" | "down", ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  await getDoctor(clinicId, id);
  const db = scopedDb(clinicId);
  const ids = (await db.doctor.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } })).map((d) => d.id);
  const from = ids.indexOf(id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  await db.$transaction(async (tx) => {
    for (const [index, rowId] of ids.entries()) await tx.doctor.update({ where: { id: rowId }, data: { sortOrder: index } });
  });
  await audit({ actorId, clinicId, action: "doctor.moved", targetType: "Doctor", targetId: id, after: { direction }, ip });
}

/** Stores a new round photo for the doctor, then deletes the old one. */
export async function setDoctorPhoto(actorId: string, clinicId: string, id: string, file: Buffer, ip: string | null): Promise<string> {
  await assertManager(actorId, clinicId);
  const current = await getDoctor(clinicId, id);
  const { data } = await processImage(file, "doctor");
  const { url } = await putObject(imageKey(clinicId, "doctor", randomBytes(12).toString("base64url")), data, "image/webp");
  try {
    await scopedDb(clinicId).doctor.update({ where: { id }, data: { photoUrl: url } });
  } catch (error) {
    await deleteObjectQuietly(url);
    throw error;
  }
  await audit({ actorId, clinicId, action: "doctor.photo_updated", targetType: "Doctor", targetId: id, ip });
  await deleteObjectQuietly(current.photoUrl);
  return url;
}

export async function removeDoctorPhoto(actorId: string, clinicId: string, id: string, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getDoctor(clinicId, id);
  if (!current.photoUrl) return;
  await scopedDb(clinicId).doctor.update({ where: { id }, data: { photoUrl: null } });
  await audit({ actorId, clinicId, action: "doctor.photo_removed", targetType: "Doctor", targetId: id, ip });
  await deleteObjectQuietly(current.photoUrl);
}
