import { describe, expect, it } from "vitest";
import { clock, eventDetail, greeting, hourIn, levelRows, longDay, nextLessonDay } from "./home";

describe("the dashboard's words", () => {
  it("greets by the hour in the school's time zone", () => {
    expect([0, 11, 12, 16, 17, 23].map(greeting)).toEqual([
      "Good morning",
      "Good morning",
      "Good afternoon",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]);
    const midnight = new Date("2026-12-08T00:30:00Z");
    expect(hourIn("Africa/Monrovia", midnight)).toBe(0);
    expect(hourIn("America/New_York", midnight)).toBe(19);
  });

  it("writes days, times and events in full words", () => {
    expect(longDay("2026-12-08")).toBe("Tuesday 8 December 2026");
    expect([clock("00:05:00"), clock("12:00:00"), clock("14:30:00")]).toEqual([
      "12:05 am",
      "12:00 pm",
      "2:30 pm",
    ]);
    const event = { starts_on: "2026-12-12", ends_on: "2026-12-12", starts_at: null, note: null };
    expect(
      eventDetail({ ...event, starts_at: "10:00:00", note: "School hall." }, "2026-12-08"),
    ).toBe("Saturday, 10:00 am. School hall.");
    expect(eventDetail(event, "2026-12-12")).toBe("Today.");
    const week = { ...event, starts_on: "2026-12-14", ends_on: "2026-12-18" };
    expect(eventDetail(week, "2026-12-08")).toBe("Monday to Friday 18 Dec.");
    expect(eventDetail(week, "2026-12-15")).toBe("Until 18 Dec.");
  });

  it("finds the next day with lessons, past weekends and holidays", () => {
    const days = new Set([1, 5]);
    expect(nextLessonDay("2026-12-21", days, [])).toBe("2026-12-21");
    const christmas = [{ starts_on: "2026-12-25", ends_on: "2026-12-25" }];
    expect(nextLessonDay("2026-12-23", days, christmas)).toBe("2026-12-28");
    expect(nextLessonDay("2026-12-23", new Set(), [])).toBeNull();
  });
});

describe("students by level", () => {
  const levels = ["ABC", "K-I", "K-II", ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)];

  it("adds a large school up per division", () => {
    expect(levelRows(levels.map((name) => ({ name, students: 10 })))).toEqual([
      { label: "Kindergarten", detail: "ABC, K-I and K-II", value: 30 },
      { label: "Elementary", detail: "Grades 1 to 6", value: 60 },
      { label: "Junior High", detail: "Grades 7 to 9", value: 30 },
      { label: "Senior High", detail: "Grades 10 to 12", value: 30 },
    ]);
  });

  it("keeps a small school per level", () => {
    expect(levelRows([{ name: "Grade 7", students: 4 }])).toEqual([{ label: "Grade 7", value: 4 }]);
  });
});
