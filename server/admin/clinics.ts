import "server-only";
import type { ClinicStatus, MemberRole, Prisma } from "@/generated/prisma/client";
import { isValidClinicSlug } from "@/lib/clinic-slug";
import { audit } from "@/server/audit/audit";
import { defaultTemplateRows } from "@/server/clinics/templates";
import { normalizeEmail } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { generateTempPassword } from "@/server/auth/temp-password";
import { scopedDb, unscopedDb } from "@/server/db/client";

/**
 * The console's clinic and staff management (super admin only). Platform tables are read with
 * `unscopedDb`; a clinic's own rows are written through `scopedDb(clinicId)`.
 */

export type ClinicAdminErrorCode =
  | "not_found"
  | "name_required"
  | "slug_invalid"
  | "slug_taken"
  | "email_invalid"
  | "admin_account"
  | "already_member"
  | "invalid_transition"
  | "reason_required"
  | "role_invalid"
  | "self"
  | "last_manager"
  | "reset_not_allowed"
  | "forbidden";

export class ClinicAdminError extends Error {
  constructor(readonly code: ClinicAdminErrorCode) {
    super(code);
    this.name = "ClinicAdminError";
  }
}

/** Roles the console can give. Doctor sign-in comes later (design §16, Q5). */
export const STAFF_ROLES = ["manager", "receptionist"] as const satisfies readonly MemberRole[];
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}

/** Defence in depth: the action's guard already checked this. */
async function assertPlatformAdmin(actorId: string): Promise<void> {
  const actor = await unscopedDb.user.findUnique({ where: { id: actorId }, select: { platformRole: true, isActive: true } });
  if (!actor || !actor.isActive || actor.platformRole !== "admin") throw new ClinicAdminError("forbidden");
}

async function assertClinic(clinicId: string) {
  const clinic = await unscopedDb.clinic.findUnique({ where: { id: clinicId } });
  if (!clinic) throw new ClinicAdminError("not_found");
  return clinic;
}

function cleanName(value: string, max: number, required: boolean): string | null {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) {
    if (required) throw new ClinicAdminError("name_required");
    return null;
  }
  if (name.length > max) throw new ClinicAdminError("name_required");
  return name;
}

export const CLINIC_STATUSES = ["active", "suspended"] as const satisfies readonly ClinicStatus[];

/** Clinic counts by status, for the console home page. */
export async function clinicCounts(): Promise<Record<ClinicStatus, number>> {
  const rows = await unscopedDb.clinic.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<ClinicStatus, number> = { active: 0, suspended: 0 };
  for (const row of rows) counts[row.status] = row._count._all;
  return counts;
}

/** Clinics for the console list, newest first; search by name or address. */
export async function listClinics(opts: { q?: string } = {}) {
  const q = opts.q?.trim().slice(0, 100);
  const where: Prisma.ClinicWhereInput = q
    ? {
        OR: [
          { nameAr: { contains: q, mode: "insensitive" } },
          { nameEn: { contains: q, mode: "insensitive" } },
          { slug: { contains: q.toLowerCase() } },
        ],
      }
    : {};
  const rows = await unscopedDb.clinic.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      status: true,
      createdAt: true,
      brandPrimary: true,
      logoUrl: true,
      _count: { select: { members: { where: { isActive: true } } } },
    },
  });
  return rows.map(({ _count, ...clinic }) => ({ ...clinic, staffCount: _count.members }));
}

/** Everything the console's clinic page shows, or null. */
export async function getAdminClinic(clinicId: string) {
  const clinic = await unscopedDb.clinic.findUnique({ where: { id: clinicId } });
  if (!clinic) return null;
  const [members, activity] = await Promise.all([
    unscopedDb.clinicMember.findMany({
      where: { clinicId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        role: true,
        isActive: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true, lastLoginAt: true, mustChangePassword: true } },
      },
    }),
    unscopedDb.auditLog.findMany({
      where: { clinicId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 15,
      select: { id: true, action: true, createdAt: true, actor: { select: { name: true } } },
    }),
  ]);
  return { clinic, members, activity };
}

type NewPerson = { name: string; email: string };

/**
 * Finds the staff account for `email`, or prepares a new one with a temporary password. A platform
 * admin account can never become clinic staff.
 */
async function resolvePerson(person: NewPerson) {
  const email = normalizeEmail(person.email);
  if (!email) throw new ClinicAdminError("email_invalid");
  const existing = await unscopedDb.user.findUnique({ where: { email }, select: { id: true, platformRole: true } });
  if (existing) {
    if (existing.platformRole !== "none") throw new ClinicAdminError("admin_account");
    return { kind: "existing" as const, userId: existing.id, email };
  }
  const name = cleanName(person.name, 100, true)!;
  const tempPassword = generateTempPassword();
  return { kind: "new" as const, email, name, tempPassword, passwordHash: await hashPassword(tempPassword) };
}

