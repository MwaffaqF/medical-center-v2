import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { changePassword } from "@/server/auth/change-password";
import { hashPassword, isStrongEnough, MIN_PASSWORD_LENGTH, verifyPassword } from "@/server/auth/password";
import { createSession } from "@/server/auth/session";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

const TEMP = "temporary-password";

async function setup() {
  const user = await unscopedDb.user.create({
    data: { email: "staff@example.test", name: "S", passwordHash: await hashPassword(TEMP), mustChangePassword: true },
  });
  const current = await createSession(user.id, "staff");
  const other = await createSession(user.id, "admin");
  return { user, current, other };
}

describe("changePassword", () => {
  it("sets the new password, clears the forced change, signs out other sessions and audits", async () => {
    const { user, current, other } = await setup();
    await changePassword({ userId: user.id, current: TEMP, next: "a brand new password", currentSessionId: current.sessionId, ip: null });
    const updated = await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.mustChangePassword).toBe(false);
    expect(await verifyPassword(updated.passwordHash, "a brand new password")).toBe(true);
    expect(await unscopedDb.session.findMany({ select: { id: true } })).toEqual([{ id: current.sessionId }]);
    expect(other.sessionId).not.toBe(current.sessionId);
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.password_changed", actorId: user.id } })).toBe(1);
  });

  it("refuses a wrong current password, a short password and the same password", async () => {
    const { user, current } = await setup();
    const change = (cur: string, next: string) =>
      changePassword({ userId: user.id, current: cur, next, currentSessionId: current.sessionId, ip: null });
    await expect(change("wrong", "a brand new password")).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(change(TEMP, "short")).rejects.toMatchObject({ code: "weak_password" });
    await expect(change(TEMP, TEMP)).rejects.toMatchObject({ code: "same_password" });
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } })).mustChangePassword).toBe(true);
    expect(await unscopedDb.session.count()).toBe(2);
  });
});

describe("changePassword limits", () => {
  it("stops guessing the current password after 5 wrong tries in 15 minutes", async () => {
    const { user, current } = await setup();
    const change = (cur: string) =>
      changePassword({ userId: user.id, current: cur, next: "a brand new password", currentSessionId: current.sessionId, ip: null });
    for (let i = 0; i < 5; i++) await expect(change(`wrong ${i}`)).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(change(TEMP)).rejects.toMatchObject({ code: "rate_limited" });
  });
});

describe("password rules", () => {
  it(`needs at least ${MIN_PASSWORD_LENGTH} characters`, () => {
    expect(isStrongEnough("x".repeat(MIN_PASSWORD_LENGTH - 1))).toBe(false);
    expect(isStrongEnough("x".repeat(MIN_PASSWORD_LENGTH))).toBe(true);
    expect(isStrongEnough("x".repeat(257))).toBe(false);
  });

  it("stores Argon2id hashes and never the password", async () => {
    const hashed = await hashPassword("some password here");
    expect(hashed.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hashed, "some password here")).toBe(true);
    expect(await verifyPassword(hashed, "other")).toBe(false);
    expect(await verifyPassword("not a hash", "x")).toBe(false);
  });
});
