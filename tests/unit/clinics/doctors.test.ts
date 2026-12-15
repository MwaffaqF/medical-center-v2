import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { createDoctor, deleteDoctor, getDoctor, listDoctors, moveDoctor, removeDoctorPhoto, setDoctorActive, setDoctorPhoto, updateDoctor } from "@/server/clinics/doctors";
import { findClinicDoctors } from "@/server/clinics/public";
import { createSpecialty, setSpecialtyActive } from "@/server/clinics/specialties";
import { unscopedDb } from "@/server/db/client";
import { memoryHas } from "@/server/storage/storage";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  const otherManager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
  const actor = manager.userId;
  const ortho = await createSpecialty(actor, clinic.id, { nameAr: "تقويم", nameEn: "Orthodontics" }, null);
  const general = await createSpecialty(actor, clinic.id, { nameAr: "عام", nameEn: "General" }, null);
  return { clinic, other, actor, otherActor: otherManager.userId, ortho, general };
}

const input = (raw: Record<string, string>, specialtyIds: string[] = [], languages: string[] = []) => ({ raw, specialtyIds, languages });
const keyOf = (url: string) => url.replace("https://memory.storage.test/", "");
const photo = () => sharp({ create: { width: 600, height: 900, channels: 3, background: { r: 30, g: 58, b: 95 } } }).jpeg().toBuffer();

