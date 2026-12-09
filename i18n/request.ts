import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, PATH_LOCALE_HEADER, isLocale, type Locale } from "./locales";

/**
 * The page language: the clinic website's `/ar` or `/en` path segment (passed on by the proxy),
 * else the remembered choice (cookie), else Arabic.
 */
export async function currentLocale(): Promise<Locale> {
  const fromPath = (await headers()).get(PATH_LOCALE_HEADER);
  if (isLocale(fromPath)) return fromPath;
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(fromCookie) ? fromCookie : DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const locale = await currentLocale();
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
    timeZone: "Asia/Damascus",
    formats: { number: { latn: { numberingSystem: "latn" } } },
  };
});
