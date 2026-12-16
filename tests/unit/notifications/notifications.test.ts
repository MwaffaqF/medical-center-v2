import { beforeEach, describe, expect, it, vi } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { markAllSeen, notificationFeed, unreadSummary } from "@/server/notifications/feed";
import { isPushEndpoint, notifyStaff, readSubscription, saveSubscription, vapidKeys, type PushSender } from "@/server/notifications/push";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics, makeDoctor, makePatient } from "@/tests/setup/factories";

beforeEach(truncateAll);

const NOW = Date.UTC(2027, 2, 10, 9, 0);
const MIN = 60_000;
const DAY = 86_400_000;
const KEYS = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
const FCM = "https://fcm.googleapis.com/fcm/send/abc123";

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const member = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  const doctor = await makeDoctor(clinic.id);
  const patient = await makePatient(clinic.id, { fullName: "سعاد" });
  let n = 0;
  const booking = (createdAt: number, source: "website" | "phone" = "website") => {
    n++;
    const startAt = new Date(NOW + DAY + n * 30 * MIN);
    return unscopedDb.appointment.create({
      data: {
        clinicId: clinic.id,
        referenceCode: `BK-${n}`,
        patientId: patient.id,
        doctorId: doctor.id,
        bookingType: "visit",
        startAt,
        endAt: new Date(startAt.getTime() + 30 * MIN),
        source,
        createdAt: new Date(createdAt),
      },
    });
  };
  const request = (createdAt: number) => {
    n++;
    return unscopedDb.bookingRequest.create({
      data: { clinicId: clinic.id, referenceCode: `RQ-${n}`, patientId: patient.id, doctorId: doctor.id, bookingType: "visit", createdAt: new Date(createdAt) },
    });
  };
  return { clinic, other, member, doctor, booking, request };
}

describe("notification feed", () => {
  it("counts website bookings and requests from the last 30 days, not reception's own bookings", async () => {
    const { clinic, member, booking, request } = await setup();
    await booking(NOW - 5 * MIN);
    await booking(NOW - 4 * MIN, "phone");
    await request(NOW - 2 * MIN);
    await booking(NOW - 31 * DAY);
    expect(await unreadSummary(clinic.id, member.id, NOW)).toEqual({ count: 2, latest: NOW - 2 * MIN });
    const feed = await notificationFeed(clinic.id, member.id, NOW);
    expect(feed.map((i) => [i.kind, i.unread])).toEqual([
      ["request", true],
      ["booking", true],
    ]);
  });

  it("mark all as read clears this member's bell only; newer items are unread again", async () => {
    const { clinic, member, booking, request } = await setup();
    const receptionist = await unscopedDb.user.create({ data: { name: "R", email: "r@example.test", passwordHash: "x" } });
    const other = await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: receptionist.id, role: "receptionist" } });
    await booking(NOW - 5 * MIN);
    await markAllSeen(clinic.id, member.id, NOW);
    expect((await unreadSummary(clinic.id, member.id, NOW)).count).toBe(0);
    expect((await unreadSummary(clinic.id, other.id, NOW)).count).toBe(1);
    expect((await notificationFeed(clinic.id, member.id, NOW))[0]?.unread).toBe(false);
    await request(NOW + MIN);
    expect((await unreadSummary(clinic.id, member.id, NOW + 2 * MIN)).count).toBe(1);
  });

  it("never shows another clinic's activity", async () => {
    const { other, booking } = await setup();
    await booking(NOW - MIN);
    const otherMember = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
    expect((await unreadSummary(other.id, otherMember.id, NOW)).count).toBe(0);
    expect(await notificationFeed(other.id, otherMember.id, NOW)).toEqual([]);
  });
});

describe("web push", () => {
  it("accepts only the browser push services", () => {
    expect(isPushEndpoint(FCM)).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QG")).toBe(true);
    expect(isPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(false);
    expect(isPushEndpoint("https://evil.example/fcm.googleapis.com")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isPushEndpoint("https://notify.windows.com/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("https://user@fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(() => readSubscription({ endpoint: FCM, keys: { p256dh: "bad key!", auth: KEYS.auth } })).toThrow();
    expect(readSubscription({ endpoint: FCM, keys: KEYS })).toEqual({ endpoint: FCM, keys: KEYS });
  });

  it("makes one VAPID key pair and keeps it", async () => {
    const [a, b] = await Promise.all([vapidKeys(), vapidKeys()]);
    expect(a.publicKey).toBe(b.publicKey);
    expect(a.publicKey.length).toBeGreaterThan(40);
    expect((await vapidKeys()).privateKey).toBe(a.privateKey);
    expect(await unscopedDb.pushKey.count()).toBe(1);
  });

  it("saves one row per browser, sends to managers and reception, and drops gone subscriptions", async () => {
    const { clinic, member, doctor, booking } = await setup();
    await saveSubscription(clinic.id, member.id, { endpoint: FCM, keys: KEYS }, "UA");
    await saveSubscription(clinic.id, member.id, { endpoint: FCM, keys: KEYS }, "UA 2");
    expect(await unscopedDb.pushSubscription.count()).toBe(1);
    // A doctor's own browser does not get website bookings.
    const doctorUser = await unscopedDb.user.create({ data: { name: "D", email: "d@example.test", passwordHash: "x" } });
    const doctorMember = await unscopedDb.clinicMember.create({ data: { clinicId: clinic.id, userId: doctorUser.id, role: "doctor" } });
    await saveSubscription(clinic.id, doctorMember.id, { endpoint: "https://updates.push.services.mozilla.com/wpush/v2/doc", keys: KEYS }, null);
    const gone = "https://web.push.apple.com/gone";
    await saveSubscription(clinic.id, member.id, { endpoint: gone, keys: KEYS }, null);

    const b = await booking(NOW);
    const send = vi.fn<PushSender>(async (target) => {
      if (target.endpoint === gone) throw Object.assign(new Error("gone"), { statusCode: 410 });
      return { statusCode: 201 };
    });
    expect(await notifyStaff(clinic.id, { kind: "booking", id: b.id }, send)).toBe(1);
    expect(send.mock.calls.map(([t]) => t.endpoint).sort()).toEqual([FCM, gone].sort());
    const payload = JSON.parse(send.mock.calls[0]![1]);
    expect(payload.title).toBe("حجز جديد من الموقع");
    expect(payload.body).toContain(b.referenceCode);
    expect(payload.body).not.toContain("سعاد");
    expect(payload.url).toContain(`/appointments/${b.id}`);
    expect(await unscopedDb.pushSubscription.findMany({ select: { endpoint: true }, orderBy: { endpoint: "asc" } })).toEqual([
      { endpoint: FCM },
      { endpoint: "https://updates.push.services.mozilla.com/wpush/v2/doc" },
    ]);
    expect(doctor.id).toBeTruthy();
  });

  it("never throws, and does nothing for another clinic's item", async () => {
    const { clinic, other, member, booking } = await setup();
    await saveSubscription(clinic.id, member.id, { endpoint: FCM, keys: KEYS }, null);
    const b = await booking(NOW);
    const failing = vi.fn<PushSender>(async () => {
      throw new Error("network");
    });
    expect(await notifyStaff(clinic.id, { kind: "booking", id: b.id }, failing)).toBe(0);
    expect(await unscopedDb.pushSubscription.count()).toBe(1);
    const send = vi.fn<PushSender>(async () => ({}));
    const otherMember = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } });
    await saveSubscription(other.id, otherMember.id, { endpoint: "https://web.push.apple.com/other", keys: KEYS }, null);
    expect(await notifyStaff(other.id, { kind: "booking", id: b.id }, send)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});
