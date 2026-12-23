// Corex Church rules (docs/church-plan.md) against the local database: people, departments
// and branches. Every test acts as a real signed-in person of a role.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import {
  asUser,
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const s = uniqueSchema("chu");
const other = uniqueSchema("chu");

/** Head pastor, one of each role in Paynesville, and a pastor and secretary in Sinkor. */
const PEOPLE = {
  head: "admin",
  head2: "admin",
  secretary: "secretary",
  treasurer: "treasurer",
  usher: "usher",
  choir: "dept_head",
  pastor2: "pastor",
  secretary2: "secretary",
} as const;
type Person = keyof typeof PEOPLE;
const users = {} as Record<Person | "outsider", string>;
let main = "";
let sinkor = "";

type Row = Record<string, unknown>;
/** Runs one statement as a person and returns its rows. */
const as = <T extends Row = Row>(who: Person | "outsider", query: string, args: unknown[] = []) =>
  asUser(sql, users[who], async (tx) => [...(await tx.unsafe<T[]>(query, args as never[]))]);

type NewMember = { id?: string; branch?: string; first?: string; last?: string; phone?: string };
async function addMember(who: Person, m: NewMember = {}): Promise<string> {
  const [row] = await as<{ id: string }>(
    who,
    `select ${s}.save_member($1, $2, $3, $4, null, null, $5, null, null, false) as id`,
    [m.id ?? null, m.branch ?? main, m.first ?? "Mary", m.last ?? "Kollie", m.phone ?? null],
  );
  return row?.id ?? "";
}

async function addDepartment(who: Person, name: string, branch = main): Promise<string> {
  const [row] = await as<{ id: string }>(
    who,
    `select ${s}.save_department(null, $1, $2, null) as id`,
    [branch, name],
  );
  return row?.id ?? "";
}

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await migrateSchema(sql, other, "church");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await sql.unsafe(`insert into ${other}.settings (org_name) values ('Another Church')`);
  main = (await sql.unsafe<{ id: string }[]>(`select id from ${s}.branches`))[0]?.id ?? "";
  const names = [...Object.keys(PEOPLE), "outsider"] as (Person | "outsider")[];
  await Promise.all(
    names.map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chu-${name}`), "Test@2026pass");
    }),
  );
  const join = (schema: string, who: Person | "outsider", role: string) =>
    sql.unsafe(
      `insert into ${schema}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], role, who],
    );
  for (const who of ["head", "head2", "secretary", "treasurer", "usher", "choir"] as const)
    await join(s, who, PEOPLE[who]);
  await join(other, "outsider", "admin");
  await expect(as("head", `select ${s}.save_branch(null, 'Sinkor', null)`)).rejects.toThrow(
    /Ask Corex/,
  );
  await sql.unsafe(`update ${s}.plan set max_branches = 3`);
  // The second branch opens later; its people are given to it by the head pastor.
  sinkor =
    (await as<{ id: string }>("head", `select ${s}.save_branch(null, 'Sinkor', null) as id`))[0]
      ?.id ?? "";
  for (const who of ["pastor2", "secretary2"] as const) {
    await join(s, who, PEOPLE[who]);
    await as("head", `select ${s}.set_staff_branches($1, false, $2)`, [users[who], [sinkor]]);
  }
});

