import "server-only";
import { isValidPageSlug, slugify } from "@/lib/slug";
import { isSpecialtyIcon } from "@/lib/specialty-icons";
import { audit } from "@/server/audit/audit";
import { scopedDb } from "@/server/db/client";
import { ContentError, changes, isUniqueViolation, line, paragraph, type Raw } from "@/server/clinics/content-fields";
import { assertManager } from "@/server/clinics/staff";

/**
 * A clinic's specialties (dashboard → Specialties). Managers only; the clinic id always comes from
 * the caller's guard. Every query goes through `scopedDb`, so another clinic's row is "not found".
 */

const SELECT = {
  id: true,
  slug: true,
  nameAr: true,
  nameEn: true,
  descriptionAr: true,
  descriptionEn: true,
  icon: true,
  sortOrder: true,
  isActive: true,
} as const;

export async function listSpecialties(clinicId: string) {
  const rows = await scopedDb(clinicId).specialty.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...SELECT, _count: { select: { doctors: true } } },
  });
  return rows.map(({ _count, ...s }) => ({ ...s, doctorCount: _count.doctors }));
}

export async function getSpecialty(clinicId: string, id: string) {
  const row = await scopedDb(clinicId).specialty.findFirst({ where: { id }, select: SELECT });
  if (!row) throw new ContentError("not_found");
  return row;
}

function parse(raw: Raw) {
  const nameAr = line(raw, "nameAr", 120);
  if (!nameAr) throw new ContentError("name_missing", "nameAr");
  const nameEn = line(raw, "nameEn", 120);
  const typed = (raw.slug ?? "").trim().toLowerCase();
  const slug = typed || slugify(nameEn ?? "");
  if (!slug) throw new ContentError("page_slug_invalid", "slug");
  if (!isValidPageSlug(slug)) throw new ContentError("page_slug_invalid", "slug");
  const icon = (raw.icon ?? "").trim();
  if (icon && !isSpecialtyIcon(icon)) throw new ContentError("invalid_input", "icon");
  return {
    nameAr,
    nameEn,
    slug,
    descriptionAr: paragraph(raw, "descriptionAr", 1000),
    descriptionEn: paragraph(raw, "descriptionEn", 1000),
    icon: icon || null,
  };
}

export async function createSpecialty(actorId: string, clinicId: string, raw: Raw, ip: string | null): Promise<string> {
  await assertManager(actorId, clinicId);
  const data = parse(raw);
  const db = scopedDb(clinicId);
  const last = await db.specialty.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  let id: string;
  try {
    ({ id } = await db.specialty.create({ data: { ...data, sortOrder: (last?.sortOrder ?? -1) + 1 }, select: { id: true } }));
  } catch (error) {
    if (isUniqueViolation(error)) throw new ContentError("page_slug_taken", "slug");
    throw error;
  }
  await audit({ actorId, clinicId, action: "specialty.created", targetType: "Specialty", targetId: id, after: data, ip });
  return id;
}

export async function updateSpecialty(actorId: string, clinicId: string, id: string, raw: Raw, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getSpecialty(clinicId, id);
  const next = parse(raw);
  const diff = changes(current, next);
  if (!diff.changed) return;
  try {
    await scopedDb(clinicId).specialty.update({ where: { id }, data: diff.after });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ContentError("page_slug_taken", "slug");
    throw error;
  }
  await audit({ actorId, clinicId, action: "specialty.updated", targetType: "Specialty", targetId: id, before: diff.before, after: diff.after, ip });
}

/** Shows or hides the specialty on the website and in booking. */
export async function setSpecialtyActive(actorId: string, clinicId: string, id: string, active: boolean, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getSpecialty(clinicId, id);
  if (current.isActive === active) return;
  await scopedDb(clinicId).specialty.update({ where: { id }, data: { isActive: active } });
  await audit({ actorId, clinicId, action: active ? "specialty.activated" : "specialty.deactivated", targetType: "Specialty", targetId: id, ip });
}

/** Deletes a specialty that no doctor uses; one in use can only be hidden. */
export async function deleteSpecialty(actorId: string, clinicId: string, id: string, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const current = await getSpecialty(clinicId, id);
  const db = scopedDb(clinicId);
  if ((await db.doctorSpecialty.count({ where: { specialtyId: id } })) > 0) throw new ContentError("in_use");
  await db.specialty.delete({ where: { id } });
  await audit({ actorId, clinicId, action: "specialty.deleted", targetType: "Specialty", targetId: id, before: { nameAr: current.nameAr, slug: current.slug }, ip });
}

export async function moveSpecialty(actorId: string, clinicId: string, id: string, direction: "up" | "down", ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  await getSpecialty(clinicId, id);
  const db = scopedDb(clinicId);
  const ids = (await db.specialty.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } })).map((s) => s.id);
  const from = ids.indexOf(id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  await db.$transaction(async (tx) => {
    for (const [index, rowId] of ids.entries()) await tx.specialty.update({ where: { id: rowId }, data: { sortOrder: index } });
  });
  await audit({ actorId, clinicId, action: "specialty.moved", targetType: "Specialty", targetId: id, after: { direction }, ip });
}
