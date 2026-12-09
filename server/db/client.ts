/**
 * Database clients.
 *
 * - `unscopedDb`: the raw Prisma client. Only for platform paths (finding a clinic by its address,
 *   and later sign-in and the console).
 * - `scopedDb(clinicId)` (Plan 1, Slice 2): the client every clinic-owned code path must use.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/server/env";

const globalForPrisma = globalThis as unknown as { unscopedDb?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

/** Unscoped client. Only for platform paths (clinic lookup by address, sign-in, the console). */
export const unscopedDb: PrismaClient = globalForPrisma.unscopedDb ?? createClient();

if (env.NODE_ENV !== "production") globalForPrisma.unscopedDb = unscopedDb;
