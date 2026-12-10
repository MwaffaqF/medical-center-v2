import "server-only";
import { unscopedDb } from "@/server/db/client";

/**
 * Abuse limits counted in the database (shared by every server instance, unlike memory).
 *
 * `takeRateLimit` atomically counts one attempt against `key` in a fixed window and says whether it
 * is still within `limit`. Counting happens BEFORE the attempt runs, so parallel requests cannot
 * slip past the check. Callers that limit only failures give the attempt back on success with
 * `releaseRateLimit`.
 */
export async function takeRateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const rows = await unscopedDb.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${windowSec}) THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${windowSec}) THEN now() ELSE "RateLimit"."windowStart" END
    RETURNING "count"`;
  // Now and then, drop counters whose window ended long ago so the table stays small.
  if (Math.random() < 0.01) await unscopedDb.$executeRaw`DELETE FROM "RateLimit" WHERE "windowStart" < now() - interval '1 day'`;
  return rows[0].count <= limit;
}

/** Gives back one attempt counted by `takeRateLimit` (never below zero). */
export async function releaseRateLimit(key: string): Promise<void> {
  await unscopedDb.$executeRaw`UPDATE "RateLimit" SET "count" = GREATEST("count" - 1, 0) WHERE "key" = ${key}`;
}
