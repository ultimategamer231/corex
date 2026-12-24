// A church with three branches (docs/church-plan.md, C9, CHU-19 and CHU-20): moving a member,
// the branches beside each other, and closing one.
import { createHash, randomUUID } from "node:crypto";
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
const s = uniqueSchema("chub");

/** The head pastor and head treasurer see all; the others one branch each. */
const PEOPLE = {
  head: "admin",
  headTreasurer: "treasurer",
  secretary: "secretary",
  usher: "usher",
  sinkorPastor: "pastor",
  sinkorSecretary: "secretary",
  sinkorTreasurer: "treasurer",
  gbarngaSecretary: "secretary",
} as const;
type Person = keyof typeof PEOPLE;
const users = {} as Record<Person, string>;
const branch = { main: "", sinkor: "", gbarnga: "" };
let types: Record<string, string> = {};

type Row = Record<string, unknown>;
const as = <T extends Row = Row>(who: Person, query: string, args: unknown[] = []) =>
  asUser(sql, users[who], async (tx) => [...(await tx.unsafe<T[]>(query, args as never[]))]);
const one = async <T>(who: Person, call: string, args: unknown[] = []): Promise<T> =>
  (await as<{ v: T }>(who, `select ${s}.${call} as v`, args))[0]?.v as T;
const raw = <T extends Row = Row>(query: string, args: unknown[] = []) =>
  sql.unsafe<T[]>(query, args as never[]);

async function member(first: string, where = branch.main): Promise<string> {
  const id = randomUUID();
  await as(
    "head",
    `select ${s}.save_member($1, $2, $3, 'Toe', null, null, null, null, '2019-04-07', false)`,
    [id, where, first],
  );
  await raw(`update ${s}.members set created_at = now() - interval '1 year' where id = $1`, [id]);
  return id;
}

/** A main service `ago` days back in one branch, with these members there. */
async function service(where: string, ago: number, ...people: string[]): Promise<string> {
  const [row] = await raw<{ id: string }>(
    `insert into ${s}.services (branch_id, name, service_date, starts_at, is_main)
     values ($1, 'Sunday service', ${s}.today() - $2::int, '09:00', true) returning id`,
    [where, ago],
  );
  for (const id of people)
    await raw(
      `insert into ${s}.attendance (service_id, member_id, checked_in_at, method) values ($1, $2, now(), 'scan')`,
      [row?.id, id],
    );
  return row?.id ?? "";
}

type Move = {
  id: string;
  member_id: string;
  name: string;
  from_name: string;
  to_name: string;
  status: string;
  can_answer: boolean;
  can_cancel: boolean;
  can_open: boolean;
};
const moves = (who: Person, id: string) =>
  as<Move>(who, `select * from ${s}.move_list() where member_id = $1`, [id]);

