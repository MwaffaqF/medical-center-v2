import type { AppointmentStatusName as AppointmentStatus } from "@/lib/appointments";
import { cn } from "@/lib/utils";
import { STATUS_BADGE } from "./status-style";

export function StatusBadge({ status, label, className, testId }: { status: AppointmentStatus; label: string; className?: string; testId?: string }) {
  return (
    <span data-status={status} data-testid={testId} className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_BADGE[status], className)}>
      {label}
    </span>
  );
}
