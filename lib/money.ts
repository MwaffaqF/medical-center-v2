import { toLatinDigits } from "@/lib/digits";

/**
 * Money: amounts are whole numbers in the currency's smallest unit (SYP has no decimals, so 300 is
 * 300 pounds; USD has 2, so 1250 is $12.50). Parsing and showing always go through this file.
 */

export type MoneyCurrency = { code: string; decimals: number; symbolAr: string; symbolEn: string };

/** The largest amount we store, in smallest units (fits a database integer with room to spare). */
export const MAX_MINOR = 1_000_000_000;

/**
 * Reads a typed amount: Latin or Arabic digits, commas (, ، ٬) and spaces as thousands separators,
 * and "." or "٫" before at most `decimals` decimal digits. Empty means no amount (null).
 * Returns "invalid" for anything else, including negatives and amounts above MAX_MINOR.
 */
export function parseMoney(text: string, decimals: number): number | null | "invalid" {
  const value = toLatinDigits(text)
    .trim()
    .replace(/[,،٬\s ٬]/g, "")
    .replace("٫", ".");
  if (!value) return null;
  const match = /^(\d{1,12})(?:\.(\d*))?$/.exec(value);
  if (!match) return "invalid";
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > decimals) return "invalid";
  const minor = Number(match[1]) * 10 ** decimals + Number(fraction.padEnd(decimals, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return "invalid";
  return minor;
}

/** An amount for a form field: "12.50" for USD, "300" for SYP; no thousands separators. */
export function moneyInputValue(minor: number | null, decimals: number): string {
  if (minor === null) return "";
  if (decimals === 0) return String(minor);
  const whole = Math.floor(minor / 10 ** decimals);
  const fraction = String(minor % 10 ** decimals).padStart(decimals, "0");
  return /^0+$/.test(fraction) ? String(whole) : `${whole}.${fraction}`;
}

/** An amount for people to read, e.g. "1,500 ل.س", "1,500 SYP" or "$12.50". Latin digits in both languages. */
export function formatMoney(minor: number, currency: MoneyCurrency, locale: "ar" | "en"): string {
  const amount = minor / 10 ** currency.decimals;
  const digits = minor % 10 ** currency.decimals === 0 ? 0 : currency.decimals;
  const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  const symbol = locale === "ar" ? currency.symbolAr : currency.symbolEn;
  // Short symbols such as "$" go before the number in English; codes and Arabic symbols go after.
  return locale === "en" && symbol.length === 1 ? `${symbol}${number}` : `${number} ${symbol}`;
}

/** Converts an amount when a clinic changes currency, keeping the typed number the same (300 stays 300). */
export function rescaleMinor(minor: number, fromDecimals: number, toDecimals: number): number {
  return fromDecimals <= toDecimals ? minor * 10 ** (toDecimals - fromDecimals) : Math.round(minor / 10 ** (fromDecimals - toDecimals));
}
