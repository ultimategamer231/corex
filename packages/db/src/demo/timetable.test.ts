import { describe, expect, it } from "vitest";
import { buildTimetable, type LessonNeed } from "./timetable.ts";

/** Three classes and three teachers, every one of them busy all week. */
const full: LessonNeed[] = ["A", "B", "C"].flatMap((section) =>
  ["x", "y", "z"].map((teacher, i) => ({
    subject: `${section}-${teacher}`,
    section,
    teacher,
    count: [4, 5, 6][(i + section.charCodeAt(0)) % 3] ?? 0,
  })),
);

describe("the demo timetable", () => {
  it("gives every class all its lessons with no clash, even with no free time", () => {
    const lessons = buildTimetable(full, 5, 3);
    expect(lessons).toHaveLength(45);
    for (const need of full) {
      expect(lessons.filter((l) => l.subject === need.subject)).toHaveLength(need.count);
    }
    for (const who of ["section", "teacher"] as const) {
      const taken = lessons.map((l) => {
        const need = full.find((n) => n.subject === l.subject);
        return `${need?.[who] ?? ""}@${l.slot}`;
      });
      expect(new Set(taken).size).toBe(taken.length);
    }
    expect(Math.max(...lessons.map((l) => l.slot))).toBeLessThan(15);
  });

  it("spreads a subject over the days", () => {
    const lessons = buildTimetable(
      [{ subject: "MATH", section: "A", teacher: "t", count: 5 }],
      5,
      7,
    );
    expect(new Set(lessons.map((l) => Math.floor(l.slot / 7))).size).toBe(5);
  });

  it("says so when a teacher has too many lessons", () => {
    const need = { teacher: "t", count: 2 };
    expect(() =>
      buildTimetable(
        [
          { ...need, subject: "a", section: "A" },
          { ...need, subject: "b", section: "B" },
        ],
        1,
        3,
      ),
    ).toThrow(/more lessons than time/);
  });
});
