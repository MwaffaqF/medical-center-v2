import "server-only";
import { scopedDb } from "@/server/db/client";

/**
 * The notification feed (Plan 5, Slice 5): website bookings and call-back requests from the last
 * 30 days. "Unread" means newer than the member's own `notificationsSeenAt`, so each staff member
 * clears their own bell.
 */

export const FEED_DAYS = 30;
const FEED_LIMIT = 60;
const DAY_MS = 86_400_000;

export type FeedItem = {
  kind: "booking" | "request";
  id: string;
  createdAt: Date;
  referenceCode: string;
  patientName: string;
  doctor: { nameAr: string; nameEn: string | null };
  /** Bookings: the appointment's start. */
  startAt: Date | null;
  /** Requests: the day asked for, if any. */
  preferredDate: string | null;
  unread: boolean;
};

async function seenAt(clinicId: string, memberId: string): Promise<Date | null> {
  const member = await scopedDb(clinicId).clinicMember.findFirst({ where: { id: memberId }, select: { notificationsSeenAt: true } });
  return member?.notificationsSeenAt ?? null;
}

/** Feed entries are created after this moment: the later of 30 days ago and the member's last look. */
function unreadSince(seen: Date | null, now: number): Date {
  const floor = new Date(now - FEED_DAYS * DAY_MS);
  return seen && seen > floor ? seen : floor;
}

/** The bell: how many new items, and when the newest arrived (the chime rings when it moves). */
export async function unreadSummary(clinicId: string, memberId: string, now: number = Date.now()): Promise<{ count: number; latest: number | null }> {
  const db = scopedDb(clinicId);
  const since = unreadSince(await seenAt(clinicId, memberId), now);
  const where = { createdAt: { gt: since } };
  const [bookings, requests, lastBooking, lastRequest] = await Promise.all([
    db.appointment.count({ where: { ...where, source: "website" } }),
    db.bookingRequest.count({ where }),
    db.appointment.findFirst({ where: { ...where, source: "website" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.bookingRequest.findFirst({ where, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  const times = [lastBooking?.createdAt.getTime(), lastRequest?.createdAt.getTime()].filter((t): t is number => t !== undefined);
  return { count: bookings + requests, latest: times.length ? Math.max(...times) : null };
}

/** The Notifications page: newest first, each marked unread or read for this member. */
export async function notificationFeed(clinicId: string, memberId: string, now: number = Date.now()): Promise<FeedItem[]> {
  const db = scopedDb(clinicId);
  const seen = await seenAt(clinicId, memberId);
  const where = { createdAt: { gt: new Date(now - FEED_DAYS * DAY_MS) } };
  const doctor = { select: { nameAr: true, nameEn: true } } as const;
  const patient = { select: { fullName: true } } as const;
  const [bookings, requests] = await Promise.all([
    db.appointment.findMany({
      where: { ...where, source: "website" },
      orderBy: { createdAt: "desc" },
      take: FEED_LIMIT,
      select: { id: true, createdAt: true, referenceCode: true, startAt: true, patient, doctor },
    }),
    db.bookingRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: FEED_LIMIT,
      select: { id: true, createdAt: true, referenceCode: true, preferredDate: true, patient, doctor },
    }),
  ]);
  const unread = (at: Date) => !seen || at > seen;
  const items: FeedItem[] = [
    ...bookings.map((b) => ({
      kind: "booking" as const,
      id: b.id,
      createdAt: b.createdAt,
      referenceCode: b.referenceCode,
      patientName: b.patient.fullName,
      doctor: b.doctor,
      startAt: b.startAt,
      preferredDate: null,
      unread: unread(b.createdAt),
    })),
    ...requests.map((r) => ({
      kind: "request" as const,
      id: r.id,
      createdAt: r.createdAt,
      referenceCode: r.referenceCode,
      patientName: r.patient.fullName,
      doctor: r.doctor,
      startAt: null,
      preferredDate: r.preferredDate,
      unread: unread(r.createdAt),
    })),
  ];
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, FEED_LIMIT);
}

/** "Mark all as read" for this member only. */
export async function markAllSeen(clinicId: string, memberId: string, now: number = Date.now()): Promise<void> {
  await scopedDb(clinicId).clinicMember.updateMany({ where: { id: memberId }, data: { notificationsSeenAt: new Date(now) } });
}
