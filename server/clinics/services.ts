import "server-only";
import { parseMoney } from "@/lib/money";
import { audit } from "@/server/audit/audit";
import { ContentError, changes, type Raw } from "@/server/clinics/content-fields";
import { getDoctor } from "@/server/clinics/doctors";
import { assertManager } from "@/server/clinics/staff";
import { scopedDb, unscopedDb } from "@/server/db/client";

/**
 * Booking types and prices (dashboard → a doctor's page). Each doctor offers Visit, Re-visit and
 * Session, each with a length, an optional price (in the clinic currency's smallest unit) and on/off.
 */

export const BOOKING_TYPES = ["visit", "revisit", "session"] as const;
export type BookingType = (typeof BOOKING_TYPES)[number];

/** v1's defaults: a 30-minute visit, a 20-minute re-visit, a 60-minute session (off until priced). */
export const DEFAULT_SERVICES: Record<BookingType, { durationMinutes: number; isActive: boolean }> = {
  visit: { durationMinutes: 30, isActive: true },
  revisit: { durationMinutes: 20, isActive: true },
  session: { durationMinutes: 60, isActive: false },
};

export const MIN_DURATION = 5;
export const MAX_DURATION = 480;

export type DoctorService = { bookingType: BookingType; durationMinutes: number; price: number | null; isActive: boolean };

/** The clinic's currency (for reading and showing prices). */
export async function getClinicCurrency(clinicId: string) {
  const clinic = await unscopedDb.clinic.findUniqueOrThrow({
    where: { id: clinicId },
    select: { currency: { select: { code: true, decimals: true, symbolAr: true, symbolEn: true, nameAr: true, nameEn: true } } },
  });
  return clinic.currency;
}

export async function listCurrencies() {
  return unscopedDb.currency.findMany({ where: { enabled: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }] });
}

/** The three booking types for a doctor, with defaults for any not saved yet. */
export async function getDoctorServices(clinicId: string, doctorId: string): Promise<DoctorService[]> {
  const rows = await scopedDb(clinicId).doctorService.findMany({
    where: { doctorId },
    select: { bookingType: true, durationMinutes: true, price: true, isActive: true },
  });
  return BOOKING_TYPES.map((type) => rows.find((r) => r.bookingType === type) ?? { bookingType: type, ...DEFAULT_SERVICES[type], price: null });
}

/** Creates the default booking types for a new doctor. */
export async function createDefaultServices(clinicId: string, doctorId: string): Promise<void> {
  await scopedDb(clinicId).doctorService.createMany({
    data: BOOKING_TYPES.map((type) => ({ doctorId, bookingType: type, ...DEFAULT_SERVICES[type] })),
    skipDuplicates: true,
  });
}

function parseServices(raw: Raw, decimals: number): DoctorService[] {
  return BOOKING_TYPES.map((type) => {
    const minutesText = (raw[`${type}.minutes`] ?? "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .trim();
    if (!/^\d{1,3}$/.test(minutesText)) throw new ContentError("duration_invalid", `${type}.minutes`);
    const durationMinutes = Number(minutesText);
    if (durationMinutes < MIN_DURATION || durationMinutes > MAX_DURATION) throw new ContentError("duration_invalid", `${type}.minutes`);
    const price = parseMoney(raw[`${type}.price`] ?? "", decimals);
    if (price === "invalid") throw new ContentError("price_invalid", `${type}.price`);
    return { bookingType: type, durationMinutes, price, isActive: raw[`${type}.active`] === "on" };
  });
}

/** Saves a doctor's three booking types and audits what changed. */
export async function saveDoctorServices(actorId: string, clinicId: string, doctorId: string, raw: Raw, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  await getDoctor(clinicId, doctorId);
  const currency = await getClinicCurrency(clinicId);
  const next = parseServices(raw, currency.decimals);
  const current = await getDoctorServices(clinicId, doctorId);
  const diff = changes(Object.fromEntries(current.map((s) => [s.bookingType, s])), Object.fromEntries(next.map((s) => [s.bookingType, s])));
  if (!diff.changed) return;
  await scopedDb(clinicId).$transaction(async (tx) => {
    for (const { bookingType, ...values } of next) {
      await tx.doctorService.upsert({
        where: { doctorId_bookingType: { doctorId, bookingType } },
        create: { doctorId, bookingType, ...values },
        update: values,
      });
    }
  });
  await audit({ actorId, clinicId, action: "doctor.services_updated", targetType: "Doctor", targetId: doctorId, before: diff.before, after: { ...diff.after, currency: currency.code }, ip });
}
