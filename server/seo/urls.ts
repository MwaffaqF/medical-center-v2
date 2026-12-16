import "server-only";
import { LOCALES, type Locale } from "@/i18n/locales";
import { clinicUrl } from "@/server/routing/urls";

/** Absolute address of a page in each language, plus x-default (the clinic's default language). */
export function pageAlternates(clinic: { slug: string; defaultLocale: Locale }, path: string) {
  const canonical = Object.fromEntries(LOCALES.map((l) => [l, clinicUrl(clinic.slug, `/${l}${path}`)])) as Record<Locale, string>;
  return { canonical, languages: { ...canonical, "x-default": canonical[clinic.defaultLocale] } };
}

/**
 * An image address that works outside the site (link previews, schema.org). Stored photos are
 * already absolute; a local-development upload ("/api/dev-uploads/…") is made absolute on the
 * clinic's own host. Anything else is dropped.
 */
export function absoluteImage(slug: string, url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return new URL(url, clinicUrl(slug, "/")).toString();
  return null;
}

/** Text for a description: one line, at most `max` characters, cut at a word. */
export function clip(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
