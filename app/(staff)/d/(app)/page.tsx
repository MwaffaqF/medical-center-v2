import { CalendarCheck, CalendarClock, Clock, Stethoscope } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { NewBookings } from "@/components/booking/new-bookings";
import { TodayQueue } from "@/components/reception/today-queue";
import { StatCard } from "@/components/app-shell/stat-card";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { minutesToTime } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { todayOverview, type TodayDoctor } from "@/server/clinics/today";
import { sectionPath } from "@/server/routing/urls";
import { changeAppointmentStatusAction } from "./appointments/actions";

/** The visible span of the day's timeline: whole hours around today's periods, at least 08:00–20:00. */
function daySpan(doctors: TodayDoctor[]): [number, number] {
  const periods = doctors.flatMap((d) => d.periods);
  const from = Math.min(480, ...periods.map((p) => Math.floor(p.startMinutes / 60) * 60));
  const to = Math.max(1200, ...periods.map((p) => Math.ceil(p.endMinutes / 60) * 60));
  return [from, to];
}

export default async function DashboardHome() {
  const { user, clinic, member } = await requireClinicAccess();
  const t = await getTranslations("staff");
  const locale = (await getLocale()) as Locale;
  const today = await todayOverview(clinic.id, clinic.timeZone);

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dateLabel = new Intl.DateTimeFormat(tag, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${today.date}T12:00:00Z`));
  const [from, to] = daySpan(today.doctors);
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).filter((_, i, all) => all.length <= 9 || i % 2 === 0);
  const pct = (m: number) => `${((m - from) / (to - from)) * 100}%`;
  const availability = sectionPath("staff", "/availability");

  return (
    <>
      <PageHeader
        title={t("welcome", { name: user.name })}
        description={
          <span data-testid="current-clinic">
            {t("roleIn", {
              role: t(`role.${member.role}`),
              clinic: localized(locale, clinic.nameAr, clinic.nameEn),
            })}
          </span>
        }
      />

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <StatCard icon={Stethoscope} tone="band" value={today.doctors.length} label={t("today.statDoctors")} locale={locale} testId="today-working" />
        <StatCard icon={CalendarCheck} tone="soft" value={today.bookedTotal} label={t("today.statBooked")} locale={locale} index={1} testId="today-booked" />
        <StatCard
          icon={Clock}
          tone="outline"
          value={today.doctors.reduce((n, d) => n + d.periods.length, 0)}
          label={t("today.statPeriods")}
          locale={locale}
          index={2}
        />
      </div>

      <section data-reveal aria-labelledby="today-title" className="overflow-hidden rounded-3xl border bg-card" data-testid="today">
        <div className="flex flex-wrap items-end justify-between gap-4 bg-band px-5 py-6 text-band-foreground sm:px-7">
          <div className="flex flex-col gap-1">
            <p className="text-sm opacity-85">{dateLabel}</p>
            <h2 id="today-title" className="text-2xl font-light">
              {t("today.title")}
            </h2>
          </div>
        </div>

        {today.doctors.length === 0 ? (
          <div className="flex flex-col items-start gap-3 px-5 py-8 sm:px-7" data-testid="today-empty">
            <p className="text-lg font-medium">{t("today.emptyTitle")}</p>
            <p className="max-w-prose text-muted-foreground">{t("today.emptyBody")}</p>
            <Link href={availability} className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground">
              <CalendarClock aria-hidden className="size-4" />
              {t("today.emptyAction")}
            </Link>
          </div>
        ) : (
          <div className="px-5 py-5 sm:px-7">
            {/* Hour marks shared by every doctor's row (wide screens). */}
            <div aria-hidden className="relative ms-[14rem] hidden h-5 text-xs text-muted-foreground md:block">
              {hours.map((h) => (
                <span key={h} className="absolute -translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: pct(h) }}>
                  {minutesToTime(h)}
                </span>
              ))}
            </div>
            <ul className="flex flex-col divide-y">
              {today.doctors.map((doctor) => (
                <li key={doctor.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:gap-0" data-testid={`today-doctor-${doctor.id}`}>
                  <div className="flex items-center gap-3 md:w-[14rem] md:shrink-0 md:pe-4">
                    {doctor.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the clinic's own uploaded photo
                      <img src={doctor.photoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-soft font-medium text-soft-foreground">
                        {localized(locale, doctor.nameAr, doctor.nameEn)
                          .replace(/^(د\.|Dr\.)\s*/, "")
                          .charAt(0)}
                      </span>
                    )}
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{localized(locale, doctor.nameAr, doctor.nameEn)}</span>
                      <span className="text-xs text-muted-foreground">{t("today.booked", { count: doctor.booked })}</span>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col gap-2">
                    <div aria-hidden className="relative hidden h-3 rounded-full bg-muted md:block">
                      {doctor.periods.map((p) => (
                        <span
                          key={p.startMinutes}
                          className="bar-grow absolute inset-y-0 rounded-full bg-band"
                          style={{
                            insetInlineStart: pct(p.startMinutes),
                            width: `calc(${pct(p.endMinutes)} - ${pct(p.startMinutes)})`,
                          }}
                        />
                      ))}
                    </div>
                    <ul className="flex flex-wrap gap-2 text-sm md:text-xs md:text-muted-foreground">
                      {doctor.periods.map((p) => (
                        <li
                          key={p.startMinutes}
                          className="rounded-full bg-soft px-3 py-1 text-soft-foreground md:bg-transparent md:p-0 md:text-muted-foreground"
                        >
                          {t("today.period", {
                            start: minutesToTime(p.startMinutes),
                            end: minutesToTime(p.endMinutes),
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
            <Link href={availability} className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline">
              <CalendarClock aria-hidden className="size-4 text-muted-foreground" />
              {t("today.plan")}
            </Link>
          </div>
        )}
      </section>

      {member.role !== "doctor" ? <TodayQueue clinicId={clinic.id} timeZone={clinic.timeZone} date={today.date} locale={locale} action={changeAppointmentStatusAction} /> : null}

      <NewBookings clinicId={clinic.id} timeZone={clinic.timeZone} locale={locale} />
    </>
  );
}
