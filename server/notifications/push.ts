import "server-only";
import webpush from "web-push";
import { localized } from "@/lib/localized";
import ar from "@/messages/ar/notifications.json";
import en from "@/messages/en/notifications.json";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { sectionPath } from "@/server/routing/urls";

/**
 * Web push (Plan 5, Slice 5): a phone or computer that turned notifications on gets one when a
 * website booking or call-back request arrives. The platform's VAPID key pair is made on first use
 * and kept in PushKey. Only endpoints of the real browser push services are stored, so the server
 * never posts to an address a visitor chose.
 */

const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
const PUSH_HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"];
const NOTIFY_ROLES = ["manager", "receptionist"] as const;

export class PushInputError extends Error {
  constructor() {
    super("invalid_input");
    this.name = "PushInputError";
  }
}

/** True for an https address on one of the browser push services. */
export function isPushEndpoint(value: string): boolean {
  if (value.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** The platform's public VAPID key (the browser needs it to subscribe). Made on first use. */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const existing = await unscopedDb.pushKey.findUnique({ where: { id: "vapid" } });
  if (existing) return existing;
  const fresh = webpush.generateVAPIDKeys();
  // Two first requests at once: the second insert is skipped and both read the stored pair.
  await unscopedDb.pushKey.createMany({ data: [{ id: "vapid", ...fresh }], skipDuplicates: true });
  return unscopedDb.pushKey.findUniqueOrThrow({ where: { id: "vapid" } });
}

export type BrowserSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Reads a PushSubscription's JSON as the browser gives it; throws PushInputError otherwise. */
export function readSubscription(raw: unknown): BrowserSubscription {
  const value = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = value?.endpoint;
  const p256dh = value?.keys?.p256dh;
  const auth = value?.keys?.auth;
  if (typeof endpoint !== "string" || !isPushEndpoint(endpoint)) throw new PushInputError();
  if (typeof p256dh !== "string" || p256dh.length > 200 || !BASE64URL.test(p256dh)) throw new PushInputError();
  if (typeof auth !== "string" || auth.length > 100 || !BASE64URL.test(auth)) throw new PushInputError();
  return { endpoint, keys: { p256dh, auth } };
}

/** Turns push on for this browser and staff member (again: the same browser just refreshes its keys). */
export async function saveSubscription(clinicId: string, memberId: string, raw: unknown, userAgent: string | null): Promise<void> {
  const sub = readSubscription(raw);
  const db = scopedDb(clinicId);
  const data = { memberId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null };
  const existing = await db.pushSubscription.findFirst({ where: { endpoint: sub.endpoint }, select: { id: true } });
  if (existing) await db.pushSubscription.updateMany({ where: { id: existing.id }, data });
  else await db.pushSubscription.create({ data: { clinicId, endpoint: sub.endpoint, ...data } });
}

/** Turns push off for this browser. */
export async function removeSubscription(clinicId: string, memberId: string, endpoint: string): Promise<void> {
  await scopedDb(clinicId).pushSubscription.deleteMany({ where: { memberId, endpoint: endpoint.slice(0, 1000) } });
}

/** Whether this browser (by its endpoint) gets push for this member. */
export async function hasSubscription(clinicId: string, memberId: string, endpoint: string): Promise<boolean> {
  return (await scopedDb(clinicId).pushSubscription.count({ where: { memberId, endpoint: endpoint.slice(0, 1000) } })) > 0;
}

export type PushPayload = { title: string; body: string; url: string; tag: string };
export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
/** Sends one push; resolves with the push service's status code (rejects with `statusCode` on failure). */
export type PushSender = (target: PushTarget, payload: string) => Promise<unknown>;

async function defaultSender(): Promise<PushSender> {
  const { publicKey, privateKey } = await vapidKeys();
  const vapidDetails = { subject: `https://${env.ROOT_DOMAIN}`, publicKey, privateKey };
  return (target, payload) => webpush.sendNotification(target, payload, { vapidDetails, TTL: 60 * 60 * 12, urgency: "high" });
}

export type NewActivity = { kind: "booking" | "request"; id: string };

/** What the notification says. Patient names stay off lock screens: doctor and reference only. */
async function payloadFor(clinicId: string, activity: NewActivity): Promise<PushPayload | null> {
  const db = scopedDb(clinicId);
  const clinic = await unscopedDb.clinic.findUnique({ where: { id: clinicId }, select: { defaultLocale: true } });
  const locale = clinic?.defaultLocale === "en" ? "en" : "ar";
  const t = locale === "en" ? en.push : ar.push;
  const doctor = { select: { nameAr: true, nameEn: true } } as const;
  const row =
    activity.kind === "booking"
      ? await db.appointment.findFirst({ where: { id: activity.id }, select: { referenceCode: true, doctor } })
      : await db.bookingRequest.findFirst({ where: { id: activity.id }, select: { referenceCode: true, doctor } });
  if (!row) return null;
  const name = localized(locale, row.doctor.nameAr, row.doctor.nameEn);
  return {
    title: activity.kind === "booking" ? t.bookingTitle : t.requestTitle,
    body: `${name} · ${row.referenceCode}`,
    url: sectionPath("staff", activity.kind === "booking" ? `/appointments/${activity.id}` : "/requests"),
    tag: `${activity.kind}-${activity.id}`,
  };
}

/**
 * Tells the clinic's managers and receptionists about a new website booking or request. Never
 * throws: a booking must not fail because a phone is unreachable. Gone subscriptions (404/410) are
 * removed. Returns how many pushes were accepted.
 */
export async function notifyStaff(clinicId: string, activity: NewActivity, send?: PushSender): Promise<number> {
  try {
    const db = scopedDb(clinicId);
    const subs = await db.pushSubscription.findMany({
      where: { member: { role: { in: [...NOTIFY_ROLES] } } },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subs.length === 0) return 0;
    const payload = await payloadFor(clinicId, activity);
    if (!payload) return 0;
    const sender = send ?? (await defaultSender());
    const body = JSON.stringify(payload);
    const results = await Promise.allSettled(subs.map((s) => sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body)));
    const gone = subs.filter((_, i) => {
      const r = results[i];
      const code = r.status === "rejected" ? (r.reason as { statusCode?: number } | null)?.statusCode : undefined;
      return code === 404 || code === 410;
    });
    if (gone.length) await db.pushSubscription.deleteMany({ where: { id: { in: gone.map((s) => s.id) } } });
    return results.filter((r) => r.status === "fulfilled").length;
  } catch (error) {
    console.error("push: could not notify staff", error);
    return 0;
  }
}
