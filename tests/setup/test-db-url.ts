import { loadEnv } from "vite";

const FALLBACK = "postgresql://postgres:postgres@localhost:5432/medical_center_test";

/** Single source of truth for the test database URL (used by vitest.config.ts and tests/setup/db.ts). */
export function resolveTestDatabaseUrl(): string {
  const fileEnv = loadEnv("test", process.cwd(), "");
  const url = process.env.TEST_DATABASE_URL ?? fileEnv.TEST_DATABASE_URL ?? FALLBACK;
  assertTestDatabaseUrl(url);
  return url;
}

/** Throws unless the URL's database name ends in `_test`. Returns the URL for chaining. */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error("Refusing to run: database URL is not set");
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to touch "${dbName}": test database name must end in "_test"`);
  }
  return url;
}
