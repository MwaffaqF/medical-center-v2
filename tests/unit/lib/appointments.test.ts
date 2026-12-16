import { describe, expect, it } from "vitest";
import { APPOINTMENT_STATUSES, STATUS_ACTIONS, availableActions, isBlockingStatus, nextStatus, primaryAction } from "@/lib/appointments";

describe("appointment lifecycle (ported from v1)", () => {
  it("follows pending → confirmed → checked_in → completed", () => {
    expect(nextStatus("pending", "confirm")).toBe("confirmed");
    expect(nextStatus("confirmed", "check_in")).toBe("checked_in");
    expect(nextStatus("pending", "check_in")).toBe("checked_in");
    expect(nextStatus("checked_in", "complete")).toBe("completed");
    expect(nextStatus("confirmed", "complete")).toBe("completed");
  });

  it("allows no-show only before arrival, and cancel until the visit is done", () => {
    expect(nextStatus("pending", "no_show")).toBe("no_show");
    expect(nextStatus("confirmed", "no_show")).toBe("no_show");
    expect(nextStatus("checked_in", "no_show")).toBeNull();
    expect(nextStatus("checked_in", "cancel")).toBe("cancelled");
    expect(nextStatus("completed", "cancel")).toBeNull();
  });

  it("reopens a no-show or a cancelled appointment as confirmed, nothing else", () => {
    expect(nextStatus("no_show", "reopen")).toBe("confirmed");
    expect(nextStatus("cancelled", "reopen")).toBe("confirmed");
    expect(nextStatus("completed", "reopen")).toBeNull();
    expect(nextStatus("confirmed", "reopen")).toBeNull();
  });

  it("completed is final", () => {
    expect(availableActions("completed")).toEqual([]);
  });

  it("lists the buttons for each status, every one a valid transition", () => {
    expect(availableActions("pending")).toEqual(["confirm", "check_in", "no_show", "cancel"]);
    expect(availableActions("confirmed")).toEqual(["check_in", "complete", "no_show", "cancel"]);
    expect(availableActions("checked_in")).toEqual(["complete", "cancel"]);
    for (const status of APPOINTMENT_STATUSES) {
      for (const action of STATUS_ACTIONS) expect(availableActions(status).includes(action)).toBe(nextStatus(status, action) !== null);
    }
  });

  it("offers one quick next step in the queue", () => {
    expect(primaryAction("pending")).toBe("confirm");
    expect(primaryAction("confirmed")).toBe("check_in");
    expect(primaryAction("checked_in")).toBe("complete");
    expect(primaryAction("cancelled")).toBeNull();
  });

  it("blocks the doctor's time only while pending, confirmed or arrived", () => {
    expect(APPOINTMENT_STATUSES.filter(isBlockingStatus)).toEqual(["pending", "confirmed", "checked_in"]);
  });
});
