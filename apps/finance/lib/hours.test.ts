import { describe, expect, it } from "vitest";
import { minutesOf, timeText, typedTime } from "./hours";

describe("hours as people type them", () => {
  it.each([
    ["7:30", 450],
    ["07:05", 425],
    ["7.5", 450],
    ["7,5", 450],
    ["8", 480],
    [".25", 15],
    ["0:45", 45],
    ["24:00", 1440],
    ["1.33", 80],
  ])("reads %s", (typed, minutes) => {
    expect(minutesOf(typed)).toBe(minutes);
  });
  it.each(["", "0", "0:00", "7:60", "7:5", "abc", "-3", "7h", ".", "123", "1.234"])(
    "refuses %j",
    (typed) => {
      expect(minutesOf(typed)).toBeNull();
    },
  );
  it("writes them", () => {
    expect(typedTime(450)).toBe("7:30");
    expect(typedTime(5)).toBe("0:05");
    expect(timeText(450)).toBe("7 h 30 min");
    expect(timeText(480)).toBe("8 h");
    expect(timeText(45)).toBe("45 min");
  });
});
