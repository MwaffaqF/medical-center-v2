import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { CLINIC_SCOPED_MODELS, SCOPED_RELATIONS, unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makeSpecialty } from "@/tests/setup/factories";

beforeEach(truncateAll);

describe("the database refuses links between two clinics' rows", () => {
  it("required links (composite foreign keys)", async () => {
    const [a, b] = await makeClinics(2);
    const da = await makeDoctor(a.id);
    const sb = await makeSpecialty(b.id);
    const db = await makeDoctor(b.id);
    const sa = await makeSpecialty(a.id);
    await expect(unscopedDb.doctorSpecialty.create({ data: { clinicId: a.id, doctorId: da.id, specialtyId: sb.id } })).rejects.toThrow();
    await expect(unscopedDb.doctorSpecialty.create({ data: { clinicId: a.id, doctorId: db.id, specialtyId: sa.id } })).rejects.toThrow();
    await expect(unscopedDb.doctorSpecialty.create({ data: { clinicId: b.id, doctorId: da.id, specialtyId: sb.id } })).rejects.toThrow();
    await expect(unscopedDb.doctorSpecialty.create({ data: { clinicId: a.id, doctorId: da.id, specialtyId: sa.id } })).resolves.toBeTruthy();
  });

  it("required links, even through raw SQL", async () => {
    const [a, b] = await makeClinics(2);
    const da = await makeDoctor(a.id);
    const sb = await makeSpecialty(b.id);
    await expect(
      unscopedDb.$executeRaw`INSERT INTO "DoctorSpecialty" ("clinicId", "doctorId", "specialtyId") VALUES (${a.id}, ${da.id}, ${sb.id})`,
    ).rejects.toThrow();
    expect(await unscopedDb.doctorSpecialty.count()).toBe(0);
  });

  it("optional link: a doctor's sign-in must be a member of the same clinic", async () => {
    const [a, b] = await makeClinics(2);
    const memberA = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: a.id } });
    const memberB = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: b.id } });
    // memberB exists, so a plain foreign key would accept it: only the same-clinic trigger refuses it.
    await expect(makeDoctor(a.id, { memberId: memberB.id })).rejects.toThrow();
    const doctor = await makeDoctor(a.id);
    await expect(unscopedDb.doctor.update({ where: { id: doctor.id }, data: { memberId: memberB.id } })).rejects.toThrow();
    await expect(
      unscopedDb.$executeRaw`UPDATE "Doctor" SET "memberId" = ${memberB.id} WHERE id = ${doctor.id}`,
    ).rejects.toThrow(/cross-clinic/);
    await expect(unscopedDb.doctor.update({ where: { id: doctor.id }, data: { memberId: memberA.id } })).resolves.toBeTruthy();
  });

  it("same-clinic links still work and cascade", async () => {
    const [a] = await makeClinics(1);
    const member = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: a.id } });
    const doctor = await makeDoctor(a.id, { memberId: member.id });
    const specialty = await makeSpecialty(a.id);
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: a.id, doctorId: doctor.id, specialtyId: specialty.id } });
    await unscopedDb.clinicMember.delete({ where: { id: member.id } });
    expect((await unscopedDb.doctor.findUniqueOrThrow({ where: { id: doctor.id } })).memberId).toBeNull();
    await unscopedDb.doctor.delete({ where: { id: doctor.id } });
    expect(await unscopedDb.doctorSpecialty.count()).toBe(0);
  });
});

describe("booking types stay inside one clinic", () => {
  it("refuses a doctor from another clinic and a change of clinic", async () => {
    const [a, b] = await makeClinics(2);
    const doctorB = await makeDoctor(b.id);
    await expect(unscopedDb.doctorService.create({ data: { clinicId: a.id, doctorId: doctorB.id, bookingType: "visit", durationMinutes: 30 } })).rejects.toThrow();
    const row = await unscopedDb.doctorService.create({ data: { clinicId: b.id, doctorId: doctorB.id, bookingType: "visit", durationMinutes: 30 } });
    await expect(unscopedDb.$executeRaw`UPDATE "DoctorService" SET "clinicId" = ${a.id} WHERE id = ${row.id}`).rejects.toThrow();
  });
});

describe("a row never changes clinic", () => {
  it("clinicId is immutable on every clinic table", async () => {
    const [a, b] = await makeClinics(2);
    const member = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: a.id } });
    const doctor = await makeDoctor(a.id);
    const specialty = await makeSpecialty(a.id);
    await unscopedDb.doctorSpecialty.create({ data: { clinicId: a.id, doctorId: doctor.id, specialtyId: specialty.id } });
    await expect(unscopedDb.clinicMember.update({ where: { id: member.id }, data: { clinicId: b.id } })).rejects.toThrow();
    await expect(unscopedDb.doctor.update({ where: { id: doctor.id }, data: { clinicId: b.id } })).rejects.toThrow();
    await expect(unscopedDb.specialty.update({ where: { id: specialty.id }, data: { clinicId: b.id } })).rejects.toThrow();
    await expect(
      unscopedDb.$executeRaw`UPDATE "DoctorSpecialty" SET "clinicId" = ${b.id} WHERE "doctorId" = ${doctor.id}`,
    ).rejects.toThrow();
  });
});

describe("SCOPED_RELATIONS", () => {
  it("matches the schema's relation fields", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const models = new Set([...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]));
    for (const model of CLINIC_SCOPED_MODELS) {
      const body = schema.match(new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`))![1];
      const relations: Record<string, string> = {};
      for (const line of body.split("\n")) {
        const m = line.match(/^\s+(\w+)\s+([A-Z]\w*)(\[\]|\?)?(\s|$)/);
        if (m && models.has(m[2])) relations[m[1]] = m[2];
      }
      expect(SCOPED_RELATIONS[model], model).toEqual(relations);
    }
  });
});
