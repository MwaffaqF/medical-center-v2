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

/** Quick ranges for the appointments summary, from the clinic's today (YYYY-MM-DD). */
export function summaryRanges(today: string): Record<"today" | "last7" | "thisMonth" | "lastMonth", { from: string; to: string }> {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const monthStart = iso(new Date(Date.UTC(y, m - 1, 1)));
  return {
    today: { from: today, to: today },
    last7: { from: iso(new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000)), to: today },
    thisMonth: { from: monthStart, to: today },
    lastMonth: { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: iso(new Date(Date.UTC(y, m - 1, 0))) },
  };
}

/** A share (0–1) as a whole percent, e.g. 0.125 → "13%". */
export function percent(share: number | null): string | null {
  return share === null ? null : `${Math.round(share * 100)}%`;
}
