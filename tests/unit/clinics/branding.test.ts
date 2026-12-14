import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import {
  GALLERY_MAX,
  addGalleryImage,
  getClinicBranding,
  moveGalleryImage,
  removeClinicImage,
  removeGalleryImage,
  saveBrandColors,
  setClinicImage,
  updateGalleryCaptions,
} from "@/server/clinics/branding";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { processImage } from "@/server/images/process";
import { deleteObject, imageKey, isClinicImageUrl, memoryHas } from "@/server/storage/storage";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

const png = (width = 200, height = 100, alpha = false) =>
  sharp({ create: { width, height, channels: alpha ? 4 : 3, background: alpha ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 15, g: 118, b: 110 } } })
    .png()
    .toBuffer();

/** The storage key behind a memory-driver URL. */
const keyOf = (url: string) => url.replace("https://memory.storage.test/", "");

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  const otherManager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
  return { clinic, other, actor: manager.userId, otherActor: otherManager.userId };
}

describe("processImage", () => {
  it("re-encodes to WebP inside the kind's box and keeps logo transparency", async () => {
    const out = await processImage(await png(3000, 1000, true), "logo");
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.hasAlpha).toBe(true);
    expect([out.width, out.height]).toEqual([800, 267]);
  });

  it("refuses non-images, tiny images and oversized files", async () => {
    await expect(processImage(Buffer.from("<svg onload=alert(1)>"), "gallery")).rejects.toMatchObject({ code: "image_invalid" });
    await expect(processImage(await png(32, 32), "gallery")).rejects.toMatchObject({ code: "image_too_small" });
    await expect(processImage(Buffer.alloc(5 * 1024 * 1024), "gallery")).rejects.toMatchObject({ code: "image_too_large" });
  });
});

describe("storage keys", () => {
  it("only builds keys from plain ids, and only deletes our own image URLs", async () => {
    expect(() => imageKey("../x", "logo", "a")).toThrow();
    expect(() => imageKey("c1", "logo", "a/b")).toThrow();
    await expect(deleteObject("https://example.com/clinics/c1/logo/a.webp")).rejects.toThrow();
    expect(isClinicImageUrl("https://memory.storage.test/clinics/c1/logo/a.webp", "c1")).toBe(true);
    expect(isClinicImageUrl("https://memory.storage.test/clinics/c1/logo/a.webp", "c2")).toBe(false);
  });
});

describe("clinic colours", () => {
  it("saves normalised colours, refuses anything else, and audits only changes", async () => {
    const { clinic, actor } = await setup();
    await saveBrandColors(actor, clinic.id, { brandPrimary: "9ab5c8", brandSecondary: "#565656", showNameWithLogo: false }, null);
    expect(await getClinicBranding(clinic.id)).toMatchObject({ brandPrimary: "#9AB5C8", brandSecondary: "#565656", showNameWithLogo: false });
    await expect(saveBrandColors(actor, clinic.id, { brandPrimary: "red;}body{", showNameWithLogo: true }, null)).rejects.toMatchObject({ code: "color_invalid", field: "brandPrimary" });
    await saveBrandColors(actor, clinic.id, { brandPrimary: "#9AB5C8", brandSecondary: "#565656", showNameWithLogo: false }, null);
    expect(await unscopedDb.auditLog.count({ where: { action: "clinic.branding_updated" } })).toBe(1);
    await saveBrandColors(actor, clinic.id, { brandPrimary: "", brandSecondary: "", showNameWithLogo: true }, null);
    expect(await getClinicBranding(clinic.id)).toMatchObject({ brandPrimary: null, brandSecondary: null, showNameWithLogo: true });
  });

  it("the database itself refuses a colour that is not #RRGGBB", async () => {
    const { clinic } = await setup();
    await expect(unscopedDb.clinic.update({ where: { id: clinic.id }, data: { brandPrimary: "</style>" } })).rejects.toThrow();
  });
});

