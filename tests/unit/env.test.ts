import { describe, expect, it } from "vitest";
import { parseEnv } from "@/server/env";

const base = { DATABASE_URL: "postgresql://x", ROOT_DOMAIN: "mc.test", AUDIT_SALT: "0123456789abcdef" };

describe("parseEnv", () => {
  it("accepts the minimum and applies defaults", () => {
    const env = parseEnv({ ...base, NODE_ENV: "development" });
    expect(env.PREVIEW_PATH_ROUTING).toBe(false);
    expect(env.TRUSTED_PROXY_HOPS).toBe(0);
  });

  it("reads PREVIEW_PATH_ROUTING and TRUSTED_PROXY_HOPS", () => {
    const env = parseEnv({ ...base, PREVIEW_PATH_ROUTING: "true", TRUSTED_PROXY_HOPS: "1" });
    expect(env.PREVIEW_PATH_ROUTING).toBe(true);
    expect(env.TRUSTED_PROXY_HOPS).toBe(1);
  });

  it("SECRETS_KEY (console two-factor) is optional, but at least 32 characters when set", () => {
    expect(parseEnv({ ...base, SECRETS_KEY: "" }).SECRETS_KEY).toBeUndefined();
    expect(parseEnv({ ...base, SECRETS_KEY: "a".repeat(32) }).SECRETS_KEY).toBe("a".repeat(32));
    expect(() => parseEnv({ ...base, SECRETS_KEY: "too short" })).toThrow(/SECRETS_KEY/);
  });

  it("refuses missing or short required values with a clear message", () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...base, AUDIT_SALT: "short" })).toThrow(/AUDIT_SALT/);
    expect(() => parseEnv({ ...base, PREVIEW_PATH_ROUTING: "yes" })).toThrow(/PREVIEW_PATH_ROUTING/);
  });

  it("requires TRUSTED_PROXY_HOPS in production", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production" })).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1" }).TRUSTED_PROXY_HOPS).toBe(1);
  });
});

describe("STORAGE_DRIVER", () => {
  it("defaults by environment", () => {
    expect(parseEnv({ ...base, NODE_ENV: "test" }).STORAGE_DRIVER).toBe("memory");
    expect(parseEnv({ ...base, NODE_ENV: "development" }).STORAGE_DRIVER).toBe("local");
    expect(parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1" }).STORAGE_DRIVER).toBe("vercel-blob");
  });

  it("refuses local or memory storage in production", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1", STORAGE_DRIVER: "local" })).toThrow(/STORAGE_DRIVER/);
    expect(() => parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1", STORAGE_DRIVER: "memory" })).toThrow(/STORAGE_DRIVER/);
  });
});
