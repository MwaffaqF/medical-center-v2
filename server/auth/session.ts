import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Session, User } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { SESSION_TOKEN_PATTERN, SESSION_TTL_MS, buildSessionCookieOptions, type AuthSection } from "./session-cookie-policy";

export { sessionCookieName, type AuthSection } from "./session-cookie-policy";

/** Extend the stored expiry at most once an hour, not on every request. */
const RENEW_BELOW_MS = SESSION_TTL_MS - 60 * 60 * 1000;

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** RFC 4648 base32, lowercase, no padding. */
function encodeBase32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(buffer << (5 - bits)) & 31];
  return out;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a session for one section. Only the token's SHA-256 is stored; the token goes in the cookie. */
export async function createSession(
  userId: string,
  section: AuthSection,
  userAgent?: string | null,
): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const token = encodeBase32(randomBytes(32));
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const sessionId = hashToken(token);
  await unscopedDb.session.create({
    data: { id: sessionId, userId, section, expiresAt, userAgent: userAgent?.slice(0, 300) ?? null },
  });
  // Now and then, drop sessions that expired without a sign-out.
  if (Math.random() < 0.05) await unscopedDb.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return { token, expiresAt, sessionId };
}

/**
 * The session and user for a token in `section`, or null if the token is malformed, unknown,
 * expired, belongs to the other section, or its user is deactivated. Sliding expiry: the stored
 * expiry is pushed back (at most hourly). updateMany, so a session deleted concurrently (sign-out)
 * yields null instead of an error. The lookup is by the token's hash, so no secret is compared in
 * user-controlled time.
 */
export async function validateSessionToken(
  token: string,
  section: AuthSection,
): Promise<{ session: Session; user: User } | null> {
  if (typeof token !== "string" || !SESSION_TOKEN_PATTERN.test(token)) return null;
  const found = await unscopedDb.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
  if (!found) return null;
  const { user, ...session } = found;
  if (session.section !== section) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await unscopedDb.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  if (!user.isActive) return null;
  if (session.expiresAt.getTime() - now < RENEW_BELOW_MS) {
    const expiresAt = new Date(now + SESSION_TTL_MS);
    const { count } = await unscopedDb.session.updateMany({ where: { id: session.id }, data: { expiresAt } });
    if (count === 0) return null;
    return { session: { ...session, expiresAt }, user };
  }
  return { session, user };
}

export async function invalidateSession(sessionId: string): Promise<void> {
  await unscopedDb.session.deleteMany({ where: { id: sessionId } });
}

/** Host-only cookie options (no `domain`), so a session never reaches another section's host. */
export function sessionCookieOptions(expiresAt: Date) {
  return buildSessionCookieOptions(expiresAt, env.NODE_ENV === "production");
}
