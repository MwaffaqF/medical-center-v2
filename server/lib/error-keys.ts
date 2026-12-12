import "server-only";
import { ZodError } from "zod";
import type { ErrorKey } from "@/lib/form-state";
import { AuthError, type AuthErrorCode } from "@/server/auth/errors";
import { PlatformSettingsError } from "@/server/platform/settings";

export type { ErrorKey };

export const AUTH_ERROR_KEYS: Record<AuthErrorCode, ErrorKey> = {
  invalid_credentials: "invalid_credentials",
  rate_limited: "rate_limited",
  weak_password: "weak_password",
  same_password: "same_password",
  forbidden: "forbidden",
};

/**
 * Translatable message key for an expected failure. Unexpected errors are logged and reported as
 * "unknown", so raw codes and stack traces never reach the user.
 */
export function errorKeyFor(error: unknown): ErrorKey {
  if (error instanceof AuthError) return AUTH_ERROR_KEYS[error.code];
  if (error instanceof PlatformSettingsError) return error.code;
  if (error instanceof ZodError) return "invalid_input";
  console.error(error);
  return "unknown";
}
