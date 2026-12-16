import type { AppointmentStatus } from "@/generated/prisma/enums";

/**
 * Cash rules shared by the server and the pages (Plan 6). Payments are taken once the patient has
 * checked in (some clinics take the money before the visit) or after the visit is completed.
 */
export const PAYABLE_STATUSES = ["checked_in", "completed"] as const satisfies readonly AppointmentStatus[];

export const PAYMENT_NOTE_MAX = 300;
export const VOID_REASON_MAX = 300;

export function canTakePayment(status: AppointmentStatus | string): boolean {
  return (PAYABLE_STATUSES as readonly string[]).includes(status);
}

/** What is still owed: price minus what was paid, never below zero. Null when there is no price. */
export function balanceDue(price: number | null, paid: number): number | null {
  return price === null ? null : Math.max(price - paid, 0);
}
