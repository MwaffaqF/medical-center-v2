import { describe, expect, it } from "vitest";
import { buildEnv, vercelBuildSteps } from "@/scripts/vercel-build.mjs";

describe("vercelBuildSteps", () => {
  it("migrates and seeds only in production", () => {
    expect(vercelBuildSteps({ VERCEL_ENV: "production" })).toEqual([
      "prisma generate",
      "prisma migrate deploy",
      "prisma db seed",
      "next build",
    ]);
    for (const VERCEL_ENV of ["preview", "development", undefined]) {
      expect(vercelBuildSteps({ VERCEL_ENV })).toEqual(["prisma generate", "next build"]);
    }
  });
});

describe("buildEnv", () => {
  it("gives preview builds placeholders that can never reach a real database", () => {
    const env = buildEnv({ VERCEL_ENV: "preview", VERCEL_URL: "mc-git-x.vercel.app" });
    expect(env.DATABASE_URL).toContain(".invalid");
    expect(env.ROOT_DOMAIN).toBe("mc-git-x.vercel.app");
    expect(env.PREVIEW_PATH_ROUTING).toBe("true");
    expect(env.AUDIT_SALT?.length).toBeGreaterThanOrEqual(16);
    expect(env.TRUSTED_PROXY_HOPS).toBe("1");
  });

  it("leaves production settings untouched", () => {
    const input = { VERCEL_ENV: "production", DATABASE_URL: "postgresql://real" };
    expect(buildEnv(input)).toEqual(input);
  });
});
