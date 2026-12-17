/**
 * Test-state fixtures for the browser tests, run as a child process (see fixtures.ts) with
 * `tsx --conditions=react-server` so server modules load outside Next.js. Works against the TEST
 * database only.
 *
 * Usage: fixture-cli.ts <command> '<json args>'  → prints one JSON line with the result.
 */
import { timeToMinutes, zonedToUtc } from "@/lib/time";
import { BOOKING_TYPES, DEFAULT_SERVICES } from "@/server/clinics/services";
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
      case "user": {
        const { hashPassword } = await import("@/server/auth/password");
        const user = await unscopedDb.user.create({
          data: {
            email: args.email,
            name: args.name,
            passwordHash: await hashPassword(args.password),
            platformRole: args.platformRole === "admin" ? "admin" : "none",
            mustChangePassword: args.mustChangePassword === "true",
            ...(args.totpSecret
              ? { totpSecret: (await import("@/server/lib/secret-box")).seal(args.totpSecret, process.env.SECRETS_KEY!), totpEnabledAt: new Date() }
              : {}),
          },
        });
        for (const slug of (args.clinics ?? "").split(",").filter(Boolean)) {
          const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug } });
          await unscopedDb.clinicMember.create({ data: { userId: user.id, clinicId: clinic.id, role: (args.role as "manager" | "receptionist" | "doctor") ?? "manager" } });
        }
        return { id: user.id };
      }
      case "doctor": {
        const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: args.clinic } });
        const doctor = await unscopedDb.doctor.create({ data: { clinicId: clinic.id, slug: args.slug, nameAr: args.nameAr, nameEn: args.nameEn } });
        return { id: doctor.id };
      }
      case "doctor-profile": {
        // Website pages (workstream A): a doctor's bio, qualifications, languages and prices, and a specialty.
        const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: args.clinic } });
        await unscopedDb.doctor.update({
          where: { id: args.doctorId },
          data: { bioAr: args.bioAr, qualificationsAr: args.qualificationsAr, languages: ["ar", "en"], yearsExperience: 7 },
        });
        const specialty = await unscopedDb.specialty.create({
          data: { clinicId: clinic.id, slug: args.specialtySlug, nameAr: args.specialtyNameAr, descriptionAr: args.specialtyDescriptionAr },
        });
        await unscopedDb.doctorSpecialty.create({ data: { clinicId: clinic.id, doctorId: args.doctorId, specialtyId: specialty.id, isPrimary: true } });
        // Exactly these booking types, replacing any defaults.
        await unscopedDb.doctorService.deleteMany({ where: { doctorId: args.doctorId } });
        await unscopedDb.doctorService.createMany({
          data: [
            { clinicId: clinic.id, doctorId: args.doctorId, bookingType: "visit", durationMinutes: 20, price: Number(args.visitPrice) },
            { clinicId: clinic.id, doctorId: args.doctorId, bookingType: "session", durationMinutes: 45 },
          ],
        });
        return { id: specialty.id };
      }
      case "session": {
        // An open working period for a doctor (with the default booking types), in clinic time.
        const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: args.clinic } });
        await unscopedDb.doctorService.createMany({
          data: BOOKING_TYPES.map((type) => ({ clinicId: clinic.id, doctorId: args.doctorId, bookingType: type, ...DEFAULT_SERVICES[type] })),
          skipDuplicates: true,
        });
        const session = await unscopedDb.availabilitySession.create({
          data: { clinicId: clinic.id, doctorId: args.doctorId, date: args.date, startMinutes: timeToMinutes(args.start), endMinutes: timeToMinutes(args.end) },
        });
        return { id: session.id };
      }
      case "appointment": {
        // A booked visit, in the clinic's time zone, with a new patient.
        const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: args.clinic } });
        const patient = await unscopedDb.patient.create({
          data: { clinicId: clinic.id, fullName: args.name, normalizedName: args.name, phone: args.phone, source: "phone" },
        });
        const appointment = await unscopedDb.appointment.create({
          data: {
            clinicId: clinic.id,
            referenceCode: args.code,
            patientId: patient.id,
            doctorId: args.doctorId,
            bookingType: "visit",
            startAt: new Date(zonedToUtc(args.date, args.start, clinic.timeZone)),
            endAt: new Date(zonedToUtc(args.date, args.end, clinic.timeZone)),
            status: "confirmed",
            source: "phone",
            // Optional price in minor units (cash tests).
            ...(args.price ? { priceSnapshot: Number(args.price) } : {}),
          },
        });
        return { id: appointment.id };
      }
      case "request": {
        // Reception (workstream C): a call-back request from the website, with a new patient.
        const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: args.clinic } });
        const patient = await unscopedDb.patient.create({
          data: { clinicId: clinic.id, fullName: args.name, normalizedName: args.name, phone: args.phone, source: "website" },
        });
        const request = await unscopedDb.bookingRequest.create({
          data: { clinicId: clinic.id, referenceCode: args.code, patientId: patient.id, doctorId: args.doctorId, bookingType: "visit", preferredDate: args.date || null },
        });
        return { id: request.id };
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
