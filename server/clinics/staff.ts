import "server-only";
import {
  addMember,
  changeMemberActive,
  changeMemberRole,
  ClinicAdminError,
  findMember,
  isStaffRole,
  issueTempPassword,
  type CreatedAccess,
} from "@/server/admin/clinics";
import { scopedDb, unscopedDb } from "@/server/db/client";

/**
 * A clinic manager's own staff management (dashboard → Staff). The clinic comes from the manager's
 * session. The rules on top of the console's:
 * - a manager never changes their own role, status or password here;
 * - the clinic always keeps at least one active manager;
 * - only receptionists (and doctors) who work in no other clinic get a new password from a manager,
 *   because a password belongs to the person, not to one clinic.
 */

/** Defence in depth: the action's guard already checked this. */
export async function assertManager(actorId: string, clinicId: string): Promise<void> {
  const member = await scopedDb(clinicId).clinicMember.findFirst({ where: { userId: actorId, isActive: true, role: "manager" }, select: { id: true } });
  const clinic = await unscopedDb.clinic.findUnique({ where: { id: clinicId }, select: { status: true } });
  if (!member || clinic?.status !== "active") throw new ClinicAdminError("forbidden");
}

/** Any active staff member (manager or receptionist) of an active clinic. */
export async function assertStaff(actorId: string, clinicId: string): Promise<void> {
  const member = await scopedDb(clinicId).clinicMember.findFirst({ where: { userId: actorId, isActive: true }, select: { id: true } });
  const clinic = await unscopedDb.clinic.findUnique({ where: { id: clinicId }, select: { status: true } });
  if (!member || clinic?.status !== "active") throw new ClinicAdminError("forbidden");
}

async function otherClinicCount(userId: string, clinicId: string): Promise<number> {
  return unscopedDb.clinicMember.count({ where: { userId, clinicId: { not: clinicId } } });
}

/** The clinic's staff, oldest first, with what this manager may do to each. */
export async function listClinicStaff(actorId: string, clinicId: string) {
  await assertManager(actorId, clinicId);
  const members = await unscopedDb.clinicMember.findMany({
    where: { clinicId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      role: true,
      isActive: true,
      user: { select: { id: true, name: true, email: true, mustChangePassword: true, platformRole: true, _count: { select: { memberships: true } } } },
    },
  });
  return members.map((m) => {
    const self = m.user.id === actorId;
    const soleClinic = m.user._count.memberships === 1;
    return {
      id: m.id,
      role: m.role,
      isActive: m.isActive,
      name: m.user.name,
      email: m.user.email,
      mustChangePassword: m.user.mustChangePassword,
      self,
      allowed: {
        role: !self,
        active: !self,
        reset: !self && m.role !== "manager" && soleClinic && m.user.platformRole === "none",
      },
    };
  });
}

export async function addStaffAsManager(actorId: string, clinicId: string, input: { name: string; email: string; role: string }, ip: string | null): Promise<CreatedAccess> {
  await assertManager(actorId, clinicId);
  return addMember(actorId, clinicId, input, ip);
}

async function activeManagerCount(clinicId: string): Promise<number> {
  return scopedDb(clinicId).clinicMember.count({ where: { role: "manager", isActive: true } });
}

async function target(actorId: string, clinicId: string, memberId: string) {
  await assertManager(actorId, clinicId);
  const member = await findMember(clinicId, memberId);
  if (member.userId === actorId) throw new ClinicAdminError("self");
  return member;
}

export async function setRoleAsManager(actorId: string, clinicId: string, memberId: string, role: string, ip: string | null) {
  if (!isStaffRole(role)) throw new ClinicAdminError("role_invalid");
  const member = await target(actorId, clinicId, memberId);
  if (member.role === "manager" && member.isActive && role !== "manager" && (await activeManagerCount(clinicId)) <= 1) throw new ClinicAdminError("last_manager");
  await changeMemberRole(actorId, clinicId, member, role, ip);
}

export async function setActiveAsManager(actorId: string, clinicId: string, memberId: string, active: boolean, ip: string | null) {
  const member = await target(actorId, clinicId, memberId);
  if (!active && member.role === "manager" && member.isActive && (await activeManagerCount(clinicId)) <= 1) throw new ClinicAdminError("last_manager");
  await changeMemberActive(actorId, clinicId, member, active, ip);
}

export async function resetPasswordAsManager(actorId: string, clinicId: string, memberId: string, ip: string | null): Promise<string> {
  const member = await target(actorId, clinicId, memberId);
  if (member.role === "manager" || (await otherClinicCount(member.userId, clinicId)) > 0) throw new ClinicAdminError("reset_not_allowed");
  return issueTempPassword(actorId, clinicId, member, ip);
}
