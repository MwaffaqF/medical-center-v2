/**
 * After a website booking, this browser keeps the new appointment's id (an unguessable cuid) in an
 * http-only cookie for a day, so only it can open the confirmation page and its calendar file.
 */
export const BOOKING_COOKIE = "mc_booking";
export const BOOKING_COOKIE_MAX_AGE = 60 * 60 * 24;
