/**
 * Test-state fixtures for the browser tests, run as a child process (see fixtures.ts) with
 * `tsx --conditions=react-server` so server modules load outside Next.js. Works against the TEST
 * database only.
 *
 * Usage: fixture-cli.ts <command> '<json args>'  → prints one JSON line with the result.
 */
import "dotenv/config";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

assertTestDatabaseUrl(process.env.DATABASE_URL);

async function main(): Promise<unknown> {
  const [command, rawArgs = "{}"] = process.argv.slice(2);
  const args = JSON.parse(rawArgs) as Record<string, string>;
  const { unscopedDb } = await import("@/server/db/client");
  try {
    switch (command) {
      case "clinic": {
        const clinic = await unscopedDb.clinic.create({
          data: { slug: args.slug, nameAr: args.nameAr, nameEn: args.nameEn, defaultLocale: args.defaultLocale ?? "ar" },
        });
        return { id: clinic.id };
      }
      case "suspend": {
        await unscopedDb.clinic.update({ where: { slug: args.slug }, data: { status: "suspended" } });
        return { ok: true };
      }
      default:
        throw new Error(`unknown fixture command: ${command}`);
    }
  } finally {
    await unscopedDb.$disconnect();
  }
}

main().then(
  (result) => console.log(JSON.stringify(result ?? null)),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
