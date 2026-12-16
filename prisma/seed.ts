import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { DEMO_CLINIC } from "@/lib/demo";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS } from "@/lib/message-templates";
import { addDays, dayOfWeek, timeToMinutes, todayIn } from "@/lib/time";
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
export { DEMO_CLINIC };

export async function seed(db: PrismaClient, env: Record<string, string | undefined>): Promise<void> {
  await seedAdmin(db, env.SEED_ADMIN_EMAIL, env.SEED_ADMIN_PASSWORD);
  await resetAdminTwoFactor(db, env.SEED_ADMIN_RESET_2FA);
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

/**
 * Lost phone (Plan 7): with SEED_ADMIN_RESET_2FA set to a platform admin's email, the deployment
 * removes that admin's authenticator and signs them out of the console, so their next sign-in sets
 * up a new one. Only the owner can set it (on Vercel); they delete it again afterwards.
 */
export async function resetAdminTwoFactor(db: PrismaClient, rawEmail: string | undefined): Promise<void> {
  const email = rawEmail?.trim().toLowerCase();
  if (!email) return;
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.platformRole !== "admin") throw new Error("SEED_ADMIN_RESET_2FA must be a platform admin's email");
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { totpSecret: null, totpPendingSecret: null, totpEnabledAt: null, totpLastStep: null } }),
    db.session.deleteMany({ where: { userId: user.id, section: "admin" } }),
    db.auditLog.create({ data: { actorId: null, action: "auth.two_factor_reset", targetType: "User", targetId: user.id } }),
  ]);
  console.log("Two-factor sign-in was reset for the admin in SEED_ADMIN_RESET_2FA. Delete that setting now.");
}

export const DEMO_STAFF = [
  { email: "manager@dentaline.example", name: "مدير دنتالاين", role: "manager" },
  { email: "reception@dentaline.example", name: "استقبال دنتالاين", role: "receptionist" },
] as const;


/** DentaLine's texts from v1's demo. Only empty fields are filled, so a manager's edits are kept. */
export const DEMO_PROFILE = {
  taglineAr: "انعكاس الكمال",
  taglineEn: "Reflection of Perfection",
  aboutAr:
    "عيادة أسنان متكاملة تقدّم رعاية للأسنان لكل أفراد العائلة: الفحص والتنظيف، تقويم الأسنان، تجميل الابتسامة، الزرعات وجراحة الفم، وطب أسنان الأطفال.\nنهتم براحتك ونشرح لك كل خطوة قبل البدء.",
  aboutEn:
    "A complete dental clinic caring for the whole family: check-ups and cleaning, orthodontics, cosmetic dentistry, implants and oral surgery, and children's dentistry.\nWe care about your comfort and explain every step before we start.",
  openingHoursAr: "السبت – الخميس: ١٠ صباحاً – ٨ مساءً\nالجمعة: مغلق",
  openingHoursEn: "Saturday – Thursday: 10 am – 8 pm\nFriday: closed",
  // DentaLine's colours in v1 (soft blue and grey).
  brandPrimary: "#9AB5C8",
  brandSecondary: "#565656",
} as const;

/** DentaLine's sample specialties (from v1's demo). */
export const DEMO_SPECIALTIES = [
  { slug: "general", nameAr: "طب الأسنان العام", nameEn: "General dentistry", descriptionAr: "الفحص الدوري والتنظيف وحشوات الأسنان وعلاج الجذور.", descriptionEn: "Check-ups, cleaning, fillings and root canal treatment.", icon: "tooth" },
  { slug: "orthodontics", nameAr: "تقويم الأسنان", nameEn: "Orthodontics", descriptionAr: "تقويم ثابت وشفاف لتصحيح ترتيب الأسنان والإطباق.", descriptionEn: "Fixed and clear aligners to straighten teeth and correct the bite.", icon: "tooth" },
  { slug: "cosmetic", nameAr: "تجميل الأسنان", nameEn: "Cosmetic dentistry", descriptionAr: "تبييض الأسنان والقشور الخزفية وتصميم الابتسامة.", descriptionEn: "Whitening, veneers and smile design.", icon: "smile" },
  { slug: "implants", nameAr: "الزرعات وجراحة الفم", nameEn: "Implants and oral surgery", descriptionAr: "زراعة الأسنان وقلع أضراس العقل والجراحة الفموية.", descriptionEn: "Dental implants, wisdom tooth removal and oral surgery.", icon: "tooth" },
  { slug: "pediatric", nameAr: "طب أسنان الأطفال", nameEn: "Children's dentistry", descriptionAr: "رعاية لطيفة لأسنان الأطفال والوقاية من التسوس.", descriptionEn: "Gentle care for children's teeth and cavity prevention.", icon: "baby" },
] as const;

/**
 * Sample content for the demo clinic. Added only while the clinic has no specialties and no doctors
 * at all, so a later deployment never brings back what a manager removed on purpose (unless they
 * removed everything).
 */
