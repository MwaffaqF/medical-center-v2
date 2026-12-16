import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { signIn, SIGN_IN_LIMITS, normalizeEmail } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { validateSessionToken } from "@/server/auth/session";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

const PASSWORD = "correct horse battery";

async function makeUser(opts: { platformRole?: "admin" | "none"; clinicId?: string; isActive?: boolean; memberActive?: boolean } = {}) {
  const email = `user-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const user = await unscopedDb.user.create({
    data: { email, name: "User", passwordHash: await hashPassword(PASSWORD), platformRole: opts.platformRole ?? "none", isActive: opts.isActive ?? true },
  });
  if (opts.clinicId) {
    await unscopedDb.clinicMember.create({ data: { userId: user.id, clinicId: opts.clinicId, role: "receptionist", isActive: opts.memberActive ?? true } });
  }
  return user;
}

const attempt = (email: string, password: string, section: "admin" | "staff" = "staff", ip: string | null = "203.0.113.7") =>
  signIn({ email, password, section, ip });

describe("signIn", () => {
  it("signs a clinic member in to the dashboard, case-insensitively, and audits it", async () => {
    const [clinic] = await makeClinics(1);
    const user = await makeUser({ clinicId: clinic.id });
    const { token } = await attempt(`  ${user.email.toUpperCase()} `, PASSWORD);
    expect((await validateSessionToken(token, "staff"))?.user.id).toBe(user.id);
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } })).lastLoginAt).not.toBeNull();
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "auth.sign_in" } });
    expect(log).toMatchObject({ actorId: user.id, targetId: user.id, after: { section: "staff" } });
    expect(log.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(log.ipHash).not.toContain("203.0.113.7");
  });

  it("gives the same answer for every kind of failure, and audits it", async () => {
    const [clinic] = await makeClinics(1);
    const member = await makeUser({ clinicId: clinic.id });
    const inactive = await makeUser({ clinicId: clinic.id, isActive: false });
    const formerMember = await makeUser({ clinicId: clinic.id, memberActive: false });
    const admin = await makeUser({ platformRole: "admin" });
    const failures = [
      () => attempt(member.email, "wrong password!"),
      () => attempt("nobody@example.test", PASSWORD),
      () => attempt("not an email", PASSWORD),
      () => attempt(inactive.email, PASSWORD),
      () => attempt(formerMember.email, PASSWORD),
      () => attempt(member.email, PASSWORD, "admin"), // a clinic member is not a platform admin
      () => attempt(admin.email, PASSWORD, "staff"), // an admin without a clinic has no dashboard
    ];
    // Each attempt starts only when it is checked, so no rejection is left unhandled meanwhile.
    for (const failure of failures) await expect(failure()).rejects.toMatchObject({ code: "invalid_credentials" });
    expect(await unscopedDb.session.count()).toBe(0);
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.sign_in_failed" } })).toBe(failures.length);
  });

  it("signs the platform admin in to the console", async () => {
    const admin = await makeUser({ platformRole: "admin" });
    const { token } = await attempt(admin.email, PASSWORD, "admin");
    expect(await validateSessionToken(token, "admin")).not.toBeNull();
    expect(await validateSessionToken(token, "staff")).toBeNull();
  });

  it(`locks an email after ${SIGN_IN_LIMITS.perEmail} failures in 15 minutes, even with the right password`, async () => {
    const [clinic] = await makeClinics(1);
    const user = await makeUser({ clinicId: clinic.id });
    for (let i = 0; i < SIGN_IN_LIMITS.perEmail; i++) {
      await expect(attempt(user.email, "wrong password!", "staff", `198.51.100.${i}`)).rejects.toMatchObject({ code: "invalid_credentials" });
    }
    await expect(attempt(user.email, PASSWORD, "staff", "198.51.100.200")).rejects.toMatchObject({ code: "rate_limited" });
    expect(await unscopedDb.auditLog.count({ where: { action: "auth.sign_in_limited" } })).toBe(1);
    // The window has passed: the right password works again.
    await unscopedDb.rateLimit.updateMany({ data: { windowStart: new Date(Date.now() - 16 * 60 * 1000) } });
    await expect(attempt(user.email, PASSWORD, "staff", "198.51.100.200")).resolves.toBeTruthy();
  });

  it("does not count successful sign-ins", async () => {
    const [clinic] = await makeClinics(1);
    const user = await makeUser({ clinicId: clinic.id });
    for (let i = 0; i < SIGN_IN_LIMITS.perEmail + 2; i++) await attempt(user.email, PASSWORD);
    await expect(attempt(user.email, PASSWORD)).resolves.toBeTruthy();
  });

  it(`locks an IP address after ${SIGN_IN_LIMITS.perIp} failures across emails`, async () => {
    const [clinic] = await makeClinics(1);
    const user = await makeUser({ clinicId: clinic.id });
    for (let i = 0; i < SIGN_IN_LIMITS.perIp; i++) {
      await expect(attempt(`guess${i}@example.test`, "x", "staff", "192.0.2.1")).rejects.toMatchObject({ code: "invalid_credentials" });
    }
    await expect(attempt(user.email, PASSWORD, "staff", "192.0.2.1")).rejects.toMatchObject({ code: "rate_limited" });
    await expect(attempt(user.email, PASSWORD, "staff", "192.0.2.2")).resolves.toBeTruthy();
  });

  it("counts parallel attempts before checking passwords", async () => {
    const [clinic] = await makeClinics(1);
    const user = await makeUser({ clinicId: clinic.id });
    const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => attempt(user.email, `wrong ${i}`, "staff", `10.0.0.${i}`)));
    const codes = results.map((r) => (r.status === "rejected" ? (r.reason as { code: string }).code : "ok"));
    expect(codes.filter((c) => c === "invalid_credentials")).toHaveLength(SIGN_IN_LIMITS.perEmail);
    expect(codes.filter((c) => c === "rate_limited")).toHaveLength(12 - SIGN_IN_LIMITS.perEmail);
  });
});

describe("normalizeEmail", () => {
  it("trims, lowercases and checks the shape", () => {
    expect(normalizeEmail(" A@B.Example ")).toBe("a@b.example");
    expect(normalizeEmail("nope")).toBeNull();
    expect(normalizeEmail(`${"a".repeat(250)}@b.example`)).toBeNull();
  });
});
