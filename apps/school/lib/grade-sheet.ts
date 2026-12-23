import { personName } from "@corex/product/format";
import type { GradeRow } from "./grade-check";
import { rows } from "./queries";
import type { SchoolDb } from "./supabase";

export type SheetStudent = {
  id: string;
  name: string;
  number: string;
  /** This period's grade as stored: its row id, value and status. */
  saved?: { id: string; score: number; status: string; sentBack: string | null };
  /** Grade per marking period of the semester. */
  grades: Map<string, number>;
};

/** A class subject with its students and every grade of one semester. */
export async function loadGradeSheet(db: SchoolDb, sectionSubjectId: string, termId: string) {
  const subject = await db
    .from("section_subjects")
    .select("id, teacher_id, section_id, subjects(name), sections(name, grade_levels(name))")
    .eq("id", sectionSubjectId)
    .maybeSingle()
    .then(rows);
  if (!subject) return null;
  const [periods, placed, scores] = await Promise.all([
    db
      .from("marking_periods")
      .select("id, number, name, is_exam, weight")
      .eq("term_id", termId)
      .order("number")
      .then(rows),
    db
      .from("student_placements")
      .select("student_id, students(student_number, first_name, middle_name, last_name)")
      .eq("section_id", subject.section_id)
      .then(rows),
    db
      .from("period_scores")
      .select(
        "id, student_id, marking_period_id, score, status, sent_back_reason, marking_periods!inner(term_id)",
      )
      .eq("section_subject_id", sectionSubjectId)
      .eq("marking_periods.term_id", termId)
      .then(rows),
  ]);
  placed.sort(
    (a, b) =>
      (a.students?.last_name ?? "").localeCompare(b.students?.last_name ?? "") ||
      (a.students?.first_name ?? "").localeCompare(b.students?.first_name ?? "") ||
      a.student_id.localeCompare(b.student_id),
  );
  return {
    id: subject.id,
    teacherId: subject.teacher_id,
    class: `${subject.sections?.grade_levels?.name ?? ""} ${subject.sections?.name ?? ""}`.trim(),
    subject: subject.subjects?.name ?? "",
    periods,
    scores,
    /** The class for one period, by last name. */
    students: (periodId: string): SheetStudent[] =>
      placed.map((p) => {
        const mine = scores.filter((s) => s.student_id === p.student_id);
        const saved = mine.find((s) => s.marking_period_id === periodId);
        return {
          id: p.student_id,
          name: p.students ? personName(p.students) : "",
          number: p.students?.student_number ?? "",
          saved: saved && {
            id: saved.id,
            score: Number(saved.score),
            status: saved.status,
            sentBack: saved.sent_back_reason,
          },
          grades: new Map(mine.map((s) => [s.marking_period_id, Number(s.score)])),
        };
      }),
  };
}

export type GradeSheet = NonNullable<Awaited<ReturnType<typeof loadGradeSheet>>>;

/** A student's grade in a period beside the one in the period before it. */
export function gradeRow(s: SheetStudent, periodId: string, beforeId?: string): GradeRow {
  return {
    grade: s.grades.get(periodId) ?? null,
    before: beforeId ? (s.grades.get(beforeId) ?? null) : null,
  };
}
