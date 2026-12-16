/** Expected refusals of the public booking forms. Each code has a text in messages/<locale>/booking.json under `errors`. */
export const BOOKING_ERROR_CODES = [
  "invalid_input",
  "name_invalid",
  "phone_invalid",
  "note_too_long",
  "consent_required",
  "date_invalid",
  "doctor_unavailable",
  "type_unavailable",
  "slot_taken",
  "bot_check_failed",
  "rate_limited",
  "unknown",
] as const;

export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number];

export class BookingError extends Error {
  constructor(
    readonly code: BookingErrorCode,
    /** The form field at fault, when there is one. */
    readonly field?: string,
  ) {
    super(code);
    this.name = "BookingError";
  }
}
