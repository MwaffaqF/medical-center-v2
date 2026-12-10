import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { hashPassword, isStrongEnough, MIN_PASSWORD_LENGTH } from "@/server/auth/password";

/**
 * Seeds the database. Safe to run again: it only creates what is missing.
 *
 * - With SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD: the super admin, created once. Its password is
 *   temporary (changed at first sign-in) and is never overwritten by a later seed.
 * - With SEED_DEMO=true: the DentaLine demo clinic. With SEED_DEMO_PASSWORD as well, its demo
 *   manager and receptionist. A real production database never gets demo data unless SEED_DEMO is
 *   set on purpose.
 */
export async function seed(db: PrismaClient, env: Record<string, string | undefined>): Promise<void> {
  await seedAdmin(db, env.SEED_ADMIN_EMAIL, env.SEED_ADMIN_PASSWORD);
  if (env.SEED_DEMO === "true") await seedDemo(db, env.SEED_DEMO_PASSWORD);
}

async function seedAdmin(db: PrismaClient, rawEmail: string | undefined, password: string | undefined): Promise<void> {
  const email = rawEmail?.trim().toLowerCase();
  if (!email && !password) return;
  if (!email || !password) throw new Error("Set both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, or neither");
  if (!isStrongEnough(password)) throw new Error(`SEED_ADMIN_PASSWORD must have at least ${MIN_PASSWORD_LENGTH} characters`);
  if (await db.user.findUnique({ where: { email } })) {
    // Promote an existing account, but never touch its password.
    await db.user.update({ where: { email }, data: { platformRole: "admin" } });
    return;
  }
  await db.user.create({
    data: { email, name: "Super admin", passwordHash: await hashPassword(password), platformRole: "admin", mustChangePassword: true },
  });
}

export const DEMO_STAFF = [
  { email: "manager@dentaline.example", name: "مدير دنتالاين", role: "manager" },
  { email: "reception@dentaline.example", name: "استقبال دنتالاين", role: "receptionist" },
] as const;

export const DEMO_CLINIC = { slug: "dentaline", nameAr: "عيادة دنتالاين", nameEn: "DentaLine Clinic" } as const;

async function seedDemo(db: PrismaClient, staffPassword: string | undefined): Promise<void> {
  const clinic = await db.clinic.upsert({
    where: { slug: DEMO_CLINIC.slug },
    update: {},
    create: { ...DEMO_CLINIC },
  });
  if (!staffPassword) return;
  if (!isStrongEnough(staffPassword)) throw new Error(`SEED_DEMO_PASSWORD must have at least ${MIN_PASSWORD_LENGTH} characters`);
  for (const staff of DEMO_STAFF) {
    // Demo accounts are shared for showing the product, so they are not forced to change password.
    const user =
      (await db.user.findUnique({ where: { email: staff.email } })) ??
      (await db.user.create({
        data: { email: staff.email, name: staff.name, passwordHash: await hashPassword(staffPassword), mustChangePassword: false },
      }));
    await db.clinicMember.upsert({
      where: { userId_clinicId: { userId: user.id, clinicId: clinic.id } },
      update: {},
      create: { userId: user.id, clinicId: clinic.id, role: staff.role },
    });
  }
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
