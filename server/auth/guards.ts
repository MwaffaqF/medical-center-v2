import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Clinic, ClinicMember, MemberRole, Session, User } from "@/generated/prisma/client";
import { scopedDb, unscopedDb, type ScopedDb } from "@/server/db/client";
import { sectionPath } from "@/server/routing/urls";
import { getCookieSession } from "./session-cookie";
import type { AuthSection } from "./session";
import { needsTwoFactor } from "./two-factor";

/** Remembers which clinic a member of several clinics is working in. Honoured only for real memberships. */
export const CURRENT_CLINIC_COOKIE = "mc_clinic";

export type MembershipWithClinic = ClinicMember & { clinic: Clinic };

/** The user's active memberships, oldest first. */
export async function activeMemberships(userId: string): Promise<MembershipWithClinic[]> {
  return unscopedDb.clinicMember.findMany({
    where: { userId, isActive: true },
    include: { clinic: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export type ClinicAccess =
  | { kind: "ok"; clinic: Clinic; member: ClinicMember; memberships: MembershipWithClinic[] }
  | { kind: "no_clinic" }
  | { kind: "suspended"; clinic: Clinic; memberships: MembershipWithClinic[] }
  | { kind: "forbidden_role"; clinic: Clinic; member: ClinicMember };

/**
 * Picks the user's current clinic: the preferred one if they are an active member of it, otherwise
 * their first membership. Pure decision logic; the guards turn the result into redirects.
 */
export async function resolveClinicAccess(userId: string, preferredClinicId?: string, roles?: MemberRole[]): Promise<ClinicAccess> {
  const memberships = await activeMemberships(userId);
  if (memberships.length === 0) return { kind: "no_clinic" };
  const chosen = memberships.find((m) => m.clinicId === preferredClinicId) ?? memberships[0];
  const { clinic, ...member } = chosen;
  if (clinic.status !== "active") return { kind: "suspended", clinic, memberships };
  if (roles && !roles.includes(member.role)) return { kind: "forbidden_role", clinic, member };
  return { kind: "ok", clinic, member, memberships };
}

/** The session and user signed in to `section` (each section has its own cookie), or null. */
export async function getCurrentSession(section: AuthSection): Promise<{ session: Session; user: User } | null> {
  return getCookieSession(section);
}

/**
 * The signed-in user, or a redirect to the section's sign-in, to the forced password change, or (in
 * the console, once two-factor is on) to the code step. A forced password change comes first.
 * `allowMustChange` lets a user with a temporary password through (the change-password page);
 * `allowPendingTwoFactor` lets an unverified console session through (the code page).
 */
export async function requireUser(section: AuthSection, opts: { allowMustChange?: boolean; allowPendingTwoFactor?: boolean } = {}): Promise<User> {
  const current = await getCurrentSession(section);
  if (!current) redirect(sectionPath(section, "/login"));
  const { user, session } = current;
  if (user.mustChangePassword && !opts.allowMustChange) redirect(sectionPath(section, "/change-password"));
  const changingForcedPassword = user.mustChangePassword && opts.allowMustChange;
  if (needsTwoFactor(section, session) && !opts.allowPendingTwoFactor && !changingForcedPassword) redirect(sectionPath(section, "/two-factor"));
  return user;
}

/** Console pages: the platform admin only. Anyone else signed in gets a 404, so nothing is revealed. */
export async function requirePlatformRole(role: "admin"): Promise<User> {
  const user = await requireUser("admin");
  if (user.platformRole !== role) notFound();
  return user;
}

/**
 * Dashboard pages and actions: a signed-in member of an active clinic, optionally with one of
 * `roles`. Returns the clinic, the membership and `scopedDb(clinicId)`. The clinic always comes from
 * the session and the user's memberships, never from input.
 */
export async function requireClinicAccess(opts: { roles?: MemberRole[] } = {}): Promise<{
  user: User;
  clinic: Clinic;
  member: ClinicMember;
  memberships: MembershipWithClinic[];
  db: ScopedDb;
}> {
  const user = await requireUser("staff");
  const preferred = (await cookies()).get(CURRENT_CLINIC_COOKIE)?.value;
  const access = await resolveClinicAccess(user.id, preferred, opts.roles);
  if (access.kind === "no_clinic" || access.kind === "suspended") redirect(sectionPath("staff", "/unavailable"));
  if (access.kind === "forbidden_role") notFound();
  return { user, clinic: access.clinic, member: access.member, memberships: access.memberships, db: scopedDb(access.clinic.id) };
}
