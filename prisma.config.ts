import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Migrations (and other CLI commands) use the direct, unpooled connection when there is one:
 * DIRECT_URL, or DATABASE_URL_UNPOOLED as added by Vercel's Neon integration. The app itself always
 * connects with DATABASE_URL (pooled) through the pg adapter in server/db/client.ts.
 *
 * `prisma generate` (run on install) needs no database: preview builds have no database settings,
 * so an unreachable .invalid placeholder keeps install working there. Commands that do connect
 * (migrate, seed) fail loudly against it instead of touching any real database.
 */
const url =
  process.env.DIRECT_URL?.trim() ||
  process.env.DATABASE_URL_UNPOOLED?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  "postgresql://unset:unset@db.unset.invalid:5432/unset";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
  datasource: { url },
});
