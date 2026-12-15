import "server-only";

/**
 * Small readers for the dashboard's content forms (specialties, doctors, ...). Each throws a
 * `ContentError` naming the field, so the form can mark it.
 */

export type ContentErrorCode = "name_missing" | "text_too_long" | "page_slug_invalid" | "page_slug_taken" | "number_invalid" | "invalid_input" | "not_found" | "in_use" | "primary_not_chosen" | "duration_invalid" | "price_invalid" | "template_empty" | "placeholder_unknown" | "doctor_has_appointments";

export class ContentError extends Error {
  constructor(
    readonly code: ContentErrorCode,
    readonly field?: string,
  ) {
    super(field ? `${code}:${field}` : code);
    this.name = "ContentError";
  }
}

export type Raw = Record<string, string | undefined>;

/** One line of text: spaces collapsed; empty means none. */
export function line(raw: Raw, field: string, max: number): string | null {
  const value = (raw[field] ?? "").trim().replace(/\s+/g, " ");
  if (value.length > max) throw new ContentError("text_too_long", field);
  return value || null;
}

/** Several lines of text: line breaks kept (at most one empty line in a row). */
export function paragraph(raw: Raw, field: string, max: number): string | null {
  const value = (raw[field] ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/[ \t]+/g, " "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (value.length > max) throw new ContentError("text_too_long", field);
  return value || null;
}

/** Whether a Prisma error is a unique-key clash (for example, an address already used). */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/** Before/after of the fields that changed, for the activity log. */
export function changes<T extends Record<string, unknown>>(current: T, next: Partial<T>) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const old = current[key];
    if (JSON.stringify(old) !== JSON.stringify(value)) {
      before[key] = old;
      after[key] = value;
    }
  }
  return { before, after, changed: Object.keys(after).length > 0 };
}

/** An optional whole number written with Latin or Arabic digits; empty means none. */
export function optionalWholeNumber(raw: Raw, field: string, min: number, max: number): number | null {
  const value = (raw[field] ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim()
    .replace(/[,،٬\s]/g, "");
  if (!value) return null;
  if (!/^\d{1,9}$/.test(value)) throw new ContentError("number_invalid", field);
  const n = Number(value);
  if (n < min || n > max) throw new ContentError("number_invalid", field);
  return n;
}