/** Asks as the main secretary and accepts as Sinkor's. */
async function moveToSinkor(id: string) {
  await one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor]);
  const [move] = await moves("sinkorSecretary", id);
  await one("sinkorSecretary", "answer_move($1, true)", [move?.id]);
}

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await raw(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await raw(`update ${s}.plan set max_branches = 3`);
  branch.main = (await raw<{ id: string }>(`select id from ${s}.branches`))[0]?.id ?? "";
  types = Object.fromEntries(
    (await raw<{ id: string; name: string }>(`select id, name from ${s}.giving_types`)).map((t) => [
      t.name,
      t.id,
    ]),
  );
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chub-${name}`), "Test@2026pass");
    }),
  );
  for (const [name, role] of Object.entries(PEOPLE))
    await raw(`insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`, [
      users[name as Person],
      role,
      name,
    ]);
  branch.sinkor = await one("head", "save_branch(null, 'Sinkor', null)");
  branch.gbarnga = await one("head", "save_branch(null, 'Gbarnga', null)");
  const works: Partial<Record<Person, string>> = {
    secretary: branch.main,
    usher: branch.main,
    sinkorPastor: branch.sinkor,
    sinkorSecretary: branch.sinkor,
    sinkorTreasurer: branch.sinkor,
    gbarngaSecretary: branch.gbarnga,
  };
  for (const [name, id] of Object.entries(works))
    await one("head", "set_staff_branches($1, false, $2)", [users[name as Person], [id]]);
  await one("head", "set_staff_branches($1, true, '{}')", [users.headTreasurer]);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("moving a member (CHU-20)", () => {
  it("is asked by the branch they leave and accepted by the one they go to", async () => {
    const id = await member("Daniel");
    expect(await one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor])).toBe(1);
    await expect(one("secretary", "ask_move($1, $2, false)", [id, branch.gbarnga])).rejects.toThrow(
      /already waiting/,
    );
    const [own] = await moves("secretary", id);
    expect(own).toMatchObject({ status: "waiting", can_answer: false, can_cancel: true });
    const [move] = await moves("sinkorSecretary", id);
    expect(move).toMatchObject({
      name: "Daniel Toe",
      from_name: "Main church",
      to_name: "Sinkor",
      can_answer: true,
      can_cancel: false,
      can_open: false,
    });
    // Neither the asking branch nor a third one answers, and the third sees nothing.
    expect(await moves("gbarngaSecretary", id)).toEqual([]);
    for (const who of ["secretary", "gbarngaSecretary"] as const)
      await expect(one(who, "answer_move($1, true)", [move?.id])).rejects.toThrow(
        /not in your branch/,
      );
    for (const who of ["usher", "sinkorTreasurer"] as const)
      await expect(one(who, "answer_move($1, true)", [move?.id])).rejects.toThrow(/role cannot/);
    await one("sinkorSecretary", "answer_move($1, true)", [move?.id]);
    await expect(one("sinkorSecretary", "answer_move($1, false)", [move?.id])).rejects.toThrow(
      /already answered/,
    );
    const seen = (who: Person) => as(who, `select id from ${s}.members where id = $1`, [id]);
    expect(await seen("secretary")).toHaveLength(0);
    expect(await seen("sinkorSecretary")).toHaveLength(1);
    expect((await moves("secretary", id))[0]).toMatchObject({
      status: "accepted",
      can_open: false,
    });
    expect((await moves("sinkorSecretary", id))[0]).toMatchObject({ can_open: true });
  });

  it("changes nothing when it is refused or taken back", async () => {
    const id = await member("Stays");
    const where = async () =>
      (await raw<{ b: string }>(`select branch_id as b from ${s}.members where id = $1`, [id]))[0]
        ?.b;
    await one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor]);
    const [first] = await moves("sinkorSecretary", id);
    await expect(one("sinkorSecretary", "cancel_move($1)", [first?.id])).rejects.toThrow(
      /not in your branch/,
    );
    await one("sinkorSecretary", "answer_move($1, false)", [first?.id]);
    expect(await where()).toBe(branch.main);
    await one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor]);
    const second = (await moves("secretary", id)).find((m) => m.status === "waiting");
    await one("secretary", "cancel_move($1)", [second?.id]);
    await expect(one("sinkorSecretary", "answer_move($1, true)", [second?.id])).rejects.toThrow(
      /already answered/,
    );
    expect(await where()).toBe(branch.main);
  });

  it("ends by itself when the member leaves, and only active members move", async () => {
    const id = await member("Leaves");
    await one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor]);
    await one("secretary", "set_member_status($1, 'left')", [id]);
    expect((await moves("secretary", id))[0]?.status).toBe("cancelled");
    await expect(one("secretary", "ask_move($1, $2, false)", [id, branch.sinkor])).rejects.toThrow(
      /active member/,
    );
    const here = await member("Here");
    for (const to of [branch.main, randomUUID()])
      await expect(one("secretary", "ask_move($1, $2, false)", [here, to])).rejects.toThrow(
        /another branch/,
      );
    await expect(
      one("sinkorSecretary", "ask_move($1, $2, false)", [here, branch.sinkor]),
    ).rejects.toThrow(/not in your branch/);
  });

  it("takes the family along when asked, and answers each on their own", async () => {
    const [wife, husband, son] = [
      await member("Wife"),
      await member("Husband"),
      await member("Son"),
    ];
    await one("secretary", "join_family($1, $2, 'wife', 'husband')", [wife, husband]);
    await one("secretary", "join_family($1, $2, 'child', null)", [son, husband]);
    await one("secretary", "set_member_status($1, 'left')", [son]);
    expect(await one("secretary", "ask_move($1, $2, true)", [wife, branch.gbarnga])).toBe(2);
    expect(await moves("gbarngaSecretary", husband)).toHaveLength(1);
    expect(await moves("gbarngaSecretary", son)).toHaveLength(0);
    // Asked again: the rest of the family already waits, and so does this one.
    await expect(
      one("secretary", "ask_move($1, $2, true)", [wife, branch.gbarnga]),
    ).rejects.toThrow(/already waiting/);
  });

  it("keeps the history and leaves departments and coming events behind", async () => {
    const id = await member("History");
    const [choir] = await as<{ id: string }>(
      "secretary",
      `select ${s}.save_department(null, $1, 'Choir', null) as id`,
      [branch.main],
    );
    await one("secretary", "set_department_member($1, $2, true, null)", [choir?.id, id]);
    await service(branch.main, 20, id);
    const event = async (where: string, name: string, on: number) => {
      const eventId = randomUUID();
      await as(
        "head",
        `select ${s}.save_event($1, $2, $3, ${s}.today() + $4::int, '10:00', null, null, null, 'everyone', null)`,
        [eventId, where, name, on],
      );
      return eventId;
    };
    const coming = await event(branch.main, "Picnic", 9);
    await as("secretary", `select ${s}.answer_event($1, $2, 'yes')`, [coming, id]);
    const paper = randomUUID();
    await as(
      "secretary",
      `select ${s}.save_certificate($1, null, 'baptism', $2, null, null, null, null, ${s}.today() - 30, 'River', 'Pastor')`,
      [paper, id],
    );
    await as("head", `select ${s}.sign_certificate($1, 1)`, [paper]);
    await moveToSinkor(id);

    type History = {
      moves: { from: string; to: string }[];
      services: { branch: string; times: number }[];
      certificates: { kind: string; branch: string }[];
    };
    const history = await one<History>("sinkorSecretary", "member_history($1)", [id]);
    expect(history.moves).toMatchObject([{ from: "Main church", to: "Sinkor" }]);
    expect(history.services).toMatchObject([{ branch: "Main church", times: 1 }]);
    expect(history.certificates).toMatchObject([{ kind: "baptism", branch: "Main church" }]);
    for (const who of ["secretary", "gbarngaSecretary"] as const)
      await expect(one(who, "member_history($1)", [id])).rejects.toThrow(/not in your branch/);
    await expect(one("sinkorTreasurer", "member_history($1)", [id])).rejects.toThrow(/role cannot/);
    const left = await raw<{ n: number }>(
      `select (select count(*) from ${s}.department_members where member_id = $1)::int
         + (select count(*) from ${s}.event_people where member_id = $1)::int as n`,
      [id],
    );
    expect(left[0]?.n).toBe(0);
  });

  it("does not call somebody away for services from before they came", async () => {
    const id = await member("Fresh");
    for (const week of [1, 2, 3, 4, 5, 6, 7]) await service(branch.sinkor, week * 7);
    const witness = await member("Witness", branch.sinkor);
    await raw(
      `insert into ${s}.attendance (service_id, member_id, checked_in_at, method)
       select v.id, $1, now(), 'scan' from ${s}.services v where v.branch_id = $2`,
      [witness, branch.sinkor],
    );
    const away = async () =>
      (
        await as<{ away: boolean; missed: number }>(
          "sinkorSecretary",
          `select away, missed from ${s}.member_list where id = $1`,
          [id],
        )
      )[0];
    await moveToSinkor(id);
    expect(await away()).toEqual({ away: false, missed: 0 });
    await raw(`update ${s}.members set branch_since = ${s}.today() - 60 where id = $1`, [id]);
    expect(await away()).toEqual({ away: true, missed: 7 });
  });

  it("leaves giving with the branch that received it, and the member sees all of it", async () => {
    const id = await member("Giver");
    const secret = createHash("sha256").update(randomUUID()).digest("hex");
    const give = (who: Person, where: string, amount: number) =>
      as(
        who,
        `select ${s}.add_gift(gen_random_uuid(), $1, ${s}.today(), $2, null, $3, 'USD', $4, 'bank', $5, true)`,
        [where, id, types.Tithes, amount, randomUUID().slice(0, 12)],
      );
    await give("headTreasurer", branch.main, 1_000);
    await moveToSinkor(id);
    await give("sinkorTreasurer", branch.sinkor, 500);
    const gifts = (who: Person) =>
      as<{ amount_minor: string }>(
        who,
        `select amount_minor from ${s}.gift_list(p_member => $1) order by 1`,
        [id],
      );
    expect((await gifts("sinkorTreasurer")).map((g) => Number(g.amount_minor))).toEqual([500]);
    expect((await gifts("headTreasurer")).map((g) => Number(g.amount_minor))).toEqual([500, 1_000]);
    // The treasurer they left still finds the name behind what was given there.
    const other = await member("Other");
    const named = async (who: Person, whom: string) =>
      (await as(who, `select * from ${s}.member_name($1)`, [whom])).length;
    expect(await named("sinkorTreasurer", id)).toBe(1);
    expect(await named("sinkorTreasurer", other)).toBe(0);
    await raw(`update ${s}.members set branch_id = $2 where id = $1`, [id, branch.gbarnga]);
    expect(await named("sinkorTreasurer", id)).toBe(1);
    expect(await named("sinkorSecretary", id)).toBe(0);
    await raw(`update ${s}.members set branch_id = $2 where id = $1`, [id, branch.sinkor]);
    // A statement made in one branch can say that it is not everything, without how much.
    const elsewhere = async (who: Person, where: string | null) =>
      (
        await as<{ member_id: string }>(
          who,
          `select * from ${s}.gave_elsewhere($1, ${s}.today() - 1, ${s}.today())`,
          [where],
        )
      ).some((m) => m.member_id === id);
    expect(await elsewhere("sinkorTreasurer", null)).toBe(true);
    expect(await elsewhere("headTreasurer", null)).toBe(false);
    expect(await elsewhere("headTreasurer", branch.main)).toBe(true);
    for (const who of ["head", "sinkorSecretary"] as const)
      await expect(elsewhere(who, null)).rejects.toThrow(/role cannot/);
    await raw(
      `insert into ${s}.member_phones (member_id, token_hash, label, giving_code, giving_at)
       values ($1, $2, 'Phone', '123456', now())`,
      [id, secret],
    );
    const [page] = await raw<{ v: { gifts: { amount_minor: number }[] } }>(
      `select ${s}.member_giving($1, ${s}.today() - 1, ${s}.today()) as v`,
      [secret],
    );
    expect(page?.v.gifts.map((g) => g.amount_minor).sort((a, b) => a - b)).toEqual([500, 1_000]);
  });

  it("counts services on the member's phone in the branch of that day", async () => {
    const id = await member("Counts", branch.gbarnga);
    const helper = await member("Helper", branch.gbarnga);
    await raw(`update ${s}.members set joined_on = ${s}.today() - 1 where id = $1`, [id]);
    await service(branch.gbarnga, 1, id, helper);
    await one("gbarngaSecretary", "ask_move($1, $2, false)", [id, branch.sinkor]);
    const [move] = await moves("sinkorPastor", id);
    await one("sinkorPastor", "answer_move($1, true)", [move?.id]);
    const secret = createHash("sha256").update(randomUUID()).digest("hex");
    await raw(
      `insert into ${s}.member_phones (member_id, token_hash, label, giving_code)
       values ($1, $2, 'Phone', '123456')`,
      [id, secret],
    );
    const [home] = await raw<{ v: { services: { held: number; came: number } } }>(
      `select ${s}.member_home($1) as v`,
      [secret],
    );
    // Yesterday they were in Gbarnga; on 1 January yesterday was last year.
    const [row] = await raw<{ first: boolean }>(
      `select extract(doy from ${s}.today()) = 1 as first`,
    );
    expect(home?.v.services).toEqual(row?.first ? { held: 0, came: 0 } : { held: 1, came: 1 });
  });

  it("cannot be done past the rules, and is in the log", async () => {
    for (const query of [
      `select * from ${s}.member_moves`,
      `select ${s}.waiting_move(gen_random_uuid())`,
      `select ${s}.member_branch_on(gen_random_uuid(), current_date)`,
    ])
      await expect(as("head", query)).rejects.toThrow(/permission denied/);
    const [log] = await as<{ n: number }>(
      "head",
      `select count(*)::int as n from ${s}.audit_events where table_name = 'member_moves' and action = 'update'`,
    );
    expect(log?.n).toBeGreaterThan(0);
  });
});

describe("branches beside each other (CHU-19)", () => {
  type Total = {
    name: string;
    members: number;
    days: number;
    people: number;
    last_people: number;
    lrd_minor: string | null;
    usd_minor: string | null;
    open_days: number;
    closed_days: number;
  };
  const totals = (who: Person) =>
    as<Total>(
      who,
      `select * from ${s}.branch_totals(${s}.today() - 300, ${s}.today() - 200) order by name`,
    );

  it("shows each person their own, and money only to those who see giving", async () => {
    const [a, b] = [await member("One", branch.gbarnga), await member("Two", branch.gbarnga)];
    await service(branch.gbarnga, 250, a, b);
    await service(branch.gbarnga, 243, a);
    await as(
      "headTreasurer",
      `select ${s}.add_gift(gen_random_uuid(), $1, ${s}.today() - 250, $2, null, $3, 'LRD', 70000, 'bank', 'GB-7001', true)`,
      [branch.gbarnga, a, types.Tithes],
    );
    await as("headTreasurer", `select ${s}.open_day($1, ${s}.today() - 250)`, [branch.gbarnga]);
    const all = await totals("head");
    expect(all.map((t) => t.name)).toEqual(["Gbarnga", "Main church", "Sinkor"]);
    const [gbarnga, main] = all;
    expect(gbarnga).toMatchObject({ days: 2, people: 3, last_people: 1, open_days: 1 });
    expect([Number(gbarnga?.lrd_minor), Number(gbarnga?.usd_minor)]).toEqual([70_000, 0]);
    expect(main).toMatchObject({ days: 0, people: 0, open_days: 0, closed_days: 0 });
    expect(await totals("headTreasurer")).toEqual(all);
    const own = await totals("gbarngaSecretary");
    expect(own.map((t) => t.name)).toEqual(["Gbarnga"]);
    expect(own[0]).toMatchObject({ lrd_minor: null, usd_minor: null, people: 3 });
    await expect(totals("usher")).rejects.toThrow(/role cannot/);
    // Month by month, the same numbers.
    const months = await as<{ name: string; people: number; lrd_minor: string }>(
      "head",
      `select * from ${s}.branch_months(${s}.today() - 300, ${s}.today() - 200)`,
    );
    const sum = (name: string, of: (m: (typeof months)[number]) => number) =>
      months.filter((m) => m.name === name).reduce((n, m) => n + of(m), 0);
    expect(sum("Gbarnga", (m) => m.people)).toBe(3);
    expect(sum("Gbarnga", (m) => Number(m.lrd_minor))).toBe(70_000);
    expect(sum("Sinkor", (m) => m.people)).toBe(0);
  });

  it("names the other branches to the office only", async () => {
    expect(await as("secretary", `select name from ${s}.church_branches()`)).toHaveLength(3);
    await expect(as("usher", `select * from ${s}.church_branches()`)).rejects.toThrow(
      /role cannot/,
    );
  });
});

describe("birthdays on the dashboard", () => {
  const between = async (who: Person, from: string, until: string) =>
    (
      await as<{ name: string; on: string }>(
        who,
        `select name, on_date::text as on from ${s}.birthdays($1, $2) order by on_date, name`,
        [from, until],
      )
    ).map((b) => `${b.name} ${b.on}`);

  it("lists the active members of one's own branches, also over New Year and 29 February", async () => {
    const born = async (first: string, day: string, where = branch.main) => {
      const id = await member(first, where);
      await raw(`update ${s}.members set birth_date = $2 where id = $1`, [id, day]);
      return id;
    };
    await born("Leap", "2000-02-29");
    await born("Eve", "1990-12-31");
    await born("Sinkor", "1991-01-01", branch.sinkor);
    const left = await born("Gone", "1980-12-31");
    await one("head", "set_member_status($1, 'left')", [left]);
    expect(await between("head", "2026-12-28", "2027-01-03")).toEqual([
      "Eve Toe 2026-12-31",
      "Sinkor Toe 2027-01-01",
    ]);
    expect(await between("secretary", "2026-12-28", "2027-01-03")).toEqual(["Eve Toe 2026-12-31"]);
    expect(await between("head", "2027-02-26", "2027-03-02")).toEqual(["Leap Toe 2027-02-28"]);
    expect(await between("head", "2028-02-26", "2028-03-02")).toEqual(["Leap Toe 2028-02-29"]);
    expect(await between("usher", "2026-12-28", "2027-01-03")).toEqual([]);
    expect(await between("headTreasurer", "2026-12-28", "2027-01-03")).toEqual([]);
  });
});

describe("closing a branch", () => {
  const close = (who: Person, id: string, open = false) =>
    one(who, "set_branch_active($1, $2)", [id, open]);

  it("needs an empty branch without open money, and gives its place in the plan back", async () => {
    await raw(`update ${s}.plan set max_branches = 4`);
    const id = await one<string>("head", "save_branch(null, 'Kakata', null)");
    const last = await member("Last", id);
    await expect(close("sinkorPastor", id)).rejects.toThrow(/role cannot/);
    await expect(close("head", branch.main)).rejects.toThrow(/main branch stays/);
    await expect(close("head", id)).rejects.toThrow(/still members/);
    await one("head", "ask_move($1, $2, false)", [last, branch.sinkor]);
    const [move] = await moves("sinkorSecretary", last);
    await one("sinkorSecretary", "answer_move($1, true)", [move?.id]);
    await as("headTreasurer", `select ${s}.open_day($1, ${s}.today())`, [id]);
    await expect(close("head", id)).rejects.toThrow(/Money of this branch/);
    await raw(`delete from ${s}.giving_days where branch_id = $1`, [id]);
    // Somebody was on their way there.
    const coming = await member("Coming");
    await one("secretary", "ask_move($1, $2, false)", [coming, id]);
    await close("head", id);
    expect((await moves("secretary", coming))[0]?.status).toBe("cancelled");
    await expect(one("secretary", "ask_move($1, $2, false)", [coming, id])).rejects.toThrow(
      /another branch/,
    );
    // Nothing new starts in a closed branch, also not past the app.
    await expect(member("Late", id)).rejects.toThrow(/branch is closed/);
    await expect(
      as("headTreasurer", `select ${s}.open_day($1, ${s}.today())`, [id]),
    ).rejects.toThrow(/branch is closed/);
    const next = await one<string>("head", "save_branch(null, 'Buchanan', null)");
    await expect(close("head", id, true)).rejects.toThrow(/Ask Corex/);
    await close("head", next);
    await close("head", id, true);
    expect(await as("head", `select name from ${s}.church_branches()`)).toHaveLength(4);
  });
});
