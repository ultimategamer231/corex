import { describe, expect, it } from "vitest";
import { attendanceRate, countMarks, total } from "./attendance";

describe("attendance marks", () => {
  it("counts marks and leaves unknown ones out", () => {
    const counts = countMarks(["present", "late", "present", "absent", "excused", "gone"]);
    expect(counts).toEqual({ present: 2, late: 1, absent: 1, excused: 1 });
    expect(total(counts)).toBe(5);
  });

  it("counts late as here and excused as away, and has no rate for an empty register", () => {
    expect(attendanceRate(countMarks(["present", "late", "absent", "excused"]))).toBe(50);
    expect(attendanceRate(countMarks([]))).toBeNull();
  });
});
