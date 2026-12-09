import { beforeEach, describe, expect, it } from "vitest";
import { truncateAll } from "@/tests/setup/db";
import { unscopedDb } from "@/server/db/client";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { DEMO_CLINIC, seed } from "@/prisma/seed";

beforeEach(truncateAll);

describe("findClinicBySlug", () => {
  it("finds a clinic by its address, case-insensitively, with public fields only", async () => {
    await unscopedDb.clinic.create({ data: { slug: "dentaline", nameAr: "دنتالاين", nameEn: "DentaLine", defaultLocale: "en" } });
    const clinic = await findClinicBySlug("DentaLine");
    expect(clinic).toMatchObject({ slug: "dentaline", status: "active", nameAr: "دنتالاين", nameEn: "DentaLine", defaultLocale: "en" });
    expect(Object.keys(clinic ?? {}).sort()).toEqual(["defaultLocale", "id", "nameAr", "nameEn", "slug", "status"]);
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
});
