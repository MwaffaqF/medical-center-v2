import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { toLatinDigits } from "./digits";

/** Country used to read local phone numbers (the launch country). */
export const DEFAULT_COUNTRY_ISO = "SY";

/** Normalizes a phone number to E.164 (Arabic digits, spaces and a 00 prefix allowed), or null if it is not valid. */
export function normalizePhone(input: string, countryIso: string = DEFAULT_COUNTRY_ISO): string | null {
  let s = toLatinDigits(input).replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (!/^\+?\d+$/.test(s)) return null;
  const parsed = parsePhoneNumberFromString(s, countryIso.toUpperCase() as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

/** A wa.me chat link for an E.164 number, with an optional pre-filled message. */
export function whatsappUrl(e164: string, text?: string): string {
  const digits = e164.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
