import type { TransactionSql } from "postgres";
import { assertSchemaName } from "../schema-name.ts";
import { parseCsv } from "@corex/core/csv";

/** The columns of the students file (docs/import-students.md). */
export const STUDENT_COLUMNS = [
  "first_name",
  "middle_name",
  "last_name",
  "sex",
  "date_of_birth",
  "class",
  "phone",
  "address",
  "nationality",
  "previous_school",
  "guardian_first_name",
  "guardian_last_name",
  "guardian_relationship",
  "guardian_phone",
  "guardian_whatsapp",
  "guardian_email",
] as const;
type Column = (typeof STUDENT_COLUMNS)[number];
const REQUIRED: readonly Column[] = ["first_name", "last_name", "class"];

export type DateOrder = "day-first" | "month-first";
export type StudentRow = { line: number } & Record<Column, string | null>;
/** Never holds what the cell says: reports may be copied into a chat or a ticket. */
export type Problem = { line: number; column: Column | null; message: string };

const SEX: Record<string, string> = {
  f: "female",
  female: "female",
  girl: "female",
  m: "male",
  male: "male",
  boy: "male",
};

/** ISO dates always work; 03/04/2012 only when the order was named, so nothing is guessed. */
export function parseDate(value: string, order: DateOrder | null): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const other = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  let parts: (string | undefined)[] | null = null;
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (other && order)
    parts = order === "day-first" ? [other[3], other[2], other[1]] : [other[3], other[1], other[2]];
  if (!parts) return null;
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? date.toISOString().slice(0, 10) : null;
}

const same = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
const digits = (value: string) => value.replace(/\D/g, "").replace(/^(00)?231|^0/, "");
const isPhone = (value: string) => /^[+\d][\d\s()-]{5,30}$/.test(value);

/** Checks the file by itself: columns, names, dates, phones and doubles within it. */
export function readStudents(
  csv: string,
  options: { dates: DateOrder | null; today: string },
): { rows: StudentRow[]; problems: Problem[] } {
  const [header, ...lines] = parseCsv(csv);
  if (!header) throw new Error("The file is empty.");
  const columns = header.cells.map((name) => same(name).replaceAll(" ", "_"));
  const unknown = columns.filter((c) => c !== "" && !STUDENT_COLUMNS.includes(c as Column));
  const missing = REQUIRED.filter((c) => !columns.includes(c));
  const twice = columns.filter((c, i) => c !== "" && columns.indexOf(c) !== i);
  if (unknown.length > 0 || missing.length > 0 || twice.length > 0) {
    const say = (label: string, list: string[]) =>
      list.length > 0 ? `${label}: ${list.join(", ")}. ` : "";
    throw new Error(
      `${say("Missing columns", missing)}${say("Unknown columns", unknown)}${say("Columns named twice", twice)}Known columns: ${STUDENT_COLUMNS.join(", ")}.`,
    );
  }

  const problems: Problem[] = [];
  const seen = new Map<string, number>();
  const rows = lines.map(({ line, cells }) => {
    const bad = (column: Column | null, message: string) =>
      void problems.push({ line, column, message });
    const row = { line } as StudentRow;
    for (const column of STUDENT_COLUMNS) {
      const at = columns.indexOf(column);
      row[column] = (at >= 0 ? cells[at]?.replace(/\s+/g, " ") : "") || null;
    }
    if (cells.slice(columns.length).some((c) => c !== "")) bad(null, "has more cells than columns");
    for (const column of REQUIRED) if (!row[column]) bad(column, "is empty");
    for (const column of STUDENT_COLUMNS)
      if ((row[column]?.length ?? 0) > (column === "address" ? 300 : 80))
        bad(column, "is too long");
    if (row.sex) {
      const sex = SEX[same(row.sex)];
      if (!sex) bad("sex", "must be female or male");
      row.sex = sex ?? null;
    }
    if (row.date_of_birth) {
      const date = parseDate(row.date_of_birth, options.dates);
      if (!date) bad("date_of_birth", "is not a date in the expected form");
      else if (date >= options.today || date < "1940-01-01")
        bad("date_of_birth", "cannot be right");
      row.date_of_birth = date;
    }
    for (const column of ["phone", "guardian_phone", "guardian_whatsapp"] as const) {
      const value = row[column];
      if (value && !isPhone(value)) bad(column, "is not a phone number");
    }
    if (row.guardian_email) {
      row.guardian_email = row.guardian_email.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.guardian_email))
        bad("guardian_email", "is not an email address");
    }
    const guardian = STUDENT_COLUMNS.filter((c) => c.startsWith("guardian_") && row[c]);
    if (guardian.length > 0) {
      for (const column of ["guardian_first_name", "guardian_last_name"] as const)
        if (!row[column]) bad(column, "is empty while other guardian details are given");
    }
    // Without a readable date nobody can say whether two rows are the same child.
    const unreadable = problems.some((p) => p.line === line && p.column === "date_of_birth");
    if (row.first_name && row.last_name && !unreadable) {
      const key = [same(row.first_name), same(row.last_name), row.date_of_birth ?? ""].join("|");
      const before = seen.get(key);
      if (before) bad(null, `is the same student as row ${before}`);
      else seen.set(key, line);
    }
    return row;
  });
  if (rows.length === 0) throw new Error("The file has column names but no students.");
  return { rows, problems };
}

