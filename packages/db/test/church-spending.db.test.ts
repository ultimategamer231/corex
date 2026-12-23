// Pledges and expenses in Corex Church (docs/church-plan.md, CHU-12 to CHU-14, CHU-19).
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
const s = uniqueSchema("chus");

const PEOPLE = {
  head: "admin",
  pastor: "pastor",
  secretary: "secretary",
  treasurer: "treasurer",
  usher: "usher",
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
const daysAgo = (n: number) =>
  new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);

async function member(name: string, branch = main): Promise<string> {
  const [m] = await as<{ id: string }>(
    "head",
    `select ${s}.save_member(null, $1, $2, 'Test', null, null, null, null, null, false) as id`,
    [branch, name],
  );
  return m?.id ?? "";
}

let numbers = 0;
const pay = async (
  who: string,
  on: string,
  amount: number,
  type = "Building fund",
  cur = "USD",
) => {
  const id = randomUUID();
  numbers += 1;
  await as(
    "treasurer",
    `select ${s}.add_gift($1, $2, $3, $4, null, $5, $6, $7, 'bank', $8, true)`,
    [id, main, on, who, types[type], cur, amount, `REF-${numbers}`],
  );
  return id;
};
const campaign = async (
  type: string,
  start: string,
  id = randomUUID(),
  who: Person = "treasurer",
) => {
  await as(who, `select ${s}.save_campaign($1, $2, $3, $4, $5, null)`, [
    id,
    main,
    `${type} drive`,
    types[type],
    start,
  ]);
  return id;
};
const pledge = (who: Person, c: string, m: string, amount: number, currency = "USD") =>
  as(who, `select ${s}.save_pledge($1, $2, $3, $4, $5)`, [randomUUID(), c, m, currency, amount]);
type Pledge = { id: string; promised: string; paid: string; left_minor: string; currency: string };
const pledges = async (who: Person, c: string) =>
  (await as<Pledge>(who, `select * from ${s}.pledge_list($1)`, [c])).map((p) => [
    p.currency,
    Number(p.promised),
    Number(p.paid),
    Number(p.left_minor),
  ]);

type Ask = { branch?: string; amount?: number; type?: string; currency?: string; id?: string };
const ask = async (who: Person, a: Ask = {}) => {
  const [row] = await as<{ id: string }>(
    who,
    `select ${s}.ask_expense($1, $2, 'Generator fuel', null, null, $3, $4, $5, null) as id`,
    [
      a.id ?? randomUUID(),
      a.branch ?? main,
      types[a.type ?? "Offering"],
      a.currency ?? "USD",
      a.amount ?? 5000,
    ],
  );
  return row?.id ?? "";
};
const decide = (who: Person, id: string, yes: boolean, reason: string | null = null) =>
  as(who, `select ${s}.decide_expense($1, $2, $3)`, [id, yes, reason]);
const payOut = (who: Person, id: string, amount = 5000, on = today) =>
  as(who, `select ${s}.pay_expense($1, $2, $3, 'cash', null)`, [id, amount, on]);
const cancel = (who: Person, id: string, reason = "The shop gave it back") =>
  as(who, `select ${s}.cancel_expense($1, $2)`, [id, reason]);
const status = async (id: string) =>
  (
    await as<{ status: string }>("head", `select status from ${s}.expense_list() where id = $1`, [
      id,
    ])
  )[0]?.status;
