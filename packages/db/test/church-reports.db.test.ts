// Certificates, statements and reports in Corex Church (docs/church-plan.md, CHU-11, CHU-14,
// CHU-18).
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
const s = uniqueSchema("chur");

const PEOPLE = {
  head: "admin",
  pastor: "pastor",
  secretary: "secretary",
  treasurer: "treasurer",
  usher: "usher",
  leader: "dept_head",
  sinkorPastor: "pastor",
} as const;
type Person = keyof typeof PEOPLE;
const users = {} as Record<Person, string>;
let main = "";
let sinkor = "";
let today = "";
let types = {} as Record<string, string>;

type Row = Record<string, unknown>;
const as = <T extends Row = Row>(who: Person, query: string, args: unknown[] = []) =>
  asUser(sql, users[who], async (tx) => [...(await tx.unsafe<T[]>(query, args as never[]))]);
const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);

async function member(first: string, branch = main): Promise<string> {
  const [m] = await as<{ id: string }>(
    "head",
    `select ${s}.save_member(null, $1, $2, 'Test', null, null, null, null, '2020-01-01', false) as id`,
    [branch, first],
  );
  return m?.id ?? "";
}

type Certificate = {
  id: string;
  number: string;
  status: string;
  version: number;
  name: string;
  partner: string | null;
  parents: string | null;
  code: string;
  signer: string | null;
  preparer: string | null;
  church: string | null;
  reason: string | null;
};
type NewCertificate = {
  id?: string;
  branch?: string | null;
  kind?: string;
  member?: string | null;
  partner?: string | null;
  name?: string | null;
  partnerName?: string | null;
  parents?: string | null;
  on?: string;
};
async function make(who: Person, c: NewCertificate): Promise<string> {
  const id = c.id ?? randomUUID();
  await as(
    who,
    `select ${s}.save_certificate($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ELWA beach', 'Pastor Test')`,
    [
      id,
      c.branch === undefined ? main : c.branch,
      c.kind ?? "baptism",
      c.member ?? null,
      c.partner ?? null,
      c.name ?? null,
      c.partnerName ?? null,
      c.parents ?? null,
      c.on ?? today,
    ],
  );
  return id;
}
const read = async (id: string, who: Person = "secretary") =>
  (await as<Certificate>(who, `select * from ${s}.certificate_list($1)`, [id]))[0];
const sign = async (who: Person, id: string, version?: number) =>
  as(who, `select ${s}.sign_certificate($1, $2)`, [
    id,
    version ?? (await read(id, "head"))?.version ?? 1,
  ]);
const cancel = (who: Person, id: string, reason = "The name was wrong") =>
  as(who, `select ${s}.cancel_certificate($1, $2)`, [id, reason]);
