import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resolveClinicAccess } from "@/server/auth/guards";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function userIn(memberships: { clinicId: string; role?: "manager" | "receptionist"; isActive?: boolean }[]) {
  const user = await unscopedDb.user.create({ data: { email: `g${Math.random()}@example.test`, name: "G", passwordHash: "x" } });
  for (const m of memberships) {
    await unscopedDb.clinicMember.create({ data: { userId: user.id, clinicId: m.clinicId, role: m.role ?? "receptionist", isActive: m.isActive ?? true } });
  }
  return user;
}

describe("resolveClinicAccess", () => {
  it("uses the remembered clinic only when the user really is a member of it", async () => {
    const [a, b, c] = await makeClinics(3);
    const user = await userIn([{ clinicId: a.id }, { clinicId: b.id }]);
    expect(await resolveClinicAccess(user.id)).toMatchObject({ kind: "ok", clinic: { id: a.id } });
    expect(await resolveClinicAccess(user.id, b.id)).toMatchObject({ kind: "ok", clinic: { id: b.id } });
    // A clinic the user is not in (a tampered cookie) is ignored.
    expect(await resolveClinicAccess(user.id, c.id)).toMatchObject({ kind: "ok", clinic: { id: a.id } });
  });

  it("ignores inactive memberships and reports when no clinic is left", async () => {
    const [a] = await makeClinics(1);
    const user = await userIn([{ clinicId: a.id, isActive: false }]);
    expect(await resolveClinicAccess(user.id, a.id)).toEqual({ kind: "no_clinic" });
  });

  it("reports a suspended clinic", async () => {
    const [a] = await makeClinics(1);
    await unscopedDb.clinic.update({ where: { id: a.id }, data: { status: "suspended" } });
    const user = await userIn([{ clinicId: a.id }]);
    expect(await resolveClinicAccess(user.id)).toMatchObject({ kind: "suspended", clinic: { id: a.id } });
  });

  it("checks the role when roles are required", async () => {
    const [a] = await makeClinics(1);
    const user = await userIn([{ clinicId: a.id, role: "receptionist" }]);
    expect(await resolveClinicAccess(user.id, undefined, ["manager"])).toMatchObject({ kind: "forbidden_role" });
    expect(await resolveClinicAccess(user.id, undefined, ["manager", "receptionist"])).toMatchObject({ kind: "ok" });
  });
});