describe("logo and cover", () => {
  it("stores a new image in the clinic's folder and deletes the one it replaces", async () => {
    const { clinic, actor } = await setup();
    const first = await setClinicImage(actor, clinic.id, "logo", await png(), null);
    expect(keyOf(first)).toMatch(new RegExp(`^clinics/${clinic.id}/logo/[A-Za-z0-9_-]+\\.webp$`));
    expect(memoryHas(keyOf(first))).toBe(true);
    const second = await setClinicImage(actor, clinic.id, "logo", await png(), null);
    expect(memoryHas(keyOf(first))).toBe(false);
    expect((await getClinicBranding(clinic.id)).logoUrl).toBe(second);
    await removeClinicImage(actor, clinic.id, "logo", null);
    expect(memoryHas(keyOf(second))).toBe(false);
    expect((await getClinicBranding(clinic.id)).logoUrl).toBeNull();
    expect(await unscopedDb.auditLog.count({ where: { clinicId: clinic.id, action: { in: ["clinic.image_updated", "clinic.image_removed"] } } })).toBe(3);
  });

  it("only a manager of the clinic may change it", async () => {
    const { clinic, otherActor } = await setup();
    await expect(setClinicImage(otherActor, clinic.id, "cover", await png(), null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(saveBrandColors(otherActor, clinic.id, { brandPrimary: "#000000", showNameWithLogo: true }, null)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("gallery", () => {
  it("adds photos up to the limit, in order, with captions", async () => {
    const { clinic, actor } = await setup();
    for (let i = 0; i < GALLERY_MAX; i++) await addGalleryImage(actor, clinic.id, await png(), { captionAr: `صورة ${i}`, captionEn: "" }, null);
    await expect(addGalleryImage(actor, clinic.id, await png(), {}, null)).rejects.toMatchObject({ code: "gallery_full" });
    const gallery = (await getClinicBranding(clinic.id)).gallery;
    expect(gallery.map((g) => g.captionAr)).toEqual(Array.from({ length: GALLERY_MAX }, (_, i) => `صورة ${i}`));
    expect(gallery[0].captionEn).toBeNull();
  });

  it("captions, reorders and removes a photo (and its file)", async () => {
    const { clinic, actor } = await setup();
    const a = await addGalleryImage(actor, clinic.id, await png(), {}, null);
    const b = await addGalleryImage(actor, clinic.id, await png(), {}, null);
    await updateGalleryCaptions(actor, clinic.id, a, { captionAr: "الاستقبال", captionEn: "Reception" }, null);
    await moveGalleryImage(actor, clinic.id, a, "down", null);
    let gallery = (await getClinicBranding(clinic.id)).gallery;
    expect(gallery.map((g) => g.id)).toEqual([b, a]);
    expect(gallery[1]).toMatchObject({ captionAr: "الاستقبال", captionEn: "Reception" });
    const url = gallery[1].url;
    await removeGalleryImage(actor, clinic.id, a, null);
    gallery = (await getClinicBranding(clinic.id)).gallery;
    expect(gallery.map((g) => g.id)).toEqual([b]);
    expect(memoryHas(keyOf(url))).toBe(false);
  });

  it("never touches another clinic's photo", async () => {
    const { clinic, other, actor, otherActor } = await setup();
    const theirs = await addGalleryImage(otherActor, other.id, await png(), {}, null);
    await expect(removeGalleryImage(actor, clinic.id, theirs, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(updateGalleryCaptions(actor, clinic.id, theirs, { captionAr: "x" }, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(moveGalleryImage(actor, clinic.id, theirs, "up", null)).rejects.toMatchObject({ code: "not_found" });
    expect(await scopedDb(other.id).galleryImage.count()).toBe(1);
  });

  it("a gallery photo never changes clinic", async () => {
    const { clinic, other, actor } = await setup();
    const id = await addGalleryImage(actor, clinic.id, await png(), {}, null);
    await expect(unscopedDb.galleryImage.update({ where: { id }, data: { clinicId: other.id } })).rejects.toThrow();
  });
});
