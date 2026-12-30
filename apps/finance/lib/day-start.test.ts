import { describe, expect, it } from "vitest";
import { dayStart, isDay } from "./day-start";

describe("dayStart", () => {
  it("knows when a day starts in Monrovia, Lagos, New York and Kathmandu", () => {
    expect(dayStart("2026-12-30", "Africa/Monrovia")).toBe("2026-12-30T00:00:00.000Z");
    expect(dayStart("2026-12-30", "Africa/Lagos")).toBe("2026-12-29T23:00:00.000Z");
    expect(dayStart("2026-07-01", "America/New_York")).toBe("2026-07-01T04:00:00.000Z");
    expect(dayStart("2026-07-01", "Asia/Kathmandu", 1)).toBe("2026-07-01T18:15:00.000Z");
  });
  it("is right on the days the clocks change", () => {
    expect(dayStart("2026-03-08", "America/New_York")).toBe("2026-03-08T05:00:00.000Z");
    expect(dayStart("2026-03-08", "America/New_York", 1)).toBe("2026-03-09T04:00:00.000Z");
  });
  it("tells a day from anything else in an address", () => {
    expect(isDay("2026-02-28")).toBe(true);
    for (const wrong of ["2026-02-30", "2026-13-01", "yesterday", "", undefined])
      expect(isDay(wrong)).toBe(false);
  });
});
