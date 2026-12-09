/** Rules for a clinic's address (its subdomain, or its path segment in preview mode). */

/** Words that can never be a clinic address: platform sections and common infrastructure names. */
export const RESERVED_CLINIC_SLUGS: readonly string[] = [
  "admin",
  "staff",
  "www",
  "api",
  "app",
  "mail",
  "static",
  "assets",
  "_next",
];

/** Lowercase Latin letters, digits and single hyphens; 2–40 characters; no hyphen at either end. */
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?!-)){0,38}[a-z0-9]$/;

export function isValidClinicSlug(value: string): boolean {
  return SLUG_PATTERN.test(value) && !RESERVED_CLINIC_SLUGS.includes(value);
}
