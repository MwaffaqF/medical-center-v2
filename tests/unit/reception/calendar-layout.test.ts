import { describe, expect, it } from "vitest";
import { placeInLanes, visibleRange } from "@/components/reception/calendar-layout";

describe("visibleRange", () => {
  it("is 08:00–20:00 at least, widened to whole hours", () => {
    expect(visibleRange([])).toEqual({ start: 480, end: 1200 });
    expect(visibleRange([{ start: 450, end: 1230 }])).toEqual({ start: 420, end: 1260 });
    expect(visibleRange([{ start: -30, end: 1500 }])).toEqual({ start: 0, end: 1440 });
  });
});

describe("placeInLanes", () => {
  it("keeps separate items in one lane", () => {
    const placed = placeInLanes([
      { id: "a", start: 540, end: 570 },
      { id: "b", start: 570, end: 600 },
    ]);
    expect(placed.map((p) => [p.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });

  it("puts overlapping items side by side, sharing the group's lane count", () => {
    const placed = placeInLanes([
      { id: "a", start: 540, end: 600 },
      { id: "b", start: 550, end: 580 },
      { id: "c", start: 585, end: 620 },
      { id: "d", start: 700, end: 730 },
    ]);
    expect(placed.map((p) => [p.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 1, 2],
      ["d", 0, 1],
    ]);
  });
});
