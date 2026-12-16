import type { AppointmentStatus } from "@/generated/prisma/enums";

/**
 * Appointment lifecycle (design §2, ported from v1).
 *   pending ──► confirmed ──► checked_in ──► completed
 *      │            │               │
 *      │            └──► no_show    │
 *      └────────────┴───────────────┴──► cancelled
 * "reopen" brings a no-show or cancelled appointment back to confirmed (only if the time is still free).
 */
export const STATUS_ACTIONS = ["confirm", "check_in", "complete", "no_show", "cancel", "reopen"] as const;
export type StatusAction = (typeof STATUS_ACTIONS)[number];

export const APPOINTMENT_STATUSES = ["pending", "confirmed", "checked_in", "completed", "no_show", "cancelled"] as const satisfies readonly AppointmentStatus[];
/** The same names as the database's AppointmentStatus, for pages and components. */
export type AppointmentStatusName = (typeof APPOINTMENT_STATUSES)[number];

const TRANSITIONS: Record<StatusAction, { from: readonly AppointmentStatus[]; to: AppointmentStatus }> = {
  confirm: { from: ["pending"], to: "confirmed" },
  check_in: { from: ["pending", "confirmed"], to: "checked_in" },
  complete: { from: ["confirmed", "checked_in"], to: "completed" },
  no_show: { from: ["pending", "confirmed"], to: "no_show" },
  cancel: { from: ["pending", "confirmed", "checked_in"], to: "cancelled" },
  reopen: { from: ["no_show", "cancelled"], to: "confirmed" },
};

export function isStatusAction(value: unknown): value is StatusAction {
  return typeof value === "string" && (STATUS_ACTIONS as readonly string[]).includes(value);
}

/** The status after an action, or null if the action isn't allowed from the current status. */
export function nextStatus(current: AppointmentStatus, action: StatusAction): AppointmentStatus | null {
  const t = TRANSITIONS[action];
  return t.from.includes(current) ? t.to : null;
}

/** Actions available from a status, in the order the buttons show. */
export function availableActions(current: AppointmentStatus): StatusAction[] {
  return STATUS_ACTIONS.filter((a) => TRANSITIONS[a].from.includes(current));
}

/** The one action reception takes next from a status (the queue's quick button), if any. */
export function primaryAction(current: AppointmentStatus): StatusAction | null {
  if (current === "pending") return "confirm";
  if (current === "confirmed") return "check_in";
  if (current === "checked_in") return "complete";
  return null;
}

/** Statuses that hold the doctor's time. */
export function isBlockingStatus(status: AppointmentStatus): boolean {
  return status === "pending" || status === "confirmed" || status === "checked_in";
}

/** Longest cancel reason and internal note (the database checks these too). */
export const CANCEL_REASON_MAX = 500;
export const INTERNAL_NOTE_MAX = 2000;
