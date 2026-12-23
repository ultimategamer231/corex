import { describe, expect, it } from "vitest";
import { classProgress, dayAgo, gradeFlags, sheetStatus, sheetSummary } from "./grade-check";

describe("grade sheets to approve", () => {
  it("points at large changes and grades below the pass mark", () => {
    expect(gradeFlags({ grade: 77, before: 94 }, 70).map((f) => f.text)).toEqual([
      "Down 17 points",
    ]);
    expect(gradeFlags({ grade: 8, before: 82 }, 70).map((f) => f.text)).toEqual([
      "Down 74 points",
      "Below 70",
    ]);
    expect(gradeFlags({ grade: 90, before: 75 }, 70).map((f) => f.text)).toEqual(["Up 15 points"]);
    expect(gradeFlags({ grade: 70, before: 84 }, 70)).toEqual([]);
    expect(gradeFlags({ grade: 95, before: null }, 70)).toEqual([]);
    expect(gradeFlags({ grade: null, before: 80 }, 70)).toEqual([]);
  });

  it("adds a sheet up", () => {
    const rows = [
      { grade: 60, before: 80 },
      { grade: 80, before: null },
      { grade: null, before: 90 },
    ];
    expect(sheetSummary(rows, 70)).toEqual({
      average: 70,
      averageBefore: 85,
      below: 1,
      changed: 1,
      missing: 1,
    });
    expect(sheetSummary([], 70).average).toBeNull();
  });

  it("names statuses the way people do", () => {
    expect(sheetStatus("draft", "Check row 3")).toBe("sent_back");
    expect(sheetStatus("draft", null)).toBe("draft");
    expect(sheetStatus("locked")).toBe("locked");
    expect(sheetStatus(null)).toBe("not started");
    expect(classProgress(["locked", "locked"]).label).toBe("Published");
    expect(classProgress(["locked", "submitted", "draft"]).label).toBe("1 to approve");
    expect(classProgress(["locked", "draft"]).label).toBe("1 of 2 published");
    expect(classProgress(["draft", "not started"]).label).toBe("Started");
    expect(classProgress(["not started"]).label).toBe("Not started");
    expect(classProgress([]).label).toBe("Not started");
  });

  it("says when a sheet came in", () => {
    expect(dayAgo("2026-12-08", "2026-12-08", "8 Dec 2026")).toBe("Today");
    expect(dayAgo("2026-12-07", "2026-12-08", "7 Dec 2026")).toBe("Yesterday");
    expect(dayAgo("2026-12-03", "2026-12-08", "3 Dec 2026")).toBe("3 Dec 2026");
  });
});
