import "server-only";

export type AuthErrorCode = "invalid_credentials" | "rate_limited" | "weak_password" | "same_password" | "forbidden" | "invalid_code";

/** Expected authentication failure. `code` is safe to map to a user-facing message. */
export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode) {
    super(code);
    this.name = "AuthError";
    this.code = code;
  }
}
