import { execSync } from "node:child_process";
import { resetTestDb } from "../../setup/db";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

/** Recreates the test database schema and runs the seed (with the demo clinic). */
export default async function globalSetup(): Promise<void> {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  await resetTestDb();
  execSync("npx tsx --conditions=react-server prisma/seed.ts", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, SEED_DEMO: "true" },
  });
}