const check = (code: string) =>
  sql.unsafe<Row[]>(`select * from ${s}.certificate_by_code($1)`, [code]);

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await sql.unsafe(`update ${s}.plan set max_branches = 2`);
  main = (await sql.unsafe<{ id: string }[]>(`select id from ${s}.branches`))[0]?.id ?? "";
  today = (await sql.unsafe<{ d: string }[]>(`select ${s}.today()::text as d`))[0]?.d ?? "";
  types = Object.fromEntries(
    (
      await sql.unsafe<{ id: string; name: string }[]>(`select id, name from ${s}.giving_types`)
    ).map((t) => [t.name, t.id]),
  );
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chur-${name}`), "Test@2026pass");
    }),
  );
  for (const [name, role] of Object.entries(PEOPLE)) {
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[name as Person], role, name],
    );
  }
  sinkor =
    (await as<{ id: string }>("head", `select ${s}.save_branch(null, 'Sinkor', null) as id`))[0]
      ?.id ?? "";
  for (const name of Object.keys(PEOPLE) as Person[]) {
    if (name === "head") continue;
    await as("head", `select ${s}.set_staff_branches($1, false, $2)`, [
      users[name],
      [name === "sinkorPastor" ? sinkor : main],
    ]);
  }
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("certificates", () => {
  it("CHU-18 gives every certificate its own number, also when two are made at once", async () => {
    const people = await Promise.all(["Ade", "Ben", "Cee", "Dee"].map((n) => member(n)));
    const made = await Promise.all(people.map((m) => make("secretary", { member: m })));
    const numbers = await Promise.all(made.map(async (id) => (await read(id))?.number));
    expect(new Set(numbers).size).toBe(4);
    const year = today.slice(0, 4);
    for (const n of numbers) expect(n).toMatch(new RegExp(`^BAP-${year}-\\d{4}$`));
    // Each kind counts by itself.
    const received = await make("secretary", { kind: "membership", member: people[0] });
    expect((await read(received))?.number).toBe(`MEM-${year}-0001`);
  });

  it("CHU-18 cannot change once it is signed; a mistake is cancelled with a reason", async () => {
    const m = await member("Grace");
    const id = await make("secretary", { member: m });
    // Before signing, a mistake is simply put right.
    await make("secretary", { id, member: m, name: "Grace Kou Test" });
    expect(await read(id)).toMatchObject({ name: "Grace Kou Test", status: "waiting" });
    await expect(sign("secretary", id)).rejects.toThrow(/role cannot/);
    // The pastor read it before the name was put right.
    await expect(sign("pastor", id, 1)).rejects.toThrow(/Read it again/);
    await sign("pastor", id);
    expect(await read(id)).toMatchObject({
      status: "signed",
      signer: "pastor",
      preparer: "secretary",
      church: "Corex Community Church",
    });
    await expect(make("head", { id, member: m, name: "Somebody Else" })).rejects.toThrow(
      /cannot be changed/,
    );
    await expect(sign("pastor", id)).rejects.toThrow(/signed or cancelled already/);
    await expect(cancel("secretary", id)).rejects.toThrow(/role cannot/);
    await expect(cancel("pastor", id, " ")).rejects.toThrow(/Write why/);
    await cancel("pastor", id);
    expect(await read(id)).toMatchObject({ status: "cancelled", reason: "The name was wrong" });
    await expect(sign("pastor", id)).rejects.toThrow(/signed or cancelled already/);
    await expect(make("pastor", { id, member: m })).rejects.toThrow(/cannot be changed/);
    const again = await make("secretary", { member: m });
    expect((await read(again))?.number).not.toBe((await read(id))?.number);
  });

  it("knows what each kind needs", async () => {
    const m = await member("Moses");
    const wife = await member("Comfort");
    const wedding = await make("secretary", { kind: "marriage", member: m, partner: wife });
    expect(await read(wedding)).toMatchObject({ name: "Moses Test", partner: "Comfort Test" });
    const guest = await make("secretary", {
      kind: "marriage",
      member: m,
      partnerName: "Hawa Sirleaf",
    });
    expect((await read(guest))?.partner).toBe("Hawa Sirleaf");
    await expect(make("secretary", { kind: "marriage", member: m })).rejects.toThrow(
      /write a name/,
    );
    await expect(make("secretary", { kind: "marriage", member: m, partner: m })).rejects.toThrow(
      /two different/,
    );
    // The parent is chosen; the child's own name must be written.
    await expect(make("secretary", { kind: "dedication", member: m })).rejects.toThrow(
      /write a name/,
    );
    const child = await make("secretary", {
      kind: "dedication",
      member: m,
      name: "Blessing Test",
      parents: "Moses and Comfort Test",
    });
    expect(await read(child)).toMatchObject({ parents: "Moses and Comfort Test" });
    await expect(make("secretary", { member: m, on: day(1) })).rejects.toThrow(/future/);
    await expect(make("secretary", { kind: "membership", name: "No Member" })).rejects.toThrow(
      /check constraint/,
    );
  });

  it("stays with the office of its own branch", async () => {
    const there = await member("Sinkor", sinkor);
    await expect(make("secretary", { member: there })).rejects.toThrow(/not in your branch/);
    // The member's branch counts, whatever was sent.
    const id = await make("head", { branch: main, member: there });
    expect(await read(id, "secretary")).toBeUndefined();
    expect(await read(id, "sinkorPastor")).toBeDefined();
    await expect(sign("pastor", id)).rejects.toThrow(/not found/);
    await expect(cancel("pastor", id)).rejects.toThrow(/not found/);
    for (const who of ["treasurer", "usher", "leader"] as const) {
      await expect(read(id, who)).rejects.toThrow(/role cannot/);
      await expect(make(who, { name: "Not Me" })).rejects.toThrow(/role cannot/);
    }
    for (const query of [
      `select * from ${s}.certificates`,
      `select * from ${s}.certificate_by_code(gen_random_uuid())`,
      `select ${s}.new_certificate_number('baptism')`,
    ])
      await expect(as("head", query)).rejects.toThrow(/permission denied/);
  });

  it("tells whoever scans the paper whether it is real", async () => {
    const id = await make("secretary", { member: await member("Scan") });
    const code = (await read(id))?.code ?? "";
    expect(await check(code)).toHaveLength(0);
    await sign("head", id);
    expect(await check(code)).toMatchObject([{ status: "signed", name: "Scan Test" }]);
    await cancel("head", id);
    expect(await check(code)).toMatchObject([{ status: "cancelled", name: null, done_by: null }]);
    // Never signed, so never a paper.
    const other = await make("secretary", { member: await member("Never") });
    await cancel("secretary", other);
    expect(await check((await read(other))?.code ?? "")).toHaveLength(0);
  });

  it("forgets the name of somebody who is removed, and never logs it", async () => {
    const m = await member("Forgetme");
    const wife = await member("Keepme");
    const own = await make("secretary", { member: m });
    const wedding = await make("secretary", { kind: "marriage", member: wife, partner: m });
    const child = await make("secretary", {
      kind: "dedication",
      member: m,
      name: "Child Keep",
      parents: "Forgetme Test",
    });
    await sign("head", own);
    await as("head", `select ${s}.erase_member($1)`, [m]);
    expect(await read(own)).toMatchObject({ name: "Removed member", status: "signed" });
    expect(await read(wedding)).toMatchObject({ name: "Keepme Test", partner: "Removed member" });
    expect(await read(child)).toMatchObject({ name: "Child Keep", parents: null });
    const logged = await sql.unsafe<{ text: string }[]>(
      `select e::text as text from ${s}.audit_events e where table_name = 'certificates'`,
    );
    expect(logged.length).toBeGreaterThan(5);
    expect(logged.filter((e) => /Forgetme|Keepme|Child Keep/.test(e.text))).toHaveLength(0);
  });
});

describe("the reading of an event", () => {
  it("is set from the Bible page, for an event still to come", async () => {
    const event = async (on: string) => {
      const id = randomUUID();
      await as(
        "secretary",
        `select ${s}.save_event($1, $2, 'Watch Night', $3, '21:00', null, null, null, 'everyone', null)`,
        [id, main, on],
      );
      return id;
    };
    const set = (who: Person, id: string) =>
      as(who, `select ${s}.set_event_reading($1, 'Psalm 100')`, [id]);
    const id = await event(day(3));
    await set("secretary", id);
    const [e] = await as("secretary", `select reading from ${s}.event_list(null, null, $1)`, [id]);
    expect(e?.reading).toBe("Psalm 100");
    await expect(set("treasurer", id)).rejects.toThrow(/role cannot/);
    await expect(set("sinkorPastor", id)).rejects.toThrow(/not found/);
    await as("secretary", `select ${s}.cancel_event($1, true)`, [id]);
    await expect(set("secretary", id)).rejects.toThrow(/still to come/);
  });
});

describe("reports", () => {
  const give = (m: string | null, on: string, amount: number, more: Partial<Row> = {}) =>
    as<{ id: string }>(
      "treasurer",
      `select ${s}.add_gift($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as id`,
      [
        randomUUID(),
        main,
        on,
        m,
        m ? null : "Visitor",
        types[(more.type as string | undefined) ?? "Tithes"],
        more.currency ?? "USD",
        amount,
        more.method ?? "bank",
        more.reference ?? `REF${randomUUID().slice(0, 8)}`,
        more.checked ?? true,
      ],
    );
  type Line = { name: string; type: string; currency: string; amount_minor: string };
  const statements = (who: Person, m: string | null = null, from = day(-700), until = today) =>
    as<Line>(who, `select * from ${s}.giving_statements(null, $1, $2, $3)`, [from, until, m]);

  it("CHU-11 CHU-14 a statement has only checked money, by type and currency, for few eyes", async () => {
    const m = await member("Statement");
    await give(m, day(-40), 5_000);
    await give(m, day(-10), 2_500);
    await give(m, day(-10), 90_000, { currency: "LRD", type: "Offering" });
    await give(m, day(-9), 7_777, { checked: false });
    await give(null, day(-9), 1_111);
    // Corrected to nothing: written twice.
    const [twice] = await give(m, day(-8), 3_000);
    const [wrong] = await as<{ id: string }>(
      "treasurer",
      `select ${s}.ask_correction(gen_random_uuid(), null, $1, null, null, null, null, -3000, true, 'Written twice') as id`,
      [twice?.id],
    );
    await as("head", `select ${s}.decide_correction($1, true)`, [wrong?.id]);
    const mine = await statements("treasurer", m);
    expect(mine.map((l) => [l.name, l.type, l.currency, Number(l.amount_minor)]).sort()).toEqual([
      ["Statement Test", "Offering", "LRD", 90_000],
      ["Statement Test", "Tithes", "USD", 7_500],
    ]);
    // Another period, other numbers.
    const recent = await statements("treasurer", m, day(-30));
    expect(recent.find((l) => l.currency === "USD")?.amount_minor).toBe("2500");
    // Money still in an open day is not on it.
    const [open] = await as<{ id: string }>("treasurer", `select ${s}.open_day($1, $2) as id`, [
      main,
      day(-3),
    ]);
    expect(open?.id).toBeTruthy();
    await give(m, day(-3), 4_000, { method: "cash", reference: null, checked: false });
    expect(await statements("treasurer", m)).toHaveLength(mine.length);
    for (const who of ["head", "pastor", "secretary", "usher", "leader"] as const)
      await expect(statements(who)).rejects.toThrow(/role cannot/);
    await as("head", `select ${s}.set_giving_names(true)`);
    expect((await statements("pastor", m)).length).toBe(mine.length);
    expect(await statements("sinkorPastor")).toEqual([]);
    await as("head", `select ${s}.set_giving_names(false)`);
  });

  it("the months add up to the same total as the page of the same dates", async () => {
    await give(null, day(-75), 1_234, { type: "Offering" });
    const from = day(-90);
    const months = await as<Line & { month: string }>(
      "pastor",
      `select *, month::text as month from ${s}.giving_months(null, $1, $2)`,
      [from, today],
    );
    const total = await as<Line>("pastor", `select * from ${s}.giving_totals(null, $1, $2)`, [
      from,
      today,
    ]);
    const sum = (rows: Line[], currency: string) =>
      rows.filter((r) => r.currency === currency).reduce((n, r) => n + Number(r.amount_minor), 0);
    for (const currency of ["USD", "LRD"]) expect(sum(months, currency)).toBe(sum(total, currency));
    expect(new Set(months.map((r) => r.month)).size).toBeGreaterThan(1);
    expect(months.every((r) => r.month.endsWith("-01"))).toBe(true);
    await expect(
      as("secretary", `select * from ${s}.giving_months(null, $1, $2)`, [from, today]),
    ).rejects.toThrow(/role cannot/);
  });

  it("counts how a department came to the services and to its own meetings", async () => {
    const [d] = await as<{ id: string }>(
      "head",
      `select ${s}.save_department(null, $1, 'Choir', null) as id`,
      [main],
    );
    const people = await Promise.all(["Sing", "Song"].map((n) => member(n)));
    for (const m of people)
      await as("head", `select ${s}.set_department_member($1, $2, true, null)`, [d?.id, m]);
    const service = randomUUID();
    await as("head", `select ${s}.save_service($1, $2, 'Sunday service', $3, '00:00', true)`, [
      service,
      main,
      today,
    ]);
    await as("usher", `select ${s}.check_in($1, $2, now(), 'name')`, [service, people[0]]);
    await as("head", `select ${s}.save_department_attendance($1, $2, $3)`, [
      d?.id,
      day(-1),
      people,
    ]);
    const list = await as(
      "pastor",
      `select * from ${s}.department_totals(null, $1, $2) where department_id = $3`,
      [day(-7), today, d?.id],
    );
    expect(list).toMatchObject([
      { name: "Choir", people: 2, services: 1, came: 1, meetings: 1, met: 2 },
    ]);
    await expect(
      as("treasurer", `select * from ${s}.department_totals(null, $1, $2)`, [day(-7), today]),
    ).rejects.toThrow(/role cannot/);
    expect(
      await as("sinkorPastor", `select * from ${s}.department_totals($1, $2, $3)`, [
        main,
        day(-7),
        today,
      ]),
    ).toEqual([]);
  });

  it("counts the people met in each month", async () => {
    await as(
      "secretary",
      `select ${s}.save_contact(gen_random_uuid(), $1, 'New Person', null, null, 'Market', $2, null, null)`,
      [main, today],
    );
    const months = await as<{ month: string; met: number }>(
      "secretary",
      `select month::text as month, met from ${s}.contact_months(null, $1, $2)`,
      [day(-70), today],
    );
    expect(months.length).toBeGreaterThanOrEqual(3);
    expect(months.at(-1)).toEqual({ month: `${today.slice(0, 7)}-01`, met: 1 });
    await expect(
      as("treasurer", `select * from ${s}.contact_months(null, $1, $2)`, [day(-70), today]),
    ).rejects.toThrow(/role cannot/);
  });
});
