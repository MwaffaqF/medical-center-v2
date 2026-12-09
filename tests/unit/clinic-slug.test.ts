import { describe, expect, it } from "vitest";
import { RESERVED_CLINIC_SLUGS, isValidClinicSlug } from "@/lib/clinic-slug";

describe("isValidClinicSlug", () => {
  it("accepts lowercase Latin letters, digits and single hyphens", () => {
    for (const slug of ["dentaline", "dr-ali", "clinic24", "ab"]) expect(isValidClinicSlug(slug)).toBe(true);
  });

  it("refuses capitals, Arabic, spaces, underscores, edge or double hyphens, and bad lengths", () => {
    for (const slug of ["DentaLine", "عيادة", "my clinic", "my_clinic", "-a", "a-", "a--b", "a", "x".repeat(41)]) {
      expect(isValidClinicSlug(slug)).toBe(false);
    }
  });

  it("refuses every reserved word", () => {
    for (const slug of RESERVED_CLINIC_SLUGS) expect(isValidClinicSlug(slug)).toBe(false);
  });
});
