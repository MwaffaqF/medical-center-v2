"use server";

import { after } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/locales";
import { createWebsiteBooking } from "@/server/booking/book";
import { BookingError, type BookingErrorCode } from "@/server/booking/errors";
import { bookingRules, monthFreeTimes, type MonthFreeTimes } from "@/server/booking/free-times";
import { checkPublicSubmission, HONEYPOT_FIELD } from "@/server/booking/guard";
import { readBookingType, readDoctorId, readPreferredDate, readPreferredPeriod, readVisitor } from "@/server/booking/input";
import { createCallBackRequest } from "@/server/booking/requests";
import { findClinicBySlug } from "@/server/clinics/public";
import { notifyStaff } from "@/server/notifications/push";
import { env } from "@/server/env";
import { requestClientIp } from "@/server/lib/request-ip";
import { clinicPath } from "@/server/routing/urls";
import { BOOKING_COOKIE, BOOKING_COOKIE_MAX_AGE } from "@/server/booking/cookie";

/**
 * The public booking steps' server actions. The clinic is the one named by the website's address
 * (passed by the page), and only an active clinic takes bookings.
 */

export type BookingFormState = { error?: BookingErrorCode; field?: string } | undefined;
export type RequestFormState = { error?: BookingErrorCode; field?: string; referenceCode?: string } | undefined;

async function activeClinic(slug: string) {
  const clinic = await findClinicBySlug(String(slug));
  return clinic && clinic.status === "active" ? clinic : null;
}

function fields(fd: FormData): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const [key, value] of fd.entries()) if (typeof value === "string") raw[key] = value.slice(0, 2000);
  return raw;
}

function failure(error: unknown): { error: BookingErrorCode; field?: string } {
  if (error instanceof BookingError) return { error: error.code, field: error.field };
  console.error(error);
  return { error: "unknown" };
}

/** One month of a doctor's free times for the calendar step. */
export async function loadMonthAction(slug: string, doctorId: string, bookingType: string, month: string | null): Promise<MonthFreeTimes | null> {
  const clinic = await activeClinic(slug);
  if (!clinic) return null;
  try {
    return await monthFreeTimes(clinic.id, readDoctorId(doctorId), readBookingType(bookingType), typeof month === "string" ? month : null);
  } catch (error) {
    if (error instanceof BookingError) return null;
    throw error;
  }
}

/** Books the chosen time, then opens the confirmation page. */
export async function bookAction(slug: string, fd: FormData): Promise<BookingFormState> {
  const clinic = await activeClinic(slug);
  if (!clinic) return { error: "doctor_unavailable" };
  const raw = fields(fd);
  const locale = isLocale(raw.locale ?? "") ? (raw.locale as "ar" | "en") : clinic.defaultLocale;
  let id: string;
  try {
    const startAt = Number(raw.startAt);
    if (!Number.isSafeInteger(startAt) || startAt <= 0) throw new BookingError("slot_taken");
    const doctorId = readDoctorId(raw.doctorId);
    const bookingType = readBookingType(raw.bookingType);
    const { countryCode } = await bookingRules(clinic.id);
    const visitor = readVisitor(raw, countryCode);
    const ip = await requestClientIp();
    await checkPublicSubmission({ clinicId: clinic.id, phone: visitor.phone, ip, honeypot: raw[HONEYPOT_FIELD] || null, turnstileToken: raw["cf-turnstile-response"] || null });
    ({ id } = await createWebsiteBooking(clinic.id, { doctorId, bookingType, startAt, visitor }, ip));
    const bookingId = id;
    after(() => notifyStaff(clinic.id, { kind: "booking", id: bookingId }));
  } catch (error) {
    return failure(error);
  }
  (await cookies()).set(BOOKING_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: BOOKING_COOKIE_MAX_AGE,
  });
  redirect(clinicPath(clinic.slug, `/${locale}/book/done`));
}

/** "Request a call back" for a doctor with no fitting free time. */
export async function requestAction(slug: string, fd: FormData): Promise<RequestFormState> {
  const clinic = await activeClinic(slug);
  if (!clinic) return { error: "doctor_unavailable" };
  const raw = fields(fd);
  try {
    const doctorId = readDoctorId(raw.doctorId);
    const bookingType = readBookingType(raw.bookingType);
    const { countryCode } = await bookingRules(clinic.id);
    const visitor = readVisitor(raw, countryCode);
    const preferredDate = readPreferredDate(raw.preferredDate);
    const preferredPeriod = readPreferredPeriod(raw.preferredPeriod);
    const ip = await requestClientIp();
    await checkPublicSubmission({ clinicId: clinic.id, phone: visitor.phone, ip, honeypot: raw[HONEYPOT_FIELD] || null, turnstileToken: raw["cf-turnstile-response"] || null });
    const { id, referenceCode } = await createCallBackRequest(clinic.id, { doctorId, bookingType, preferredDate, preferredPeriod, visitor }, ip);
    after(() => notifyStaff(clinic.id, { kind: "request", id }));
    return { referenceCode };
  } catch (error) {
    return failure(error);
  }
}
