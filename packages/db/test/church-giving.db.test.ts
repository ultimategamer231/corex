// Giving in Corex Church (docs/church-plan.md, CHU-07 to CHU-14): two counts, closed days,
// payments to check, corrections, and who sees names.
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
const s = uniqueSchema("chug");

const PEOPLE = {
  head: "admin",
  pastor: "pastor",
  secretary: "secretary",
  treasurer: "treasurer",
  treasurer2: "treasurer",
  usher: "usher",
  choir: "dept_head",
  sinkorTreasurer: "treasurer",
} as const;
type Person = keyof typeof PEOPLE;
const users = {} as Record<Person, string>;
let main = "";
let sinkor = "";
let grace = "";
let types = {} as Record<string, string>;

type Row = Record<string, unknown>;
const as = <T extends Row = Row>(who: Person, query: string, args: unknown[] = []) =>
  asUser(sql, users[who], async (tx) => [...(await tx.unsafe<T[]>(query, args as never[]))]);

let back = 0;
/** Every test has a day of its own, so they do not touch each other's money. */
async function newDay(
  who: Person = "treasurer",
  branch = main,
): Promise<{ id: string; on: string }> {
  back += 1;
  const [row] = await sql.unsafe<{ on: string }[]>(
    `select (${s}.today() - $1::int)::text as "on"`,
    [back],
  );
  const on = row?.on ?? "";
  const [day] = await as<{ id: string }>(who, `select ${s}.open_day($1, $2) as id`, [branch, on]);
  return { id: day?.id ?? "", on };
}

type Line = [type: string, currency: string, amount: number];
const count = (who: Person, day: string, ...lines: Line[]) =>
  as(who, `select ${s}.submit_count($1, $2::text::jsonb)`, [
    day,
    JSON.stringify(lines.map(([t, currency, amount]) => ({ type: types[t], currency, amount }))),
  ]);
type State = {
  mine: Record<string, number> | null;
  agreed: boolean;
  total: Record<string, number> | null;
  counts: { name: string; me: boolean; times: number }[];
  different: string[];
};
const state = async (who: Person, day: string) =>
  (await as<{ v: State }>(who, `select ${s}.count_state($1) as v`, [day]))[0]?.v as State;
const close = (who: Person, day: string) => as(who, `select ${s}.close_day($1)`, [day]);

type Gift = {
  id?: string;
  on: string;
  member?: string | null;
  giver?: string;
  type?: string;
  currency?: string;
  amount?: number;
  method?: string;
  reference?: string;
  checked?: boolean;
  branch?: string;
};
async function give(who: Person, g: Gift): Promise<string> {
  const [row] = await as<{ id: string }>(
    who,
    `select ${s}.add_gift($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as id`,
    [
      g.id ?? randomUUID(),
      g.branch ?? main,
      g.on,
      g.member === undefined ? grace : g.member,
      g.giver ?? null,
      types[g.type ?? "Tithes"],
      g.currency ?? "USD",
      g.amount ?? 2000,
      g.method ?? "cash",
      g.reference ?? null,
      g.checked ?? false,
    ],
  );
  return row?.id ?? "";
}

type Ask = {
  day?: string;
  gift?: string;
  member?: string;
  type?: string;
  currency?: string;
  amount: number;
  total?: boolean;
  reason?: string;
};
async function ask(who: Person, c: Ask): Promise<string> {
  const [row] = await as<{ id: string }>(
    who,
    `select ${s}.ask_correction($1, $2, $3, $4, null, $5, $6, $7, $8, $9) as id`,
    [
      randomUUID(),
      c.day ?? null,
      c.gift ?? null,
      c.member ?? null,
      c.gift ? null : types[c.type ?? "Tithes"],
      c.gift ? null : (c.currency ?? "USD"),
      c.amount,
      c.total ?? true,
      c.reason ?? "One envelope was entered twice",
    ],
  );
  return row?.id ?? "";
}
const decide = (who: Person, id: string, yes: boolean) =>
  as(who, `select ${s}.decide_correction($1, $2)`, [id, yes]);

