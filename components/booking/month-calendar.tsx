"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Days of the week, Saturday first (the week starts on Saturday in Syria). */
const WEEK = [6, 0, 1, 2, 3, 4, 5];

function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/**
 * A month grid with the days that have free times marked. Arrows move within the booking window.
 * Keyboard: each day is a button in reading order, so Tab and Enter work as expected.
 */
export function MonthCalendar({
  month,
  firstMonth,
  lastMonth,
  freeCounts,
  selected,
  localeTag,
  loading,
  onMonth,
  onPick,
}: {
  month: string;
  firstMonth: string;
  lastMonth: string;
  freeCounts: Record<string, number>;
  selected: string | null;
  localeTag: string;
  loading: boolean;
  onMonth: (month: string) => void;
  onPick: (date: string) => void;
}) {
  const t = useTranslations("booking");
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = WEEK.indexOf(first.getUTCDay());
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const title = new Intl.DateTimeFormat(localeTag, { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const weekday = new Intl.DateTimeFormat(localeTag, { weekday: "narrow", timeZone: "UTC" });
  const longDay = new Intl.DateTimeFormat(localeTag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  // 2026-12-19 was a Saturday: build the column headings from that week.
  const headings = WEEK.map((_, i) => weekday.format(new Date(Date.UTC(2026, 11, 19 + i))));
  const hasAny = Object.keys(freeCounts).length > 0;

  return (
    <div className="flex flex-col gap-3" data-testid="booking-calendar">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onMonth(addMonths(month, -1))}
          disabled={month <= firstMonth || loading}
          aria-label={t("previousMonth")}
          className="flex size-11 items-center justify-center rounded-full border bg-card disabled:opacity-40"
        >
          <ChevronRight aria-hidden className="size-5 ltr:rotate-180" />
        </button>
        <p className="text-lg font-medium" aria-live="polite" data-testid="booking-month">
          {title}
        </p>
        <button
          type="button"
          onClick={() => onMonth(addMonths(month, 1))}
          disabled={month >= lastMonth || loading}
          aria-label={t("nextMonth")}
          className="flex size-11 items-center justify-center rounded-full border bg-card disabled:opacity-40"
        >
          <ChevronLeft aria-hidden className="size-5 ltr:rotate-180" />
        </button>
      </div>
      <div className={cn("grid grid-cols-7 gap-1 text-center transition-opacity", loading && "opacity-50")} aria-busy={loading}>
        {headings.map((h, i) => (
          <span key={i} aria-hidden className="pb-1 text-xs text-muted-foreground">
            {h}
          </span>
        ))}
        {cells.map((date, i) => {
          if (!date) return <span key={`blank-${i}`} />;
          const count = freeCounts[date] ?? 0;
          const label = longDay.format(new Date(`${date}T12:00:00Z`));
          const isSelected = date === selected;
          return (
            <button
              key={date}
              type="button"
              disabled={count === 0 || loading}
              onClick={() => onPick(date)}
              aria-pressed={isSelected}
              aria-label={count > 0 ? t("dayFree", { date: label, count }) : t("dayFull", { date: label })}
              data-testid={`day-${date}`}
              className={cn(
                "relative flex h-11 min-w-0 flex-col items-center justify-center rounded-2xl sm:h-12 text-sm tabular-nums transition-[background-color,transform] duration-150",
                count === 0 && "text-muted-foreground/60",
                count > 0 && !isSelected && "bg-soft font-medium text-soft-foreground hover:-translate-y-0.5 hover:bg-wash",
                isSelected && "bg-primary font-medium text-primary-foreground",
              )}
            >
              {Number(date.slice(8))}
              {count > 0 ? <span aria-hidden className={cn("absolute bottom-1.5 size-1 rounded-full", isSelected ? "bg-primary-foreground" : "bg-band")} /> : null}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">{hasAny || loading ? t("dayHint") : t("monthEmpty")}</p>
    </div>
  );
}
