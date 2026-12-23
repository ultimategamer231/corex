// Marks in a class register: their letters, colors and counts.

export const MARKS = ["present", "late", "absent", "excused"] as const;
export type Mark = (typeof MARKS)[number];
export type MarkCounts = Record<Mark, number>;

export const MARK_LETTER: Record<Mark, string> = {
  present: "P",
  late: "L",
  absent: "A",
  excused: "E",
};
export const MARK_LABEL: Record<Mark, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
};

export function countMarks(marks: Iterable<string>): MarkCounts {
  const counts: MarkCounts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const m of marks) if (m in counts) counts[m as Mark] += 1;
  return counts;
}

export const total = (c: MarkCounts) => c.present + c.late + c.absent + c.excused;

/** Present or late, of everyone marked; null when nobody is. Excused counts as away. */
export function attendanceRate(c: MarkCounts): number | null {
  const all = total(c);
  return all === 0 ? null : ((c.present + c.late) / all) * 100;
}
