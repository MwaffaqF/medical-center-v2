import { addDays, minutesToTime, zonedParts, zonedToUtc } from "./time";

/**
 * Slot engine. Pure (no database), so the website and the dashboard compute the same free
 * times, and it is easy to test. Ported from v1; sessions here hold minutes from midnight.
 */

export type SlotSession = {
  id: string;
  date: string; // YYYY-MM-DD, clinic time zone
  startMinutes: number;
  endMinutes: number; // up to 1440 (midnight)
  status: "open" | "closed";
};

/** Existing appointments that occupy the doctor's time (pending, confirmed, checked in). */
export type BusyRange = { startAt: number; endAt: number };

export type SlotRules = {
  timeZone: string;
  durationMinutes: number;
  stepMinutes: number;
  /** Earliest start = now + minLeadMinutes (0 for reception). */
  minLeadMinutes: number;
  /** Latest start: within this many days from now (null = no limit, for reception). */
  maxAdvanceDays: number | null;
  now: number;
};

export type Slot = { sessionId: string; date: string; time: string; startAt: number; endAt: number };

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** The instant of `minutes` after local midnight on `date` (1440 = the next midnight). */
export function sessionInstant(date: string, minutes: number, timeZone: string): number {
  if (minutes >= 1440) return zonedToUtc(addDays(date, 1), "00:00", timeZone);
  return zonedToUtc(date, minutesToTime(minutes), timeZone);
}

export function computeSlots(sessions: SlotSession[], busy: BusyRange[], rules: SlotRules): Slot[] {
  const { timeZone, durationMinutes, stepMinutes, minLeadMinutes, maxAdvanceDays, now } = rules;
  if (durationMinutes <= 0 || stepMinutes <= 0) return [];
  const duration = durationMinutes * 60_000;
  const step = stepMinutes * 60_000;
  const earliest = now + minLeadMinutes * 60_000;
  const latest = maxAdvanceDays === null ? Number.POSITIVE_INFINITY : now + maxAdvanceDays * 86_400_000;

  const slots: Slot[] = [];
  for (const s of sessions) {
    if (s.status !== "open") continue;
    const sessionStart = sessionInstant(s.date, s.startMinutes, timeZone);
    const sessionEnd = sessionInstant(s.date, s.endMinutes, timeZone);
    for (let t = sessionStart; t + duration <= sessionEnd; t += step) {
      if (t < earliest || t > latest) continue;
      const end = t + duration;
      if (busy.some((b) => overlaps(t, end, b.startAt, b.endAt))) continue;
      slots.push({ sessionId: s.id, date: s.date, time: zonedParts(t, timeZone).time, startAt: t, endAt: end });
    }
  }
  return slots.sort((a, b) => a.startAt - b.startAt);
}

/** Does [startAt, endAt) fit entirely inside the open session? */
export function fitsInSession(session: SlotSession, startAt: number, endAt: number, timeZone: string): boolean {
  return (
    session.status === "open" &&
    startAt >= sessionInstant(session.date, session.startMinutes, timeZone) &&
    endAt <= sessionInstant(session.date, session.endMinutes, timeZone)
  );
}