type Total = { type: string; currency: string; method: string; amount_minor: string };
const totals = async (who: Person, from: string, until = from, branch: string | null = main) =>
  (await as<Total>(who, `select * from ${s}.giving_totals($1, $2, $3)`, [branch, from, until])).map(
    (t) => [t.type, t.currency, t.method, Number(t.amount_minor)],
  );
type Listed = { id: string; name: string; now_minor: string; status: string; amount_minor: string };
const gifts = (who: Person, member = grace) =>
  as<Listed>(who, `select * from ${s}.gift_list(p_member => $1)`, [member]);

/** Counted by both and closed by the treasurer. */
async function closed(...lines: Line[]) {
  const day = await newDay();
  await count("treasurer", day.id, ...lines);
  await count("secretary", day.id, ...lines);
  await close("treasurer", day.id);
  return day;
}

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await sql.unsafe(`update ${s}.plan set max_branches = 2`);
  main = (await sql.unsafe<{ id: string }[]>(`select id from ${s}.branches`))[0]?.id ?? "";
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chug-${name}`), "Test@2026pass");
    }),
  );
  const join = (who: Person) =>
    sql.unsafe(`insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`, [
      users[who],
      PEOPLE[who],
      who,
    ]);
  for (const who of Object.keys(PEOPLE) as Person[]) if (who !== "sinkorTreasurer") await join(who);
  sinkor =
    (await as<{ id: string }>("head", `select ${s}.save_branch(null, 'Sinkor', null) as id`))[0]
      ?.id ?? "";
  await join("sinkorTreasurer");
  await as("head", `select ${s}.set_staff_branches($1, false, $2)`, [
    users.sinkorTreasurer,
    [sinkor],
  ]);
  const [m] = await as<{ id: string }>(
    "secretary",
    `select ${s}.save_member(null, $1, 'Grace', 'Toe', null, null, null, null, null, false) as id`,
    [main],
  );
  grace = m?.id ?? "";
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

describe("counting the offering", () => {
  it("CHU-08 closes only when two different people have the same count", async () => {
    const day = await newDay();
    await expect(close("treasurer", day.id)).rejects.toThrow(/Two people must count/);
    await count("treasurer", day.id, ["Tithes", "USD", 64200], ["Tithes", "LRD", 4850000]);
    // The same person twice is still one person.
    await count("treasurer", day.id, ["Tithes", "USD", 64200], ["Tithes", "LRD", 4850000]);
    await expect(close("treasurer", day.id)).rejects.toThrow(/Two people must count/);
    await count("secretary", day.id, ["Tithes", "USD", 64000], ["Tithes", "LRD", 4850000]);
    await expect(close("treasurer", day.id)).rejects.toThrow(/Two people must count/);
    // Only the wrong line again; the order of the lines and a zero make no difference.
    await count(
      "secretary",
      day.id,
      ["Offering", "USD", 0],
      ["Tithes", "LRD", 4850000],
      ["Tithes", "USD", 64200],
    );
    await expect(close("secretary", day.id)).rejects.toThrow(/role cannot/);
    await expect(close("head", day.id)).rejects.toThrow(/role cannot/);
    await close("treasurer", day.id);
    const [row] = await as("treasurer", `select * from ${s}.giving_days where id = $1`, [day.id]);
    expect(row).toMatchObject({
      status: "closed",
      counted_by: users.treasurer,
      counted_again_by: users.secretary,
    });
  });

  it("CHU-08 never tells one person what the other counted", async () => {
    const day = await newDay();
    await count("treasurer", day.id, ["Tithes", "USD", 64200], ["Offering", "LRD", 100]);
    const before = await state("secretary", day.id);
    expect(before).toMatchObject({ mine: null, agreed: false, total: null, different: [] });
    expect(before.counts).toMatchObject([{ name: "treasurer", me: false, times: 1 }]);
    // Sending something just to look: only which line is different, no amount.
    await count("secretary", day.id, ["Tithes", "USD", 1], ["Offering", "LRD", 100]);
    const after = await state("secretary", day.id);
    expect(after.different).toEqual([`${types.Tithes ?? ""}:USD`]);
    expect(JSON.stringify([before, after])).not.toContain("64200");
    // Nor from the tables, the activity log or the list of days.
    for (const who of ["secretary", "head", "treasurer2"] as const) {
      await expect(as(who, `select * from ${s}.offering_counts`)).rejects.toThrow(/permission/);
      await expect(as(who, `select * from ${s}.current_counts($1)`, [day.id])).rejects.toThrow(
        /permission/,
      );
    }
    expect(
      await as("head", `select 1 from ${s}.audit_events where table_name = 'offering_counts'`),
    ).toEqual([]);
  });

  it("CHU-08 lets nobody count until they have guessed the other count", async () => {
    const day = await newDay();
    await sql.unsafe(
      `insert into ${s}.offering_counts (day_id, counted_by, lines)
       select $1, $2, jsonb_build_object('x:USD', n) from generate_series(1, 30) n`,
      [day.id, users.secretary],
    );
    await expect(count("secretary", day.id, ["Tithes", "USD", 100])).rejects.toThrow(/30 times/);
    await count("pastor", day.id, ["Tithes", "USD", 100]);
  });

  it("lets the secretary see the total of an offering they counted, and no other", async () => {
    const day = await newDay();
    await count("treasurer", day.id, ["Tithes", "USD", 500]);
    await count("pastor", day.id, ["Tithes", "USD", 500]);
    expect((await state("secretary", day.id)).total).toBeNull();
    expect((await state("treasurer", day.id)).total).not.toBeNull();
    await count("secretary", day.id, ["Tithes", "USD", 500]);
    expect((await state("secretary", day.id)).total).toEqual({
      [`${types.Tithes ?? ""}:USD`]: 500,
    });
    await close("treasurer", day.id);
    expect(await as("secretary", `select * from ${s}.day_totals`)).toEqual([]);
    await expect(
      as("secretary", `select * from ${s}.giving_totals(null, $1, $1)`, [day.on]),
    ).rejects.toThrow(/role cannot/);
    await expect(as("secretary", `select * from ${s}.correction_list()`)).rejects.toThrow(
      /role cannot/,
    );
  });

  it("closes a day once when two people press at the same time", async () => {
    const day = await newDay();
    await count("treasurer", day.id, ["Tithes", "USD", 500]);
    await count("secretary", day.id, ["Tithes", "USD", 500]);
    const done = await Promise.allSettled([
      close("treasurer", day.id),
      close("treasurer2", day.id),
      count("secretary", day.id, ["Tithes", "USD", 600]),
    ]);
    expect(done.filter((d) => d.status === "fulfilled").length).toBeLessThanOrEqual(2);
    const [{ n } = { n: 0 }] = await sql.unsafe<{ n: number }[]>(
      `select count(*)::int as n from ${s}.day_totals where day_id = $1`,
      [day.id],
    );
    expect(n).toBeLessThanOrEqual(1);
  });

  it("CHU-09 leaves a closed day as it is", async () => {
    const day = await closed(["Tithes", "USD", 5000]);
    await expect(count("treasurer", day.id, ["Tithes", "USD", 1])).rejects.toThrow(/closed/);
    await expect(give("treasurer", { on: day.on })).rejects.toThrow(/closed/);
    await expect(close("treasurer", day.id)).rejects.toThrow(/closed/);
    await expect(as("treasurer", `select ${s}.remove_day($1)`, [day.id])).rejects.toThrow(/closed/);
    for (const table of ["day_totals", "giving_days", "gifts", "corrections"]) {
      await expect(as("treasurer", `delete from ${s}.${table}`)).rejects.toThrow(/permission/);
      await expect(
        as("treasurer", `insert into ${s}.${table} select * from ${s}.${table}`),
      ).rejects.toThrow(/permission/);
    }
  });

  it("refuses to close when the envelopes are more than what was counted", async () => {
    const day = await newDay();
    const id = await give("treasurer", { on: day.on, amount: 6000 });
    await give("treasurer", { on: day.on, currency: "LRD", amount: 100 });
    for (const who of ["treasurer", "secretary"] as const)
      await count(who, day.id, ["Tithes", "USD", 5000], ["Tithes", "LRD", 100]);
    await expect(close("treasurer", day.id)).rejects.toThrow(
      /more than what was counted: Tithes in US dollars\./,
    );
    await as("treasurer", `select ${s}.cancel_gift($1, 'Written twice')`, [id]);
    await close("treasurer", day.id);
    // CHU-10: the cancelled envelope is still there, with the reason.
    const [kept] = (await gifts("treasurer")).filter((g) => g.id === id);
    expect(kept).toMatchObject({ status: "cancelled", reason: "Written twice" });
  });

  it("removes a day opened by mistake, but none with money", async () => {
    const day = await newDay();
    await expect(as("secretary", `select ${s}.remove_day($1)`, [day.id])).rejects.toThrow(/role/);
    await as("treasurer", `select ${s}.remove_day($1)`, [day.id]);
    const used = await newDay();
    await give("treasurer", { on: used.on });
    await expect(as("treasurer", `select ${s}.remove_day($1)`, [used.id])).rejects.toThrow(/stays/);
  });
});

describe("money", () => {
  it("CHU-07 keeps Liberian and US dollars apart everywhere", async () => {
    const day = await closed(["Tithes", "USD", 5000], ["Tithes", "LRD", 700000]);
    expect(await totals("treasurer", day.on)).toEqual([
      ["Tithes", "LRD", "cash", 700000],
      ["Tithes", "USD", "cash", 5000],
    ]);
    await expect(
      give("treasurer", { on: day.on, currency: "EUR", method: "bank" }),
    ).rejects.toThrow(/currency/);
  });

  it("CHU-11 counts mobile money after it was checked, and each payment once", async () => {
    const { on } = await newDay();
    const id = await give("treasurer", { on, method: "orange_money", amount: 2500 });
    expect(await totals("treasurer", on)).toEqual([]);
    const check = (gift: string, found: boolean, reference: string | null, reason?: string) =>
      as("treasurer", `select ${s}.check_gift($1, $2, $3, $4)`, [
        gift,
        found,
        reference,
        reason ?? null,
      ]);
    await expect(check(id, true, null)).rejects.toThrow(/number of the payment/);
    await expect(
      as("head", `select ${s}.check_gift($1, true, 'X123', null)`, [id]),
    ).rejects.toThrow(/role cannot/);
    await check(id, true, "PP2312.8841.A01");
    await check(id, true, "PP2312.8841.A01");
    expect(await totals("treasurer", on)).toEqual([["Tithes", "USD", "orange_money", 2500]]);
    // The same payment again, written differently and with another way of paying.
    await expect(
      give("treasurer", { on, method: "mtn_momo", reference: "pp2312 8841 a01", checked: true }),
    ).rejects.toThrow(/already written down/);
    // A rejected one does not count and frees its number.
    const wrong = await give("treasurer", { on, method: "bank", reference: "TRX 77" });
    await expect(check(wrong, false, null)).rejects.toThrow(/why/);
    await check(wrong, false, null, "Not in the account");
    await expect(check(wrong, true, null)).rejects.toThrow(/already decided/);
    await give("treasurer", { on, method: "bank", reference: "trx-77", checked: true, amount: 9 });
    expect(await totals("treasurer", on)).toContainEqual(["Tithes", "USD", "bank", 9]);
  });

  it("saves the same gift once, and never changes it", async () => {
    const day = await newDay();
    const id = randomUUID();
    await give("treasurer", { id, on: day.on });
    await give("treasurer", { id, on: day.on });
    await expect(give("treasurer", { id, on: day.on, amount: 1 })).rejects.toThrow(/other details/);
    const mine = (await gifts("treasurer")).filter((g) => g.id === id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ amount_minor: "2000", status: "confirmed" });
    await expect(give("treasurer", { on: day.on, member: null })).rejects.toThrow(/write a name/);
    await give("treasurer", { on: day.on, member: null, giver: "A visitor from Ganta" });
    await expect(give("treasurer", { on: "2999-01-01" })).rejects.toThrow(/date/);
    for (const who of ["head", "pastor", "secretary", "usher", "choir"] as const)
      await expect(give(who, { on: day.on })).rejects.toThrow(/role cannot/);
  });
});

describe("corrections (CHU-09)", () => {
  it("are asked by one person, approved by another, and count on the day of approval", async () => {
    const day = await closed(["Tithes", "USD", 5000]);
    const [{ today } = { today: "" }] = await sql.unsafe<{ today: string }[]>(
      `select ${s}.today()::text as today`,
    );
    const total = async () =>
      (await totals("head", today)).find((t) => t[0] === "Tithes" && t[2] === "cash")?.[3] ?? 0;
    const before = Number(await total());
    const id = await ask("treasurer", { day: day.id, amount: -500 });
    expect(await total()).toBe(before);
    await expect(decide("treasurer", id, true)).rejects.toThrow(/Somebody else/);
    await expect(decide("treasurer2", id, true)).rejects.toThrow(/role cannot/);
    await expect(decide("secretary", id, true)).rejects.toThrow(/role cannot/);
    await decide("pastor", id, true);
    await expect(decide("head", id, true)).rejects.toThrow(/already decided/);
    expect(await total()).toBe(before - 500);
    // The report of the closed day itself is as it was.
    expect(await totals("head", day.on)).toEqual([["Tithes", "USD", "cash", 5000]]);
    await expect(ask("head", { day: day.id, amount: -1 })).rejects.toThrow(/role cannot/);
    await expect(ask("treasurer", { day: day.id, amount: -4501 })).rejects.toThrow(/more than/);
    await expect(ask("treasurer", { day: day.id, amount: 5, reason: " x " })).rejects.toThrow(
      /went wrong/,
    );
  });

  it("change what a member gave, with or without the counted total", async () => {
    const day = await newDay();
    const id = await give("treasurer", { on: day.on, amount: 3000 });
    await expect(ask("treasurer", { gift: id, amount: -100 })).rejects.toThrow(/still open/);
    for (const who of ["treasurer", "secretary"] as const)
      await count(who, day.id, ["Tithes", "USD", 5000]);
    await close("treasurer", day.id);
    await expect(as("treasurer", `select ${s}.cancel_gift($1, 'x')`, [id])).rejects.toThrow(
      /closed/,
    );
    const now = async () => (await gifts("treasurer")).find((g) => g.id === id)?.now_minor;
    await expect(ask("treasurer", { gift: id, amount: -3001, total: false })).rejects.toThrow(
      /more than the gift/,
    );
    await decide("head", await ask("treasurer", { gift: id, amount: -3000, total: false }), true);
    expect(await now()).toBe("0");
    // It was Daniel's: an envelope that was left out fits in the counted total again.
    const added = await ask("treasurer", {
      day: day.id,
      member: grace,
      amount: 5000,
      total: false,
    });
    await decide("head", added, true);
    expect((await gifts("treasurer")).find((g) => g.id === added)).toMatchObject({
      now_minor: "5000",
      status: "confirmed",
    });
    await expect(
      ask("treasurer", { day: day.id, member: grace, amount: 1, total: false }),
    ).rejects.toThrow(/more than what was counted/);
    const list = await as<Row>("treasurer", `select * from ${s}.correction_list(null, $1)`, [
      day.id,
    ]);
    expect(list.map((c) => c.status).sort()).toEqual(["approved", "approved"]);
  });

  it("are asked once for the same gift", async () => {
    const { on } = await newDay();
    const gift = await give("treasurer", {
      on,
      method: "orange_money",
      reference: "ONCE 4471",
      amount: 10000,
      checked: true,
    });
    const first = await ask("treasurer", { gift, amount: -4000 });
    await expect(ask("treasurer2", { gift, amount: -4000 })).rejects.toThrow(/waiting already/);
    await decide("treasurer", first, false);
    await decide("pastor", await ask("treasurer", { gift, amount: -4000 }), true);
    // Decided: a new one can be asked.
    await ask("treasurer", { gift, amount: 1000 });
  });

  it("are the only way to change a checked payment", async () => {
    const { on } = await newDay();
    const id = await give("treasurer", {
      on,
      method: "bank",
      reference: "BANK-9001",
      checked: true,
      amount: 700,
    });
    await expect(as("treasurer", `select ${s}.cancel_gift($1, 'x')`, [id])).rejects.toThrow(
      /only through a correction/,
    );
    const c = await ask("treasurer", { gift: id, amount: -700, total: false });
    const [listed] = (await as<Row>("head", `select * from ${s}.correction_list()`)).filter(
      (r) => r.id === c,
    );
    expect(listed).toMatchObject({ kind: "payment", changes_total: true, name: null });
    await decide("head", c, true);
    expect((await gifts("treasurer")).find((g) => g.id === id)?.now_minor).toBe("0");
    // It was somebody else's: the same payment is written down again, once.
    const again = { on, method: "bank", reference: "bank 9001", checked: true, amount: 700 };
    await give("treasurer", { ...again, member: null, giver: "Daniel Toe" });
    await expect(give("treasurer", again)).rejects.toThrow(/already written down/);
    await expect(ask("treasurer", { gift: id, amount: 5 })).rejects.toThrow(/Write it down again/);
  });
});

describe("who sees what", () => {
  it("CHU-14 shows names to the treasurer, and to pastors only after the church opened them", async () => {
    await give("treasurer", { on: (await newDay()).on });
    const closedFor = async (who: Person) => {
      await expect(gifts(who)).rejects.toThrow(/role cannot/);
      await expect(as(who, `select * from ${s}.gifts`)).rejects.toThrow(/permission/);
    };
    for (const who of ["head", "pastor", "secretary", "usher", "choir"] as const)
      await closedFor(who);
    // Not in the activity log either, where the head pastor reads everything else.
    expect(
      await as(
        "head",
        `select 1 from ${s}.audit_events where table_name in ('gifts', 'corrections')`,
      ),
    ).toEqual([]);
    expect(
      await as("head", `select 1 from ${s}.audit_events where table_name = 'giving_days' limit 1`),
    ).toHaveLength(1);
    for (const who of ["pastor", "treasurer", "secretary"] as const)
      await expect(as(who, `select ${s}.set_giving_names(true)`)).rejects.toThrow(/role cannot/);
    expect(await as("treasurer", `select * from ${s}.giving_names_state()`)).toEqual([]);
    await as("head", `select ${s}.set_giving_names(true)`);
    expect((await gifts("pastor")).length).toBeGreaterThan(0);
    await closedFor("secretary");
    const seen = await as("treasurer", `select * from ${s}.giving_names_state()`);
    expect(seen).toMatchObject([{ opened: true, changed_by: "head" }]);
    await as("head", `select ${s}.set_giving_names(false)`);
    await closedFor("pastor");
  });

  it("CHU-19 keeps the money of one branch from another", async () => {
    const day = await closed(["Tithes", "USD", 123]);
    await expect(count("sinkorTreasurer", day.id, ["Tithes", "USD", 1])).rejects.toThrow(/branch/);
    await expect(state("sinkorTreasurer", day.id)).rejects.toThrow(/branch/);
    expect(await totals("sinkorTreasurer", day.on, day.on, null)).toEqual([]);
    expect(await gifts("sinkorTreasurer")).toEqual([]);
    expect(await as("sinkorTreasurer", `select * from ${s}.correction_list()`)).toEqual([]);
    expect(await as("sinkorTreasurer", `select * from ${s}.day_totals`)).toEqual([]);
    await expect(ask("sinkorTreasurer", { day: day.id, amount: -1 })).rejects.toThrow(/branch/);
    await expect(
      give("sinkorTreasurer", { on: day.on, branch: sinkor, member: grace }),
    ).rejects.toThrow(/branch/);
    // Two branches count the same Sunday apart.
    const [there] = await as<{ id: string }>(
      "sinkorTreasurer",
      `select ${s}.open_day($1, $2) as id`,
      [sinkor, day.on],
    );
    expect(there?.id).not.toBe(day.id);
  });

  it("lets the church name its own types, and keeps the old ones on old money", async () => {
    const save = (who: Person, id: string | null, name: string, active = true) =>
      as<{ id: string }>(who, `select ${s}.save_giving_type($1, $2, $3) as id`, [id, name, active]);
    const [row] = await save("head", null, "Missions");
    await expect(save("head", null, "missions")).rejects.toThrow(/already a type/);
    await expect(save("treasurer", null, "Mine")).rejects.toThrow(/role cannot/);
    await save("head", row?.id ?? "", "Missions", false);
    types.Missions = row?.id ?? "";
    await expect(give("treasurer", { on: (await newDay()).on, type: "Missions" })).rejects.toThrow(
      /what it is for/,
    );
    // A day of the past can still be corrected for it.
    const day = await closed(["Missions", "USD", 700]);
    await ask("treasurer", { day: day.id, type: "Missions", amount: -100 });
  });
});
