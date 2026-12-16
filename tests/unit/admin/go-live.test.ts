import { beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn } from "@/lib/time";
import { AVAILABILITY_DAYS, clinicReadiness, platformChecks } from "@/server/admin/go-live";
import { unscopedDb } from "@/server/db/client";
import { makeClinics, makeDoctor, makeSpecialty } from "@/tests/setup/factories";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

const READY_ENV = {
  SECRETS_KEY: "k".repeat(32),
  TURNSTILE_SITE_KEY: "site",
  TURNSTILE_SECRET_KEY: "secret",
  STORAGE_DRIVER: "vercel-blob" as const,
  BLOB_STORE_ID: "store",
  BLOB_READ_WRITE_TOKEN: undefined,
  PREVIEW_PATH_ROUTING: false,
};
const EMPTY_ENV = { ...READY_ENV, SECRETS_KEY: undefined, TURNSTILE_SITE_KEY: undefined, TURNSTILE_SECRET_KEY: "secret", BLOB_STORE_ID: undefined, PREVIEW_PATH_ROUTING: true };

const byKey = (checks: { key: string; ok: boolean }[]) => Object.fromEntries(checks.map((c) => [c.key, c.ok]));

async function admin(totp = false) {
  return unscopedDb.user.create({
    data: { email: `admin-${Math.random()}@example.test`, name: "A", passwordHash: "x", platformRole: "admin", totpEnabledAt: totp ? new Date() : null },
  });
}

describe("platform checks", () => {
  it("are all done on a ready platform", async () => {
    const a = await admin(true);
    expect(Object.values(byKey(await platformChecks(a.id, READY_ENV))).every(Boolean)).toBe(true);
  });

  it("flag missing settings, an admin without an app, and the demo clinic with its demo accounts", async () => {
    const a = await admin(false);
    const demo = await unscopedDb.clinic.create({ data: { slug: "dentaline", nameAr: "دنتالاين" } });
    const demoManager = await unscopedDb.user.create({ data: { email: "manager@dentaline.example", name: "M", passwordHash: "x" } });
    await unscopedDb.clinicMember.create({ data: { clinicId: demo.id, userId: demoManager.id, role: "manager" } });
    expect(byKey(await platformChecks(a.id, EMPTY_ENV))).toEqual({
      twoFactorOn: false,
      twoFactorSetUp: false,
      turnstile: false,
      storage: false,
      demoClinic: false,
      demoAccounts: false,
      domain: false,
    });
    // The admin's app only counts while two-factor is on.
    await unscopedDb.user.update({ where: { id: a.id }, data: { totpEnabledAt: new Date() } });
    expect(byKey(await platformChecks(a.id, EMPTY_ENV)).twoFactorSetUp).toBe(false);
    // Suspending the demo clinic clears both demo lines.
    await unscopedDb.clinic.update({ where: { id: demo.id }, data: { status: "suspended" } });
    const after = byKey(await platformChecks(a.id, EMPTY_ENV));
    expect([after.demoClinic, after.demoAccounts]).toEqual([true, true]);
  });

  it("accept the older Blob token and local storage outside production", async () => {
    const a = await admin(true);
    expect(byKey(await platformChecks(a.id, { ...READY_ENV, BLOB_STORE_ID: undefined, BLOB_READ_WRITE_TOKEN: "t" })).storage).toBe(true);
    expect(byKey(await platformChecks(a.id, { ...READY_ENV, BLOB_STORE_ID: undefined, STORAGE_DRIVER: "local" })).storage).toBe(true);
  });
});

describe("clinic readiness", () => {
  it("lists active real clinics only, and checks each one", async () => {
    const [clinic, suspended] = await makeClinics(2);
    await unscopedDb.clinic.update({ where: { id: suspended.id }, data: { status: "suspended" } });
    await unscopedDb.clinic.create({ data: { slug: "dentaline", nameAr: "دنتالاين" } });

    const [fresh] = await clinicReadiness();
    expect(fresh.id).toBe(clinic.id);
    // makeClinics adds a manager, but no receptionist yet.
    expect(byKey(fresh.checks)).toEqual({ contact: false, branding: false, specialties: false, doctors: false, availability: false, staff: false, privacy: false });

    await unscopedDb.clinic.update({
      where: { id: clinic.id },
      data: { phone: "+963944123456", whatsappPhone: "+963944123456", addressAr: "دمشق", logoUrl: "https://x/logo.webp", brandPrimary: "#336699", privacyAr: "نص الخصوصية" },
    });
    await makeSpecialty(clinic.id);
    const doctor = await makeDoctor(clinic.id);
    const unpriced = await makeDoctor(clinic.id);
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: doctor.id, bookingType: "visit", durationMinutes: 20, price: 300 } });
    await unscopedDb.doctorService.create({ data: { clinicId: clinic.id, doctorId: unpriced.id, bookingType: "visit", durationMinutes: 20 } });
    const today = todayIn(clinic.timeZone);
    // A period too far ahead does not count.
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: addDays(today, AVAILABILITY_DAYS + 1), startMinutes: 600, endMinutes: 900 } });
    const receptionist = await unscopedDb.user.create({ data: { email: "r@example.test", name: "R", passwordHash: "x" } });
    await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: receptionist.id, role: "receptionist" } });

    let checks = byKey((await clinicReadiness())[0].checks);
    expect(checks).toMatchObject({ contact: true, branding: true, specialties: true, staff: true, privacy: true, doctors: false, availability: false });

    // Every active doctor needs a visit price; an inactive doctor does not count.
    await unscopedDb.doctor.update({ where: { id: unpriced.id }, data: { isActive: false } });
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: addDays(today, 2), startMinutes: 600, endMinutes: 900 } });
    checks = byKey((await clinicReadiness())[0].checks);
    expect(Object.values(checks).every(Boolean)).toBe(true);
  });

  it("does not count a deactivated receptionist or a closed working period", async () => {
    const [clinic] = await makeClinics(1);
    const doctor = await makeDoctor(clinic.id);
    await unscopedDb.availabilitySession.create({ data: { clinicId: clinic.id, doctorId: doctor.id, date: addDays(todayIn(clinic.timeZone), 1), startMinutes: 600, endMinutes: 900, status: "closed" } });
    const receptionist = await unscopedDb.user.create({ data: { email: "r@example.test", name: "R", passwordHash: "x", isActive: false } });
    await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: receptionist.id, role: "receptionist" } });
    const checks = byKey((await clinicReadiness())[0].checks);
    expect([checks.staff, checks.availability]).toEqual([false, false]);
  });
});
