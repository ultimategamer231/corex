import { describe, expect, it } from "vitest";
import { dayNames, weekNights } from "./rules";
import { floorName, roomNumbers, roomRuns } from "./rooms";

describe("room numbers", () => {
  it("reads runs, single numbers and names", () => {
    expect(roomNumbers("101-103, 112")).toEqual(["101", "102", "103", "112"]);
    expect(roomNumbers("001 to 003")).toEqual(["001", "002", "003"]);
    expect(roomNumbers("Annex 1, A-2")).toEqual(["Annex 1", "A-2"]);
  });

  it("refuses what is not a list of rooms", () => {
    for (const text of ["", " , ", "110-101", "1-500", "10;11", "x".repeat(12)])
      expect(roomNumbers(text), text).toBeNull();
  });

  it("writes them short again", () => {
    expect(roomRuns(["103", "101", "102", "9", "202", "203"])).toBe("9, 101 to 103, 202, 203");
  });
});

describe("words", () => {
  it("names floors and nights", () => {
    expect([0, 1, 2, 3, 4, 11, 21].map(floorName)).toEqual([
      "Ground floor",
      "1st floor",
      "2nd floor",
      "3rd floor",
      "4th floor",
      "11th floor",
      "21st floor",
    ]);
    expect(dayNames([6, 5])).toBe("Friday and Saturday");
    expect(dayNames([])).toBe("No nights");
    expect(weekNights([5, 6])).toBe("Sunday to Thursday");
  });
});
