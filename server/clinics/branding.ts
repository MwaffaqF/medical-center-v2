import "server-only";
import { randomBytes } from "node:crypto";
import { normalizeHex } from "@/lib/brand-colors";
import { audit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { assertManager } from "@/server/clinics/staff";
import { processImage } from "@/server/images/process";
import { deleteObjectQuietly, imageKey, putObject } from "@/server/storage/storage";

/**
 * A clinic's look (dashboard → Branding): colours, logos, cover photo and gallery. Managers only;
 * the clinic id always comes from the caller's guard, never from the form.
 *
 * Images are re-encoded on the server (see processImage) and stored under the clinic's own folder.
 * A replaced or removed image is deleted from storage after the database no longer points at it.
 */

export const GALLERY_MAX = 8;
export const CLINIC_IMAGE_KINDS = ["logo", "logo_dark", "cover"] as const;
export type ClinicImageKind = (typeof CLINIC_IMAGE_KINDS)[number];

const FIELD: Record<ClinicImageKind, "logoUrl" | "logoDarkUrl" | "coverUrl"> = {
  logo: "logoUrl",
  logo_dark: "logoDarkUrl",
  cover: "coverUrl",
};

export type BrandingErrorCode = "color_invalid" | "gallery_full" | "not_found" | "text_too_long" | "invalid_input";

export class BrandingError extends Error {
  constructor(
    readonly code: BrandingErrorCode,
    readonly field?: string,
  ) {
    super(field ? `${code}:${field}` : code);
    this.name = "BrandingError";
  }
}

export function isClinicImageKind(value: unknown): value is ClinicImageKind {
  return typeof value === "string" && (CLINIC_IMAGE_KINDS as readonly string[]).includes(value);
}

const newImageId = () => randomBytes(12).toString("base64url");

export async function getClinicBranding(clinicId: string) {
  const [clinic, gallery] = await Promise.all([
    unscopedDb.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: { nameAr: true, nameEn: true, brandPrimary: true, brandSecondary: true, showNameWithLogo: true, logoUrl: true, logoDarkUrl: true, coverUrl: true },
    }),
    listGallery(clinicId),
  ]);
  return { ...clinic, gallery };
}

export async function listGallery(clinicId: string) {
  return scopedDb(clinicId).galleryImage.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, url: true, width: true, height: true, captionAr: true, captionEn: true },
  });
}

function color(value: string | undefined, field: string): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  const hex = normalizeHex(v);
  if (!hex) throw new BrandingError("color_invalid", field);
  return hex;
}

/** Saves the two colours and whether the name shows next to the logo. Empty colour = platform default. */
export async function saveBrandColors(
  actorId: string,
  clinicId: string,
  input: { brandPrimary?: string; brandSecondary?: string; showNameWithLogo: boolean },
  ip: string | null,
): Promise<void> {
  await assertManager(actorId, clinicId);
  const next = {
    brandPrimary: color(input.brandPrimary, "brandPrimary"),
    brandSecondary: color(input.brandSecondary, "brandSecondary"),
    showNameWithLogo: input.showNameWithLogo,
  };
  const current = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { brandPrimary: true, brandSecondary: true, showNameWithLogo: true } });
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    if (current[key] !== next[key]) {
      before[key] = current[key];
      after[key] = next[key];
    }
  }
  if (Object.keys(after).length === 0) return;
  await unscopedDb.clinic.update({ where: { id: clinicId }, data: after });
  await audit({ actorId, clinicId, action: "clinic.branding_updated", targetType: "Clinic", targetId: clinicId, before, after, ip });
}

async function currentImages(clinicId: string) {
  return unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { logoUrl: true, logoDarkUrl: true, coverUrl: true } });
}

/** Stores a new logo, dark-mode logo or cover photo, then deletes the one it replaces. */
export async function setClinicImage(actorId: string, clinicId: string, kind: ClinicImageKind, file: Buffer, ip: string | null): Promise<string> {
  await assertManager(actorId, clinicId);
  const { data } = await processImage(file, kind);
  const { url } = await putObject(imageKey(clinicId, kind, newImageId()), data, "image/webp");
  const field = FIELD[kind];
  let old: string | null;
  try {
    old = (await currentImages(clinicId))[field];
    await unscopedDb.clinic.update({ where: { id: clinicId }, data: { [field]: url } });
  } catch (error) {
    await deleteObjectQuietly(url);
    throw error;
  }
  await audit({ actorId, clinicId, action: "clinic.image_updated", targetType: "Clinic", targetId: clinicId, after: { kind }, ip });
  await deleteObjectQuietly(old);
  return url;
}

