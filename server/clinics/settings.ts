import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { toLatinDigits } from "@/lib/digits";
import { MAX_MINOR, rescaleMinor } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";

/**
 * A clinic's own settings, changed by its managers in the dashboard. The clinic id always comes from
 * the caller's guard (`requireClinicAccess`), never from the form. Clinic is a platform table, so it
 * is read and written by id with `unscopedDb`.
 */

export const SLOT_STEPS = [5, 10, 15, 20, 30] as const;
export const SETTINGS_SECTIONS = ["profile", "contact", "booking", "website"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export type ClinicSettingsErrorCode = "name_missing" | "text_too_long" | "phone_invalid" | "url_invalid" | "number_invalid" | "invalid_input";

export class ClinicSettingsError extends Error {
  constructor(
    readonly code: ClinicSettingsErrorCode,
    readonly field?: string,
  ) {
    super(field ? `${code}:${field}` : code);
    this.name = "ClinicSettingsError";
  }
}

const SETTINGS_SELECT = {
  nameAr: true,
  nameEn: true,
  taglineAr: true,
  taglineEn: true,
  aboutAr: true,
  aboutEn: true,
  phone: true,
  whatsappPhone: true,
  addressAr: true,
  addressEn: true,
  mapUrl: true,
  openingHoursAr: true,
  openingHoursEn: true,
  defaultLocale: true,
  slotStepMinutes: true,
  minLeadMinutes: true,
  maxAdvanceDays: true,
  statsYears: true,
  statsPatients: true,
  privacyAr: true,
  privacyEn: true,
  countryCode: true,
  currencyCode: true,
} as const;

export type ClinicSettings = Prisma.ClinicGetPayload<{ select: typeof SETTINGS_SELECT }>;

export async function getClinicSettings(clinicId: string): Promise<ClinicSettings> {
  return unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: SETTINGS_SELECT });
}

type Raw = Record<string, string | undefined>;

/** One line of text: spaces collapsed; empty means none. */
function line(raw: Raw, field: string, max: number): string | null {
  const value = (raw[field] ?? "").trim().replace(/\s+/g, " ");
  if (value.length > max) throw new ClinicSettingsError("text_too_long", field);
  return value || null;
}

/** Several lines of text: line breaks kept (at most one empty line in a row). */
function paragraph(raw: Raw, field: string, max: number): string | null {
  const value = (raw[field] ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/[ \t]+/g, " "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (value.length > max) throw new ClinicSettingsError("text_too_long", field);
  return value || null;
}

function phone(raw: Raw, field: string, country: string): string | null {
  const value = (raw[field] ?? "").trim();
  if (!value) return null;
  const e164 = normalizePhone(value.slice(0, 40), country);
  if (!e164) throw new ClinicSettingsError("phone_invalid", field);
  return e164;
}

/** An https link (a map link, for example). */
function httpsUrl(raw: Raw, field: string): string | null {
  const value = (raw[field] ?? "").trim();
  if (!value) return null;
  if (value.length > 500) throw new ClinicSettingsError("url_invalid", field);
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) throw new Error("not https");
    return url.toString();
  } catch {
    throw new ClinicSettingsError("url_invalid", field);
  }
}

/** A whole number written with Latin or Arabic digits, with optional thousands separators. */
function wholeNumber(raw: Raw, field: string, min: number, max: number, optional: boolean): number | null {
  const value = toLatinDigits(raw[field] ?? "")
    .trim()
    .replace(/[,،٬\s]/g, "");
  if (!value) {
    if (optional) return null;
    throw new ClinicSettingsError("number_invalid", field);
  }
  if (!/^\d{1,9}$/.test(value)) throw new ClinicSettingsError("number_invalid", field);
  const n = Number(value);
  if (n < min || n > max) throw new ClinicSettingsError("number_invalid", field);
  return n;
}

