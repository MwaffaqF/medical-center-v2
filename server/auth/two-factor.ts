import "server-only";
import type { Session, User } from "@/generated/prisma/client";
import { audit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { open, seal } from "@/server/lib/secret-box";
import { releaseRateLimit, takeRateLimit } from "@/server/lib/rate-limit";
import { AuthError } from "./errors";
import type { AuthSection } from "./session";
import { generateTotpSecret, otpauthUri, verifyTotp } from "./totp";

/** Wrong codes allowed per user in 15 minutes. */
export const TWO_FACTOR_MAX_FAILURES = 5;
const WINDOW_SEC = 15 * 60;
const ISSUER = "Medical Center Platform";

/** Console two-factor is on once SECRETS_KEY is set (design §6.2, Plan 7 Slice 1). */
export function twoFactorEnabled(secretsKey: string | null = env.SECRETS_KEY ?? null): boolean {
  return Boolean(secretsKey);
}

/** Whether this session still has to pass the code step before it can use its section. */
export function needsTwoFactor(section: AuthSection, session: Pick<Session, "mfaVerifiedAt">, secretsKey: string | null = env.SECRETS_KEY ?? null): boolean {
  return section === "admin" && twoFactorEnabled(secretsKey) && session.mfaVerifiedAt === null;
}

function requireKey(): string {
  if (!env.SECRETS_KEY) throw new AuthError("forbidden");
  return env.SECRETS_KEY;
}

/**
 * For a user without an authenticator yet: the secret to add to the app (kept sealed as pending
 * until its first code is confirmed). The same secret is returned until then, so reloading the page
 * never changes the QR code. Null once two-factor is set up.
 */
export async function pendingTwoFactorSetup(user: Pick<User, "id" | "email">): Promise<{ secret: string; uri: string } | null> {
  const key = requireKey();
  const row = await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpSecret: true, totpPendingSecret: true } });
  if (row.totpSecret) return null;
  let sealed = row.totpPendingSecret;
  if (!sealed) {
    // Only the first of two parallel renders stores its secret; both then read the stored one.
    await unscopedDb.user.updateMany({ where: { id: user.id, totpPendingSecret: null, totpSecret: null }, data: { totpPendingSecret: seal(generateTotpSecret(), key) } });
    sealed = (await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpPendingSecret: true } })).totpPendingSecret;
    if (!sealed) return null;
  }
  const secret = open(sealed, key);
  return { secret, uri: otpauthUri(secret, user.email, ISSUER) };
}

/**
 * Checks a code for the signed-in console session and marks the session verified. During set-up the
 * code is checked against the pending secret, which then becomes the user's secret.
 * Throws AuthError("invalid_code") for a wrong or reused code and AuthError("rate_limited") after
 * five wrong codes in 15 minutes. Every outcome is audited.
 */
export async function verifyTwoFactor(input: { userId: string; sessionId: string; code: string; ip: string | null; now?: number }): Promise<void> {
  const key = requireKey();
  const limitKey = `mfa:user:${input.userId}`;
  if (!(await takeRateLimit(limitKey, TWO_FACTOR_MAX_FAILURES, WINDOW_SEC))) {
    await audit({ actorId: input.userId, action: "auth.two_factor_limited", targetType: "User", targetId: input.userId, ip: input.ip });
    throw new AuthError("rate_limited");
  }
  const user = await unscopedDb.user.findUniqueOrThrow({ where: { id: input.userId } });
  const settingUp = !user.totpSecret;
  const sealed = user.totpSecret ?? user.totpPendingSecret;
  if (!sealed) throw new AuthError("invalid_code");
  const step = verifyTotp(open(sealed, key), input.code, user.totpLastStep, input.now);
  // The step is stored only if it is newer than the last one, so two requests with the same code
  // cannot both pass.
  const accepted =
    step !== null &&
    (
      await unscopedDb.user.updateMany({
        where: {
          id: user.id,
          OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
          ...(settingUp ? { totpSecret: null, totpPendingSecret: sealed } : { totpSecret: sealed }),
        },
        data: settingUp ? { totpLastStep: step, totpSecret: sealed, totpPendingSecret: null, totpEnabledAt: new Date() } : { totpLastStep: step },
      })
    ).count === 1;
  if (!accepted) {
    await audit({ actorId: user.id, action: "auth.two_factor_failed", targetType: "User", targetId: user.id, ip: input.ip });
    throw new AuthError("invalid_code");
  }
  await releaseRateLimit(limitKey);
  await unscopedDb.session.updateMany({ where: { id: input.sessionId, userId: user.id }, data: { mfaVerifiedAt: new Date() } });
  await audit({ actorId: user.id, action: settingUp ? "auth.two_factor_enabled" : "auth.two_factor_verified", targetType: "User", targetId: user.id, ip: input.ip });
}
