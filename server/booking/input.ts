import "server-only";
import type { BookingType, PreferredPeriod } from "@/generated/prisma/client";
import { normalizePhone } from "@/lib/phone";
import { isValidDate } from "@/lib/time";
import { BOOKING_TYPES } from "@/server/clinics/services";
import { BookingError } from "./errors";

/** The visitor's details, shared by the booking and the call-back forms. */
export type VisitorDetails = { fullName: string; phone: string; note: string | null; locale: "ar" | "en" };

export const PREFERRED_PERIODS = ["morning", "afternoon", "evening", "any"] as const satisfies readonly PreferredPeriod[];

type Raw = Record<string, string | undefined>;

export function readBookingType(value: string | undefined): BookingType {
  if (!value || !(BOOKING_TYPES as readonly string[]).includes(value)) throw new BookingError("type_unavailable", "bookingType");
  return value as BookingType;
}

export function readDoctorId(value: string | undefined): string {
  if (!value || value.length > 40 || !/^[a-z0-9]+$/i.test(value)) throw new BookingError("doctor_unavailable", "doctorId");
  return value;
}

/** Name 2–120 letters, a phone of the clinic's country (or with a +code), an optional note up to 500, and the privacy consent. */
export function readVisitor(raw: Raw, countryCode: string): VisitorDetails {
  const fullName = (raw.fullName ?? "").replace(/\s+/g, " ").trim();
  if (fullName.length < 2 || fullName.length > 120 || !/\p{L}/u.test(fullName)) throw new BookingError("name_invalid", "fullName");
  const phone = normalizePhone(raw.phone ?? "", countryCode);
  if (!phone) throw new BookingError("phone_invalid", "phone");
  const note = (raw.note ?? "").trim();
  if (note.length > 500) throw new BookingError("note_too_long", "note");
  if (raw.consent !== "on" && raw.consent !== "true") throw new BookingError("consent_required", "consent");
  return { fullName, phone, note: note || null, locale: raw.locale === "en" ? "en" : "ar" };
}

export function readPreferredDate(value: string | undefined): string | null {
  if (!value) return null;
  if (!isValidDate(value)) throw new BookingError("date_invalid", "preferredDate");
  return value;
}

export function readPreferredPeriod(value: string | undefined): PreferredPeriod {
  return (PREFERRED_PERIODS as readonly string[]).includes(value ?? "") ? (value as PreferredPeriod) : "any";
}
