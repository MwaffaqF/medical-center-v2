import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { DaySessions } from "@/components/staff/availability/day-sessions";
import { DoctorPicker } from "@/components/staff/availability/doctor-picker";
import { Button } from "@/components/ui/button";
import { addDays, isValidDate, weekStart } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { listWeek, planningRules } from "@/server/clinics/availability";
import { listDoctors } from "@/server/clinics/doctors";
import { sectionPath } from "@/server/routing/urls";
import { createSessionAction, deleteSessionAction, setSessionStatusAction, updateSessionAction } from "../../actions";

export default async function AvailabilityPage({ searchParams }: PageProps<"/d/availability">) {
  const { clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const t = await getTranslations("staff.availability");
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
  const week = await listWeek(clinic.id, doctor.id, first);
  const href = (doctorId: string, weekDate: string) => sectionPath("staff", `/availability?doctor=${encodeURIComponent(doctorId)}&week=${weekDate}`);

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
        <div className="md:w-72">
          <DoctorPicker label={t("doctor")} value={doctor.id} options={doctors.map((d) => ({ id: d.id, name: name(d), href: href(d.id, first) }))} />
        </div>
        <nav className="flex flex-col gap-2" aria-label={t("thisWeek")}>
          <p className="text-sm font-medium" data-testid="planner-week">
            {range.formatRange(asDate(first), asDate(addDays(first, 6)))}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, addDays(first, -7))}>
                <ChevronRight aria-hidden className="ltr:hidden" />
                <ChevronLeft aria-hidden className="rtl:hidden" />
                {t("previousWeek")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, rules.today)}>{t("thisWeek")}</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={href(doctor.id, addDays(first, 7))}>
                {t("nextWeek")}
                <ChevronLeft aria-hidden className="ltr:hidden" />
                <ChevronRight aria-hidden className="rtl:hidden" />
              </Link>
            </Button>
          </div>
        </nav>
      </div>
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
            actions={{ create: createSessionAction, update: updateSessionAction, setStatus: setSessionStatusAction, remove: deleteSessionAction }}
          />
        ))}
      </div>
    </>
  );
}