const spent = async (type: string, currency = "USD") =>
  Number(
    (
      await as<{ type: string; currency: string; amount_minor: string }>(
        "head",
        `select * from ${s}.expense_totals($1, $2, $2)`,
        [main, today],
      )
    ).find((t) => t.type === type && t.currency === currency)?.amount_minor ?? 0,
  );

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await sql.unsafe(`update ${s}.plan set max_branches = 2`);
  main = (await sql.unsafe<{ id: string }[]>(`select id from ${s}.branches`))[0]?.id ?? "";
  today = (await sql.unsafe<{ d: string }[]>(`select ${s}.today()::text as d`))[0]?.d ?? "";
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chus-${name}`), "Test@2026pass");
    }),
  );
  for (const who of Object.keys(PEOPLE) as Person[])
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], PEOPLE[who], who],
    );
  sinkor =
    (await as<{ id: string }>("head", `select ${s}.save_branch(null, 'Sinkor', null) as id`))[0]
      ?.id ?? "";
  for (const [who, branch] of [
    ["sinkorPastor", sinkor],
    ["pastor", main],
  ] as const)
    await as("head", `select ${s}.set_staff_branches($1, false, $2)`, [users[who], [branch]]);
  types = Object.fromEntries(
    (
      await as<{ id: string; name: string }>("treasurer", `select id, name from ${s}.giving_types`)
    ).map((t) => [t.name, t.id]),
  );
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("pledges", () => {
  it("CHU-12 works out what is left from the gifts, never from something typed", async () => {
    const [grace, daniel] = await Promise.all([member("Grace"), member("Daniel")]);
    await pay(grace, daysAgo(40), 99_900);
    const c = await campaign("Building fund", daysAgo(30));
    await pledge("treasurer", c, grace, 30_000);
    await pledge("treasurer", c, grace, 500_000, "LRD");
    await pledge("treasurer", c, daniel, 10_000);
    // Before the campaign, for something else, and in the other currency: none of it counts.
    await pay(grace, daysAgo(3), 1_000, "Tithes");
    await pay(grace, daysAgo(3), 100_000, "Building fund", "LRD");
    const gift = await pay(grace, daysAgo(2), 22_500);
    await pay(daniel, daysAgo(1), 12_000);
    // Not checked yet, so it does not count.
    await as(
      "treasurer",
      `select ${s}.add_gift($1, $2, $3, $4, null, $5, 'USD', 500, 'orange_money', null, false)`,
      [randomUUID(), main, today, grace, types["Building fund"]],
    );
    expect((await pledges("treasurer", c)).sort()).toEqual([
      ["LRD", 500_000, 100_000, 400_000],
      ["USD", 10_000, 12_000, 0],
      ["USD", 30_000, 22_500, 7_500],
    ]);
    // CHU-07 and CHU-14: totals for the pastor, per currency, and no names.
    const list = await as<Row>("pastor", `select * from ${s}.campaign_list()`);
    expect(list.filter((r) => r.id === c)).toMatchObject([
      { people: 2, currency: "USD", promised: "40000", paid: "34500", left_minor: "7500" },
      { people: 2, currency: "LRD", promised: "500000", paid: "100000", left_minor: "400000" },
    ]);
    await expect(pledges("pastor", c)).rejects.toThrow(/role cannot/);
    // A correction of the gift changes what is left by itself.
    const [fix] = await as<{ id: string }>(
      "treasurer",
      `select ${s}.ask_correction($1, null, $2, null, null, null, null, -2500, false, 'Typed wrong') as id`,
      [randomUUID(), gift],
    );
    await as("head", `select ${s}.decide_correction($1, true)`, [fix?.id]);
    expect(await pledges("treasurer", c)).toContainEqual(["USD", 30_000, 20_000, 10_000]);
    // Promising again changes the promise.
    await pledge("treasurer", c, grace, 20_000);
    expect(await pledges("treasurer", c)).toContainEqual(["USD", 20_000, 20_000, 0]);
    await as("treasurer", `select ${s}.finish_campaign($1, true)`, [c]);
    await expect(pledge("treasurer", c, grace, 1)).rejects.toThrow(/finished/);
  });

  it("never lets one gift pay two pledges", async () => {
    const m = await member("Mercy");
    const c = await campaign("Thanksgiving", daysAgo(20));
    await expect(campaign("Thanksgiving", daysAgo(5))).rejects.toThrow(/Another campaign/);
    await pledge("treasurer", c, m, 5_000);
    await as("treasurer", `select ${s}.finish_campaign($1, true)`, [c]);
    await expect(campaign("Thanksgiving", today)).rejects.toThrow(/later first day/);
    const next = await campaign("Thanksgiving", daysAgo(-1));
    await pledge("treasurer", next, m, 5_000);
    await pay(m, today, 5_000, "Thanksgiving");
    expect(await pledges("treasurer", c)).toEqual([["USD", 5_000, 5_000, 0]]);
    expect(await pledges("treasurer", next)).toEqual([["USD", 5_000, 0, 5_000]]);
    // Opened again it would run into the next one.
    await expect(as("treasurer", `select ${s}.finish_campaign($1, false)`, [c])).rejects.toThrow(
      /Another campaign/,
    );
  });

  it("are written by the treasurer, kept after cancelling, and out of the pastor's log", async () => {
    const m = await member("James");
    const c = await campaign("Offering", daysAgo(1));
    for (const who of ["head", "pastor", "secretary", "usher"] as const)
      await expect(pledge(who, c, m, 100)).rejects.toThrow(/role cannot/);
    await expect(campaign("Tithes", today, undefined, "pastor")).rejects.toThrow(/role cannot/);
    await expect(as("secretary", `select * from ${s}.campaign_list()`)).rejects.toThrow(/role/);
    const elsewhere = await member("Musu", sinkor);
    await expect(pledge("treasurer", c, elsewhere, 100)).rejects.toThrow(
      /another branch|not in your/,
    );
    await pledge("treasurer", c, m, 100);
    const [row] = await as<Pledge>("treasurer", `select * from ${s}.pledge_list($1)`, [c]);
    await expect(as("treasurer", `select ${s}.cancel_pledge($1, ' ')`, [row?.id])).rejects.toThrow(
      /why/,
    );
    await as("treasurer", `select ${s}.cancel_pledge($1, 'Moved away')`, [row?.id]);
    expect(await pledges("treasurer", c)).toEqual([]);
    expect(
      await sql.unsafe(`select reason from ${s}.pledges where id = $1`, [row?.id ?? ""]),
    ).toMatchObject([{ reason: "Moved away" }]);
    expect(
      await as("head", `select 1 from ${s}.audit_events where table_name = 'pledges'`),
    ).toEqual([]);
    for (const table of ["pledges", "campaigns", "expenses"])
      await expect(as("treasurer", `select * from ${s}.${table}`)).rejects.toThrow(/permission/);
  });
});

describe("expenses (CHU-13)", () => {
  it("are never approved by whoever asked, and never paid before", async () => {
    const id = await ask("treasurer");
    await expect(payOut("treasurer", id)).rejects.toThrow(/must approve/);
    for (const who of ["treasurer", "secretary", "usher"] as const)
      await expect(decide(who, id, true)).rejects.toThrow(/role cannot/);
    const before = await spent("Offering");
    await decide("pastor", id, true);
    expect(await spent("Offering")).toBe(before);
    await expect(payOut("pastor", id)).rejects.toThrow(/role cannot/);
    await expect(payOut("treasurer", id, 5001)).rejects.toThrow(/more than what was approved/);
    await expect(payOut("treasurer", id, 5000, daysAgo(1))).rejects.toThrow(/between the approval/);
    await payOut("treasurer", id, 4500);
    await expect(payOut("treasurer", id, 4500)).rejects.toThrow(/already paid/);
    expect(await spent("Offering")).toBe(before + 4500);
    // A pastor asks: another pastor decides, also when the same person has both roles.
    const own = await ask("head");
    await expect(decide("head", own, true)).rejects.toThrow(/Somebody else/);
    await decide("pastor", own, true);
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'pastor', 'both')`,
      [users.treasurer],
    );
    const both = await ask("treasurer");
    await expect(decide("treasurer", both, true)).rejects.toThrow(/Somebody else/);
    await sql.unsafe(`delete from ${s}.memberships where user_id = $1 and role = 'pastor'`, [
      users.treasurer ?? "",
    ]);
    expect(await status(both)).toBe("waiting");
  });

  it("can be refused with a reason, also after approval, and taken back by the asker", async () => {
    const id = await ask("treasurer");
    await expect(decide("pastor", id, false)).rejects.toThrow(/why/);
    await decide("pastor", id, true);
    await decide("head", id, false, "Wait until January");
    await expect(payOut("treasurer", id)).rejects.toThrow(/must approve/);
    await expect(decide("head", id, true)).rejects.toThrow(/already decided/);
    const mine = await ask("treasurer");
    await expect(as("pastor", `select ${s}.withdraw_expense($1)`, [mine])).rejects.toThrow(
      /Only the person/,
    );
    await as("treasurer", `select ${s}.withdraw_expense($1)`, [mine]);
    await expect(decide("pastor", mine, true)).rejects.toThrow(/already decided/);
  });

  it("CHU-10 stay in the list when cancelled, and are taken off on that day", async () => {
    const id = await ask("treasurer", { type: "Tithes", currency: "LRD", amount: 90_000 });
    await decide("pastor", id, true);
    await payOut("treasurer", id, 90_000);
    expect(await spent("Tithes", "LRD")).toBe(90_000);
    expect(await spent("Tithes", "USD")).toBe(0);
    await expect(cancel("treasurer", id)).rejects.toThrow(/role cannot/);
    await expect(cancel("head", id, "")).rejects.toThrow(/why/);
    await cancel("head", id);
    expect(await spent("Tithes", "LRD")).toBe(0);
    expect(await status(id)).toBe("cancelled");
    await expect(cancel("head", id)).rejects.toThrow(/Only a paid/);
  });

  it("asks nothing that nobody could approve", async () => {
    // Sinkor has its own pastor and the head pastor above; take the head pastor away.
    await sql.unsafe(`update ${s}.memberships set status = 'suspended' where user_id = $1`, [
      users.head ?? "",
    ]);
    try {
      await expect(ask("sinkorPastor", { branch: sinkor })).rejects.toThrow(/Nobody else/);
    } finally {
      await sql.unsafe(`update ${s}.memberships set status = 'active' where user_id = $1`, [
        users.head ?? "",
      ]);
    }
    await ask("sinkorPastor", { branch: sinkor });
  });

  it("keep their receipts, for those who see the expense", async () => {
    const id = await ask("head");
    const path = (n: string) => `expenses/${n}/${randomUUID()}.jpg`;
    const add = (who: Person, where: string) =>
      as(who, `select ${s}.add_receipt($1, $2, 1000)`, [id, where]);
    await add("head", path(id));
    await add("treasurer", path(id));
    await expect(add("pastor", path(id))).rejects.toThrow(/who asked or the treasurer/);
    await expect(add("secretary", path(id))).rejects.toThrow(/role cannot/);
    await expect(add("treasurer", path(randomUUID()))).rejects.toThrow(/cannot be kept/);
    await expect(add("treasurer", `expenses/${id}/../x.jpg`)).rejects.toThrow(/cannot be kept/);
    const list = (who: Person) => as(who, `select * from ${s}.receipt_list($1)`, [id]);
    expect(await list("pastor")).toMatchObject([{ added_by: "head" }, { added_by: "treasurer" }]);
    expect(await list("sinkorPastor")).toEqual([]);
    await expect(list("usher")).rejects.toThrow(/role cannot/);
    // Only the functions touch the list: the head pastor cannot add one in somebody's name.
    await expect(
      as(
        "head",
        `insert into ${s}.files (bucket_path, owner_table, owner_id, mime_type, size_bytes, uploaded_by)
         values ('other.jpg', 'expenses', $1, 'image/jpeg', 1, $2)`,
        [id, users.treasurer],
      ),
    ).rejects.toThrow(/permission denied/);
    for (const who of ["head", "treasurer"] as const)
      await expect(as(who, `select 1 from ${s}.files`)).rejects.toThrow(/permission denied/);
  });

  it("are listed by day, or the open ones", async () => {
    const id = await ask("treasurer");
    const has = async (args: string) =>
      (await as("treasurer", `select 1 from ${s}.expense_list(${args}) where id = '${id}'`)).length;
    expect(await has(`p_from => '${today}', p_until => '${today}'`)).toBe(1);
    expect(await has(`p_from => '${daysAgo(9)}', p_until => '${daysAgo(8)}'`)).toBe(0);
    expect(await has(`p_from => '${daysAgo(9)}', p_until => '${daysAgo(8)}', p_open => true`)).toBe(
      1,
    );
    await as("treasurer", `select ${s}.withdraw_expense($1)`, [id]);
    expect(await has("p_open => true")).toBe(0);
  });

  it("CHU-19 stay in their branch", async () => {
    const id = await ask("treasurer");
    await expect(decide("sinkorPastor", id, true)).rejects.toThrow(/branch/);
    expect(
      await as("sinkorPastor", `select 1 from ${s}.expense_list() where id = $1`, [id]),
    ).toEqual([]);
    await expect(ask("sinkorPastor", { branch: main })).rejects.toThrow(/branch/);
    await expect(as("secretary", `select * from ${s}.expense_list()`)).rejects.toThrow(/role/);
  });

  it("are saved once when sent twice, and decided once", async () => {
    const id = randomUUID();
    await ask("treasurer", { id });
    await ask("treasurer", { id });
    const done = await Promise.allSettled([
      decide("pastor", id, true),
      decide("head", id, false, "No"),
      as("treasurer", `select ${s}.withdraw_expense($1)`, [id]),
    ]);
    expect(done.some((d) => d.status === "fulfilled")).toBe(true);
    expect(["refused", "withdrawn"]).toContain(await status(id));
  });
});
