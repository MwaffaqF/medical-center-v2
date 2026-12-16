import { CalendarCheck, Globe, PhoneCall, TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { zonedParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { newestWebsiteActivity } from "@/server/booking/requests";

/**
 * Dashboard home: the newest website bookings and call-back requests, so reception sees them before
 * Plan 5's full reception screens. Self-contained: the page passes only the signed-in clinic.
 */
export async function NewBookings({ clinicId, timeZone, locale }: { clinicId: string; timeZone: string; locale: Locale }) {
  const t = await getTranslations("booking");
  const items = await newestWebsiteActivity(clinicId);
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dayFmt = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const day = (date: string) => dayFmt.format(new Date(`${date}T12:00:00Z`));
  const ago = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
  const since = (minutes: number) => {
    if (minutes < 60) return ago.format(-minutes, "minute");
    if (minutes < 1440) return ago.format(-Math.round(minutes / 60), "hour");
    return ago.format(-Math.round(minutes / 1440), "day");
  };

  return (
    <section data-reveal aria-labelledby="new-bookings-title" className="overflow-hidden rounded-3xl border bg-card" data-testid="new-bookings">
      <div className="flex items-start gap-3 border-b px-5 py-5 sm:px-7">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-soft text-soft-foreground">
          <Globe className="size-5" />
        </span>
        <div className="flex flex-col gap-0.5">
          <h2 id="new-bookings-title" className="text-xl font-light">
            {t("dashboard.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("dashboard.help")}</p>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-muted-foreground sm:px-7" data-testid="new-bookings-empty">
          {t("dashboard.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y">
          {items.map((item) => {
            const doctor = localized(locale, item.doctor.nameAr, item.doctor.nameEn);
            const when =
              item.kind === "booking"
                ? (() => {
                    const p = zonedParts(item.startAt.getTime(), timeZone);
                    return `${day(p.date)} · ${p.time}`;
                  })()
                : `${item.preferredDate ? day(item.preferredDate) : t("dashboard.anyDay")} · ${item.preferredPeriod === "any" ? t("request.any") : t(item.preferredPeriod)}`;
            return (
              <li key={`${item.kind}-${item.id}`} className="flex items-start gap-3 px-5 py-4 sm:px-7" data-testid={`new-${item.kind}-${item.referenceCode}`}>
                <span
                  aria-hidden
                  className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", item.kind === "booking" ? "bg-band text-band-foreground" : "bg-soft text-soft-foreground")}
                >
                  {item.kind === "booking" ? <CalendarCheck className="size-4" /> : <PhoneCall className="size-4" />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-x-2 font-medium">
                    <span className="truncate">{item.patientName}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                      {item.kind === "booking" ? t("dashboard.booking") : t("dashboard.request")} · {t(`dashboard.status.${item.status}` as "dashboard.status.new")}
                    </span>
                    {item.kind === "booking" && item.revisitFlag ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-normal text-destructive">
                        <TriangleAlert aria-hidden className="size-3" />
                        {t("dashboard.revisitFlag")}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {doctor} · {t(`types.${item.bookingType}`)} · <span dir="auto">{when}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <a href={`tel:${item.patientPhone}`} dir="ltr" aria-label={t("dashboard.call", { name: item.patientName })} className="inline-flex min-h-11 items-center rounded-full border px-3 font-medium tabular-nums hover:bg-muted">
                      {item.patientPhone}
                    </a>
                    <span className="text-muted-foreground">{since(item.ageMinutes)}</span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