/**
 * Compares the rows with the school: its classes this year and the students it already
 * has. Then saves everything. Call it in a transaction and roll back when there are
 * problems, or when it is only a check. Brothers and sisters share one guardian (same
 * name and phone), an existing one included.
 */
export async function importStudents(
  tx: TransactionSql,
  schemaName: string,
  rows: StudentRow[],
): Promise<{
  problems: Problem[];
  year: string;
  perClass: Map<string, number>;
  guardians: number;
}> {
  const s = assertSchemaName(schemaName);
  const [year] = await tx.unsafe<{ id: string; name: string }[]>(
    `select id, name from ${s}.academic_years where is_current`,
  );
  if (!year) throw new Error("The school has no current academic year yet.");
  // Nobody admits a student by hand between the check for doubles and the save.
  await tx.unsafe(`lock table ${s}.students, ${s}.guardians in share row exclusive mode`);
  const sections = await tx.unsafe<{ id: string; name: string }[]>(
    `select x.id, g.name || ' ' || x.name as name
     from ${s}.sections x join ${s}.grade_levels g on g.id = x.grade_level_id
     where x.academic_year_id = $1`,
    [year.id],
  );
  const classes = new Map(sections.map((x) => [same(x.name), x]));
  const existing = await tx.unsafe<{ key: string }[]>(
    `select lower(trim(first_name)) || '|' || lower(trim(last_name)) || '|' || coalesce(date_of_birth::text, '') as key from ${s}.students`,
  );
  const known = new Set(existing.map((x) => same(x.key)));
  const guardianKey = (first: string, last: string, phone: string | null) =>
    phone ? [same(first), same(last), digits(phone)].join("|") : null;
  const guardians = new Map<string, string>();
  for (const g of await tx.unsafe<
    { id: string; first_name: string; last_name: string; phone: string | null }[]
  >(`select id, first_name, last_name, phone from ${s}.guardians order by created_at desc, id`)) {
    const key = guardianKey(g.first_name, g.last_name, g.phone);
    if (key) guardians.set(key, g.id);
  }

  const problems: Problem[] = [];
  const perClass = new Map<string, number>();
  let added = 0;
  for (const row of rows) {
    const first = row.first_name ?? "";
    const last = row.last_name ?? "";
    const section = classes.get(same(row.class ?? ""));
    if (!section) {
      problems.push({ line: row.line, column: "class", message: `is not a class in ${year.name}` });
      continue;
    }
    if (known.has([same(first), same(last), row.date_of_birth ?? ""].join("|"))) {
      problems.push({ line: row.line, column: null, message: "is already in the school" });
      continue;
    }
    const [student] = await tx.unsafe<{ id: string }[]>(
      `insert into ${s}.students (first_name, middle_name, last_name, sex, date_of_birth, phone, address, nationality, previous_school)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        first,
        row.middle_name,
        last,
        row.sex,
        row.date_of_birth,
        row.phone,
        row.address,
        row.nationality,
        row.previous_school,
      ],
    );
    if (!student) throw new Error("A student could not be saved.");
    await tx.unsafe(
      `insert into ${s}.student_placements (student_id, section_id, academic_year_id) values ($1, $2, $3)`,
      [student.id, section.id, year.id],
    );
    perClass.set(section.name, (perClass.get(section.name) ?? 0) + 1);
    if (!row.guardian_first_name || !row.guardian_last_name) continue;
    const key = guardianKey(row.guardian_first_name, row.guardian_last_name, row.guardian_phone);
    let guardian = key ? guardians.get(key) : undefined;
    if (!guardian) {
      const [created] = await tx.unsafe<{ id: string }[]>(
        `insert into ${s}.guardians (first_name, last_name, relationship, phone, whatsapp, email)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [
          row.guardian_first_name,
          row.guardian_last_name,
          row.guardian_relationship,
          row.guardian_phone,
          row.guardian_whatsapp,
          row.guardian_email,
        ],
      );
      if (!created) throw new Error("A guardian could not be saved.");
      guardian = created.id;
      added += 1;
      if (key) guardians.set(key, guardian);
    }
    await tx.unsafe(
      `insert into ${s}.student_guardians (student_id, guardian_id, is_primary) values ($1, $2, true)`,
      [student.id, guardian],
    );
  }
  return { problems, year: year.name, perClass, guardians: added };
}
