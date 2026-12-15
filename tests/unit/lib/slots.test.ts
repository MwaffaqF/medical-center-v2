import { describe, expect, it } from "vitest";
import { computeSlots, fitsInSession, sessionInstant, type SlotSession } from "@/lib/slots";
import { zonedToUtc } from "@/lib/time";

const TZ = "Asia/Damascus";

describe("slot engine", () => {
  const session: SlotSession = { id: "s1", date: "2026-11-28", startMinutes: 16 * 60, endMinutes: 17 * 60, status: "open" };
  const now = Date.parse("2026-11-27T08:00:00Z");
  const rules = { timeZone: TZ, durationMinutes: 20, stepMinutes: 10, minLeadMinutes: 120, maxAdvanceDays: 30, now };
  const at = (time: string) => zonedToUtc("2026-11-28", time, TZ);

  it("steps through the session and only offers slots that fit", () => {
    const slots = computeSlots([session], [], rules);
    expect(slots.map((s) => s.time)).toEqual(["16:00", "16:10", "16:20", "16:30", "16:40"]);
    expect(slots[0]).toMatchObject({ sessionId: "s1", date: "2026-11-28", startAt: at("16:00"), endAt: at("16:20") });
  });

  it("skips times that overlap existing appointments (touching edges are fine)", () => {
    const busy = [{ startAt: at("16:20"), endAt: at("16:40") }];
    expect(computeSlots([session], busy, rules).map((s) => s.time)).toEqual(["16:00", "16:40"]);
  });

  it("uses the booking type's length", () => {
    expect(computeSlots([session], [], { ...rules, durationMinutes: 45 }).map((s) => s.time)).toEqual(["16:00", "16:10"]);
    expect(computeSlots([session], [], { ...rules, durationMinutes: 90 })).toEqual([]);
  });

  it("ignores closed sessions", () => {
    expect(computeSlots([{ ...session, status: "closed" }], [], rules)).toEqual([]);
  });

  it("applies the minimum notice and the booking window", () => {
    expect(computeSlots([session], [], { ...rules, now: at("15:00") })).toEqual([]);
    expect(computeSlots([session], [], { ...rules, now: at("14:15") }).map((s) => s.time)).toEqual(["16:20", "16:30", "16:40"]);
    const farAway = { ...rules, now: Date.parse("2026-10-01T08:00:00Z") };
    expect(computeSlots([session], [], farAway)).toEqual([]);
    expect(computeSlots([session], [], { ...farAway, maxAdvanceDays: null, minLeadMinutes: 0 })).toHaveLength(5);
  });

  it("sorts slots across sessions and days", () => {
    const later: SlotSession = { id: "s0", date: "2026-11-29", startMinutes: 9 * 60, endMinutes: 9 * 60 + 20, status: "open" };
    const slots = computeSlots([later, session], [], rules);
    expect(slots[0]!.date).toBe("2026-11-28");
    expect(slots.at(-1)).toMatchObject({ sessionId: "s0", time: "09:00" });
  });

  it("checks whether a range fits in a session", () => {
    expect(fitsInSession(session, at("16:40"), at("17:00"), TZ)).toBe(true);
    expect(fitsInSession(session, at("16:50"), at("17:10"), TZ)).toBe(false);
    expect(fitsInSession({ ...session, status: "closed" }, at("16:00"), at("16:20"), TZ)).toBe(false);
  });

  it("handles a session that runs to midnight", () => {
    expect(sessionInstant("2026-11-28", 1440, TZ)).toBe(zonedToUtc("2026-11-29", "00:00", TZ));
    const late: SlotSession = { ...session, startMinutes: 23 * 60 + 20, endMinutes: 1440 };
    expect(computeSlots([late], [], rules).map((s) => s.time)).toEqual(["23:20", "23:30", "23:40"]);
  });
});
