import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { CLINIC_SCOPED_MODELS, ClinicScopeError, scopedDb, unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makeSpecialty } from "@/tests/setup/factories";

beforeEach(truncateAll);

const sp = (slug: string, sortOrder = 0) => ({ slug, nameAr: slug, sortOrder });

describe("scopedDb: clinic A never sees clinic B's rows", () => {
  it("find, count and findUnique return nothing from another clinic", async () => {
    const [a, b] = await makeClinics(2);
    const row = await scopedDb(b.id).specialty.create({ data: sp("teeth") });
    expect(await scopedDb(a.id).specialty.findMany()).toEqual([]);
    expect(await scopedDb(a.id).specialty.findUnique({ where: { id: row.id } })).toBeNull();
    expect(await scopedDb(a.id).specialty.count()).toBe(0);
  });

  it("cannot update or delete another clinic's rows", async () => {
    const [a, b] = await makeClinics(2);
    const row = await scopedDb(b.id).specialty.create({ data: sp("teeth") });
    expect((await scopedDb(a.id).specialty.updateMany({ where: { id: row.id }, data: { nameAr: "x" } })).count).toBe(0);
    await expect(scopedDb(a.id).specialty.update({ where: { id: row.id }, data: { nameAr: "x" } })).rejects.toThrow();
    await expect(scopedDb(a.id).specialty.delete({ where: { id: row.id } })).rejects.toThrow();
    expect((await scopedDb(a.id).specialty.deleteMany({ where: { id: row.id } })).count).toBe(0);
    expect((await unscopedDb.specialty.findUniqueOrThrow({ where: { id: row.id } })).nameAr).toBe("teeth");
  });

  it("sets clinicId on create and rejects a foreign clinicId", async () => {
    const [a, b] = await makeClinics(2);
    const row = await scopedDb(a.id).specialty.create({ data: sp("teeth") });
    expect(row.clinicId).toBe(a.id);
    await expect(scopedDb(a.id).specialty.create({ data: { ...sp("x"), clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
  });
});

describe("scopedDb: reads", () => {
  it("findUniqueOrThrow, findFirst and OR filters stay inside the clinic", async () => {
    const [a, b] = await makeClinics(2);
    const own = await scopedDb(a.id).specialty.create({ data: sp("own") });
    const foreign = await scopedDb(b.id).specialty.create({ data: sp("foreign") });
    expect((await scopedDb(a.id).specialty.findUniqueOrThrow({ where: { id: own.id } })).id).toBe(own.id);
    await expect(scopedDb(a.id).specialty.findUniqueOrThrow({ where: { id: foreign.id } })).rejects.toMatchObject({ code: "P2025" });
    expect(await scopedDb(a.id).specialty.findFirst({ where: { id: foreign.id } })).toBeNull();
    await expect(scopedDb(a.id).specialty.findFirstOrThrow({ where: { id: foreign.id } })).rejects.toThrow();
    const rows = await scopedDb(a.id).specialty.findMany({ where: { OR: [{ id: foreign.id }, { id: own.id }] } });
    expect(rows.map((r) => r.id)).toEqual([own.id]);
    const notOwn = await scopedDb(a.id).specialty.findMany({ where: { NOT: { id: own.id } } });
    expect(notOwn).toEqual([]);
  });

  it("findUnique works with compound keys and refuses another clinic's key", async () => {
    const [a, b] = await makeClinics(2);
    await scopedDb(a.id).specialty.create({ data: sp("teeth") });
    await scopedDb(b.id).specialty.create({ data: sp("eyes") });
    const own = await scopedDb(a.id).specialty.findUnique({
      where: { clinicId_slug: { clinicId: a.id, slug: "teeth" } },
      select: { slug: true, clinicId: true },
    });
    expect(own).toEqual({ slug: "teeth", clinicId: a.id });
    await expect(
      scopedDb(a.id).specialty.findUnique({ where: { clinicId_slug: { clinicId: b.id, slug: "eyes" } } }),
    ).rejects.toThrow(ClinicScopeError);
  });

  it("concurrent findUnique calls for different clinics do not leak through batching", async () => {
    const [a, b] = await makeClinics(2);
    const ra = await scopedDb(a.id).specialty.create({ data: sp("a") });
    const rb = await scopedDb(b.id).specialty.create({ data: sp("b") });
    const results = await Promise.all([
      scopedDb(a.id).specialty.findUnique({ where: { id: ra.id } }),
      scopedDb(a.id).specialty.findUnique({ where: { id: rb.id } }),
      scopedDb(b.id).specialty.findUnique({ where: { id: ra.id } }),
      scopedDb(b.id).specialty.findUnique({ where: { id: rb.id } }),
    ]);
    expect(results.map((r) => r?.id ?? null)).toEqual([ra.id, null, null, rb.id]);
  });

  it("aggregate and groupBy only cover the clinic", async () => {
    const [a, b] = await makeClinics(2);
    await scopedDb(a.id).specialty.createMany({ data: [sp("1", 1), sp("2", 2)] });
    await scopedDb(b.id).specialty.createMany({ data: [sp("3", 100)] });
    const agg = await scopedDb(a.id).specialty.aggregate({ _sum: { sortOrder: true }, _count: { _all: true } });
    expect(agg._sum.sortOrder).toBe(3);
    expect(agg._count._all).toBe(2);
    const groups = await scopedDb(a.id).specialty.groupBy({ by: ["clinicId"], _count: { _all: true } });
    expect(groups).toEqual([{ clinicId: a.id, _count: { _all: 2 } }]);
  });

  it("rejects a foreign clinicId in where (including filters like `in`)", async () => {
    const [a, b] = await makeClinics(2);
    const db = scopedDb(a.id);
    await expect(db.specialty.findMany({ where: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.count({ where: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.findFirst({ where: { clinicId: { in: [a.id, b.id] } } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.updateMany({ where: { clinicId: b.id }, data: { nameAr: "x" } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.deleteMany({ where: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    expect(await db.specialty.count({ where: { clinicId: a.id } })).toBe(0);
  });
});

describe("scopedDb: writes", () => {
  it("rejects clinicId changes and relation writes in update, updateMany and upsert", async () => {
    const [a, b] = await makeClinics(2);
    const db = scopedDb(a.id);
    const own = await db.specialty.create({ data: sp("own") });
    await expect(db.specialty.update({ where: { id: own.id }, data: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.updateMany({ data: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    await expect(db.specialty.updateManyAndReturn({ data: { clinicId: b.id } })).rejects.toThrow(ClinicScopeError);
    await expect(
      db.specialty.upsert({ where: { id: own.id }, create: sp("n"), update: { clinicId: b.id } }),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      db.specialty.update({ where: { id: own.id }, data: { clinic: { connect: { id: b.id } } } }),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      db.specialty.create({ data: { ...sp("x"), clinic: { connect: { id: b.id } } } as never }),
    ).rejects.toThrow(ClinicScopeError);
    expect((await unscopedDb.specialty.findUniqueOrThrow({ where: { id: own.id } })).clinicId).toBe(a.id);
    expect(await unscopedDb.specialty.count()).toBe(1);
  });

  it("refuses nested relation writes (they could reach another clinic)", async () => {
    const [a, b] = await makeClinics(2);
    const doctor = await makeDoctor(a.id);
    const bManager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: b.id } });
    await expect(
      scopedDb(a.id).doctor.update({ where: { id: doctor.id }, data: { member: { connect: { id: bManager.id } } } } as never),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      scopedDb(a.id).clinicMember.update({
        where: { id: bManager.id },
        data: { user: { update: { platformRole: "admin" } } },
      } as never),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      scopedDb(a.id).doctor.create({ data: { slug: "x", nameAr: "x", specialties: { create: [{ specialtyId: "s" }] } } } as never),
    ).rejects.toThrow(ClinicScopeError);
    expect(await unscopedDb.user.count({ where: { platformRole: "admin" } })).toBe(0);
  });

  it("updateMany, updateManyAndReturn and deleteMany only affect the clinic", async () => {
    const [a, b] = await makeClinics(2);
    await scopedDb(a.id).specialty.create({ data: sp("a") });
    await scopedDb(b.id).specialty.create({ data: sp("b") });
    expect((await scopedDb(a.id).specialty.updateMany({ data: { sortOrder: 5 } })).count).toBe(1);
    const returned = await scopedDb(a.id).specialty.updateManyAndReturn({ data: { sortOrder: 6 } });
    expect(returned.map((r) => r.clinicId)).toEqual([a.id]);
    expect((await scopedDb(a.id).specialty.deleteMany()).count).toBe(1);
    const left = await unscopedDb.specialty.findMany();
    expect(left.map((r) => [r.clinicId, r.sortOrder])).toEqual([[b.id, 0]]);
  });

  it("upsert never touches another clinic's row", async () => {
    const [a, b] = await makeClinics(2);
    const foreign = await scopedDb(b.id).specialty.create({ data: sp("foreign") });
    const created = await scopedDb(a.id).specialty.upsert({
      where: { id: foreign.id },
      create: sp("new"),
      update: { nameAr: "hijacked" },
    });
    expect(created.clinicId).toBe(a.id);
    expect(created.id).not.toBe(foreign.id);
    expect((await unscopedDb.specialty.findUniqueOrThrow({ where: { id: foreign.id } })).nameAr).toBe("foreign");
    await expect(
      scopedDb(a.id).specialty.upsert({ where: { id: "missing" }, create: { ...sp("x"), clinicId: b.id }, update: {} }),
    ).rejects.toThrow(ClinicScopeError);
  });

  it("createMany and createManyAndReturn set clinicId per row and reject a foreign clinicId", async () => {
    const [a, b] = await makeClinics(2);
    expect((await scopedDb(a.id).specialty.createMany({ data: [sp("1"), { ...sp("2"), clinicId: a.id }] })).count).toBe(2);
    const rows = await scopedDb(a.id).specialty.createManyAndReturn({ data: sp("3") });
    expect(rows.map((r) => r.clinicId)).toEqual([a.id]);
    await expect(
      scopedDb(a.id).specialty.createMany({ data: [sp("ok"), { ...sp("x"), clinicId: b.id }] }),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      scopedDb(a.id).specialty.createManyAndReturn({ data: [{ ...sp("y"), clinicId: b.id }] }),
    ).rejects.toThrow(ClinicScopeError);
    expect(await unscopedDb.specialty.count()).toBe(3);
  });
});

describe("scopedDb: transactions", () => {
  it("stays scoped and inside the transaction in interactive transactions", async () => {
    const [a, b] = await makeClinics(2);
    const foreign = await scopedDb(b.id).specialty.create({ data: sp("foreign") });
    await scopedDb(a.id).$transaction(async (tx) => {
      const own = await tx.specialty.create({ data: sp("in-tx") });
      expect(own.clinicId).toBe(a.id);
      // Visible only inside the uncommitted transaction: proves findUnique ran on the tx connection.
      expect((await tx.specialty.findUnique({ where: { id: own.id } }))?.id).toBe(own.id);
      expect(await tx.specialty.findUnique({ where: { id: foreign.id } })).toBeNull();
      expect(await unscopedDb.specialty.findUnique({ where: { id: own.id } })).toBeNull();
    });
    expect(await unscopedDb.specialty.count({ where: { clinicId: a.id } })).toBe(1);
  });

  it("scopes operations in batch transactions", async () => {
    const [a, b] = await makeClinics(2);
    await scopedDb(b.id).specialty.create({ data: sp("foreign") });
    const db = scopedDb(a.id);
    const [created, all] = await db.$transaction([db.specialty.create({ data: sp("own") }), db.specialty.findMany()]);
    expect(created.clinicId).toBe(a.id);
    expect(all.map((r) => r.clinicId)).toEqual([a.id]);
  });
});

/** Bypass the ScopedDb type to call members it deliberately omits; the runtime guard must still throw. */
function untyped(db: unknown): Record<string, Record<string, (args?: unknown) => Promise<unknown>>> {
  return db as Record<string, Record<string, (args?: unknown) => Promise<unknown>>>;
}

describe("scopedDb: platform tables and raw SQL are out of reach", () => {
  it("refuses Clinic and User access", async () => {
    const [a, b] = await makeClinics(2);
    const db = untyped(scopedDb(a.id));
    await expect(db.clinic.findUnique({ where: { id: b.id }, include: { doctors: true } })).rejects.toThrow(ClinicScopeError);
    await expect(db.clinic.update({ where: { id: b.id }, data: { status: "suspended" } })).rejects.toThrow(ClinicScopeError);
    await expect(db.clinic.count()).rejects.toThrow(ClinicScopeError);
    await expect(db.user.findMany()).rejects.toThrow(ClinicScopeError);
    await expect(db.user.updateMany({ data: { platformRole: "admin" } })).rejects.toThrow(ClinicScopeError);
    expect((await unscopedDb.clinic.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("active");
  });

  it("refuses raw SQL", async () => {
    const [a] = await makeClinics(1);
    const db = scopedDb(a.id) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    await expect(db.$queryRaw`SELECT 1`).rejects.toThrow(ClinicScopeError);
    await expect(db.$executeRaw`SELECT 1`).rejects.toThrow(ClinicScopeError);
    await expect(db.$queryRawUnsafe("SELECT 1")).rejects.toThrow(ClinicScopeError);
    await expect(db.$executeRawUnsafe('DELETE FROM "Doctor"')).rejects.toThrow(ClinicScopeError);
  });

  it("requires a clinic id", () => {
    expect(() => scopedDb("")).toThrow(ClinicScopeError);
  });
});

describe("scopedDb: relation traversal", () => {
  it("refuses include, select, where and orderBy into platform tables", async () => {
    const [a] = await makeClinics(1);
    const db = scopedDb(a.id);
    await expect(db.clinicMember.findMany({ include: { user: true } })).rejects.toThrow(ClinicScopeError);
    await expect(db.clinicMember.findMany({ select: { user: { select: { email: true } } } })).rejects.toThrow(ClinicScopeError);
    await expect(db.doctor.findMany({ select: { clinic: { select: { nameAr: true } } } })).rejects.toThrow(ClinicScopeError);
    await expect(db.doctor.findMany({ where: { clinic: { slug: "x" } } })).rejects.toThrow(ClinicScopeError);
    await expect(db.clinicMember.findMany({ where: { AND: [{ user: { is: { email: "x" } } }] } })).rejects.toThrow(ClinicScopeError);
    await expect(db.clinicMember.findMany({ orderBy: { user: { email: "asc" } } })).rejects.toThrow(ClinicScopeError);
    // A detour through a scoped model still cannot reach a platform table.
    await expect(db.doctor.findMany({ include: { member: { include: { user: true } } } })).rejects.toThrow(ClinicScopeError);
    await expect(
      db.specialty.findMany({ where: { doctors: { some: { doctor: { member: { user: { email: "x" } } } } } } }),
    ).rejects.toThrow(ClinicScopeError);
  });

  it("allows links between the clinic's own tables", async () => {
    const [a] = await makeClinics(1);
    const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: a.id } });
    const doctor = await makeDoctor(a.id, { memberId: manager.id });
    const specialty = await makeSpecialty(a.id);
    await scopedDb(a.id).doctorSpecialty.create({ data: { doctorId: doctor.id, specialtyId: specialty.id, isPrimary: true } });
    const got = await scopedDb(a.id).doctor.findFirst({
      where: { id: doctor.id, specialties: { some: { isPrimary: true } } },
      include: { member: { select: { role: true } }, specialties: { include: { specialty: true } }, _count: { select: { specialties: true } } },
    });
    expect(got?.member?.role).toBe("manager");
    expect(got?.specialties.map((s) => s.specialty.id)).toEqual([specialty.id]);
    expect(got?._count.specialties).toBe(1);
  });

  it("a cursor from another clinic anchors nothing; filters in a cursor are refused", async () => {
    const [a, b] = await makeClinics(2);
    const foreign = await makeDoctor(b.id);
    const own = await makeDoctor(a.id);
    await expect(scopedDb(a.id).doctor.findMany({ cursor: { id: foreign.id }, take: 5 })).resolves.toEqual([]);
    await expect(scopedDb(a.id).doctor.findMany({ cursor: { id: own.id }, take: 5 })).resolves.toHaveLength(1);
    await expect(
      scopedDb(a.id).doctor.findMany({ cursor: { id: own.id, slug: "x" }, take: 1 } as never),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      scopedDb(a.id).doctor.findMany({ include: { specialties: { cursor: { doctorId_specialtyId: { doctorId: "x", specialtyId: "y" } } } } }),
    ).rejects.toThrow(ClinicScopeError);
    await expect(
      scopedDb(a.id).doctorSpecialty.findMany({ cursor: { doctorId_specialtyId: { doctorId: own.id, specialtyId: "y" } } }),
    ).rejects.toThrow(ClinicScopeError);
  });
});

type IsolationCase = {
  model: "clinicMember" | "specialty" | "doctor";
  create: (clinicId: string) => Promise<string>;
  update: Record<string, unknown>;
};

const ISOLATION_CASES: IsolationCase[] = [
  {
    model: "clinicMember",
    create: async (clinicId) => (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId } })).id,
    update: { role: "receptionist" },
  },
  { model: "specialty", create: async (clinicId) => (await makeSpecialty(clinicId)).id, update: { nameAr: "hijacked" } },
  { model: "doctor", create: async (clinicId) => (await makeDoctor(clinicId)).id, update: { nameAr: "hijacked" } },
];

describe("scopedDb: clinic A cannot read, count, update or delete clinic B's staff, specialties or doctors", () => {
  it.each(ISOLATION_CASES)("$model", async ({ model, create, update }) => {
    const [a, b] = await makeClinics(2);
    const id = await create(b.id);
    const before = await untyped(unscopedDb)[model].findUniqueOrThrow({ where: { id } });
    const dbA = untyped(scopedDb(a.id));
    expect(await dbA[model].findMany({ where: { id } })).toEqual([]);
    expect(await dbA[model].findUnique({ where: { id } })).toBeNull();
    expect(await dbA[model].count({ where: { id } })).toBe(0);
    expect(await dbA[model].updateMany({ where: { id }, data: update })).toEqual({ count: 0 });
    await expect(dbA[model].update({ where: { id }, data: update })).rejects.toThrow();
    await expect(dbA[model].delete({ where: { id } })).rejects.toThrow();
    expect(await dbA[model].deleteMany({ where: { id } })).toEqual({ count: 0 });
    expect(await untyped(unscopedDb)[model].findUniqueOrThrow({ where: { id } })).toEqual(before);
    expect(await untyped(scopedDb(b.id))[model].count({ where: { id } })).toBe(1);
  });
});

describe("CLINIC_SCOPED_MODELS", () => {
  it("lists exactly the models with a required clinicId column", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .filter(([, , body]) => /^\s+clinicId\s+String\s*$/m.test(body))
      .map(([, name]) => name)
      .sort();
    expect([...CLINIC_SCOPED_MODELS].sort()).toEqual(models);
  });
});
