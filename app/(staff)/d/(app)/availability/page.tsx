import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CopyWeek } from "@/components/staff/availability/copy-week";
import { DaySessions } from "@/components/staff/availability/day-sessions";
import { LinkSelect } from "@/components/staff/availability/link-select";
import { Button } from "@/components/ui/button";
import { addDays, isValidDate, weekStart } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { freeTimes, listWeek, planningRules } from "@/server/clinics/availability";
import { BOOKING_TYPES, type BookingType, getDoctorServices } from "@/server/clinics/services";
import { listDoctors } from "@/server/clinics/doctors";
import { sectionPath } from "@/server/routing/urls";
import { copyWeekAction, createSessionAction, deleteSessionAction, setSessionStatusAction, updateSessionAction } from "../../actions";

export default async function AvailabilityPage({ searchParams }: PageProps<"/d/availability">) {
  const { clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const t = await getTranslations("staff.availability");
  const s = await getTranslations("staff.services");
  const locale = await getLocale();
  const [doctors, rules] = await Promise.all([listDoctors(clinic.id), planningRules(clinic.id)]);

  if (doctors.length === 0) {
    return (
      <>
        <h1 className="text-2xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("noDoctors")}</p>
        {member.role === "manager" ? (
          <Button asChild className="self-start">
            <Link href={sectionPath("staff", "/doctors/new")}>{t("addDoctor")}</Link>
          </Button>
        ) : null}
      </>
    );
  }

  const wanted = typeof params.doctor === "string" ? params.doctor : "";
  const doctor = doctors.find((d) => d.id === wanted) ?? doctors.find((d) => d.isActive) ?? doctors[0];
  const weekParam = typeof params.week === "string" && isValidDate(params.week) ? params.week : rules.today;
  const first = weekStart(weekParam);
  const [week, services] = await Promise.all([listWeek(clinic.id, doctor.id, first), getDoctorServices(clinic.id, doctor.id)]);
  const offered = services.filter((x) => x.isActive);
  const wantedType = BOOKING_TYPES.find((x) => x === params.type);
  const service = offered.find((x) => x.bookingType === wantedType) ?? offered[0] ?? services[0];
  const free = await freeTimes(clinic.id, doctor.id, week, service.durationMinutes);
  const href = (doctorId: string, weekDate: string, type?: BookingType) =>
    sectionPath("staff", `/availability?doctor=${encodeURIComponent(doctorId)}&week=${weekDate}${type ? `&type=${type}` : ""}`);

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dayName = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const range = new Intl.DateTimeFormat(tag, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const asDate = (d: string) => new Date(`${d}T12:00:00Z`);
  const name = (d: (typeof doctors)[number]) => (locale === "en" ? d.nameEn || d.nameAr : d.nameAr);

  return (
    <>
      <h1 className="text-2xl">{t("title")}</h1>
      <p className="max-w-3xl text-muted-foreground">{t("intro")}</p>
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row md:w-[32rem]">
          <div className="flex-1">
            <LinkSelect testId="planner-doctor" label={t("doctor")} value={doctor.id} options={doctors.map((d) => ({ id: d.id, name: name(d), href: href(d.id, first) }))} />
          </div>
          <div className="flex-1">
            <LinkSelect
              testId="planner-type"
              label={t("bookingType")}
              value={service.bookingType}
              options={(offered.length > 0 ? offered : services).map((x) => ({ id: x.bookingType, name: s(`types.${x.bookingType}`), href: href(doctor.id, first, x.bookingType) }))}
            />
          </div>
        </div>
        <nav className="flex flex-col gap-2" aria-label={t("thisWeek")}>
          <p className="text-sm font-medium" data-testid="planner-week">
            {range.formatRange(asDate(first), asDate(addDays(first, 6)))}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, addDays(first, -7), service.bookingType)}>
                <ChevronRight aria-hidden className="ltr:hidden" />
                <ChevronLeft aria-hidden className="rtl:hidden" />
                {t("previousWeek")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, rules.today, service.bookingType)}>{t("thisWeek")}</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, addDays(first, 7), service.bookingType)}>
                {t("nextWeek")}
                <ChevronLeft aria-hidden className="ltr:hidden" />
                <ChevronRight aria-hidden className="rtl:hidden" />
              </Link>
            </Button>
          </div>
        </nav>
      </div>
      {addDays(first, 6) >= rules.today ? (
        <CopyWeek
          key={`${doctor.id}-${first}`}
          doctorId={doctor.id}
          fromWeek={addDays(first, -7)}
          toWeek={first}
          doctorNames={Object.fromEntries(doctors.map((d) => [d.id, name(d)]))}
          dayNames={Object.fromEntries(week.map((d) => [d.date, dayName.format(asDate(d.date))]))}
          action={copyWeekAction}
        />
      ) : null}
      <p className="text-sm text-muted-foreground">{t("freeTimesHint", { type: s(`types.${service.bookingType}`), minutes: service.durationMinutes })}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="planner">
        {week.map((day) => (
          <DaySessions
            key={`${doctor.id}-${day.date}`}
            date={day.date}
            label={dayName.format(asDate(day.date))}
            isPast={day.date < rules.today}
            isToday={day.date === rules.today}
            doctorId={doctor.id}
            sessions={day.sessions}
            stepMinutes={rules.stepMinutes}
            freeTimes={free[day.date] ?? []}
            actions={{ create: createSessionAction, update: updateSessionAction, setStatus: setSessionStatusAction, remove: deleteSessionAction }}
          />
        ))}
      </div>
    </>
  );
}