/** v1's four demo doctors; the first specialty listed is each doctor's main one. Prices are in SYP. */
export const DEMO_DOCTORS = [
  { slug: "rami", nameAr: "د. رامي الحسن", nameEn: "Dr. Rami Al-Hasan", gender: "male", yearsExperience: 12, specs: ["orthodontics", "general"], visitPrice: 300, hours: ["10:00", "15:00"] },
  { slug: "lama", nameAr: "د. لمى الأحمد", nameEn: "Dr. Lama Al-Ahmad", gender: "female", yearsExperience: 9, specs: ["cosmetic", "general"], visitPrice: 300, hours: ["14:00", "20:00"] },
  { slug: "samer", nameAr: "د. سامر خليل", nameEn: "Dr. Samer Khalil", gender: "male", yearsExperience: 15, specs: ["implants"], visitPrice: 400, hours: ["11:00", "17:00"] },
  { slug: "nour", nameAr: "د. نور الشامي", nameEn: "Dr. Nour Al-Shami", gender: "female", yearsExperience: 7, specs: ["pediatric", "general"], visitPrice: 250, hours: ["10:00", "14:00"] },
] as const;

async function seedDemoContent(db: PrismaClient, clinicId: string): Promise<void> {
  const [specialties, doctors] = await Promise.all([db.specialty.count({ where: { clinicId } }), db.doctor.count({ where: { clinicId } })]);
  if (specialties > 0 || doctors > 0) return;
  await db.specialty.createMany({ data: DEMO_SPECIALTIES.map((sp, i) => ({ ...sp, clinicId, sortOrder: i })) });
  const specialtyIds = new Map((await db.specialty.findMany({ where: { clinicId }, select: { id: true, slug: true } })).map((sp) => [sp.slug, sp.id]));
  for (const [i, { slug, nameAr, nameEn, gender, yearsExperience, specs, visitPrice }] of DEMO_DOCTORS.entries()) {
    const doctor = { slug, nameAr, nameEn, gender, yearsExperience };
    const { id } = await db.doctor.create({ data: { ...doctor, clinicId, languages: ["ar", "en"], sortOrder: i }, select: { id: true } });
    await db.doctorService.createMany({
      data: [
        { clinicId, doctorId: id, bookingType: "visit", durationMinutes: 30, price: visitPrice },
        { clinicId, doctorId: id, bookingType: "revisit", durationMinutes: 20, price: visitPrice },
        { clinicId, doctorId: id, bookingType: "session", durationMinutes: 60, price: visitPrice * 3 },
      ],
    });
    await db.doctorSpecialty.createMany({
      data: specs.map((slug, j) => ({ clinicId, doctorId: id, specialtyId: specialtyIds.get(slug)!, isPrimary: j === 0 })),
    });
  }
}

/**
 * v1's demo hours for the next 14 days (no Fridays; each doctor has one day off in four). Only for a
 * demo doctor with no sessions from today on, so the clinic's own planning is never touched.
 */
async function seedDemoAvailability(db: PrismaClient, clinicId: string, timeZone: string): Promise<void> {
  const today = todayIn(timeZone);
  for (const [n, demo] of DEMO_DOCTORS.entries()) {
    const doctor = await db.doctor.findFirst({ where: { clinicId, slug: demo.slug }, select: { id: true } });
    if (!doctor) continue;
    if (await db.availabilitySession.count({ where: { doctorId: doctor.id, date: { gte: today } } })) continue;
    const rows = [];
    for (let i = 0; i < 14; i++) {
      const date = addDays(today, i);
      if (dayOfWeek(date) === 5 || (i + n) % 4 === 3) continue;
      rows.push({ clinicId, doctorId: doctor.id, date, startMinutes: timeToMinutes(demo.hours[0]), endMinutes: timeToMinutes(demo.hours[1]) });
    }
    await db.availabilitySession.createMany({ data: rows });
  }
}

async function seedDemo(db: PrismaClient, staffPassword: string | undefined): Promise<void> {
  const clinic = await db.clinic.upsert({
    where: { slug: DEMO_CLINIC.slug },
    update: {},
    create: { ...DEMO_CLINIC, ...DEMO_PROFILE },
  });
  const missing = Object.fromEntries(Object.entries(DEMO_PROFILE).filter(([key]) => clinic[key as keyof typeof DEMO_PROFILE] === null));
  if (Object.keys(missing).length > 0) await db.clinic.update({ where: { id: clinic.id }, data: missing });
  await db.messageTemplate.createMany({
    data: TEMPLATE_KEYS.map((key) => ({ clinicId: clinic.id, key, bodyAr: DEFAULT_TEMPLATES[key].ar, bodyEn: DEFAULT_TEMPLATES[key].en })),
    skipDuplicates: true,
  });
  await seedDemoContent(db, clinic.id);
  await seedDemoAvailability(db, clinic.id, clinic.timeZone);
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
