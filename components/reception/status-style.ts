import type { AppointmentStatusName as AppointmentStatus } from "@/lib/appointments";

/**
 * Status colours (design §9: they never change with the clinic's branding). Each status has a
 * badge style and a calendar block style, in light and dark.
 */
export const STATUS_BADGE: Record<AppointmentStatus, string> = {
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  confirmed: "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200",
  checked_in: "bg-violet-100 text-violet-900 dark:bg-violet-400/15 dark:text-violet-200",
  completed: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200",
  no_show: "bg-rose-100 text-rose-900 dark:bg-rose-400/15 dark:text-rose-200",
  cancelled: "bg-slate-100 text-slate-600 line-through dark:bg-slate-400/10 dark:text-slate-400",
};

export const STATUS_BLOCK: Record<AppointmentStatus, string> = {
  pending: "border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100",
  confirmed: "border-sky-600 bg-sky-50 text-sky-950 dark:bg-sky-950/60 dark:text-sky-100",
  checked_in: "border-violet-600 bg-violet-50 text-violet-950 dark:bg-violet-950/60 dark:text-violet-100",
  completed: "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100",
  no_show: "border-rose-600 bg-rose-50 text-rose-950 opacity-80 dark:bg-rose-950/50 dark:text-rose-100",
  cancelled: "border-slate-400 bg-slate-50 text-slate-500 opacity-70 dark:bg-slate-900/60 dark:text-slate-400",
};

/** A small dot per status, for the colour key. */
export const STATUS_DOT: Record<AppointmentStatus, string> = {
  pending: "bg-amber-500",
  confirmed: "bg-sky-600",
  checked_in: "bg-violet-600",
  completed: "bg-emerald-600",
  no_show: "bg-rose-600",
  cancelled: "bg-slate-400",
};
