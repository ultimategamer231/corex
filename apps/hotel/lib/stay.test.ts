import { describe, expect, it } from "vitest";
import {
  calendarFile,
  lastMonth,
  monthDays,
  nextMonth,
  peopleWords,
  stayFrom,
  tapDay,
} from "./stay";

describe("the stay in the address of the booking page", () => {
  it("takes real days and sensible numbers only", () => {
    expect(stayFrom({ from: "2027-02-05", until: "2027-02-07", adults: "3" })).toEqual({
      from: "2027-02-05",
      until: "2027-02-07",
      adults: 3,
      children: 0,
    });
    expect(stayFrom({ from: "2027-02-05", until: "2027-02-05" })).toBeNull();
    expect(stayFrom({ from: "x", until: "2027-02-05" })).toBeNull();
    expect(stayFrom({ from: "2027-02-05", until: "2027-02-06", adults: "-4" })?.adults).toBe(2);
  });
  it("says who comes", () => {
    expect(peopleWords({ adults: 1, children: 0 })).toBe("1 adult");
    expect(peopleWords({ adults: 2, children: 1 })).toBe("2 adults, 1 child");
  });
});

describe("the calendar", () => {
  it("has weeks from Monday", () => {
    const february = monthDays("2027-02");
    expect(february[0]).toBe("2027-02-01");
    expect(february).toHaveLength(28);
    const january = monthDays("2027-01");
    expect(january.indexOf("2027-01-01")).toBe(4);
    expect(january.length % 7).toBe(0);
  });
  it("goes from month to month over the new year", () => {
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(lastMonth("2027-01")).toBe("2026-12");
  });
  it("takes the first tap as arrival and the second as leaving", () => {
    const first = tapDay({ from: null, until: null }, "2027-02-05");
    expect(first).toEqual({ from: "2027-02-05", until: null });
    const both = tapDay(first, "2027-02-07");
    expect(both).toEqual({ from: "2027-02-05", until: "2027-02-07" });
    expect(tapDay(both, "2027-02-10")).toEqual({ from: "2027-02-10", until: null });
    expect(tapDay(first, "2027-02-03")).toEqual({ from: "2027-02-03", until: null });
    expect(tapDay(first, "2027-02-05")).toEqual({ from: "2027-02-05", until: null });
  });
});

describe("the file for the phone's calendar", () => {
  const file = calendarFile({
    id: "1",
    title: "Sample Guesthouse, Deluxe",
    from: "2027-02-05",
    until: "2027-02-07",
    text: "Booking SG-1001; arrive from 14:00\nLeave until 12:00. ".repeat(3),
    place: "Congo Town, Monrovia",
    stamp: new Date("2027-01-15T14:20:00.123Z"),
  });
  it("covers the day of leaving, and escapes what the guest cannot see", () => {
    expect(file).toContain("DTSTART;VALUE=DATE:20270205\r\nDTEND;VALUE=DATE:20270208");
    expect(file).toContain("SUMMARY:Sample Guesthouse\\, Deluxe");
    expect(file).toContain("DTSTAMP:20270115T142000Z");
    expect(file.split("\r\n").every((line) => line.length <= 75)).toBe(true);
  });
});
