import "server-only";
import { z } from "zod";
import type { User } from "@/generated/prisma/client";
import { audit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { hashClientIp } from "@/server/lib/client-ip";
import { releaseRateLimit, takeRateLimit } from "@/server/lib/rate-limit";
import { AuthError } from "./errors";
import { hashPassword, verifyPassword } from "./password";
import { createSession, type AuthSection } from "./session";

const WINDOW_SEC = 15 * 60;
/** Failed sign-ins allowed per 15 minutes. */
export const SIGN_IN_LIMITS = {
  perEmail: 5,
  perIp: 20,
  /**
   * Requests whose client IP cannot be determined share one bucket, much larger than the per-IP
   * limit so that a misconfigured proxy cannot lock everyone out, while still capping abuse.
   */
  unknownIp: 100,
} as const;

const emailSchema = z.email();

/** Lowercased, trimmed email, or null when it is not an email address. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return email.length <= 254 && emailSchema.safeParse(email).success ? email : null;
}

// Checked when no user matches, so unknown emails cost the same Argon2 time as real ones.
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("mc-timing-dummy-password");
  return dummyHash;
}

/** Whether the user may sign in to this section: the console needs the platform admin role, the dashboard an active clinic membership. */
async function mayUseSection(user: User, section: AuthSection): Promise<boolean> {
  if (section === "admin") return user.platformRole === "admin";
  return (await unscopedDb.clinicMember.count({ where: { userId: user.id, isActive: true } })) > 0;
}

/**
 * Signs a user in to one section and creates a session.
 * Every failure (unknown email, wrong password, deactivated, not allowed in this section) throws the
 * same AuthError("invalid_credentials"). Throws AuthError("rate_limited") after 5 failures per email
 * or 20 per IP address in 15 minutes. Sign-ins, failures and refusals are audited.
 */
export async function signIn(input: {
  email: string;
  password: string;
  section: AuthSection;
  ip: string | null;
  userAgent?: string | null;
}): Promise<{ user: User; token: string; expiresAt: Date }> {
  const email = normalizeEmail(input.email);
  // Unparseable input is keyed by its (bounded) raw text so it is limited too.
  const emailKey = `signin:email:${email ?? input.email.trim().toLowerCase().slice(0, 256)}`;
  const ipKey = input.ip ? `signin:ip:${hashClientIp(input.ip, env.AUDIT_SALT)}` : "signin:ip:unknown";
  const ipLimit = input.ip ? SIGN_IN_LIMITS.perIp : SIGN_IN_LIMITS.unknownIp;

  const emailOk = await takeRateLimit(emailKey, SIGN_IN_LIMITS.perEmail, WINDOW_SEC);
  const ipOk = await takeRateLimit(ipKey, ipLimit, WINDOW_SEC);
  const user = email ? await unscopedDb.user.findUnique({ where: { email } }) : null;
  if (!emailOk || !ipOk) {
    await audit({ actorId: user?.id ?? null, action: "auth.sign_in_limited", targetType: "User", targetId: user?.id, after: { section: input.section }, ip: input.ip });
    throw new AuthError("rate_limited");
  }

  const passwordOk = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);
  if (!user || !passwordOk || !user.isActive || !(await mayUseSection(user, input.section))) {
    await audit({ actorId: user?.id ?? null, action: "auth.sign_in_failed", targetType: "User", targetId: user?.id, after: { section: input.section }, ip: input.ip });
    throw new AuthError("invalid_credentials");
  }

  // Only failures count against the limits.
  await releaseRateLimit(emailKey);
  await releaseRateLimit(ipKey);
  const { token, expiresAt } = await createSession(user.id, input.section, input.userAgent);
  await unscopedDb.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ actorId: user.id, action: "auth.sign_in", targetType: "User", targetId: user.id, after: { section: input.section }, ip: input.ip });
  return { user, token, expiresAt };
}
