/** Addresses of pages inside a clinic website (a specialty, a doctor): /specialties/{slug}. */

/** Lowercase Latin letters, digits and single hyphens; 2–60 characters; no hyphen at either end. */
const PAGE_SLUG = /^[a-z0-9](?:[a-z0-9]|-(?!-)){0,58}[a-z0-9]$/;

export function isValidPageSlug(value: string): boolean {
  return PAGE_SLUG.test(value);
}

/** A page address made from an English name ("Dr. Lama Al-Ahmad" → "dr-lama-al-ahmad"); "" if none can be made. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}
