import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { hashPassword } from "@/server/auth/password";
import { createSession } from "@/server/auth/session";
import { currentStep, otpauthUri, totpAt, verifyTotp } from "@/server/auth/totp";
import { needsTwoFactor, pendingTwoFactorSetup, TWO_FACTOR_MAX_FAILURES, twoFactorEnabled, verifyTwoFactor } from "@/server/auth/two-factor";
import { open, seal } from "@/server/lib/secret-box";
import { resetAdminTwoFactor } from "@/prisma/seed";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

const KEY = "test-secrets-key-0123456789-abcdefghij";

describe("TOTP (RFC 6238)", () => {
  // RFC 6238 appendix B, SHA-1, secret "12345678901234567890" (base32 below), last 6 digits.
  const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("matches the RFC test vectors", () => {
    expect(totpAt(RFC_SECRET, Math.floor(59 / 30))).toBe("287082");
    expect(totpAt(RFC_SECRET, Math.floor(1111111109 / 30))).toBe("081804");
    expect(totpAt(RFC_SECRET, Math.floor(1234567890 / 30))).toBe("005924");
    expect(totpAt(RFC_SECRET, Math.floor(2000000000 / 30))).toBe("279037");
  });

  it("accepts one step of drift either way, never an older or reused step, and ignores spaces", () => {
    const now = 1_800_000_000_000;
    const step = currentStep(now);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step), null, now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 1), null, now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 2), null, now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step), step, now)).toBeNull();
    const code = totpAt(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, null, now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, "abcdef", null, now)).toBeNull();
  });

  it("builds an authenticator link", () => {
    expect(otpauthUri("ABC", "a@b.test", "Medical Center Platform")).toBe(
      "otpauth://totp/Medical%20Center%20Platform%3Aa%40b.test?secret=ABC&issuer=Medical%20Center%20Platform&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("secret box", () => {
  it("round-trips, and refuses a changed value or another key", () => {
    const sealed = seal("SECRET", KEY);
    expect(sealed).not.toContain("SECRET");
    expect(open(sealed, KEY)).toBe("SECRET");
    expect(() => open(sealed, `${KEY}-other`)).toThrow();
    const [v, iv, ct, tag] = sealed.split(".");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 1;
    expect(() => open([v, iv, flipped.toString("base64"), tag].join("."), KEY)).toThrow();
    expect(() => seal("x", "too short")).toThrow();
  });
});

describe("when two-factor applies", () => {
  it("only in the console, only once SECRETS_KEY is set, and only until the session is verified", () => {
    expect(twoFactorEnabled(null)).toBe(false);
    expect(twoFactorEnabled(KEY)).toBe(true);
    expect(needsTwoFactor("admin", { mfaVerifiedAt: null }, KEY)).toBe(true);
    expect(needsTwoFactor("admin", { mfaVerifiedAt: null }, null)).toBe(false);
    expect(needsTwoFactor("admin", { mfaVerifiedAt: new Date() }, KEY)).toBe(false);
    expect(needsTwoFactor("staff", { mfaVerifiedAt: null }, KEY)).toBe(false);
  });
});

async function admin() {
  const user = await unscopedDb.user.create({
    data: { email: "admin@example.test", name: "A", passwordHash: await hashPassword("a long password"), platformRole: "admin", mustChangePassword: false },
  });
  const { sessionId } = await createSession(user.id, "admin");
  return { user, sessionId };
}

const sessionVerified = async (id: string) => (await unscopedDb.session.findUniqueOrThrow({ where: { id } })).mfaVerifiedAt !== null;

describe("set-up and sign-in", () => {
  it("keeps one pending secret until the first code, then turns it on and verifies the session", async () => {
    const { user, sessionId } = await admin();
    const setup = await pendingTwoFactorSetup(user);
    expect(setup).not.toBeNull();
    expect((await pendingTwoFactorSetup(user))?.secret).toBe(setup!.secret);
    const stored = await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.totpPendingSecret).not.toContain(setup!.secret);
    expect(stored.totpSecret).toBeNull();

    await verifyTwoFactor({ userId: user.id, sessionId, code: totpAt(setup!.secret, currentStep()), ip: null });
    const enabled = await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(enabled.totpSecret).toBe(stored.totpPendingSecret);
    expect(enabled.totpPendingSecret).toBeNull();
    expect(enabled.totpEnabledAt).not.toBeNull();
    expect(await sessionVerified(sessionId)).toBe(true);
    expect(await pendingTwoFactorSetup(user)).toBeNull();
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.two_factor_enabled", actorId: user.id } })).toBe(1);
  });

  it("refuses a wrong code and a reused code, and audits it", async () => {
    const { user, sessionId } = await admin();
    const setup = (await pendingTwoFactorSetup(user))!;
    const code = totpAt(setup.secret, currentStep());
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(verifyTwoFactor({ userId: user.id, sessionId, code: wrong, ip: null })).rejects.toMatchObject({ code: "invalid_code" });
    expect(await sessionVerified(sessionId)).toBe(false);
    await verifyTwoFactor({ userId: user.id, sessionId, code, ip: null });

    // A new sign-in cannot reuse the same code.
    const second = await createSession(user.id, "admin");
    await expect(verifyTwoFactor({ userId: user.id, sessionId: second.sessionId, code, ip: null })).rejects.toMatchObject({ code: "invalid_code" });
    expect(await sessionVerified(second.sessionId)).toBe(false);
    // The next code works.
    await verifyTwoFactor({ userId: user.id, sessionId: second.sessionId, code: totpAt(setup.secret, currentStep() + 1), ip: null });
    expect(await sessionVerified(second.sessionId)).toBe(true);
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.two_factor_failed" } })).toBe(2);
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.two_factor_verified" } })).toBe(1);
  });

  it("stops guessing after 5 wrong codes in 15 minutes, even with the right one", async () => {
    const { user, sessionId } = await admin();
    const setup = (await pendingTwoFactorSetup(user))!;
    const code = totpAt(setup.secret, currentStep());
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < TWO_FACTOR_MAX_FAILURES; i++) {
      await expect(verifyTwoFactor({ userId: user.id, sessionId, code: wrong, ip: null })).rejects.toMatchObject({ code: "invalid_code" });
    }
    await expect(verifyTwoFactor({ userId: user.id, sessionId, code, ip: null })).rejects.toMatchObject({ code: "rate_limited" });
    expect(await sessionVerified(sessionId)).toBe(false);
  });

  it("never verifies another user's session", async () => {
    const { user } = await admin();
    const other = await unscopedDb.user.create({ data: { email: "o@example.test", name: "O", passwordHash: "x", platformRole: "admin" } });
    const otherSession = await createSession(other.id, "admin");
    const setup = (await pendingTwoFactorSetup(user))!;
    await verifyTwoFactor({ userId: user.id, sessionId: otherSession.sessionId, code: totpAt(setup.secret, currentStep()), ip: null });
    expect(await sessionVerified(otherSession.sessionId)).toBe(false);
  });
});

