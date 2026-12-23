import { rows } from "./queries";
import type { SchoolDb } from "./supabase";

export type ClassOption = { id: string; label: string; students: number; teacherId: string | null };

/** The classes of a year from the youngest level up, with how many students each has. */
export async function classOptions(db: SchoolDb, yearId: string): Promise<ClassOption[]> {
  const sections = rows(
    await db
      .from("sections")
      .select(
        "id, name, homeroom_teacher_id, grade_levels(name, sort_order), student_placements(count)",
      )
      .eq("academic_year_id", yearId),
  );
  return sections
    .sort(
      (a, b) =>
        (a.grade_levels?.sort_order ?? 0) - (b.grade_levels?.sort_order ?? 0) ||
        a.name.localeCompare(b.name),
    )
    .map((s) => ({
      id: s.id,
      label: `${s.grade_levels?.name ?? ""} ${s.name}`.trim(),
      students: s.student_placements[0]?.count ?? 0,
      teacherId: s.homeroom_teacher_id,
    }));
}