afterAll(async () => {
  await dropSchemas(sql, s, other);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("branches", () => {
  it("CHU-19 shows a branch only its own people", async () => {
    const here = await addMember("secretary", { first: "Grace", last: "Toe" });
    const there = await addMember("secretary2", { branch: sinkor, first: "Daniel", last: "Kpoto" });
    const ids = async (who: Person) =>
      (await as<{ id: string }>(who, `select id from ${s}.members`)).map((r) => r.id);
    expect(await ids("secretary")).toContain(here);
    expect(await ids("secretary")).not.toContain(there);
    expect(await ids("pastor2")).toEqual([there]);
    expect(await ids("head")).toEqual(expect.arrayContaining([here, there]));
    // Not by adding, changing or closing either, and with the same words for a wrong id.
    await expect(addMember("secretary2")).rejects.toThrow(/not in your branch/);
    for (const id of [here, randomUUID()])
      await expect(
        as("secretary2", `select ${s}.set_member_status($1, 'left')`, [id]),
      ).rejects.toThrow(/not in your branch/);
    await expect(addMember("secretary2", { id: here, branch: sinkor })).rejects.toThrow(
      /not in your branch/,
    );
    expect(await as("secretary", `select name from ${s}.branches`)).toEqual([
      { name: "Main church" },
    ]);
    expect(await as("head", `select name from ${s}.branches`)).toHaveLength(2);
  });

  it("CHU-19 gives a new person no branch until the head pastor chooses one", async () => {
    const id = await createTestUser(keys, testEmail("chu-new"), "Test@2026pass");
    try {
      await as(
        "head",
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'secretary', 'New')`,
        [id],
      );
      const seen = () =>
        asUser(sql, id, async (tx) => [...(await tx.unsafe(`select id from ${s}.members`))]);
      expect(await seen()).toEqual([]);
      await as("head", `select ${s}.set_staff_branches($1, true, '{}')`, [id]);
      const [all] = await sql.unsafe<{ n: number }[]>(
        `select count(*)::int as n from ${s}.members`,
      );
      expect(await seen()).toHaveLength(all?.n ?? -1);
    } finally {
      await sql.unsafe(`delete from ${s}.memberships where user_id = $1`, [id]);
      await deleteTestUsers(keys, id);
    }
  });

  it("CHU-19 hides the names of staff in other branches", async () => {
    const names = async (who: Person) =>
      (await as<{ display_name: string }>(who, `select display_name from ${s}.memberships`)).map(
        (r) => r.display_name,
      );
    expect(await names("secretary")).toEqual(
      expect.arrayContaining(["head", "treasurer", "usher"]),
    );
    expect(await names("secretary")).not.toContain("secretary2");
    expect(await names("usher")).toEqual(["usher"]);
  });

  it("lets only the head pastor open branches and choose who works where", async () => {
    for (const who of ["secretary", "treasurer", "pastor2", "usher"] as const) {
      await expect(as(who, `select ${s}.save_branch(null, 'Mine', null)`)).rejects.toThrow(/role/);
      await expect(
        as(who, `select ${s}.set_staff_branches($1, true, '{}')`, [users[who]]),
      ).rejects.toThrow(/role/);
    }
    // Extra branches are ordered from Corex; the church cannot raise its own limit.
    await expect(as("head", `update ${s}.plan set max_branches = 9`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(as("head", `select ${s}.save_branch(null, ' sinkor ', null)`)).rejects.toThrow(
      /already a branch/,
    );
  });

  it("CHU-21 keeps another church out", async () => {
    for (const table of ["members", "branches", "departments", "children", "excuses"])
      expect(await as("outsider", `select * from ${s}.${table}`)).toEqual([]);
    await expect(
      as(
        "outsider",
        `select ${s}.save_member(null, $1, 'A', 'B', null, null, null, null, null, false)`,
        [main],
      ),
    ).rejects.toThrow(/role/);
    await expect(
      asUser(sql, null, (tx) => tx.unsafe(`select * from ${s}.members`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("roles", () => {
  it("CHU-14 lets nobody change their own role", async () => {
    await expect(
      as(
        "head",
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'treasurer', 'Me')`,
        [users.head],
      ),
    ).rejects.toThrow(/your own role/);
    await expect(
      as("head", `update ${s}.memberships set status = 'suspended' where user_id = $1`, [
        users.head,
      ]),
    ).rejects.toThrow(/your own role/);
    // Somebody else's role can be changed, and their own name too.
    await as("head", `update ${s}.memberships set display_name = 'head' where user_id = $1`, [
      users.head,
    ]);
    await as("head", `update ${s}.memberships set status = 'suspended' where user_id = $1`, [
      users.usher,
    ]);
    expect(await as("usher", `select ${s}.my_branches() as b`)).toEqual([{ b: [] }]);
    await as("head", `update ${s}.memberships set status = 'active' where user_id = $1`, [
      users.usher,
    ]);
  });

  it("CHU-04 gives an usher and a treasurer no phone numbers", async () => {
    await addMember("secretary", { first: "Phoebe", last: "Zayzay", phone: "+231770009999" });
    for (const who of ["usher", "treasurer", "choir"] as const)
      expect(await as(who, `select * from ${s}.members`)).toEqual([]);
    const [found] = await as("treasurer", `select * from ${s}.member_names('phoebe z')`);
    expect(found).toMatchObject({ first_name: "Phoebe", last_name: "Zayzay" });
    expect(Object.keys(found ?? {})).not.toContain("phone");
    await expect(as("usher", `select * from ${s}.member_names('phoebe')`)).rejects.toThrow(/role/);
    // One letter or a wildcard does not list everybody.
    expect(await as("treasurer", `select * from ${s}.member_names('p')`)).toEqual([]);
    expect(await as("treasurer", `select * from ${s}.member_names('%%')`)).toEqual([]);
  });

  it("refuses writing to the tables directly", async () => {
    await expect(as("secretary", `update ${s}.members set first_name = 'X'`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(as("head", `delete from ${s}.members`)).rejects.toThrow(/permission denied/);
    for (const who of ["treasurer", "usher", "choir"] as const)
      await expect(addMember(who)).rejects.toThrow(/role/);
    await expect(as("secretary", `select ${s}.new_member_number()`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("members", () => {
  it("gives each member a number to read and a code nobody can guess", async () => {
    const a = await addMember("secretary");
    const b = await addMember("secretary");
    const rows = await as<{ id: string; number: string; code: string }>(
      "secretary",
      `select id, number, code from ${s}.members where id = any ($1)`,
      [[a, b]],
    );
    expect(new Set(rows.map((r) => r.number)).size).toBe(2);
    expect(new Set(rows.map((r) => r.code)).size).toBe(2);
    for (const r of rows) {
      expect(r.number).toMatch(/^CCC-\d{4}$/);
      expect(r.code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    }
    // A lost card stops working.
    await as("secretary", `select ${s}.new_card($1)`, [a]);
    const [after] = await as<{ code: string; number: string }>(
      "secretary",
      `select code, number from ${s}.members where id = $1`,
      [a],
    );
    expect(after?.code).not.toBe(rows.find((r) => r.id === a)?.code);
    expect(after?.number).toBe(rows.find((r) => r.id === a)?.number);
  });

  it("saves the same new member once when the press is repeated", async () => {
    const id = randomUUID();
    await addMember("secretary", { id, first: "Once" });
    await addMember("secretary", { id, first: "Once" });
    expect(
      await as("secretary", `select id from ${s}.members where first_name = 'Once'`),
    ).toHaveLength(1);
  });

  it("keeps families and children together", async () => {
    const wife = await addMember("secretary", { first: "Ruth" });
    const husband = await addMember("secretary", { first: "Abel" });
    const cousin = await addMember("secretary", { first: "Saye" });
    await as("secretary", `select ${s}.join_family($1, $2, 'wife', 'husband')`, [wife, husband]);
    await as(
      "secretary",
      `select ${s}.save_child(null, $1, 'Little Kollie', 'male', '2022-01-05')`,
      [wife],
    );
    const children = (who: Person) => as(who, `select name from ${s}.children`);
    expect(await children("secretary")).toEqual([{ name: "Little Kollie" }]);
    for (const who of ["secretary2", "treasurer", "usher", "choir"] as const)
      expect(await children(who)).toEqual([]);
    // Two families are never mixed by accident.
    await as("secretary", `select ${s}.save_child(null, $1, 'Saye Junior', 'male', null)`, [
      cousin,
    ]);
    await expect(
      as("secretary", `select ${s}.join_family($1, $2, 'relative', null)`, [cousin, wife]),
    ).rejects.toThrow(/different families/);
    await as("secretary", `select ${s}.leave_family($1)`, [husband]);
    await expect(as("secretary", `select ${s}.leave_family($1)`, [wife])).rejects.toThrow(
      /only member with the children/,
    );
  });

  it("CHU-03 keeps one open excuse and ends it when the member is back", async () => {
    const id = await addMember("secretary");
    const save = (reason: string, from: string | null) =>
      as("secretary", `select ${s}.save_excuse($1, $2, 'Note', $3, null)`, [id, reason, from]);
    const open = () =>
      as(
        "secretary",
        `select reason from ${s}.excuses where member_id = $1 and (until_date is null or until_date >= ${s}.today())`,
        [id],
      );
    await save("sick", "2026-10-01");
    await save("abroad", null);
    expect(await open()).toEqual([{ reason: "abroad" }]);
    for (const who of ["secretary2", "usher", "treasurer"] as const)
      expect(await as(who, `select * from ${s}.excuses`)).toEqual([]);
    await sql.unsafe(`update ${s}.excuses set from_date = from_date - 10 where until_date is null`);
    await as("secretary", `select ${s}.end_excuse($1)`, [id]);
    expect(await open()).toEqual([]);
  });

  it("removes a person's details on request, also from the activity log", async () => {
    const id = await addMember("secretary", {
      first: "Forgetme",
      last: "Please",
      phone: "+231770001234",
    });
    await as("secretary", `select ${s}.save_excuse($1, 'sick', 'Private illness', null, null)`, [
      id,
    ]);
    await expect(as("secretary", `select ${s}.erase_member($1)`, [id])).rejects.toThrow(/role/);
    await as("head", `select ${s}.erase_member($1)`, [id]);
    const [row] = await as("head", `select * from ${s}.members where id = $1`, [id]);
    expect(row).toMatchObject({ first_name: "Removed", phone: null, status: "left" });
    const [log] = await sql.unsafe<{ n: number; all: number }[]>(
      `select count(*) filter (where a::text ~* 'forgetme|770001234|illness|sick')::int as n,
         count(*)::int as all from ${s}.audit_events a`,
    );
    expect(log?.n).toBe(0);
    expect(log?.all).toBeGreaterThan(0);
    await expect(addMember("secretary", { id, first: "Back" })).rejects.toThrow(/were removed/);
  });
});

describe("departments", () => {
  it("CHU-05 shows a department head only their own members", async () => {
    const choir = await addDepartment("secretary", "Choir");
    const youth = await addDepartment("secretary", "Youth");
    const singer = await addMember("secretary", { first: "Mercy", phone: "+231880003318" });
    const young = await addMember("secretary", { first: "Prince" });
    const put = (department: string, member: string, part: string | null) =>
      as("secretary", `select ${s}.set_department_member($1, $2, true, $3)`, [
        department,
        member,
        part,
      ]);
    await put(choir, singer, "Soprano");
    await put(youth, young, null);
    const roster = (who: Person, department: string) =>
      as(who, `select first_name, part, phone from ${s}.department_roster($1)`, [department]);
    // The role alone opens nothing.
    await expect(roster("choir", choir)).rejects.toThrow(/not your department/);
    await as("secretary", `select ${s}.set_department_head($1, $2, true)`, [choir, users.choir]);
    expect(await roster("choir", choir)).toEqual([
      { first_name: "Mercy", part: "Soprano", phone: "+231880003318" },
    ]);
    await expect(roster("choir", youth)).rejects.toThrow(/not your department/);
    expect(await as("choir", `select member_id from ${s}.department_members`)).toEqual([
      { member_id: singer },
    ]);
    expect(await as("choir", `select * from ${s}.members`)).toEqual([]);
    for (const who of ["usher", "treasurer", "secretary2"] as const)
      await expect(roster(who, choir)).rejects.toThrow(/not your department/);
    // Closing the department ends the access.
    await as("secretary", `select ${s}.close_department($1)`, [choir]);
    await expect(roster("choir", choir)).rejects.toThrow(/not your department/);
  });

  it("refuses a head without the role and members of another branch", async () => {
    const media = await addDepartment("secretary", "Media");
    await expect(
      as("secretary", `select ${s}.set_department_head($1, $2, true)`, [media, users.usher]),
    ).rejects.toThrow(/Department head role/);
    const there = await addMember("secretary2", { branch: sinkor });
    await expect(
      as("head", `select ${s}.set_department_member($1, $2, true, null)`, [media, there]),
    ).rejects.toThrow(/different branches/);
    await expect(addDepartment("secretary", " media ")).rejects.toThrow(/already a department/);
    // The same name in another branch is fine.
    expect(await addDepartment("secretary2", "Media", sinkor)).toBeTruthy();
  });
});

describe("the member list and Excel", () => {
  type Line = { line: number; result: string; other: string | null };
  const row = (line: number, first: string, last: string, more: Row = {}) => ({
    line,
    first_name: first,
    last_name: last,
    ...more,
  });
  const bringIn = (who: Person, people: Row[], options: { fill?: boolean; save?: boolean } = {}) =>
    as<Line>(who, `select * from ${s}.import_members($1, $2::text::jsonb, $3, $4)`, [
      main,
      JSON.stringify(people),
      options.fill ?? true,
      options.save ?? true,
    ]);
  const count = async () =>
    Number((await sql.unsafe(`select count(*) as n from ${s}.members`))[0]?.n ?? 0);

  it("says what would happen without changing anything", async () => {
    const before = await count();
    expect(await bringIn("secretary", [row(2, "Saah", "Boima")], { save: false })).toEqual([
      { line: 2, result: "added", other: null },
    ]);
    expect(await count()).toBe(before);
  });

  it("adds nobody twice, fills in what is empty and never overwrites", async () => {
    const people = [
      row(2, "Tenneh", "Massaquoi", { phone: "+231770009001", departments: ["Media", " media "] }),
      row(3, "Varney", "Massaquoi", { phone: "+231770009001" }),
    ];
    expect((await bringIn("secretary", people)).map((r) => r.result)).toEqual(["added", "added"]);
    expect((await bringIn("secretary", people)).map((r) => r.result)).toEqual(["known", "known"]);

    const [filled] = await bringIn("secretary", [
      row(2, "TENNEH", "massaquoi", { address: "Duala", gender: "female" }),
    ]);
    expect(filled?.result).toBe("filled");
    await bringIn("secretary", [row(2, "Tenneh", "Massaquoi", { address: "Elsewhere" })]);
    const [tenneh] = await as(
      "secretary",
      `select * from ${s}.member_list where phone = $1 and first_name = 'Tenneh'`,
      ["+231770009001"],
    );
    expect(tenneh).toMatchObject({ gender: "female", joined_on: null, departments: "Media" });
    const [stored] = await as(
      "secretary",
      `select address, source from ${s}.members where id = $1`,
      [tenneh?.id],
    );
    expect(stored).toEqual({ address: "Duala", source: "import" });
  });

  it("points out somebody with the same name and another phone number", async () => {
    await bringIn("secretary", [row(2, "Musu", "Sherman", { phone: "+231770009010" })]);
    const [again] = await bringIn("secretary", [
      row(2, "Musu", "Sherman", { phone: "+231770009011" }),
    ]);
    expect(again?.result).toBe("same_name");
    expect(again?.other).toMatch(/^CCC-/);
  });

  it("saves everything or nothing", async () => {
    const before = await count();
    await expect(
      bringIn("secretary", [row(2, "Good", "Person"), row(3, "Bad", "Phone", { phone: "0770" })]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      bringIn("secretary", [
        row(2, "Good", "Person"),
        row(3, "From", "Tomorrow", { joined_on: "2199-01-01" }),
      ]),
    ).rejects.toThrow(/Row 3/);
    expect(await count()).toBe(before);
  });

  it("is for the office, in their own branch (CHU-04, CHU-19)", async () => {
    for (const who of ["usher", "treasurer", "choir"] as const) {
      await expect(bringIn(who, [row(2, "A", "B")])).rejects.toThrow(/role/);
      expect(await as(who, `select id from ${s}.member_list`)).toEqual([]);
    }
    await expect(bringIn("secretary2", [row(2, "A", "B")])).rejects.toThrow(/not in your branch/);
    const seen = await as("secretary2", `select distinct branch_id from ${s}.member_list`);
    expect(seen.every((r) => r.branch_id === sinkor)).toBe(true);
  });

  it("ends an excuse at once, also on the day it began", async () => {
    const id = await addMember("secretary", { first: "Kebbeh", last: "Zaza" });
    const excuse = async () =>
      (await as("secretary", `select excuse from ${s}.member_list where id = $1`, [id]))[0]?.excuse;
    const save = (reason: string) =>
      as("secretary", `select ${s}.save_excuse($1, $2, null, null, null)`, [id, reason]);
    await save("sick");
    await save("abroad");
    expect(await excuse()).toBe("abroad");
    await as("secretary", `select ${s}.end_excuse($1)`, [id]);
    expect(await excuse()).toBeNull();
  });
});
