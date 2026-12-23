// Reads for the student, guardian and staff lists (packages/db/school/migrations/0008_people.sql).
import type { Json } from "@corex/db/types/school";
import { money } from "@corex/product/format";
import type { SchoolDb } from "./supabase";

export const STUDENT_STATUSES = ["active", "suspended", "withdrawn", "graduated"] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export type StudentFilters = {
  words: string[];
  section?: string;
  sex?: "female" | "male";
  /** Members who may not see fees never get this filter. */
  balance?: "owes" | "clear";
  status?: StudentStatus;
  sort: "name" | "class";
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The words of a search. `%`, `_` and `\` mean something in a pattern, so they go. */
export function searchWords(text: string | undefined): string[] {
  return (
    (text ?? "")
      .slice(0, 80)
      .toLowerCase()
      .replace(/[%_*\\,()"]/g, " ")
      .split(/\s+/)
      // "0770" and "+231770" are stored as "+231 770", so the start is left out.
      .map((w) => w.replace(/^\+?0*(?=\d+$)/, ""))
      .filter(Boolean)
      .slice(0, 5)
  );
}

/** Filters from the page's address; anything unknown is ignored. */
export function studentFilters(
  params: Record<string, string | undefined>,
  seesMoney: boolean,
): StudentFilters {
  const { class: section, sex, balance, status, sort } = params;
  return {
    words: searchWords(params.q),
    ...(section && UUID.test(section) ? { section } : {}),
    ...(sex === "female" || sex === "male" ? { sex } : {}),
    ...(seesMoney && (balance === "owes" || balance === "clear") ? { balance } : {}),
    ...(status === "any"
      ? {}
      : { status: STUDENT_STATUSES.find((s) => s === status) ?? ("active" as const) }),
    sort: sort === "class" ? "class" : "name",
  };
}

const COLUMNS =
  "id, student_number, first_name, middle_name, last_name, sex, date_of_birth, status, class, guardian, attendance_rate, balances";

/** Students matching the filters, in order; add a range to page through them. */
export function findStudents(db: SchoolDb, f: StudentFilters) {
  let query = db.from("student_directory").select(COLUMNS, { count: "exact" });
  for (const w of f.words) query = query.like("search_text", `%${w}%`);
  if (f.section) query = query.eq("section_id", f.section);
  if (f.sex) query = query.eq("sex", f.sex);
  if (f.balance) query = query.eq("owes", f.balance === "owes");
  if (f.status) query = query.eq("status", f.status);
  if (f.sort === "class")
    query = query.order("level_order", { nullsFirst: false }).order("class", { nullsFirst: false });
  return query.order("last_name").order("first_name").order("id");
}

const record = (value: Json | null | undefined): Record<string, Json | undefined> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
const str = (value: Json | undefined): string | null => (typeof value === "string" ? value : null);

export type MainGuardian = { name: string; relationship: string | null; phone: string | null };

export function mainGuardian(value: Json | null): MainGuardian | null {
  const g = record(value);
  const name = str(g.name);
  return name ? { name, relationship: str(g.relationship), phone: str(g.phone) } : null;
}

export type Child = { id: string; name: string; class: string | null; status: string };

export function childrenOf(value: Json | null): Child[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    const c = record(v);
    const id = str(c.id);
    const name = str(c.name);
    return id && name ? [{ id, name, class: str(c.class), status: str(c.status) ?? "active" }] : [];
  });
}

/** "US$75.00 and L$1,500.00", US dollars first; null when nothing is left to pay. */
export function owesText(balances: Json | null, join = " and "): string | null {
  const list = Object.entries(record(balances))
    .filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([currency, minor]) => money(minor, currency));
  return list.length > 0 ? list.join(join) : null;
}

/** Below this, attendance is shown as a concern. */
export const LOW_ATTENDANCE = 90;

export type Lesson = {
  subject: string;
  class: string;
  /** The class's place from the youngest level up. */
  order: number;
  /** How many subjects the class has. */
  all: number;
};

/** "Mathematics: Grade 10 A, Grade 10 B", or "All subjects: Grade 2 A" for a class teacher. */
export function teachingText(lessons: Lesson[]): string {
  const sorted = [...lessons].sort(
    (a, b) => a.order - b.order || a.subject.localeCompare(b.subject),
  );
  const groups = new Map<string, string[]>();
  const add = (subject: string, name: string) => {
    const list = groups.get(subject) ?? [];
    if (!list.includes(name)) groups.set(subject, [...list, name]);
  };
  for (const l of sorted) {
    const own = sorted.filter((x) => x.class === l.class).length;
    add(own > 1 && own === l.all ? "All subjects" : l.subject, l.class);
  }
  return [...groups].map(([subject, names]) => `${subject}: ${names.join(", ")}`).join(". ");
}
