import type { Locale } from "@/i18n/locales";

/** English text when the page is in English and it exists, otherwise the Arabic text. */
export function localized(locale: Locale, ar: string, en: string | null | undefined): string {
  return locale === "en" && en?.trim() ? en : ar;
}