describe("doctors", () => {
  it("creates with details, specialties and a main one (the first, unless chosen)", async () => {
    const { clinic, actor, ortho, general } = await setup();
    const rami = await createDoctor(
      actor,
      clinic.id,
      input({ nameAr: "د. رامي", nameEn: "Dr. Rami", gender: "male", yearsExperience: "١٢", titleAr: "أخصائي تقويم" }, [ortho, general], ["ar", "en", "ar"]),
      null,
    );
    expect(await getDoctor(clinic.id, rami)).toMatchObject({
      slug: "dr-rami",
      gender: "male",
      yearsExperience: 12,
      languages: ["ar", "en"],
      specialtyIds: expect.arrayContaining([ortho, general]),
      primarySpecialtyId: ortho,
    });
    const lama = await createDoctor(actor, clinic.id, input({ nameAr: "د. لمى", slug: "lama", primarySpecialtyId: general }, [ortho, general]), null);
    expect((await getDoctor(clinic.id, lama)).primarySpecialtyId).toBe(general);
    const list = await listDoctors(clinic.id);
    expect(list.map((d) => d.slug)).toEqual(["dr-rami", "lama"]);
    expect(list[1].specialties[0]).toMatchObject({ id: general, isPrimary: true });
    expect(await unscopedDb.auditLog.count({ where: { action: "doctor.created" } })).toBe(2);
  });

  it("refuses bad input", async () => {
    const { clinic, actor, ortho, general } = await setup();
    await expect(createDoctor(actor, clinic.id, input({ nameEn: "X" }), null)).rejects.toMatchObject({ code: "name_missing" });
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د" }), null)).rejects.toMatchObject({ code: "page_slug_invalid" });
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "dd", gender: "other" }), null)).rejects.toMatchObject({ field: "gender" });
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "dd" }, [], ["xx"]), null)).rejects.toMatchObject({ field: "languages" });
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "dd", yearsExperience: "200" }), null)).rejects.toMatchObject({ field: "yearsExperience" });
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "dd", primarySpecialtyId: general }, [ortho]), null)).rejects.toMatchObject({
      code: "primary_not_chosen",
    });
    await createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "same" }), null);
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "ب", slug: "same" }), null)).rejects.toMatchObject({ code: "page_slug_taken" });
  });

  it("never links another clinic's specialty or touches another clinic's doctor", async () => {
    const { clinic, other, actor, otherActor } = await setup();
    const theirSpecialty = await createSpecialty(otherActor, other.id, { nameAr: "أ", slug: "aa" }, null);
    await expect(createDoctor(actor, clinic.id, input({ nameAr: "د", slug: "dd" }, [theirSpecialty]), null)).rejects.toMatchObject({ field: "specialtyIds" });
    const theirs = await createDoctor(otherActor, other.id, input({ nameAr: "د", slug: "dd" }), null);
    await expect(getDoctor(clinic.id, theirs)).rejects.toMatchObject({ code: "not_found" });
    await expect(updateDoctor(actor, clinic.id, theirs, input({ nameAr: "x", slug: "xx" }), null)).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteDoctor(actor, clinic.id, theirs, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(setDoctorPhoto(actor, clinic.id, theirs, await photo(), null)).rejects.toMatchObject({ code: "not_found" });
    await expect(createDoctor(otherActor, clinic.id, input({ nameAr: "د", slug: "zz" }), null)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("edits, hides, reorders and deletes; audits only real changes", async () => {
    const { clinic, actor, ortho, general } = await setup();
    const a = await createDoctor(actor, clinic.id, input({ nameAr: "أ", slug: "aa" }, [ortho]), null);
    const b = await createDoctor(actor, clinic.id, input({ nameAr: "ب", slug: "bb" }), null);
    await updateDoctor(actor, clinic.id, a, input({ nameAr: "أ", slug: "aa" }, [ortho]), null);
    expect(await unscopedDb.auditLog.count({ where: { action: "doctor.updated" } })).toBe(0);
    await updateDoctor(actor, clinic.id, a, input({ nameAr: "ألف", slug: "aa", primarySpecialtyId: general }, [general, ortho]), null);
    expect(await getDoctor(clinic.id, a)).toMatchObject({ nameAr: "ألف", primarySpecialtyId: general });
    expect(await unscopedDb.auditLog.count({ where: { action: "doctor.updated" } })).toBe(1);
    await setDoctorActive(actor, clinic.id, a, false, null);
    await moveDoctor(actor, clinic.id, b, "up", null);
    expect((await listDoctors(clinic.id)).map((d) => [d.id, d.isActive])).toEqual([
      [b, true],
      [a, false],
    ]);
    await deleteDoctor(actor, clinic.id, a, null);
    expect((await listDoctors(clinic.id)).map((d) => d.id)).toEqual([b]);
    expect(await unscopedDb.doctorSpecialty.count()).toBe(0);
  });

  it("stores a square photo, replaces it and deletes the old one", async () => {
    const { clinic, actor } = await setup();
    const id = await createDoctor(actor, clinic.id, input({ nameAr: "أ", slug: "aa" }), null);
    const first = await setDoctorPhoto(actor, clinic.id, id, await photo(), null);
    expect(keyOf(first)).toMatch(new RegExp(`^clinics/${clinic.id}/doctor/[A-Za-z0-9_-]+\\.webp$`));
    expect(memoryHas(keyOf(first))).toBe(true);
    const second = await setDoctorPhoto(actor, clinic.id, id, await photo(), null);
    expect(memoryHas(keyOf(first))).toBe(false);
    expect(memoryHas(keyOf(second))).toBe(true);
    await removeDoctorPhoto(actor, clinic.id, id, null);
    expect(memoryHas(keyOf(second))).toBe(false);
    expect((await getDoctor(clinic.id, id)).photoUrl).toBeNull();
  });

  it("the website lists shown doctors with their shown main specialty", async () => {
    const { clinic, actor, ortho } = await setup();
    const a = await createDoctor(actor, clinic.id, input({ nameAr: "أ", slug: "aa" }, [ortho]), null);
    const b = await createDoctor(actor, clinic.id, input({ nameAr: "ب", slug: "bb" }), null);
    await setDoctorActive(actor, clinic.id, b, false, null);
    let site = await findClinicDoctors(clinic.id);
    expect(site.map((d) => [d.id, d.primarySpecialty?.nameAr ?? null])).toEqual([[a, "تقويم"]]);
    await setSpecialtyActive(actor, clinic.id, ortho, false, null);
    site = await findClinicDoctors(clinic.id);
    expect(site[0].primarySpecialty).toBeNull();
  });
});
