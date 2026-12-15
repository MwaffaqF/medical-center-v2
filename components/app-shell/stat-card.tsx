import type { LucideIcon } from "lucide-react";
import { CountUp } from "@/components/site/count-up";
import { cn } from "@/lib/utils";

const TONES = {
  band: "bg-band text-band-foreground",
  soft: "bg-soft text-soft-foreground",
  accent: "bg-accent text-accent-foreground",
  outline: "bg-card text-wash-foreground ring-1 ring-border",
} as const;

/** A number on a dashboard home: a coloured icon tile, the number counting up, and what it counts. */
export function StatCard({
  icon: Icon,
  value,
  label,
  locale,
  tone = "soft",
  index = 0,
  testId,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
  locale: string;
  tone?: keyof typeof TONES;
  index?: number;
  testId?: string;
}) {
  return (
    <div
      data-reveal
      style={{ "--reveal-delay": `${index * 90}ms` } as React.CSSProperties}
      className="group flex flex-col items-start gap-3 rounded-3xl border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:gap-4 sm:p-5 transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-md"
    >
      <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl sm:size-12 transition-transform duration-300 group-hover:scale-105", TONES[tone])}>
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-2xl leading-tight font-light sm:text-3xl" data-testid={testId}>
          <CountUp value={value} locale={locale} />
        </span>
        <span className="text-xs leading-snug text-muted-foreground sm:text-sm">{label}</span>
      </span>
    </div>
  );
}
