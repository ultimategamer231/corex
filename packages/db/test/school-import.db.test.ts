// Moving a school's students in from Excel: the real command against a real school.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOCAL_DATABASE_URL } from "../src/env.ts";
import { migrateSchema } from "../src/migrations.ts";
import { dropSchemas, testDb, uniqueSchema } from "./helpers.ts";

const sql = testDb();
const s = uniqueSchema("import");
const folder = mkdtempSync(join(tmpdir(), "corex-import-"));
const HEADER =
  "first_name,last_name,sex,date_of_birth,class,guardian_first_name,guardian_last_name,guardian_relationship,guardian_phone";

function run(rows: string[], ...more: string[]) {
  const file = join(folder, "students.csv");
  writeFileSync(file, [HEADER, ...rows].join("\r\n"));
  const { GITHUB_ACTIONS: _ci, ...env } = process.env;
  const result = spawnSync(
    process.execPath,
    ["src/cli/school-import.ts", "--schema", s, "--file", file, ...more],
    { encoding: "utf8", env: { ...env, DATABASE_URL: LOCAL_DATABASE_URL } },
  );
  return { code: result.status, out: result.stdout + result.stderr };
}

async function counts() {
  const [row] = await sql.unsafe<Record<string, number>[]>(
    `select (select count(*)::int from ${s}.students) students,
            (select count(*)::int from ${s}.student_placements) placements,
            (select count(*)::int from ${s}.guardians) guardians,
            (select count(*)::int from ${s}.student_guardians where is_primary) links`,
  );
  return row;
}
const NOTHING = { students: 0, placements: 0, guardians: 0, links: 0 };

beforeAll(async () => {
  await migrateSchema(sql, s, "school");
  await sql.unsafe(`
    with y as (insert into ${s}.academic_years (name, starts_on, ends_on, is_current)
                 values ('2026/2027', '2026-09-01', '2027-07-15', true) returning id),
         g as (insert into ${s}.grade_levels (name, sort_order) values ('Grade 7', 7) returning id)
    insert into ${s}.sections (grade_level_id, academic_year_id, name)
      select g.id, y.id, n from g, y, unnest(array['A', 'B']) n`);
});

afterAll(async () => {
  rmSync(folder, { recursive: true });
  await dropSchemas(sql, s);
  await sql.end();
});

describe("school:import", () => {
  const KEBEH = "Kebeh,Doe,F,2013-05-01,Grade 7 A,Comfort,Doe,Mother,0770 111 222";
  const SANDO = "Sando,Doe,M,2014-06-02,grade 7  b,comfort,doe,Mother,+231 770-111-222";
  const ZOE = 'Zoé,"O\'Kamara",,,Grade 7 A,,,,';

  it("one wrong row keeps the whole file out, and the report holds no names", async () => {
    const { code, out } = run([KEBEH, "Garmai,Flomo,F,2013-01-01,Grade 9 A,,,,"], "--save", "yes");
    expect(code).toBe(1);
    expect(out).toContain("Row 3: class is not a class in 2026/2027");
    expect(out).toContain("Nothing was saved");
    expect(out).not.toMatch(/Garmai|Flomo|Kebeh/);
    expect(await counts()).toEqual(NOTHING);
  });

  it("only checks until told to save", async () => {
    const { code, out } = run([KEBEH, SANDO, ZOE]);
    expect(code).toBe(0);
    expect(out).toContain("Nothing was saved yet");
    expect(await counts()).toEqual(NOTHING);
  });

  it("saves students, classes and one guardian for brother and sister", async () => {
    const { code, out } = run([KEBEH, SANDO, ZOE], "--save", "yes");
    expect(out).toContain("Saved.");
    expect(code).toBe(0);
    expect(await counts()).toEqual({ students: 3, placements: 3, guardians: 1, links: 2 });
    const numbers = await sql.unsafe<{ first_name: string; student_number: string }[]>(
      `select first_name, student_number from ${s}.students order by student_number`,
    );
    expect(numbers.map((n) => n.first_name)).toEqual(["Kebeh", "Sando", "Zoé"]);
    expect(numbers[0]?.student_number).toMatch(/-0001$/);
  });

  it("running the same file twice adds nobody", async () => {
    const { code, out } = run([KEBEH, SANDO, ZOE], "--save", "yes");
    expect(code).toBe(1);
    expect(out.match(/is already in the school/g)).toHaveLength(3);
    expect(await counts()).toEqual({ students: 3, placements: 3, guardians: 1, links: 2 });
  });

  it("a younger child later joins the guardian who is already there", async () => {
    const { code } = run(
      ["Musu,Doe,F,2015-02-02,Grade 7 A,Comfort,Doe,Mother,770111222"],
      "--save",
      "yes",
    );
    expect(code).toBe(0);
    expect(await counts()).toEqual({ students: 4, placements: 4, guardians: 1, links: 3 });
  });
});
