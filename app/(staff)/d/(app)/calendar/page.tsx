import { CalendarClock, ChevronLeft, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { placeInLanes, visibleRange } from "@/components/reception/calendar-layout";
import { STATUS_BLOCK, STATUS_DOT } from "@/components/reception/status-style";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { APPOINTMENT_STATUSES } from "@/lib/appointments";
import { localized } from "@/lib/localized";
import { addDays, isValidDate, minutesToTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { requireClinicAccess } from "@/server/auth/guards";
import { clinicNow, dayCalendar } from "@/server/reception/appointments";
import { sectionPath } from "@/server/routing/urls";

/** Pixels per minute in the day grid (an hour is 72 px). */
const PX = 1.2;

export default async function CalendarPage({ searchParams }: PageProps<"/d/calendar">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;

  const now = clinicNow(clinic.timeZone);
  const today = now.date;
  const date = typeof params.date === "string" && isValidDate(params.date) ? params.date : today;
  const columns = await dayCalendar(clinic.id, date, clinic.timeZone);
  const range = visibleRange(columns.flatMap((c) => [...c.periods.map((p) => ({ start: p.startMinutes, end: p.endMinutes })), ...c.appointments.map((a) => ({ start: a.startMinutes, end: a.endMinutes }))]));
  const hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);
  const top = (m: number) => `${(Math.max(m, range.start) - range.start) * PX}px`;
  const height = (from: number, to: number) => `${Math.max((Math.min(to, range.end) - Math.max(from, range.start)) * PX, 18)}px`;
  const gridHeight = `${(range.end - range.start) * PX}px`;
  const nowMinutes = date === today ? now.minutes : null;

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dateLabel = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
  const calendarPath = sectionPath("staff", "/calendar");
  const href = (d: string) => `${calendarPath}?date=${d}`;

  return (
    <>
      <PageHeader
        title={t("calendar.title")}
        description={t("calendar.intro")}
        actions={
          <Button asChild variant="brand">
            <Link href={sectionPath("staff", `/appointments/new?date=${date}`)} data-testid="new-appointment">
              <Plus aria-hidden />
              {t("new.button")}
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:flex-row md:items-center md:justify-between">
        <p className="text-lg font-medium" data-testid="calendar-date">
          {dateLabel}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="icon">
            <Link href={href(addDays(date, -1))} aria-label={t("calendar.previous")} data-testid="calendar-previous">
              <ChevronRight aria-hidden className="ltr:hidden" />
              <ChevronLeft aria-hidden className="rtl:hidden" />
            </Link>
          </Button>
          <Button asChild variant={date === today ? "secondary" : "outline"}>
            <Link href={href(today)}>{t("calendar.today")}</Link>
          </Button>
          <Button asChild variant="outline" size="icon">
            <Link href={href(addDays(date, 1))} aria-label={t("calendar.next")} data-testid="calendar-next">
              <ChevronLeft aria-hidden className="ltr:hidden" />
              <ChevronRight aria-hidden className="rtl:hidden" />
            </Link>
          </Button>
          <form action={calendarPath} method="get" className="flex items-center gap-2">
            <label className="sr-only" htmlFor="calendar-date-input">
              {t("calendar.pickDate")}
            </label>
            <Input id="calendar-date-input" type="date" name="date" defaultValue={date} className="w-auto" />
            <Button type="submit" variant="outline">
              {t("calendar.go")}
            </Button>
          </form>
        </div>
      </div>

      {columns.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border bg-card p-6" data-testid="calendar-empty">
          <p className="text-muted-foreground">{t("calendar.empty")}</p>
          <Button asChild variant="outline">
            <Link href={sectionPath("staff", "/availability")}>
              <CalendarClock aria-hidden />
              {t("calendar.planAvailability")}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card" data-testid="calendar">
          <div className="flex min-w-full">
            {/* Hour marks */}
            <div aria-hidden className="sticky start-0 z-20 w-14 shrink-0 border-e bg-card">
              <div className="h-16 border-b" />
              <div className="relative" style={{ height: gridHeight }}>
                {hours.map((h) => (
                  <span key={h} className="absolute start-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums" style={{ top: top(h) }}>
                    {h < range.end ? minutesToTime(h) : ""}
                  </span>
                ))}
              </div>
            </div>

            {columns.map((doctor) => {
              const name = localized(locale, doctor.nameAr, doctor.nameEn);
              const placed = placeInLanes(doctor.appointments.map((a) => ({ ...a, start: a.startMinutes, end: a.endMinutes })));
              return (
                <section key={doctor.id} aria-label={name} className="min-w-48 flex-1 shrink-0 border-e last:border-e-0 sm:min-w-56" data-testid={`calendar-doctor-${doctor.id}`}>
                  <header className="sticky top-0 z-10 flex h-16 items-center gap-2 border-b bg-card px-3">
                    {doctor.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the clinic's own uploaded photo
                      <img src={doctor.photoUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-soft text-sm font-medium text-soft-foreground">
                        {name.replace(/^(د\.|Dr\.)\s*/, "").charAt(0)}
                      </span>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{name}</span>
                      <span className="text-xs text-muted-foreground">{t("calendar.count", { count: doctor.appointments.filter((a) => a.status !== "cancelled").length })}</span>
                    </div>
                    <Link
                      href={sectionPath("staff", `/appointments/new?doctor=${doctor.id}&date=${date}`)}
                      aria-label={t("new.addFor", { name })}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-wash"
                    >
                      <Plus aria-hidden className="size-4" />
                    </Link>
                  </header>
                  <div className="relative" style={{ height: gridHeight }}>
                    {hours.map((h) => (
                      <div key={h} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border/70" style={{ top: top(h) }} />
                    ))}
                    {doctor.periods.map((p) => (
                      <div
                        key={p.startMinutes}
                        aria-hidden
                        className={cn("absolute inset-x-0", p.status === "open" ? "bg-wash" : "bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--border)_6px_7px)]")}
                        style={{ top: top(p.startMinutes), height: height(p.startMinutes, p.endMinutes) }}
                        title={p.status === "closed" ? t("calendar.closed") : undefined}
                      />
                    ))}
                    {nowMinutes !== null && nowMinutes >= range.start && nowMinutes <= range.end ? (
                      <div aria-hidden className="absolute inset-x-0 z-[5] border-t-2 border-destructive" style={{ top: top(nowMinutes) }} />
                    ) : null}
                    {placed.map((a) => (
                      <Link
                        key={a.id}
                        href={sectionPath("staff", `/appointments/${a.id}`)}
                        data-testid={`calendar-appointment-${a.referenceCode}`}
                        data-status={a.status}
                        className={cn(
                          "absolute z-[6] flex flex-col overflow-hidden rounded-lg border-s-4 px-2 py-1 text-xs shadow-sm transition-shadow hover:z-10 hover:shadow-md focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
                          STATUS_BLOCK[a.status],
                        )}
                        style={{
                          top: top(a.startMinutes),
                          height: height(a.startMinutes, a.endMinutes),
                          insetInlineStart: `calc(${(a.lane / a.lanes) * 100}% + 2px)`,
                          width: `calc(${100 / a.lanes}% - 4px)`,
                        }}
                      >
                        <span className="flex items-center gap-1 font-medium">
                          <span className="tabular-nums">{minutesToTime(Math.max(0, Math.min(a.startMinutes, 1439)))}</span>
                          <span className="truncate">{a.patientName}</span>
                        </span>
                        <span className="flex items-center gap-1 truncate opacity-80">
                          {tb(a.bookingType)} · {t(`status.${a.status}`)}
                          {a.revisitFlag ? <TriangleAlert aria-label={t("panel.revisitFlag")} className="size-3 shrink-0" /> : null}
                          {a.isOverride ? <span className="rounded bg-black/10 px-1">{t("calendar.override")}</span> : null}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      <ul aria-label={t("calendar.legend")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
        {APPOINTMENT_STATUSES.map((s) => (
          <li key={s} className="inline-flex items-center gap-2">
            <span aria-hidden className={cn("size-2.5 rounded-full", STATUS_DOT[s])} />
            {t(`status.${s}`)}
          </li>
        ))}
      </ul>
    </>
  );
}
