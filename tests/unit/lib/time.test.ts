import { describe, expect, it } from "vitest";
import { addDays, dayOfWeek, daysBetween, isValidDate, isValidTime, minutesToTime, timeToMinutes, todayIn, weekStart, zonedParts, zonedToUtc } from "@/lib/time";

const TZ = "Asia/Damascus";

describe("calendar helpers", () => {
  it("validates dates and times", () => {
    expect(isValidDate("2026-11-28")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("26-11-28")).toBe(false);
    expect(isValidTime("09:05")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("9:05")).toBe(false);
  });

  it("does date arithmetic across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-11-28", "2026-12-05")).toBe(7);
  });

  it("starts the week on Saturday", () => {
    expect(dayOfWeek("2026-11-28")).toBe(6); // Saturday
    expect(weekStart("2026-11-28")).toBe("2026-11-28");
    expect(weekStart("2026-12-04")).toBe("2026-11-28"); // Friday → previous Saturday
    expect(weekStart("2026-12-05")).toBe("2026-12-05");
  });

  it("converts minutes and times", () => {
    expect(timeToMinutes("16:30")).toBe(990);
    expect(minutesToTime(990)).toBe("16:30");
  });
});

describe("time zones", () => {
  it("Damascus is UTC+3", () => {
    const t = zonedToUtc("2026-11-28", "16:00", TZ);
    expect(new Date(t).toISOString()).toBe("2026-11-28T13:00:00.000Z");
    expect(zonedParts(t, TZ)).toMatchObject({ date: "2026-11-28", time: "16:00" });
  });

  it("handles the local date around midnight", () => {
    // 22:30 UTC on the 27th is 01:30 on the 28th in Damascus.
    expect(todayIn(TZ, Date.parse("2026-11-27T22:30:00Z"))).toBe("2026-11-28");
  });

  it("works across daylight-saving changes in other zones", () => {
    // Berlin: CET (+1) in winter, CEST (+2) in summer.
    expect(new Date(zonedToUtc("2026-01-15", "10:00", "Europe/Berlin")).toISOString()).toBe("2026-01-15T09:00:00.000Z");
    expect(new Date(zonedToUtc("2026-07-15", "10:00", "Europe/Berlin")).toISOString()).toBe("2026-07-15T08:00:00.000Z");
  });
});