export type CreatedAccess = { userId: string; email: string; tempPassword: string | null };

/**
 * Creates a clinic with its first manager. Returns the manager's temporary password when a new
 * account was made (shown once to the owner), or null when an existing staff account was added.
 */
export async function createClinic(
  actorId: string,
  input: { nameAr: string; nameEn: string; slug: string; managerName: string; managerEmail: string },
  ip: string | null,
): Promise<{ clinicId: string; manager: CreatedAccess }> {
  await assertPlatformAdmin(actorId);
  const nameAr = cleanName(input.nameAr, 120, true)!;
  const nameEn = cleanName(input.nameEn, 120, false);
  const slug = input.slug.trim().toLowerCase();
  if (!isValidClinicSlug(slug)) throw new ClinicAdminError("slug_invalid");
  if (await unscopedDb.clinic.findUnique({ where: { slug }, select: { id: true } })) throw new ClinicAdminError("slug_taken");
  const person = await resolvePerson({ name: input.managerName, email: input.managerEmail });

  let created: { clinicId: string; userId: string };
  try {
    created = await unscopedDb.$transaction(async (tx) => {
      const clinic = await tx.clinic.create({ data: { slug, nameAr, nameEn } });
      const userId =
        person.kind === "existing"
          ? person.userId
          : (await tx.user.create({ data: { email: person.email, name: person.name, passwordHash: person.passwordHash, mustChangePassword: true } })).id;
      await tx.clinicMember.create({ data: { clinicId: clinic.id, userId, role: "manager" } });
      await tx.messageTemplate.createMany({ data: defaultTemplateRows().map((row) => ({ ...row, clinicId: clinic.id })) });
      return { clinicId: clinic.id, userId };
    });
  } catch (error) {
    // Two creations racing for the same address or email.
    if ((error as { code?: string }).code === "P2002") throw new ClinicAdminError("slug_taken");
    throw error;
  }

  await audit({ actorId, clinicId: created.clinicId, action: "clinic.created", targetType: "Clinic", targetId: created.clinicId, after: { slug, nameAr, nameEn }, ip });
  await audit({
    actorId,
    clinicId: created.clinicId,
    action: "staff.added",
    targetType: "User",
    targetId: created.userId,
    after: { role: "manager", email: person.email, newAccount: person.kind === "new" },
    ip,
  });
  return { clinicId: created.clinicId, manager: { userId: created.userId, email: person.email, tempPassword: person.kind === "new" ? person.tempPassword : null } };
}

async function setStatus(actorId: string, clinicId: string, from: ClinicStatus, to: ClinicStatus, suspendedReason: string | null, ip: string | null) {
  await assertPlatformAdmin(actorId);
  const { count } = await unscopedDb.clinic.updateMany({ where: { id: clinicId, status: from }, data: { status: to, suspendedReason } });
  if (count === 0) {
    await assertClinic(clinicId);
    throw new ClinicAdminError("invalid_transition");
  }
  await audit({
    actorId,
    clinicId,
    action: to === "suspended" ? "clinic.suspended" : "clinic.reactivated",
    targetType: "Clinic",
    targetId: clinicId,
    before: { status: from },
    after: { status: to, suspendedReason },
    ip,
  });
}

/** Closes the clinic's dashboard and website (they show "temporarily unavailable"). */
export async function suspendClinic(actorId: string, clinicId: string, reason: string, ip: string | null) {
  const r = reason.trim();
  if (r.length < 2 || r.length > 500) throw new ClinicAdminError("reason_required");
  await setStatus(actorId, clinicId, "active", "suspended", r, ip);
}

export async function reactivateClinic(actorId: string, clinicId: string, ip: string | null) {
  await setStatus(actorId, clinicId, "suspended", "active", null, ip);
}

/** Adds a manager or receptionist to a clinic. Same account rules as `createClinic`. */
export async function addClinicStaff(
  actorId: string,
  clinicId: string,
  input: { name: string; email: string; role: string },
  ip: string | null,
): Promise<CreatedAccess> {
  await assertPlatformAdmin(actorId);
  return addMember(actorId, clinicId, input, ip);
}