export async function removeClinicImage(actorId: string, clinicId: string, kind: ClinicImageKind, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const field = FIELD[kind];
  const old = (await currentImages(clinicId))[field];
  if (!old) return;
  await unscopedDb.clinic.update({ where: { id: clinicId }, data: { [field]: null } });
  await audit({ actorId, clinicId, action: "clinic.image_removed", targetType: "Clinic", targetId: clinicId, before: { kind }, ip });
  await deleteObjectQuietly(old);
}

function caption(value: string | undefined, field: string): string | null {
  const v = (value ?? "").trim().replace(/\s+/g, " ");
  if (v.length > 120) throw new BrandingError("text_too_long", field);
  return v || null;
}

/** Adds a photo at the end of the gallery (at most GALLERY_MAX). */
export async function addGalleryImage(
  actorId: string,
  clinicId: string,
  file: Buffer,
  captions: { captionAr?: string; captionEn?: string },
  ip: string | null,
): Promise<string> {
  await assertManager(actorId, clinicId);
  const texts = { captionAr: caption(captions.captionAr, "captionAr"), captionEn: caption(captions.captionEn, "captionEn") };
  const db = scopedDb(clinicId);
  if ((await db.galleryImage.count()) >= GALLERY_MAX) throw new BrandingError("gallery_full");
  const { data, width, height } = await processImage(file, "gallery");
  const { url } = await putObject(imageKey(clinicId, "gallery", newImageId()), data, "image/webp");
  let id: string;
  try {
    // Serializable: two uploads at the same moment cannot both take the last place.
    id = await db.$transaction(
      async (tx) => {
        const count = await tx.galleryImage.count();
        if (count >= GALLERY_MAX) throw new BrandingError("gallery_full");
        const last = await tx.galleryImage.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
        const row = await tx.galleryImage.create({ data: { url, width, height, ...texts, sortOrder: (last?.sortOrder ?? -1) + 1 }, select: { id: true } });
        return row.id;
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    await deleteObjectQuietly(url);
    throw error;
  }
  await audit({ actorId, clinicId, action: "gallery.image_added", targetType: "GalleryImage", targetId: id, after: texts, ip });
  return id;
}

async function galleryRow(clinicId: string, imageId: string) {
  const row = await scopedDb(clinicId).galleryImage.findFirst({ where: { id: imageId }, select: { id: true, url: true, sortOrder: true, captionAr: true, captionEn: true } });
  if (!row) throw new BrandingError("not_found");
  return row;
}

export async function updateGalleryCaptions(
  actorId: string,
  clinicId: string,
  imageId: string,
  captions: { captionAr?: string; captionEn?: string },
  ip: string | null,
): Promise<void> {
  await assertManager(actorId, clinicId);
  const row = await galleryRow(clinicId, imageId);
  const texts = { captionAr: caption(captions.captionAr, "captionAr"), captionEn: caption(captions.captionEn, "captionEn") };
  if (texts.captionAr === row.captionAr && texts.captionEn === row.captionEn) return;
  await scopedDb(clinicId).galleryImage.update({ where: { id: row.id }, data: texts });
  await audit({ actorId, clinicId, action: "gallery.image_updated", targetType: "GalleryImage", targetId: row.id, before: { captionAr: row.captionAr, captionEn: row.captionEn }, after: texts, ip });
}

export async function removeGalleryImage(actorId: string, clinicId: string, imageId: string, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  const row = await galleryRow(clinicId, imageId);
  await scopedDb(clinicId).galleryImage.delete({ where: { id: row.id } });
  await audit({ actorId, clinicId, action: "gallery.image_removed", targetType: "GalleryImage", targetId: row.id, ip });
  await deleteObjectQuietly(row.url);
}

/** Moves a photo one place earlier or later in the gallery. */
export async function moveGalleryImage(actorId: string, clinicId: string, imageId: string, direction: "up" | "down", ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  await galleryRow(clinicId, imageId);
  const db = scopedDb(clinicId);
  const ids = (await listGallery(clinicId)).map((g) => g.id);
  const from = ids.indexOf(imageId);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  await db.$transaction(async (tx) => {
    for (const [index, id] of ids.entries()) await tx.galleryImage.update({ where: { id }, data: { sortOrder: index } });
  });
  await audit({ actorId, clinicId, action: "gallery.image_moved", targetType: "GalleryImage", targetId: imageId, after: { direction }, ip });
}
