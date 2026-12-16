import type { ErrorKey } from "@/lib/form-state";

export type ReceptionErrorCode = Extract<ErrorKey, "not_found" | "invalid_transition" | "slot_taken" | "text_too_long" | "invalid_input" | "time_not_free" | "service_unavailable" | "name_missing" | "phone_invalid" | "date_invalid" | "time_invalid">;

/** An expected refusal from reception's services; `code` is also the error text's key. */
export class ReceptionError extends Error {
  constructor(readonly code: ReceptionErrorCode) {
    super(code);
    this.name = "ReceptionError";
  }
}