describe("lost phone reset (SEED_ADMIN_RESET_2FA)", () => {
  it("removes the authenticator and signs the admin out of the console only", async () => {
    const { user, sessionId } = await admin();
    const setup = (await pendingTwoFactorSetup(user))!;
    await verifyTwoFactor({ userId: user.id, sessionId, code: totpAt(setup.secret, currentStep()), ip: null });
    const staff = await createSession(user.id, "staff");
    await resetAdminTwoFactor(unscopedDb as never, " ADMIN@example.test ");
    const reset = await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } });
    expect([reset.totpSecret, reset.totpPendingSecret, reset.totpEnabledAt, reset.totpLastStep]).toEqual([null, null, null, null]);
    expect((await unscopedDb.session.findMany({ select: { id: true } })).map((s) => s.id)).toEqual([staff.sessionId]);
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.two_factor_reset", targetId: user.id } })).toBe(1);
  });

  it("does nothing when unset and refuses an email that is not a platform admin", async () => {
    await resetAdminTwoFactor(unscopedDb as never, undefined);
    await unscopedDb.user.create({ data: { email: "staff@example.test", name: "S", passwordHash: "x" } });
    await expect(resetAdminTwoFactor(unscopedDb as never, "staff@example.test")).rejects.toThrow(/platform admin/);
  });
});
