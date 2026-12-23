// Admission (SPEC.md 7.5, 0004_admission.sql): everything is saved, or nothing is.
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  uniqueSchema,
} from "./helpers.ts";
import { buildCollege, type College } from "./school-fixture.ts";

const sql = testDb();
const keys = localKeys();
const s = uniqueSchema("admit");
const MISSING = "00000000-0000-4000-8000-000000000000";
let college: College;
let section: string;

const as = <T = Record<string, unknown>>(userId: string, query: string, params: unknown[] = []) =>
  asUser(sql, userId, (tx: TransactionSql) => tx.unsafe<T[]>(query, params as never[]));

/** Rows of every table an admission writes to. */
async function counts() {
  const [row] = await sql.unsafe<Record<string, number>[]>(
    `select (select count(*)::int from ${s}.students) students,
            (select count(*)::int from ${s}.program_enrollments) enrollments,
            (select count(*)::int from ${s}.student_placements) placements,
            (select count(*)::int from ${s}.guardians) guardians,
            (select count(*)::int from ${s}.student_guardians) links`,
  );
  return row as Record<"students" | "enrollments" | "placements" | "guardians" | "links", number>;
}

const admit = (userId: string, args: Record<string, string>) => {
  const names = Object.keys(args);
  return as<{ id: string }>(
    userId,
    `select ${s}.admit_student(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as id`,
    Object.values(args),
  );
};
const person = { p_first_name: "Hawa", p_last_name: "Dolo" };
const guardian = { p_guardian_first_name: "Martha", p_guardian_last_name: "Dolo" };

beforeAll(async () => {
  college = await buildCollege(sql, keys, s);
  const [row] = await sql.unsafe<{ id: string }[]>(
    `with level as (insert into ${s}.grade_levels (name, sort_order) values ('Grade 10', 10) returning id)
     insert into ${s}.sections (grade_level_id, academic_year_id, name)
     select level.id, y.id, 'A' from level, ${s}.academic_years y returning id`,
  );
  section = row?.id ?? "";
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(college.users));
  await sql.end();
});

describe("admit_student", () => {
  it("saves the student, program and guardian together, and records who did it", async () => {
    const before = await counts();
    const [row] = await admit(college.users.registrar, {
      ...person,
      ...guardian,
      p_program_id: college.program,
      p_start_term_id: college.terms.current,
    });
    expect(await counts()).toEqual({
      students: before.students + 1,
      enrollments: before.enrollments + 1,
      placements: before.placements,
      guardians: before.guardians + 1,
      links: before.links + 1,
    });
    const [saved] = await sql.unsafe<{ student_number: string; created_by: string }[]>(
      `select student_number, created_by from ${s}.students where id = $1`,
      [row?.id ?? ""],
    );
    expect(saved?.student_number).toMatch(/^TC-\d{4}-\d{4}$/);
    expect(saved?.created_by).toBe(college.users.registrar);
    const audit = await sql.unsafe<{ actor_id: string }[]>(
      `select actor_id from ${s}.audit_events where record_id = $1 and action = 'create'`,
      [row?.id ?? ""],
    );
    expect(audit.map((a) => a.actor_id)).toEqual([college.users.registrar]);
  });

  it("places a High School student in the section's year", async () => {
    const [row] = await admit(college.users.registrar, { ...person, p_section_id: section });
    const placed = await sql.unsafe<{ ok: boolean }[]>(
      `select p.academic_year_id = sec.academic_year_id as ok
       from ${s}.student_placements p join ${s}.sections sec on sec.id = p.section_id
       where p.student_id = $1`,
      [row?.id ?? ""],
    );
    expect(placed.map((p) => p.ok)).toEqual([true]);
  });

  it("saves nothing when any step fails", async () => {
    const before = await counts();
    const registrar = college.users.registrar;
    const failing: [Record<string, string>, RegExp][] = [
      [{ p_program_id: MISSING, p_start_term_id: college.terms.current }, /foreign key/],
      [{ p_program_id: college.program, p_start_term_id: MISSING }, /foreign key/],
      [{ p_program_id: college.program }, /Choose the start term/],
      [{ p_section_id: MISSING }, /Choose a class/],
      [{}, /Choose a program or a class/],
      // The guardian is the last step: the student and class before it are undone.
      [
        { p_section_id: section, p_guardian_first_name: "Martha", p_guardian_last_name: " " },
        /check constraint/,
      ],
      [{ p_section_id: section, p_guardian_first_name: "Martha" }, /both names/],
    ];
    for (const [args, message] of failing) {
      await expect(admit(registrar, { ...person, ...args })).rejects.toThrow(message);
    }
    expect(await counts()).toEqual(before);
  });

  it("is refused for everyone but the Registrar and Super Admin", async () => {
    const before = await counts();
    for (const role of ["instructor", "bursar", "student"] as const) {
      await expect(
        admit(college.users[role], { ...person, p_section_id: section }),
      ).rejects.toThrow(/Only the Registrar/);
    }
    expect(await counts()).toEqual(before);
  });
});

describe("enroll_in_program", () => {
  const active = () =>
    sql.unsafe<{ id: string; program_id: string }[]>(
      `select id, program_id from ${s}.program_enrollments where student_id = $1 and status = 'active'`,
      [college.students.ama],
    );
  const enroll = (userId: string, program: string) =>
    as(userId, `select ${s}.enroll_in_program($1, $2, $3)`, [
      college.students.ama,
      program,
      college.terms.current,
    ]);

  it("keeps the current program when the new one cannot be saved", async () => {
    await enroll(college.users.registrar, college.program);
    const before = await active();
    expect(before).toHaveLength(1);
    await expect(enroll(college.users.registrar, MISSING)).rejects.toThrow(/foreign key/);
    expect(await active()).toEqual(before);
  });

  it("replaces the active program, and only for the Registrar", async () => {
    const before = await active();
    await enroll(college.users.registrar, college.program);
    const after = await active();
    expect(after).toHaveLength(1);
    expect(after[0]?.id).not.toBe(before[0]?.id);
    await expect(enroll(college.users.bursar, college.program)).rejects.toThrow(
      /Only the Registrar/,
    );
  });
});
