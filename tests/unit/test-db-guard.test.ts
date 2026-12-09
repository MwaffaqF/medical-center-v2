import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "@/tests/setup/test-db-url";

describe("assertTestDatabaseUrl", () => {
  it("accepts only databases whose name ends in _test", () => {
    expect(assertTestDatabaseUrl("postgresql://u:p@h:5432/medical_center_test")).toContain("_test");
    expect(() => assertTestDatabaseUrl("postgresql://u:p@h:5432/medical_center")).toThrow();
    expect(() => assertTestDatabaseUrl(undefined)).toThrow();
  });
});
