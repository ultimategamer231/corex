import { describe, expect, it } from "vitest";
import { minutes, overlapping, schoolDays } from "./timetable";

describe("timetable", () => {
  it("shows Saturday only when there are lessons on it", () => {
    expect(schoolDays([{ weekday: 1 }]).map((d) => d.name)).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
    ]);
    expect(schoolDays([{ weekday: 6 }])).toHaveLength(6);
  });

  it("finds a lesson time that overlaps, and lets times touch", () => {
    const times = [
      { id: "a", starts_at: "08:00:00", ends_at: "08:45:00" },
      { id: "b", starts_at: "08:45:00", ends_at: "09:30:00" },
    ];
    expect(minutes("08:45:00")).toBe(525);
    expect(overlapping(times, { starts_at: "09:30", ends_at: "10:15" })).toBeUndefined();
    expect(overlapping(times, { starts_at: "08:30", ends_at: "08:50" })?.id).toBe("a");
    expect(overlapping(times, { id: "a", starts_at: "08:00", ends_at: "08:40" })).toBeUndefined();
  });
});
