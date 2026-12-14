import { beforeEach, describe, expect, it } from "vitest";
import {
  addClinicStaff,
  clinicCounts,
  createClinic,
  getAdminClinic,
  listClinics,
  reactivateClinic,
  resetStaffPassword,
  setMemberActive,
  setMemberRole,
  suspendClinic,
} from "@/server/admin/clinics";
import { verifyPassword } from "@/server/auth/password";
import { unscopedDb } from "@/server/db/client";
import { makeClinics } from "@/tests/setup/factories";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

async function admin(email = "admin@example.test") {
  return unscopedDb.user.create({ data: { email, name: "Owner", passwordHash: "x", platformRole: "admin", mustChangePassword: false } });
}

const newClinic = { nameAr: " عيادة  النور ", nameEn: "Al Noor", slug: "Al-Noor", managerName: "Sara", managerEmail: " Sara@Example.test " };

describe("createClinic", () => {
  it("creates the clinic, a manager with a temporary password, and audits both", async () => {
    const owner = await admin();
    const { clinicId, manager } = await createClinic(owner.id, newClinic, "203.0.113.9");
    const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId } });
    expect(clinic).toMatchObject({ slug: "al-noor", nameAr: "عيادة النور", nameEn: "Al Noor", status: "active" });
    expect(manager.email).toBe("sara@example.test");
    expect(manager.tempPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
    const user = await unscopedDb.user.findUniqueOrThrow({ where: { id: manager.userId } });
    expect(user).toMatchObject({ mustChangePassword: true, platformRole: "none" });
    expect(await verifyPassword(user.passwordHash, manager.tempPassword!)).toBe(true);
    expect(await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId, userId: user.id } })).toMatchObject({ role: "manager", isActive: true });
    const actions = (await unscopedDb.auditLog.findMany({ where: { clinicId }, orderBy: { createdAt: "asc" } })).map((l) => l.action);
    expect(actions).toEqual(["clinic.created", "staff.added"]);
    // The temporary password is never written to the audit log.
    expect(JSON.stringify(await unscopedDb.auditLog.findMany())).not.toContain(manager.tempPassword);
  });

  it("adds an existing staff account without changing its password", async () => {
    const owner = await admin();
    const existing = await unscopedDb.user.create({ data: { email: "sara@example.test", name: "Sara", passwordHash: "keep-me", mustChangePassword: false } });
    const { manager } = await createClinic(owner.id, newClinic, null);
    expect(manager).toEqual({ userId: existing.id, email: "sara@example.test", tempPassword: null });
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: existing.id } })).passwordHash).toBe("keep-me");
  });

  it("refuses bad or taken addresses, bad emails, missing names and admin accounts", async () => {
    const owner = await admin();
    await expect(createClinic(owner.id, { ...newClinic, slug: "admin" }, null)).rejects.toMatchObject({ code: "slug_invalid" });
    await expect(createClinic(owner.id, { ...newClinic, slug: "a b" }, null)).rejects.toMatchObject({ code: "slug_invalid" });
    await expect(createClinic(owner.id, { ...newClinic, managerEmail: "nope" }, null)).rejects.toMatchObject({ code: "email_invalid" });
    await expect(createClinic(owner.id, { ...newClinic, nameAr: "  " }, null)).rejects.toMatchObject({ code: "name_required" });
    await expect(createClinic(owner.id, { ...newClinic, managerName: "" }, null)).rejects.toMatchObject({ code: "name_required" });
    await expect(createClinic(owner.id, { ...newClinic, managerEmail: owner.email }, null)).rejects.toMatchObject({ code: "admin_account" });
    await createClinic(owner.id, newClinic, null);
    await expect(createClinic(owner.id, { ...newClinic, managerEmail: "other@example.test" }, null)).rejects.toMatchObject({ code: "slug_taken" });
    expect(await unscopedDb.clinic.count()).toBe(1);
  });

  it("refuses anyone who is not a platform admin", async () => {
    const [clinic] = await makeClinics(1);
    const staff = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
    await expect(createClinic(staff.userId, newClinic, null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(suspendClinic(staff.userId, clinic.id, "late", null)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("suspend and reactivate", () => {
  it("suspends with a reason, reactivates, and refuses wrong transitions", async () => {
    const owner = await admin();
    const [clinic] = await makeClinics(1);
    await expect(suspendClinic(owner.id, clinic.id, " ", null)).rejects.toMatchObject({ code: "reason_required" });
    await suspendClinic(owner.id, clinic.id, "Unpaid", null);
    expect(await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinic.id } })).toMatchObject({ status: "suspended", suspendedReason: "Unpaid" });
    await expect(suspendClinic(owner.id, clinic.id, "again", null)).rejects.toMatchObject({ code: "invalid_transition" });
    await reactivateClinic(owner.id, clinic.id, null);
    expect(await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinic.id } })).toMatchObject({ status: "active", suspendedReason: null });
    await expect(reactivateClinic(owner.id, clinic.id, null)).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(reactivateClinic(owner.id, "missing", null)).rejects.toMatchObject({ code: "not_found" });
    expect(await clinicCounts()).toEqual({ active: 1, suspended: 0 });
  });
});

