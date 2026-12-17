import "server-only";
import { DEMO_CLINIC } from "@/lib/demo";
import { addDays, todayIn } from "@/lib/time";
import { unscopedDb, scopedDb } from "@/server/db/client";
import { env as defaultEnv, type Env } from "@/server/env";

/**
 * The console's go-live checklist (Plan 7 Slice 2): what must be true before a real clinic takes
 * real patients. Read-only; each check names a text key (admin.goLive.checks.<key>).
 */
export type GoLiveCheck = { key: string; ok: boolean };
export type ClinicReadiness = { id: string; slug: string; nameAr: string; nameEn: string | null; checks: GoLiveCheck[] };

/** Demo accounts the seed creates with SEED_DEMO_PASSWORD (prisma/seed.ts DEMO_STAFF). */
const DEMO_EMAILS = ["manager@dentaline.example", "reception@dentaline.example"];
/** Working periods are checked this many days ahead. */
export const AVAILABILITY_DAYS = 14;

type EnvPart = Pick<Env, "SECRETS_KEY" | "TURNSTILE_SITE_KEY" | "TURNSTILE_SECRET_KEY" | "STORAGE_DRIVER" | "BLOB_STORE_ID" | "BLOB_READ_WRITE_TOKEN" | "PREVIEW_PATH_ROUTING">;

export async function platformChecks(adminId: string, env: EnvPart = defaultEnv): Promise<GoLiveCheck[]> {
  const admin = await unscopedDb.user.findUniqueOrThrow({ where: { id: adminId }, select: { totpEnabledAt: true } });
  const demoClinic = await unscopedDb.clinic.findUnique({ where: { slug: DEMO_CLINIC.slug }, select: { status: true } });
  const demoAccounts = await unscopedDb.user.count({
    where: { email: { in: DEMO_EMAILS }, isActive: true, memberships: { some: { isActive: true, clinic: { status: "active" } } } },
  });
  return [
    { key: "twoFactorOn", ok: Boolean(env.SECRETS_KEY) },
    { key: "twoFactorSetUp", ok: Boolean(env.SECRETS_KEY) && admin.totpEnabledAt !== null },
    { key: "turnstile", ok: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY) },
    { key: "storage", ok: env.STORAGE_DRIVER !== "vercel-blob" || Boolean(env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN) },
    { key: "demoClinic", ok: !demoClinic || demoClinic.status !== "active" },
    { key: "demoAccounts", ok: demoAccounts === 0 },
    { key: "domain", ok: !env.PREVIEW_PATH_ROUTING },
  ];
}

/** Each active clinic other than the demo, with what it still needs. */
export async function clinicReadiness(now = Date.now()): Promise<ClinicReadiness[]> {
  const clinics = await unscopedDb.clinic.findMany({
    where: { status: "active", slug: { not: DEMO_CLINIC.slug } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return Promise.all(
    clinics.map(async (clinic) => {
      const db = scopedDb(clinic.id);
      const today = todayIn(clinic.timeZone, now);
      const [doctors, specialties, sessions, managers, receptionists] = await Promise.all([
        db.doctor.findMany({ where: { isActive: true }, select: { services: { where: { isActive: true, bookingType: "visit" }, select: { price: true } } } }),
        db.specialty.count({ where: { isActive: true } }),
        db.availabilitySession.count({ where: { status: "open", date: { gte: today, lte: addDays(today, AVAILABILITY_DAYS) } } }),
        unscopedDb.clinicMember.count({ where: { clinicId: clinic.id, isActive: true, role: "manager", user: { isActive: true } } }),
        unscopedDb.clinicMember.count({ where: { clinicId: clinic.id, isActive: true, role: "receptionist", user: { isActive: true } } }),
      ]);
      const checks: GoLiveCheck[] = [
        { key: "contact", ok: Boolean(clinic.phone && clinic.whatsappPhone && clinic.addressAr) },
        { key: "branding", ok: Boolean(clinic.logoUrl && clinic.brandPrimary) },
        { key: "specialties", ok: specialties > 0 },
        { key: "doctors", ok: doctors.length > 0 && doctors.every((d) => d.services.some((s) => s.price !== null && s.price > 0)) },
        { key: "availability", ok: sessions > 0 },
        { key: "staff", ok: managers > 0 && receptionists > 0 },
        { key: "privacy", ok: Boolean(clinic.privacyAr?.trim()) },
      ];
      return { id: clinic.id, slug: clinic.slug, nameAr: clinic.nameAr, nameEn: clinic.nameEn, checks };
    }),
  );
}
