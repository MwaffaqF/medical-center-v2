import "server-only";
import { sessionInstant } from "@/lib/slots";
import { todayIn } from "@/lib/time";
import { BLOCKING_STATUSES } from "@/server/clinics/appointments";
import { scopedDb } from "@/server/db/client";

export type TodayDoctor = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  photoUrl: string | null;
  periods: { startMinutes: number; endMinutes: number }[];
  /** Appointments that hold a time today (pending, confirmed, arrived, done). */
  booked: number;
};

/** The dashboard's "Today": the doctors working today (open periods only), in order of their first period. */
export async function todayOverview(clinicId: string, timeZone: string, now: number = Date.now()) {
  const db = scopedDb(clinicId);
  const date = todayIn(timeZone, now);
  const [sessions, appointments] = await Promise.all([
    db.availabilitySession.findMany({
      where: { date, status: "open", doctor: { isActive: true } },
      orderBy: [{ startMinutes: "asc" }],
      select: { startMinutes: true, endMinutes: true, doctor: { select: { id: true, nameAr: true, nameEn: true, photoUrl: true } } },
    }),
    db.appointment.groupBy({
      by: ["doctorId"],
      where: {
        status: { in: [...BLOCKING_STATUSES] },
        startAt: { gte: new Date(sessionInstant(date, 0, timeZone)), lt: new Date(sessionInstant(date, 1440, timeZone)) },
      },
      _count: { _all: true },
    }),
  ]);
  const booked = new Map(appointments.map((a) => [a.doctorId, a._count._all]));
  const doctors = new Map<string, TodayDoctor>();
  for (const s of sessions) {
    const entry = doctors.get(s.doctor.id) ?? { ...s.doctor, periods: [], booked: booked.get(s.doctor.id) ?? 0 };
    entry.periods.push({ startMinutes: s.startMinutes, endMinutes: s.endMinutes });
    doctors.set(s.doctor.id, entry);
  }
  return { date, doctors: [...doctors.values()], bookedTotal: [...booked.values()].reduce((a, b) => a + b, 0) };
}
