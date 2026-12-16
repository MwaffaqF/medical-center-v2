import type { ErrorKey } from "@/lib/form-state";

export type CashErrorCode = Extract<
  ErrorKey,
  | "not_found"
  | "invalid_input"
  | "invalid_transition"
  | "text_too_long"
  | "forbidden"
  | "date_invalid"
  | "amount_invalid"
  | "amount_over_balance"
  | "payment_not_allowed"
  | "day_closed"
  | "day_not_closed"
  | "day_in_future"
  | "void_reason_required"
  | "range_too_long"
>;

/** An expected refusal from the cash services; `code` is also the error text's key. */
export class CashError extends Error {
  constructor(readonly code: CashErrorCode) {
    super(code);
    this.name = "CashError";
  }
}

/** Maps the database's own refusals (raised by the Payment triggers) to a CashError, or null. */
export function cashErrorFromDb(error: unknown): CashError | null {
  const text = `${(error as { message?: string })?.message ?? ""} ${JSON.stringify((error as { meta?: unknown })?.meta ?? "")}`;
  if (text.includes("cash_day_closed")) return new CashError("day_closed");
  if (text.includes("payment_locked")) return new CashError("invalid_transition");
  if (text.includes("CashDayClosure_clinicId_date_key") || (text.includes("P2002") && text.includes("date"))) return new CashError("day_closed");
  return null;
}
