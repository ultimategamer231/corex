import { describe, expect, it } from "vitest";
import { addDays, dayRange, isDay, nightsBetween, rangeWords, stayWords, weekday } from "./days";

describe("days", () => {
  it("counts nights over a month, a year and a leap day", () => {
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(nightsBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(dayRange("2027-01-30", 3)).toEqual(["2027-01-30", "2027-01-31", "2027-02-01"]);
    expect(weekday("2027-01-15")).toBe(5);
    expect(isDay("2027-13-01")).toBe(false);
  });

  it("writes them short", () => {
    expect(stayWords("2027-01-15", "2027-01-17")).toBe("Fri 15 to Sun 17 Jan, 2 nights");
    expect(stayWords("2027-01-31", "2027-02-01")).toBe("Sun 31 Jan to Mon 1 Feb, 1 night");
    expect(stayWords("2027-01-15", "2027-01-15", true)).toBe("Fri 15 Jan, day use");
    expect(rangeWords("2027-01-14", "2027-01-27")).toBe("14 to 27 January 2027");
    expect(rangeWords("2027-01-28", "2027-02-10")).toBe("28 January to 10 February 2027");
    expect(rangeWords("2027-12-28", "2028-01-10")).toBe("28 December 2027 to 10 January 2028");
  });
});
