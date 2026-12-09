/** Interface languages. Pure (no Next.js imports) so the proxy and client code can use it. */
export const LOCALES = ["ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ar";
/** The visitor's remembered language (all sections; host-only cookie). */
export const LOCALE_COOKIE = "NEXT_LOCALE";
/** Request header set by the proxy for clinic website pages, from the `/ar` or `/en` path segment. */
export const PATH_LOCALE_HEADER = "x-mc-path-locale";

export function isLocale(value: string | undefined | null): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? "");
}

export function directionOf(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}
