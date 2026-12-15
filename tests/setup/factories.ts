import { randomInt, randomUUID } from "node:crypto";
import type { Clinic } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";

/**
 * Create `n` active clinics, each with its own manager user and membership.
 * Slugs and emails are unique on every call, so it is safe to call repeatedly in one test.
 */
export async function makeClinics(n: number): Promise<Clinic[]> {
  const clinics: Clinic[] = [];
  for (let i = 0; i < n; i++) {
    const tag = randomUUID().slice(0, 8);
    const clinic = await unscopedDb.clinic.create({ data: { slug: `clinic-${tag}`, nameAr: `عيادة ${tag}` } });
    const manager = await unscopedDb.user.create({
      // Not a real hash: factory users never sign in.
      data: { name: `Manager ${tag}`, email: `manager-${tag}@example.test`, passwordHash: "test-only-not-a-hash" },
    });
    await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: manager.id, role: "manager" } });
    clinics.push(clinic);
  }
  return clinics;
}

export async function makeDoctor(clinicId: string, data: { memberId?: string } = {}) {
  const tag = randomUUID().slice(0, 8);
  return unscopedDb.doctor.create({ data: { clinicId, slug: `dr-${tag}`, nameAr: `د. ${tag}`, ...data } });
}

export async function makeSpecialty(clinicId: string) {
  const tag = randomUUID().slice(0, 8);
  return unscopedDb.specialty.create({ data: { clinicId, slug: `sp-${tag}`, nameAr: `اختصاص ${tag}` } });
}

export async function makePatient(clinicId: string, data: { fullName?: string; phone?: string } = {}) {
  const fullName = data.fullName ?? `مريض ${randomUUID().slice(0, 6)}`;
  return unscopedDb.patient.create({
    data: { clinicId, fullName, normalizedName: fullName, phone: data.phone ?? `+9639${String(randomInt(10_000_000, 99_999_999))}`, source: "phone" },
  });
}