describe("staff", () => {
  it("adds a receptionist, changes the role, deactivates and reactivates", async () => {
    const owner = await admin();
    const [clinic] = await makeClinics(1);
    const added = await addClinicStaff(owner.id, clinic.id, { name: "Lina", email: "lina@example.test", role: "receptionist" }, null);
    expect(added.tempPassword).toBeTruthy();
    const member = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id, userId: added.userId } });
    expect(member.role).toBe("receptionist");
    await setMemberRole(owner.id, clinic.id, member.id, "manager", null);
    await setMemberActive(owner.id, clinic.id, member.id, false, null);
    expect(await unscopedDb.clinicMember.findUniqueOrThrow({ where: { id: member.id } })).toMatchObject({ role: "manager", isActive: false });
    await setMemberActive(owner.id, clinic.id, member.id, true, null);
    const actions = (await unscopedDb.auditLog.findMany({ where: { clinicId: clinic.id }, orderBy: { createdAt: "asc" } })).map((l) => l.action);
    expect(actions).toEqual(["staff.added", "staff.role_changed", "staff.deactivated", "staff.reactivated"]);
    const page = await getAdminClinic(clinic.id);
    expect(page?.members.map((m) => m.user.email)).toContain("lina@example.test");
    expect((await listClinics({ q: clinic.slug }))[0]).toMatchObject({ id: clinic.id, staffCount: 2 });
  });

  it("refuses duplicate members, unknown roles and doctors", async () => {
    const owner = await admin();
    const [clinic] = await makeClinics(1);
    const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id }, include: { user: true } });
    await expect(addClinicStaff(owner.id, clinic.id, { name: "x", email: manager.user.email, role: "receptionist" }, null)).rejects.toMatchObject({ code: "already_member" });
    await expect(addClinicStaff(owner.id, clinic.id, { name: "x", email: "x@example.test", role: "doctor" }, null)).rejects.toMatchObject({ code: "role_invalid" });
    await expect(setMemberRole(owner.id, clinic.id, manager.id, "owner", null)).rejects.toMatchObject({ code: "role_invalid" });
    await expect(addClinicStaff(owner.id, clinic.id, { name: "x", email: owner.email, role: "manager" }, null)).rejects.toMatchObject({ code: "admin_account" });
  });

  it("only touches members of the clinic it was given", async () => {
    const owner = await admin();
    const [a, b] = await makeClinics(2);
    const memberOfB = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: b.id } });
    await expect(setMemberActive(owner.id, a.id, memberOfB.id, false, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(setMemberRole(owner.id, a.id, memberOfB.id, "receptionist", null)).rejects.toMatchObject({ code: "not_found" });
    await expect(resetStaffPassword(owner.id, a.id, memberOfB.id, null)).rejects.toMatchObject({ code: "not_found" });
    expect(await unscopedDb.clinicMember.findUniqueOrThrow({ where: { id: memberOfB.id } })).toMatchObject({ isActive: true, role: "manager" });
  });

  it("resets a password: new temporary one, forced change, signed out everywhere", async () => {
    const owner = await admin();
    const [clinic] = await makeClinics(1);
    const member = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
    await unscopedDb.user.update({ where: { id: member.userId }, data: { mustChangePassword: false } });
    await unscopedDb.session.create({ data: { id: "s1", userId: member.userId, section: "staff", expiresAt: new Date(Date.now() + 3600_000) } });
    const temp = await resetStaffPassword(owner.id, clinic.id, member.id, null);
    const user = await unscopedDb.user.findUniqueOrThrow({ where: { id: member.userId } });
    expect(user.mustChangePassword).toBe(true);
    expect(await verifyPassword(user.passwordHash, temp)).toBe(true);
    expect(await unscopedDb.session.count({ where: { userId: member.userId } })).toBe(0);
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "staff.password_reset" } });
    expect(JSON.stringify(log)).not.toContain(temp);
  });

  it("never resets an admin account's password", async () => {
    const owner = await admin();
    const other = await admin("second@example.test");
    const [clinic] = await makeClinics(1);
    // Planted directly: the services never make an admin a member.
    const member = await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: other.id, role: "receptionist" } });
    await expect(resetStaffPassword(owner.id, clinic.id, member.id, null)).rejects.toMatchObject({ code: "admin_account" });
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: other.id } })).passwordHash).toBe("x");
  });
});