function parseSection(section: SettingsSection, raw: Raw, countryCode: string) {
  switch (section) {
    case "profile": {
      const nameAr = line(raw, "nameAr", 120);
      if (!nameAr) throw new ClinicSettingsError("name_missing", "nameAr");
      return {
        nameAr,
        nameEn: line(raw, "nameEn", 120),
        taglineAr: line(raw, "taglineAr", 120),
        taglineEn: line(raw, "taglineEn", 120),
        aboutAr: paragraph(raw, "aboutAr", 3000),
        aboutEn: paragraph(raw, "aboutEn", 3000),
      };
    }
    case "contact":
      return {
        phone: phone(raw, "phone", countryCode),
        whatsappPhone: phone(raw, "whatsappPhone", countryCode),
        addressAr: line(raw, "addressAr", 300),
        addressEn: line(raw, "addressEn", 300),
        mapUrl: httpsUrl(raw, "mapUrl"),
        openingHoursAr: paragraph(raw, "openingHoursAr", 500),
        openingHoursEn: paragraph(raw, "openingHoursEn", 500),
      };
    case "booking": {
      const defaultLocale = raw.defaultLocale;
      if (defaultLocale !== "ar" && defaultLocale !== "en") throw new ClinicSettingsError("invalid_input", "defaultLocale");
      const slotStepMinutes = wholeNumber(raw, "slotStepMinutes", 1, 60, false)!;
      if (!(SLOT_STEPS as readonly number[]).includes(slotStepMinutes)) throw new ClinicSettingsError("number_invalid", "slotStepMinutes");
      // Left out of the form: the currency stays as it is.
      const currencyCode = raw.currencyCode === undefined ? undefined : raw.currencyCode.trim().toUpperCase();
      if (currencyCode !== undefined && !/^[A-Z]{3}$/.test(currencyCode)) throw new ClinicSettingsError("invalid_input", "currencyCode");
      return {
        defaultLocale,
        ...(currencyCode ? { currencyCode } : {}),
        slotStepMinutes,
        minLeadMinutes: wholeNumber(raw, "minLeadMinutes", 0, 7 * 24 * 60, false)!,
        maxAdvanceDays: wholeNumber(raw, "maxAdvanceDays", 1, 180, false)!,
      };
    }
    case "website":
      return {
        statsYears: wholeNumber(raw, "statsYears", 1, 200, true),
        statsPatients: wholeNumber(raw, "statsPatients", 1, 10_000_000, true),
        privacyAr: paragraph(raw, "privacyAr", 5000),
        privacyEn: paragraph(raw, "privacyEn", 5000),
      };
  }
}

/**
 * Saves settings that change the clinic's currency. Prices keep the number the manager typed
 * (300 SYP becomes 300 USD, not 3.00), so they read the same and can be corrected on each doctor.
 */
async function changeCurrency(clinicId: string, fromCode: string, toCode: string, data: Record<string, unknown>): Promise<void> {
  const [from, to] = await Promise.all([
    unscopedDb.currency.findUnique({ where: { code: fromCode } }),
    unscopedDb.currency.findFirst({ where: { code: toCode, enabled: true } }),
  ]);
  if (!from || !to) throw new ClinicSettingsError("invalid_input", "currencyCode");
  await unscopedDb.$transaction(async (tx) => {
    await tx.clinic.update({ where: { id: clinicId }, data });
    if (from.decimals === to.decimals) return;
    const priced = await tx.doctorService.findMany({ where: { clinicId, price: { not: null } }, select: { id: true, price: true } });
    for (const row of priced) {
      const price = rescaleMinor(row.price!, from.decimals, to.decimals);
      await tx.doctorService.update({ where: { id: row.id }, data: { price: Math.min(price, MAX_MINOR) } });
    }
  });
}

/**
 * Saves one section of the settings form and audits what changed. The caller must have checked that
 * `actorId` manages `clinicId`.
 */
export async function updateClinicSettings(
  actorId: string,
  clinicId: string,
  section: SettingsSection,
  raw: Raw,
  ip: string | null,
): Promise<void> {
  if (!(SETTINGS_SECTIONS as readonly string[]).includes(section)) throw new ClinicSettingsError("invalid_input");
  const current = await getClinicSettings(clinicId);
  const next = parseSection(section, raw, current.countryCode);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const old = current[key as keyof ClinicSettings];
    if (old !== value) {
      before[key] = old;
      after[key] = value;
    }
  }
  if (Object.keys(after).length === 0) return;
  if (typeof after.currencyCode === "string") {
    await changeCurrency(clinicId, current.currencyCode, after.currencyCode, after);
  } else {
    await unscopedDb.clinic.update({ where: { id: clinicId }, data: after });
  }
  await audit({ actorId, clinicId, action: "clinic.settings_updated", targetType: "Clinic", targetId: clinicId, before: { section, ...before }, after: { section, ...after }, ip });
}