export async function setMemberRole(actorId: string, clinicId: string, memberId: string, role: string, ip: string | null) {
  await assertPlatformAdmin(actorId);
  if (!isStaffRole(role)) throw new ClinicAdminError("role_invalid");
  await changeMemberRole(actorId, clinicId, await findMember(clinicId, memberId), role, ip);
}

/** A deactivated member loses access to this clinic at once (the guards check every request). */
export async function setMemberActive(actorId: string, clinicId: string, memberId: string, active: boolean, ip: string | null) {
  await assertPlatformAdmin(actorId);
  await changeMemberActive(actorId, clinicId, await findMember(clinicId, memberId), active, ip);
}

/** The owner gives a clinic member a new temporary password (see `issueTempPassword`). */
export async function resetStaffPassword(actorId: string, clinicId: string, memberId: string, ip: string | null): Promise<string> {
  await assertPlatformAdmin(actorId);
  return issueTempPassword(actorId, clinicId, await findMember(clinicId, memberId), ip);
}

// ---- Shared by the console and the clinic dashboard. Callers check who may act first. ----

type Member = { id: string; userId: string; role: MemberRole; isActive: boolean };

export async function findMember(clinicId: string, memberId: string): Promise<Member> {
  const member = await scopedDb(clinicId).clinicMember.findFirst({ where: { id: memberId }, select: { id: true, userId: true, role: true, isActive: true } });
  if (!member) throw new ClinicAdminError("not_found");
  return member;
}

/** Adds a person to the clinic: an existing staff account, or a new one with a temporary password. */
export async function addMember(actorId: string, clinicId: string, input: { name: string; email: string; role: string }, ip: string | null): Promise<CreatedAccess> {
  await assertClinic(clinicId);
  if (!isStaffRole(input.role)) throw new ClinicAdminError("role_invalid");
  const role = input.role;
  const person = await resolvePerson(input);
  const db = scopedDb(clinicId);
  if (person.kind === "existing" && (await db.clinicMember.findFirst({ where: { userId: person.userId }, select: { id: true } }))) {
    throw new ClinicAdminError("already_member");
  }
  let userId: string;
  try {
    // One transaction, so a new account never exists without its membership.
    userId = await unscopedDb.$transaction(async (tx) => {
      const id =
        person.kind === "existing"
          ? person.userId
          : (await tx.user.create({ data: { email: person.email, name: person.name, passwordHash: person.passwordHash, mustChangePassword: true } })).id;
      await tx.clinicMember.create({ data: { clinicId, userId: id, role } });
      return id;
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw new ClinicAdminError("already_member");
    throw error;
  }
  await audit({ actorId, clinicId, action: "staff.added", targetType: "User", targetId: userId, after: { role, email: person.email, newAccount: person.kind === "new" }, ip });
  return { userId, email: person.email, tempPassword: person.kind === "new" ? person.tempPassword : null };
}

export async function changeMemberRole(actorId: string, clinicId: string, member: Member, role: StaffRole, ip: string | null) {
  if (member.role === role) return;
  await scopedDb(clinicId).clinicMember.updateMany({ where: { id: member.id }, data: { role } });
  await audit({ actorId, clinicId, action: "staff.role_changed", targetType: "User", targetId: member.userId, before: { role: member.role }, after: { role }, ip });
}

export async function changeMemberActive(actorId: string, clinicId: string, member: Member, active: boolean, ip: string | null) {
  if (member.isActive === active) return;
  await scopedDb(clinicId).clinicMember.updateMany({ where: { id: member.id }, data: { isActive: active } });
  await audit({
    actorId,
    clinicId,
    action: active ? "staff.reactivated" : "staff.deactivated",
    targetType: "User",
    targetId: member.userId,
    before: { isActive: member.isActive },
    after: { isActive: active },
    ip,
  });
}

/**
 * Gives a clinic member a new temporary password (returned once, to pass on), forces a change at
 * the next sign-in and signs them out everywhere. Never an admin account, nor the actor's own: a
 * reset must never be a way to take an account over.
 */
export async function issueTempPassword(actorId: string, clinicId: string, member: Member, ip: string | null): Promise<string> {
  const user = await unscopedDb.user.findUnique({ where: { id: member.userId }, select: { id: true, platformRole: true } });
  if (!user) throw new ClinicAdminError("not_found");
  if (user.platformRole !== "none" || user.id === actorId) throw new ClinicAdminError("admin_account");
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  await unscopedDb.$transaction([
    unscopedDb.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: true } }),
    unscopedDb.session.deleteMany({ where: { userId: user.id } }),
  ]);
  await audit({ actorId, clinicId, action: "staff.password_reset", targetType: "User", targetId: user.id, ip });
  return tempPassword;
}
