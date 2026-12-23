import { describe, expect, it } from "vitest";
import { type CalendarDate, monthOf, monthWeeks, moveMonth, onDay } from "./calendar";

const date = (title: string, starts_on: string, ends_on = starts_on): CalendarDate => ({
  id: title,
  title,
  kind: "event",
  starts_on,
  ends_on,
  starts_at: null,
  note: null,
});

describe("the calendar", () => {
  it("fills the weeks of a month from Monday to Sunday", () => {
    const december = monthWeeks("2026-12");
    expect(december).toHaveLength(5);
    expect(december[0]?.[0]).toBe("2026-11-30");
    expect(december[4]?.[6]).toBe("2027-01-03");
    // February 2027 starts on a Monday and ends on a Sunday.
    expect(monthWeeks("2027-02")).toHaveLength(4);
  });

  it("moves between years and ignores a wrong month in the address", () => {
    expect(moveMonth("2026-12", 1)).toBe("2027-01");
    expect(moveMonth("2027-01", -1)).toBe("2026-12");
    expect(monthOf("2026-13", "2026-12-23")).toBe("2026-12");
    expect(monthOf("2027-03", "2026-12-23")).toBe("2027-03");
  });

  it("shows a long event on each of its days", () => {
    const dates = [date("Sports day", "2026-12-15"), date("Exams", "2026-12-14", "2026-12-18")];
    expect(onDay(dates, "2026-12-15").map((d) => d.title)).toEqual(["Exams", "Sports day"]);
    expect(onDay(dates, "2026-12-18")).toHaveLength(1);
    expect(onDay(dates, "2026-12-19")).toHaveLength(0);
  });
});
