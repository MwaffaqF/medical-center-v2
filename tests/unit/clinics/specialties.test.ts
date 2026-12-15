import { beforeEach, describe, expect, it } from "vitest";
import { slugify } from "@/lib/slug";
import { specialtyIcon } from "@/lib/specialty-icons";
import { createSpecialty, deleteSpecialty, getSpecialty, listSpecialties, moveSpecialty, setSpecialtyActive, updateSpecialty } from "@/server/clinics/specialties";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  const otherManager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
  return { clinic, other, actor: manager.userId, otherActor: otherManager.userId };
}

describe("page addresses and icons", () => {
  it("makes an address from an English name", () => {
    expect(slugify("Children's dentistry")).toBe("children-s-dentistry");
    expect(slugify("  Dr. Lama Al-Ahmad ")).toBe("dr-lama-al-ahmad");
    expect(slugify("طب الأسنان")).toBe("");
  });

  it("uses the chosen icon, else guesses one from the name", () => {
    expect(specialtyIcon({ icon: "eye", nameEn: "Dentistry" })).toBe("eye");
    expect(specialtyIcon({ icon: null, nameEn: "Orthodontics" })).toBe("tooth");
    expect(specialtyIcon({ icon: null, nameAr: "طب الأطفال" })).toBe("baby");
    expect(specialtyIcon({ icon: "<script>", nameEn: "Something" })).toBe("stethoscope");
  });
});

describe("specialties", () => {
  it("creates in order, with an address made from the English name", async () => {
    const { clinic, actor } = await setup();
    await createSpecialty(actor, clinic.id, { nameAr: "تقويم الأسنان", nameEn: "Orthodontics", descriptionAr: "سطر\n\n\n\nسطر" }, null);
    await createSpecialty(actor, clinic.id, { nameAr: "طب الأطفال", slug: "kids", icon: "baby" }, null);
    const list = await listSpecialties(clinic.id);
    expect(list.map((s) => [s.slug, s.sortOrder])).toEqual([
      ["orthodontics", 0],
      ["kids", 1],
    ]);
    expect(list[0].descriptionAr).toBe("سطر\n\nسطر");
    expect(await unscopedDb.auditLog.count({ where: { action: "specialty.created" } })).toBe(2);
  });

  it("refuses a missing name, a bad or repeated address and an unknown icon", async () => {
    const { clinic, other, actor, otherActor } = await setup();
    await expect(createSpecialty(actor, clinic.id, { nameEn: "X" }, null)).rejects.toMatchObject({ code: "name_missing", field: "nameAr" });
    await expect(createSpecialty(actor, clinic.id, { nameAr: "اختصاص" }, null)).rejects.toMatchObject({ code: "page_slug_invalid", field: "slug" });
    await expect(createSpecialty(actor, clinic.id, { nameAr: "اختصاص", slug: "Bad Slug" }, null)).rejects.toMatchObject({ code: "page_slug_invalid" });
    await expect(createSpecialty(actor, clinic.id, { nameAr: "اختصاص", slug: "ok", icon: "rocket" }, null)).rejects.toMatchObject({ field: "icon" });
    await createSpecialty(actor, clinic.id, { nameAr: "أ", slug: "same" }, null);
    await expect(createSpecialty(actor, clinic.id, { nameAr: "ب", slug: "same" }, null)).rejects.toMatchObject({ code: "page_slug_taken" });
    // Another clinic may use the same address.
    await expect(createSpecialty(otherActor, other.id, { nameAr: "ب", slug: "same" }, null)).resolves.toBeTruthy();
  });

  it("edits, hides, reorders and deletes; audits only real changes", async () => {
    const { clinic, actor } = await setup();
    const a = await createSpecialty(actor, clinic.id, { nameAr: "أ", slug: "aa" }, null);
    const b = await createSpecialty(actor, clinic.id, { nameAr: "ب", slug: "bb" }, null);
    await updateSpecialty(actor, clinic.id, a, { nameAr: "أ", slug: "aa" }, null);
    expect(await unscopedDb.auditLog.count({ where: { action: "specialty.updated" } })).toBe(0);
    await updateSpecialty(actor, clinic.id, a, { nameAr: "ألف", nameEn: "Alpha", slug: "alpha" }, null);
    expect(await getSpecialty(clinic.id, a)).toMatchObject({ nameAr: "ألف", nameEn: "Alpha", slug: "alpha" });
    await setSpecialtyActive(actor, clinic.id, a, false, null);
    await moveSpecialty(actor, clinic.id, b, "up", null);
    expect((await listSpecialties(clinic.id)).map((s) => [s.id, s.isActive])).toEqual([
      [b, true],
      [a, false],
    ]);
    await deleteSpecialty(actor, clinic.id, b, null);
    expect((await listSpecialties(clinic.id)).map((s) => s.id)).toEqual([a]);
  });

  it("a specialty a doctor uses can be hidden but not deleted", async () => {
    const { clinic, actor } = await setup();
    const id = await createSpecialty(actor, clinic.id, { nameAr: "أ", slug: "aa" }, null);
    const doctor = await makeDoctor(clinic.id);
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: clinic.id, doctorId: doctor.id, specialtyId: id } });
    await expect(deleteSpecialty(actor, clinic.id, id, null)).rejects.toMatchObject({ code: "in_use" });
    expect((await listSpecialties(clinic.id))[0].doctorCount).toBe(1);
  });

  it("never reads or changes another clinic's specialty, and only managers act", async () => {
    const { clinic, other, actor, otherActor } = await setup();
    const theirs = await createSpecialty(otherActor, other.id, { nameAr: "أ", slug: "aa" }, null);
    await expect(getSpecialty(clinic.id, theirs)).rejects.toMatchObject({ code: "not_found" });
    await expect(updateSpecialty(actor, clinic.id, theirs, { nameAr: "x", slug: "xx" }, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteSpecialty(actor, clinic.id, theirs, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(setSpecialtyActive(actor, clinic.id, theirs, false, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(createSpecialty(otherActor, clinic.id, { nameAr: "أ", slug: "zz" }, null)).rejects.toMatchObject({ code: "forbidden" });
  });
});
