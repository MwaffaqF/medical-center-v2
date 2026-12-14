import { beforeEach, describe, expect, it } from "vitest";
import { addStaffAsManager, listClinicStaff, resetPasswordAsManager, setActiveAsManager, setRoleAsManager } from "@/server/clinics/staff";
import { unscopedDb } from "@/server/db/client";
import { makeClinics } from "@/tests/setup/factories";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  const added = await addStaffAsManager(manager.userId, clinic.id, { name: "Lina", email: "lina@example.test", role: "receptionist" }, null);
  const reception = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id, userId: added.userId } });
  return { clinic, other, manager, reception, added };
}

describe("staff managed by a clinic manager", () => {
  it("adds a receptionist with a temporary password, and lists what the manager may do", async () => {
    const { clinic, manager, added } = await setup();
    expect(added.tempPassword).toBeTruthy();
    const list = await listClinicStaff(manager.userId, clinic.id);
    expect(list.find((m) => m.self)?.allowed).toEqual({ role: false, active: false, reset: false });
    expect(list.find((m) => m.email === "lina@example.test")?.allowed).toEqual({ role: true, active: true, reset: true });
  });

  it("never changes the manager's own account", async () => {
    const { clinic, manager } = await setup();
    await expect(setActiveAsManager(manager.userId, clinic.id, manager.id, false, null)).rejects.toMatchObject({ code: "self" });
    await expect(setRoleAsManager(manager.userId, clinic.id, manager.id, "receptionist", null)).rejects.toMatchObject({ code: "self" });
    await expect(resetPasswordAsManager(manager.userId, clinic.id, manager.id, null)).rejects.toMatchObject({ code: "self" });
  });

  it("manages other managers, and a deactivated manager can no longer act", async () => {
    const { clinic, manager, reception } = await setup();
    // A second manager may be demoted while the first stays.
    await setRoleAsManager(manager.userId, clinic.id, reception.id, "manager", null);
    await setRoleAsManager(manager.userId, clinic.id, reception.id, "receptionist", null);
    // Promote, then the promoted manager tries to remove the first: allowed, as two are active.
    await setRoleAsManager(manager.userId, clinic.id, reception.id, "manager", null);
    await setActiveAsManager(reception.userId, clinic.id, manager.id, false, null);
    // Now only one active manager is left; the deactivated one cannot act any more.
    await expect(setActiveAsManager(manager.userId, clinic.id, reception.id, false, null)).rejects.toMatchObject({ code: "forbidden" });
    expect(await unscopedDb.clinicMember.count({ where: { clinicId: clinic.id, role: "manager", isActive: true } })).toBe(1);
  });

  it("resets only receptionists who work in no other clinic", async () => {
    const { clinic, other, manager, reception } = await setup();
    const temp = await resetPasswordAsManager(manager.userId, clinic.id, reception.id, null);
    expect(temp).toHaveLength(12);
    expect(await unscopedDb.user.findUniqueOrThrow({ where: { id: reception.userId } })).toMatchObject({ mustChangePassword: true });

    // Also working at another clinic: the password is not this manager's to change.
    await unscopedDb.clinicMember.create({ data: { clinicId: other.id, userId: reception.userId, role: "manager" } });
    await expect(resetPasswordAsManager(manager.userId, clinic.id, reception.id, null)).rejects.toMatchObject({ code: "reset_not_allowed" });
    expect((await listClinicStaff(manager.userId, clinic.id)).find((m) => m.id === reception.id)?.allowed.reset).toBe(false);

    // Another manager: never.
    const second = await addStaffAsManager(manager.userId, clinic.id, { name: "M2", email: "m2@example.test", role: "manager" }, null);
    const secondMember = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id, userId: second.userId } });
    await expect(resetPasswordAsManager(manager.userId, clinic.id, secondMember.id, null)).rejects.toMatchObject({ code: "reset_not_allowed" });
  });

  it("cannot reach another clinic's staff, and receptionists cannot act at all", async () => {
    const { clinic, other, manager, reception } = await setup();
    const otherManager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
    await expect(setActiveAsManager(manager.userId, clinic.id, otherManager.id, false, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(resetPasswordAsManager(manager.userId, clinic.id, otherManager.id, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(setActiveAsManager(manager.userId, other.id, otherManager.id, false, null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(addStaffAsManager(reception.userId, clinic.id, { name: "x", email: "x@example.test", role: "manager" }, null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(listClinicStaff(reception.userId, clinic.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("acts only while the clinic is active", async () => {
    const { clinic, manager, reception } = await setup();
    await unscopedDb.clinic.update({ where: { id: clinic.id }, data: { status: "suspended" } });
    await expect(setActiveAsManager(manager.userId, clinic.id, reception.id, false, null)).rejects.toMatchObject({ code: "forbidden" });
  });
});
