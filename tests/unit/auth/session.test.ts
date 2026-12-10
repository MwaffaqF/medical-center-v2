import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { createSession, hashToken, invalidateSession, validateSessionToken } from "@/server/auth/session";
import { SESSION_TOKEN_PATTERN, SESSION_TTL_MS, sessionCookieName, sessionCookieRefresh, authSectionOf } from "@/server/auth/session-cookie-policy";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

async function makeUser(data: { isActive?: boolean } = {}) {
  return unscopedDb.user.create({ data: { email: `u${Math.random()}@example.test`, name: "U", passwordHash: "x", ...data } });
}

describe("sessions", () => {
  it("stores only the token's SHA-256 and validates the token in its own section", async () => {
    const user = await makeUser();
    const { token, sessionId } = await createSession(user.id, "staff", "test-agent");
    expect(token).toMatch(SESSION_TOKEN_PATTERN);
    expect(sessionId).toBe(hashToken(token));
    expect(await unscopedDb.session.findUnique({ where: { id: token } })).toBeNull();
    expect((await validateSessionToken(token, "staff"))?.user.id).toBe(user.id);
    // A dashboard session is not a console session.
    expect(await validateSessionToken(token, "admin")).toBeNull();
  });

  it("rejects malformed, unknown, expired and signed-out tokens, and deactivated users", async () => {
    const user = await makeUser();
    expect(await validateSessionToken("not-a-token", "staff")).toBeNull();
    expect(await validateSessionToken("a".repeat(52), "staff")).toBeNull();

    const expired = await createSession(user.id, "staff");
    await unscopedDb.session.update({ where: { id: expired.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await validateSessionToken(expired.token, "staff")).toBeNull();
    expect(await unscopedDb.session.count({ where: { id: expired.sessionId } })).toBe(0);

    const ended = await createSession(user.id, "staff");
    await invalidateSession(ended.sessionId);
    expect(await validateSessionToken(ended.token, "staff")).toBeNull();

    const live = await createSession(user.id, "staff");
    await unscopedDb.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect(await validateSessionToken(live.token, "staff")).toBeNull();
  });

  it("slides: a session used after an hour gets a fresh 12-hour expiry", async () => {
    const user = await makeUser();
    const { token, sessionId } = await createSession(user.id, "admin");
    const old = new Date(Date.now() + SESSION_TTL_MS - 2 * 60 * 60 * 1000);
    await unscopedDb.session.update({ where: { id: sessionId }, data: { expiresAt: old } });
    const result = await validateSessionToken(token, "admin");
    expect(result!.session.expiresAt.getTime()).toBeGreaterThan(old.getTime());
    const stored = await unscopedDb.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now() + SESSION_TTL_MS - 60_000);
  });
});

describe("session cookie policy", () => {
  it("uses one cookie per section", () => {
    expect(sessionCookieName("admin")).toBe("mc_session_admin");
    expect(sessionCookieName("staff")).toBe("mc_session_staff");
    expect(authSectionOf("admin")).toBe("admin");
    expect(authSectionOf("staff")).toBe("staff");
    expect(authSectionOf("clinic")).toBeNull();
    expect(authSectionOf("marketing")).toBeNull();
  });

  it("refreshes only well-formed cookies on GET, host-only and HTTP-only", () => {
    const token = "a".repeat(52);
    const now = 1_000_000;
    const refresh = sessionCookieRefresh({ method: "GET", section: "staff", token, now, secure: true });
    expect(refresh).toEqual({
      name: "mc_session_staff",
      value: token,
      options: { httpOnly: true, sameSite: "lax", secure: true, path: "/", expires: new Date(now + SESSION_TTL_MS) },
    });
    expect(refresh?.options).not.toHaveProperty("domain");
    expect(sessionCookieRefresh({ method: "POST", section: "staff", token, now, secure: true })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", section: "staff", token: "bad", now, secure: true })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", section: "staff", token: undefined, now, secure: true })).toBeNull();
  });
});
