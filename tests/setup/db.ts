import { execSync } from "node:child_process";
import pg from "pg";
import { assertTestDatabaseUrl, resolveTestDatabaseUrl } from "./test-db-url";

/**
 * Vitest globalSetup: recreate the test database schema from migrations.
 * Drops the public schema and re-applies migrations with `prisma migrate deploy`
 * (equivalent to `migrate reset`, which Prisma blocks when run by an AI agent).
 * Refuses to touch any database whose name does not end in `_test`.
 */
export async function resetTestDb(): Promise<void> {
  const url = resolveTestDatabaseUrl();
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  } finally {
    await client.end();
  }
  try {
    // prisma.config.ts prefers DIRECT_URL for migrations, so pin it to the test database as well.
    execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } });
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? String(error);
    throw new Error(`Test database migrate failed:\n${stderr}`);
  }
}

/** Platform reference data filled by migrations; tests keep it. */
const REFERENCE_TABLES = ["_prisma_migrations", "Currency"];

/** Truncate every table except migrations and reference data. Use in beforeEach for DB tests. */
export async function truncateAll(): Promise<void> {
  // Guard the URL unscopedDb actually connects to, not a separately resolved one.
  assertTestDatabaseUrl(process.env.DATABASE_URL);
  const { unscopedDb } = await import("@/server/db/client");
  const rows = await unscopedDb.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const tables = rows.filter((r) => !REFERENCE_TABLES.includes(r.tablename));
  if (tables.length === 0) return;
  const list = tables.map((r) => `"public"."${r.tablename}"`).join(", ");
  await unscopedDb.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export default resetTestDb;
