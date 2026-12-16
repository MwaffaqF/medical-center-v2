import { CalendarDays, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { primaryAction } from "@/lib/appointments";
import type { FormState } from "@/lib/form-state";
import { localized } from "@/lib/localized";
import { cn } from "@/lib/utils";
import { dayQueue } from "@/server/reception/appointments";
import { sectionPath } from "@/server/routing/urls";
import { QuickAction } from "./quick-action";
import { StatusBadge } from "./status-badge";

/** Dashboard home: today's appointments by time, each with its status and next step in one tap. */
export async function TodayQueue({
  clinicId,
  timeZone,
  date,
  locale,
  action,
}: {
  clinicId: string;
  timeZone: string;
  date: string;
  locale: Locale;
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const items = await dayQueue(clinicId, date, timeZone);
  return (
    <section data-reveal aria-labelledby="queue-title" className="overflow-hidden rounded-3xl border bg-card" data-testid="today-queue">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-5 sm:px-7">
        <div className="flex flex-col gap-0.5">
          <h2 id="queue-title" className="text-xl font-light">
            {t("queue.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("queue.help")}</p>
        </div>
        <Link href={sectionPath("staff", `/calendar?date=${date}`)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium hover:bg-wash">
          <CalendarDays aria-hidden className="size-4" />
          {t("queue.openCalendar")}
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-muted-foreground sm:px-7" data-testid="today-queue-empty">
          {t("queue.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y">
          {items.map((item) => {
            const next = primaryAction(item.status);
            const done = item.status === "cancelled" || item.status === "no_show";
            return (
              <li key={item.id} className={cn("flex items-center gap-3 px-5 py-3 sm:px-7", done && "opacity-60")} data-testid={`queue-${item.referenceCode}`}>
                <span className="w-12 shrink-0 font-medium tabular-nums">{item.time}</span>
                <Link
                  href={sectionPath("staff", `/appointments/${item.id}`)}
                  aria-label={t("queue.open", { name: item.patientName })}
                  className="flex min-w-0 flex-1 flex-col rounded-lg underline-offset-4 hover:underline"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{item.patientName}</span>
                    <StatusBadge status={item.status} label={t(`status.${item.status}`)} />
                    {item.revisitFlag ? <TriangleAlert aria-label={t("panel.revisitFlag")} className="size-4 text-warning" /> : null}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {localized(locale, item.doctor.nameAr, item.doctor.nameEn)} · {tb(item.bookingType)}
                  </span>
                </Link>
                {next ? <QuickAction id={item.id} name={next} label={t(`action.${next}`)} action={action} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
