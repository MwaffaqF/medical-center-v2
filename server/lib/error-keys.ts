import { AppointmentError } from "@/server/clinics/appointments";
import "server-only";
import { ZodError } from "zod";
import type { ErrorKey } from "@/lib/form-state";
import { AuthError, type AuthErrorCode } from "@/server/auth/errors";
import { ClinicAdminError, type ClinicAdminErrorCode } from "@/server/admin/clinics";
import { BrandingError } from "@/server/clinics/branding";
import { ClinicSettingsError } from "@/server/clinics/settings";
import { ContentError } from "@/server/clinics/content-fields";
import { AvailabilityError } from "@/server/clinics/availability";
import { ImageError } from "@/server/images/process";
import { PlatformSettingsError } from "@/server/platform/settings";
import { ReceptionError } from "@/server/reception/errors";
import { CashError } from "@/server/cash/errors";
import { StorageError } from "@/server/storage/storage";

export type { ErrorKey };

export const AUTH_ERROR_KEYS: Record<AuthErrorCode, ErrorKey> = {
  invalid_credentials: "invalid_credentials",
  rate_limited: "rate_limited",
  weak_password: "weak_password",
  same_password: "same_password",
  forbidden: "forbidden",
  invalid_code: "invalid_code",
};

export const CLINIC_ADMIN_ERROR_KEYS: Record<ClinicAdminErrorCode, ErrorKey> = {
  not_found: "not_found",
  name_required: "name_missing",
  slug_invalid: "slug_invalid",
  slug_taken: "slug_taken",
  email_invalid: "email_invalid",
  admin_account: "admin_account",
  already_member: "already_member",
  invalid_transition: "invalid_transition",
  reason_required: "reason_required",
  role_invalid: "invalid_input",
  self: "self_change",
  last_manager: "last_manager",
  reset_not_allowed: "reset_not_allowed",
  forbidden: "forbidden",
};

/**
 * Translatable message key for an expected failure. Unexpected errors are logged and reported as
 * "unknown", so raw codes and stack traces never reach the user.
 */
export function errorKeyFor(error: unknown): ErrorKey {
  if (error instanceof AuthError) return AUTH_ERROR_KEYS[error.code];
  if (error instanceof PlatformSettingsError) return error.code;
  if (error instanceof ClinicAdminError) return CLINIC_ADMIN_ERROR_KEYS[error.code];
  if (error instanceof ClinicSettingsError) return error.code;
  if (error instanceof BrandingError) return error.code;
  if (error instanceof ContentError) return error.code;
  if (error instanceof AvailabilityError) return error.code;
  if (error instanceof AppointmentError) return error.code;
  if (error instanceof ReceptionError) return error.code;
  if (error instanceof CashError) return error.code;
  if (error instanceof ImageError) return error.code;
  if (error instanceof StorageError) {
    console.error(error);
    return error.code;
  }
  if (error instanceof ZodError) return "invalid_input";
  console.error(error);
  return "unknown";
}
