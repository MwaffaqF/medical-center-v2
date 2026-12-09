import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Seeds the database. Safe to run again: it only creates what is missing.
 *
 * - Always: nothing yet (the super admin arrives in Plan 1, Slice 3).
 * - With SEED_DEMO=true: the DentaLine demo clinic. A real production database never gets demo
 *   data unless SEED_DEMO is set on purpose.
 */
export async function seed(db: PrismaClient, env: Record<string, string | undefined>): Promise<void> {
  if (env.SEED_DEMO === "true") await seedDemo(db);
}

export const DEMO_CLINIC = { slug: "dentaline", nameAr: "عيادة دنتالاين", nameEn: "DentaLine Clinic" } as const;

async function seedDemo(db: PrismaClient): Promise<void> {
  await db.clinic.upsert({
    where: { slug: DEMO_CLINIC.slug },
    update: {},
    create: { ...DEMO_CLINIC },
  });
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seed(db, process.env);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
