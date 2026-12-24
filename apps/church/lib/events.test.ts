import { describe, expect, it } from "vitest";
import { eventCount, type EventRow, monthWeeks, noAnswer, weekdayName, weeklyDays } from "./events";

const event: EventRow = {
  id: "1",
  branch_id: "b",
  name: "Watch Night",
  event_date: "2026-12-31",
  starts_at: "21:00:00",
  place: "Main hall",
  reading: null,
  note: null,
  audience: "everyone",
  department_id: null,
  department: null,
  cancelled: false,
  expected: 486,
  coming: 167,
  not_coming: 22,
};

describe("events", () => {
  it("counts who comes", () => {
    expect([eventCount(event), noAnswer(event)]).toEqual(["167 will come", 297]);
    expect(eventCount({ ...event, coming: 0 })).toBe("No answers yet");
    expect(eventCount({ ...event, coming: 0, audience: "people", expected: 1 })).toBe("1 person");
    expect(eventCount({ ...event, cancelled: true })).toBe("Cancelled");
  });

  it("finds the days of a weekly service", () => {
    // 23 December 2026 is a Wednesday.
    expect(weeklyDays(0, "2026-12-23", "2027-01-03")).toEqual(["2026-12-27", "2027-01-03"]);
    expect(weeklyDays(3, "2026-12-23", "2026-12-29")).toEqual(["2026-12-23"]);
    expect(weekdayName("2026-12-31")).toBe("Thursday");
  });

  it("lays out a month in whole weeks", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks.map((w) => w[0])).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    // A month that begins on a Monday, and one across the new year.
    expect(monthWeeks("2027-02").map((w) => w[0])[0]).toBe("2027-02-01");
    expect(monthWeeks("2026-12").at(-1)?.at(-1)).toBe("2027-01-03");
  });
});
