import { beforeEach, describe, expect, it } from "vitest";
import { truncateAll } from "@/tests/setup/db";
import { unscopedDb } from "@/server/db/client";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { DEMO_CLINIC, DEMO_STAFF, seed } from "@/prisma/seed";
import { verifyPassword } from "@/server/auth/password";

beforeEach(truncateAll);

describe("findClinicBySlug", () => {
  it("finds a clinic by its address, case-insensitively, with public fields only", async () => {
    await unscopedDb.clinic.create({ data: { slug: "dentaline", nameAr: "دنتالاين", nameEn: "DentaLine", defaultLocale: "en" } });
    const clinic = await findClinicBySlug("DentaLine");
    expect(clinic).toMatchObject({ slug: "dentaline", status: "active", nameAr: "دنتالاين", nameEn: "DentaLine", defaultLocale: "en" });
    // Never staff, booking rules or the suspension reason.
    expect(Object.keys(clinic ?? {}).sort()).toEqual([
      "aboutAr",
      "aboutEn",
      "addressAr",
      "addressEn",
      "brandPrimary",
      "brandSecondary",
      "coverUrl",
      "currency",
      "defaultLocale",
      "id",
      "logoDarkUrl",
      "logoUrl",
      "mapUrl",
      "nameAr",
      "nameEn",
      "openingHoursAr",
      "openingHoursEn",
      "phone",
      "showNameWithLogo",
      "slug",
      "statsPatients",
      "statsYears",
      "status",
      "taglineAr",
      "taglineEn",
      "timeZone",
      "whatsappPhone",
    ]);
  });

  it("returns null for unknown, invalid and reserved addresses", async () => {
    expect(await findClinicBySlug("nobody")).toBeNull();
    expect(await findClinicBySlug("bad_slug")).toBeNull();
    expect(await findClinicBySlug("admin")).toBeNull();
  });

  it("falls back to Arabic for an unexpected default language", async () => {
    await unscopedDb.clinic.create({ data: { slug: "odd", nameAr: "عيادة", defaultLocale: "fr" } });
    expect((await findClinicBySlug("odd"))?.defaultLocale).toBe("ar");
  });
});

describe("localized", () => {
  it("uses English when present, otherwise Arabic", () => {
    expect(localized("en", "عربي", "English")).toBe("English");
    expect(localized("en", "عربي", "  ")).toBe("عربي");
    expect(localized("en", "عربي", null)).toBe("عربي");
    expect(localized("ar", "عربي", "English")).toBe("عربي");
  });
});

describe("seed", () => {
  it("creates nothing without SEED_DEMO", async () => {
    await seed(unscopedDb, {});
    expect(await unscopedDb.clinic.count()).toBe(0);
  });

  it("creates the demo clinic once with SEED_DEMO=true, and is safe to run again", async () => {
    await seed(unscopedDb, { SEED_DEMO: "true" });
    await seed(unscopedDb, { SEED_DEMO: "true" });
    const clinics = await unscopedDb.clinic.findMany();
    expect(clinics).toHaveLength(1);
    expect(clinics[0]).toMatchObject({ slug: DEMO_CLINIC.slug, nameEn: DEMO_CLINIC.nameEn });
  });

  it("creates the super admin once, with a temporary password, and never overwrites it", async () => {
    await seed(unscopedDb, { SEED_ADMIN_EMAIL: " Owner@Example.test ", SEED_ADMIN_PASSWORD: "first-temporary-pass" });
    const admin = await unscopedDb.user.findUniqueOrThrow({ where: { email: "owner@example.test" } });
    expect(admin).toMatchObject({ platformRole: "admin", mustChangePassword: true });
    expect(await verifyPassword(admin.passwordHash, "first-temporary-pass")).toBe(true);
    await seed(unscopedDb, { SEED_ADMIN_EMAIL: "owner@example.test", SEED_ADMIN_PASSWORD: "another-password-1" });
    const again = await unscopedDb.user.findUniqueOrThrow({ where: { email: "owner@example.test" } });
    expect(again.passwordHash).toBe(admin.passwordHash);
    expect(await unscopedDb.user.count()).toBe(1);
  });

  it("refuses half-set or short admin settings", async () => {
    await expect(seed(unscopedDb, { SEED_ADMIN_EMAIL: "a@example.test" })).rejects.toThrow(/both/);
    await expect(seed(unscopedDb, { SEED_ADMIN_PASSWORD: "long-enough-pass" })).rejects.toThrow(/both/);
    await expect(seed(unscopedDb, { SEED_ADMIN_EMAIL: "a@example.test", SEED_ADMIN_PASSWORD: "short" })).rejects.toThrow(/at least/);
    expect(await unscopedDb.user.count()).toBe(0);
  });

  it("adds the demo manager and receptionist only with SEED_DEMO_PASSWORD", async () => {
    await seed(unscopedDb, { SEED_DEMO: "true" });
    expect(await unscopedDb.user.count()).toBe(0);
    await seed(unscopedDb, { SEED_DEMO: "true", SEED_DEMO_PASSWORD: "demo-password-123" });
    await seed(unscopedDb, { SEED_DEMO: "true", SEED_DEMO_PASSWORD: "demo-password-123" });
    const members = await unscopedDb.clinicMember.findMany({ include: { user: true }, orderBy: { role: "asc" } });
    expect(members.map((m) => [m.user.email, m.role])).toEqual(DEMO_STAFF.map((s) => [s.email, s.role]));
    expect(members.every((m) => m.user.platformRole === "none")).toBe(true);
  });
});

