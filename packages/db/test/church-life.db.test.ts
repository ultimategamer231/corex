// Soul-winning, events and messages in Corex Church (docs/church-plan.md, CHU-04, CHU-06,
// CHU-17, CHU-19).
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
const s = uniqueSchema("chul");

const PEOPLE = {
  head: "admin",
  pastor: "pastor",
  secretary: "secretary",
  treasurer: "treasurer",
  usher: "usher",
  leader: "dept_head",
  leader2: "dept_head",
  sinkorPastor: "pastor",
} as const;
type Person = keyof typeof PEOPLE;
const users = {} as Record<Person, string>;
let main = "";
let sinkor = "";
let today = "";
let team = "";

type Row = Record<string, unknown>;
const as = <T extends Row = Row>(who: Person, query: string, args: unknown[] = []) =>
  asUser(sql, users[who], async (tx) => [...(await tx.unsafe<T[]>(query, args as never[]))]);
const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
let numbers = 0;
const phone = () => `+231770${String(100_000 + numbers++)}`;

async function member(
  first: string,
  more: { branch?: string; phone?: string | null; birthday?: string; quiet?: boolean } = {},
): Promise<string> {
  const [m] = await as<{ id: string }>(
    "head",
    `select ${s}.save_member(null, $1, $2, 'Test', null, $3, $4, null, '2020-01-01', $5) as id`,
    [
      more.branch ?? main,
      first,
      more.birthday ?? null,
      more.phone === undefined ? phone() : more.phone,
      more.quiet ?? false,
    ],
  );
  return m?.id ?? "";
}

type Contact = {
  id: string;
  name: string;
  stage: string;
  next_step: string | null;
  next_on: string | null;
  follower: string | null;
  mine: boolean;
  visits: number;
  came: number;
  last_note: string | null;
  member_id: string | null;
  wants: string[];
};
const contacts = (who: Person) =>
  as<Contact>(who, `select *, next_on::text as next_on from ${s}.contact_list()`);
const contact = async (id: string, who: Person = "secretary") =>
  (await contacts(who)).find((c) => c.id === id);
type NewContact = {
  id?: string;
  branch?: string;
  phone?: string | null;
  follower?: Person;
  met?: string;
  department?: string;
};
const add = async (who: Person, name: string, c: NewContact = {}) => {
  const id = c.id ?? randomUUID();
  await as(who, `select ${s}.save_contact($1, $2, $3, $4, null, 'Red Light', $5, $6, $7)`, [
    id,
    c.branch ?? main,
    name,
    c.phone === undefined ? phone() : c.phone,
    c.met ?? today,
    c.department ?? null,
    c.follower ? users[c.follower] : null,
  ]);
  return id;
};
const note = (
  who: Person,
  c: string,
  kind: string,
  n: { id?: string; body?: string; on?: string; next?: string; nextOn?: string } = {},
) =>
  as(who, `select ${s}.add_contact_note($1, $2, $3, $4, $5, null, $6, $7)`, [
    n.id ?? randomUUID(),
    c,
    kind,
    n.body ?? "Asked for prayer",
    n.on ?? today,
    n.next ?? null,
    n.nextOn ?? null,
  ]);
const join = async (who: Person, c: string, existing: string | null = null) =>
  (
    await as<{ id: string }>(
      who,
      `select ${s}.join_contact($1, $2, 'Lorpu', 'Kesselly', 'female', null) as id`,
      [c, existing],
    )
  )[0]?.id ?? "";

const service = async (on = today, branch = main) => {
  const id = randomUUID();
  await as("head", `select ${s}.save_service($1, $2, 'Sunday service', $3, '00:00', true)`, [
    id,
    branch,
    on,
  ]);
  return id;
};
const guest = async (name: string, serviceId: string, wants = true, number = phone()) => {
  const id = randomUUID();
  await as("usher", `select ${s}.save_guest($1, $2, $3, $4, null, null, $5, false, false, null)`, [
    id,
    serviceId,
    name,
    number,
    wants,
  ]);
  return id;
};

beforeAll(async () => {
  await migrateSchema(sql, s, "church");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Corex Community Church')`);
  await sql.unsafe(`update ${s}.plan set max_branches = 2`);
  main = (await sql.unsafe<{ id: string }[]>(`select id from ${s}.branches`))[0]?.id ?? "";
  today = (await sql.unsafe<{ d: string }[]>(`select ${s}.today()::text as d`))[0]?.d ?? "";
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map(async (name) => {
      users[name] = await createTestUser(keys, testEmail(`chul-${name}`), "Test@2026pass");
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
  team =
    (
      await as<{ id: string }>(
        "head",
        `select ${s}.save_department(null, $1, 'Evangelism', null) as id`,
        [main],
      )
    )[0]?.id ?? "";
  await as("head", `select ${s}.set_department_head($1, $2, true)`, [team, users.leader]);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("soul-winning", () => {
  it("CHU-06 shows a person to the office and to the one who follows them, and nobody else", async () => {
    const mine = await add("secretary", "Augustine Karr", { follower: "leader", department: team });
    await note("leader", mine, "call", { body: "Lost his job" });
    const see = async (who: Person) => (await contacts(who)).some((c) => c.id === mine);
    expect(
      await Promise.all((["head", "pastor", "secretary", "leader"] as const).map(see)),
    ).toEqual([true, true, true, true]);
    expect(
      await Promise.all((["leader2", "treasurer", "usher", "sinkorPastor"] as const).map(see)),
    ).toEqual([false, false, false, false]);
    for (const who of ["leader2", "treasurer", "usher", "sinkorPastor"] as const) {
      expect(await as(who, `select * from ${s}.contact_history($1)`, [mine])).toEqual([]);
      await expect(note(who, mine, "call")).rejects.toThrow(/not found/);
    }
    for (const table of ["contacts", "contact_notes"]) {
      await expect(as("head", `select * from ${s}.${table}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("CHU-06 keeps names and notes out of the activity log", async () => {
    const id = await add("secretary", "Quiet Person");
    await note("secretary", id, "call", { body: "Something private" });
    const log = await as<{ row: string }>(
      "head",
      `select e::text as row from ${s}.audit_events e where table_name in ('contacts', 'contact_notes')`,
    );
    expect(log.length).toBeGreaterThan(1);
    expect(log.map((l) => l.row).join()).not.toMatch(/Quiet Person|Something private|Red Light/);
  });

  it("follows up a guest who asked for it by itself, once", async () => {
    const sunday = await service();
    const number = phone();
    const id = await guest("Patience Zeon", sunday, true, number);
    const other = await guest("Just Visiting", sunday, false);
    const made = await contact(id);
    expect(made).toMatchObject({ stage: "new", next_step: "call", wants: ["visit"] });
    expect((made?.next_on ?? "") >= today && (made?.next_on ?? "") <= day(7)).toBe(true);
    expect(await contact(other)).toBeUndefined();
    // The same person at the next service is a line, not a second person.
    const again = await guest("Patience Z", await service(day(-7)), true, number);
    expect(await contact(again)).toBeUndefined();
    expect(await contact(id)).toMatchObject({ came: 1 });
    // The office can follow up anybody else, and asking twice changes nothing.
    await as("secretary", `select ${s}.follow_guest($1)`, [other]);
    await as("secretary", `select ${s}.follow_guest($1)`, [other]);
    expect(await contact(other)).toMatchObject({ name: "Just Visiting", stage: "new" });
    // Written down by mistake: gone at the door means gone here.
    await as("secretary", `select ${s}.remove_guest($1)`, [other]);
    expect(await contact(other)).toBeUndefined();
    // Once somebody wrote about them, they stay.
    await as("secretary", `select ${s}.remove_guest($1)`, [id]);
    expect(await contact(id)).toMatchObject({ name: "Patience Zeon" });
  });

  it("moves on with what happened, and a repeated save counts once", async () => {
    const id = await add("leader", "Peter Saye");
    expect(await contact(id, "leader")).toMatchObject({ mine: true, stage: "new" });
    const call = randomUUID();
    await note("leader", id, "call", { id: call, next: "visit", nextOn: day(3) });
    await note("leader", id, "call", { id: call });
    expect(await contact(id)).toMatchObject({
      stage: "contacted",
      next_step: "visit",
      next_on: day(3),
    });
    await note("leader", id, "visit");
    expect(await contact(id)).toMatchObject({ stage: "visiting", visits: 1, next_step: null });
    await as("leader", `select ${s}.move_contact($1, 'ready')`, [id]);
    await note("leader", id, "visit");
    expect(await contact(id)).toMatchObject({ stage: "ready", visits: 2 });
    await expect(note("leader", id, "call", { on: day(1) })).rejects.toThrow(/future/);
    await expect(note("leader", id, "call", { next: "call", nextOn: day(-1) })).rejects.toThrow(
      /from today/,
    );
    await expect(as("secretary", `select ${s}.remove_contact_note($1)`, [call])).rejects.toThrow(
      /who wrote this/,
    );
    await as("leader", `select ${s}.remove_contact_note($1)`, [call]);
    expect(await as("leader", `select id from ${s}.contact_history($1)`, [id])).toHaveLength(2);
  });

  it("lets a department head keep only the people given to them", async () => {
    const id = await add("leader2", "Lucy Barclay", { follower: "leader" });
    expect(await contact(id)).toMatchObject({ follower: users.leader2 });
    // The office gives them to somebody else, and the first one no longer sees them.
    await add("secretary", "Lucy Barclay", { id, follower: "leader" });
    expect(await contact(id, "leader2")).toBeUndefined();
    expect(await contact(id, "leader")).toBeDefined();
    await expect(add("secretary", "Lucy Barclay", { id, follower: "treasurer" })).rejects.toThrow(
      /cannot follow/,
    );
    await expect(
      add("secretary", "Lucy Barclay", { id, follower: "sinkorPastor" }),
    ).rejects.toThrow(/cannot follow/);
    await expect(join("leader", id)).rejects.toThrow(/role/);
    const list = await as<{ user_id: string }>(
      "secretary",
      `select * from ${s}.follower_list($1)`,
      [main],
    );
    expect(list.map((l) => l.user_id).sort()).toEqual(
      [users.head, users.pastor, users.secretary, users.leader, users.leader2].sort(),
    );
    await expect(as("leader", `select * from ${s}.follower_list($1)`, [main])).rejects.toThrow(
      /role/,
    );
  });

  it("does not add the same person twice, and tells only the office who it is", async () => {
    const number = phone();
    await add("secretary", "Kebbeh Varney", { phone: number });
    await expect(add("secretary", "K Varney", { phone: number })).rejects.toThrow(/Kebbeh Varney/);
    await expect(add("leader", "K Varney", { phone: number })).rejects.toThrow(/Ask them/);
    const known = phone();
    await member("Mary", { phone: known });
    await expect(add("secretary", "mary test", { phone: known })).rejects.toThrow(/member already/);
    // A relative with the same phone is somebody else.
    await add("secretary", "Her Brother", { phone: known });
  });

  it("makes a member of them and keeps everything written about them", async () => {
    const number = phone();
    const id = await add("leader", "Lorpu Kesselly", { phone: number });
    await note("leader", id, "visit");
    const memberId = await join("secretary", id);
    expect(await join("secretary", id)).toBe(memberId);
    const [m] = await as(
      "secretary",
      `select phone, source, branch_id from ${s}.members where id = $1`,
      [memberId],
    );
    expect(m).toEqual({ phone: number, source: "guest", branch_id: main });
    expect(await contact(id)).toMatchObject({ stage: "joined", member_id: memberId, visits: 1 });
    await expect(as("secretary", `select ${s}.move_contact($1, 'new')`, [id])).rejects.toThrow(
      /member now/,
    );
    // The office added them already: no second member.
    const other = await add("secretary", "Added Before");
    const added = await member("Added");
    expect(await join("secretary", other, added)).toBe(added);
    const third = await add("secretary", "Somebody Else");
    await expect(join("secretary", third, added)).rejects.toThrow(/followed up already/);
    await expect(
      join("secretary", third, await member("Sinkor", { branch: sinkor })),
    ).rejects.toThrow(/not in your branch/);
    // Removing the member removes the notes too.
    await as("head", `select ${s}.erase_member($1)`, [memberId]);
    expect(await contact(id)).toBeUndefined();
  });

  it("stops with a reason, starts again, and forgets somebody who asks", async () => {
    const sunday = await service(day(-14));
    const id = await guest("Moses Quaye", sunday);
    await expect(as("secretary", `select ${s}.stop_contact($1, ' ')`, [id])).rejects.toThrow(
      /Write why/,
    );
    await as("secretary", `select ${s}.stop_contact($1, 'Moved to Ganta')`, [id]);
    await expect(note("secretary", id, "call")).rejects.toThrow(/Start again/);
    await as("secretary", `select ${s}.move_contact($1, 'contacted')`, [id]);
    expect(await contact(id)).toMatchObject({ stage: "contacted" });
    await expect(as("leader", `select ${s}.erase_contact($1)`, [id])).rejects.toThrow(/role/);
    await as("secretary", `select ${s}.erase_contact($1)`, [id]);
    expect(await contact(id)).toBeUndefined();
    const left = await as(
      "secretary",
      `select name, phone from ${s}.guests where service_id = $1`,
      [sunday],
    );
    expect(left).toEqual([{ name: "Removed guest", phone: null }]);
  });

  it("forgets the phone number everywhere, unless it asked for no messages", async () => {
    const phones = async (phone: string) =>
      (await sql.unsafe(`select 1 from ${s}.message_phones where phone = $1`, [phone])).length;
    const known = async (phone: string) =>
      (
        await sql.unsafe(
          `select 1 from ${s}.guests where phone = $1
           union all select 1 from ${s}.contacts where phone = $1
           union all select 1 from ${s}.members where phone = $1`,
          [phone],
        )
      ).length;
    // Came as a guest who asked for nothing, was met in the market, and joined at the office.
    const phone = "+231770099001";
    const sunday = await service(day(-7));
    await sql.unsafe(
      `insert into ${s}.guests (id, service_id, name, phone, came_at)
       values (gen_random_uuid(), $1, 'Twice Known', $2, now())`,
      [sunday, phone],
    );
    await sql.unsafe(
      `insert into ${s}.contacts (id, branch_id, name, phone, met_on, stage_on)
       values (gen_random_uuid(), $1, 'twice known', $2, $3, $3)`,
      [main, phone, day(-7)],
    );
    const [row] = await as<{ id: string }>(
      "secretary",
      `select ${s}.save_member(null, $1, 'Twice', 'Known', null, null, $2, null, null, false) as id`,
      [main, phone],
    );
    await sql.unsafe(`insert into ${s}.message_phones (phone) values ($1)`, [phone]);
    await as("head", `select ${s}.erase_member($1)`, [row?.id]);
    expect(await known(phone)).toBe(0);
    expect(await phones(phone)).toBe(0);
    // Somebody else with the same phone keeps it; a number that said no stays on that list.
    const shared = "+231770099002";
    const add = async (name: string) => {
      const id = randomUUID();
      await sql.unsafe(
        `insert into ${s}.contacts (id, branch_id, name, phone, met_on, stage_on)
         values ($1, $2, $3, $4, $5, $5)`,
        [id, main, name, shared, day(-7)],
      );
      return id;
    };
    const first = await add("One Phone");
    const second = await add("Two People");
    await sql.unsafe(`insert into ${s}.message_phones (phone) values ($1)`, [shared]);
    await as("secretary", `select ${s}.erase_contact($1)`, [first]);
    expect(await known(shared)).toBe(1);
    expect(await phones(shared)).toBe(1);
    await sql.unsafe(`update ${s}.message_phones set stopped_at = now() where phone = $1`, [
      shared,
    ]);
    await as("secretary", `select ${s}.erase_contact($1)`, [second]);
    expect(await known(shared)).toBe(0);
    expect(await phones(shared)).toBe(1);
  });

  it("CHU-19 counts only the own branch", async () => {
    await add("sinkorPastor", "Sinkor Person", { branch: sinkor });
    const totals = async (who: Person, branch: string | null) =>
      (
        await as<{ met: number; visited: number; joined: number }>(
          who,
          `select * from ${s}.contact_totals($1, $2, $3)`,
          [branch, day(-90), today],
        )
      )[0];
    expect(await totals("sinkorPastor", null)).toEqual({ met: 1, visited: 0, joined: 0 });
    expect(await totals("sinkorPastor", main)).toEqual({ met: 0, visited: 0, joined: 0 });
    expect((await totals("head", null))?.met).toBeGreaterThan(5);
    await expect(totals("leader", null)).rejects.toThrow(/role/);
  });
});

describe("events", () => {
  type Event = { id: string; expected: number; coming: number; not_coming: number };
  const event = async (
    e: { id?: string; on?: string; audience?: string; department?: string; branch?: string } = {},
    who: Person = "secretary",
  ) => {
    const id = e.id ?? randomUUID();
    await as(
      who,
      `select ${s}.save_event($1, $2, 'Watch Night', $3, '21:00', 'Main hall', 'Psalm 100', null, $4, $5)`,
      [id, e.branch ?? main, e.on ?? day(8), e.audience ?? "everyone", e.department ?? null],
    );
    return id;
  };
  const counts = async (id: string, who: Person = "secretary") => {
    const [e] = await as<Event>(who, `select * from ${s}.event_list(null, null, $1)`, [id]);
    return e && [e.expected, e.coming, e.not_coming];
  };
  const answer = (who: Person, id: string, m: string, yes: string | null) =>
    as(who, `select ${s}.answer_event($1, $2, $3)`, [id, m, yes]);

  it("counts who comes, of the people it is for", async () => {
    const singer = await member("Singer");
    const other = await member("Other");
    await as("head", `select ${s}.set_department_member($1, $2, true, null)`, [team, singer]);
    const open = await event();
    const before = (await counts(open))?.[0] ?? 0;
    await answer("secretary", open, singer, "yes");
    await answer("secretary", open, other, "yes");
    await answer("secretary", open, other, "no");
    expect(await counts(open)).toEqual([before, 1, 1]);
    await answer("secretary", open, other, null);
    expect(await counts(open)).toEqual([before, 1, 0]);

    const forTeam = await event({ audience: "department", department: team });
    expect(await counts(forTeam)).toEqual([1, 0, 0]);
    await expect(answer("secretary", forTeam, other, "yes")).rejects.toThrow(/not for this member/);

    const chosen = await event({ audience: "people" });
    expect(await counts(chosen)).toEqual([0, 0, 0]);
    await as("secretary", `select ${s}.set_event_person($1, $2, true)`, [chosen, other]);
    expect(await counts(chosen)).toEqual([1, 0, 0]);
    await as("secretary", `select ${s}.set_event_person($1, $2, false)`, [chosen, other]);
    expect(await counts(chosen)).toEqual([0, 0, 0]);
    await expect(
      as("secretary", `select ${s}.set_event_person($1, $2, true)`, [open, other]),
    ).rejects.toThrow(/chosen people/);
  });

  it("does not take answers for an event that is cancelled, or days gone by", async () => {
    const m = await member("Late");
    const id = await event();
    await as("secretary", `select ${s}.cancel_event($1, true)`, [id]);
    await expect(answer("secretary", id, m, "yes")).rejects.toThrow(/cancelled/);
    await expect(event({ on: day(-1) })).rejects.toThrow(/from today/);
  });

  it("says who serves, members and visitors", async () => {
    const id = await event();
    const m = await member("Preacher");
    const part = (memberId: string | null, name: string | null) =>
      as("secretary", `select ${s}.save_event_part($1, $2, $3, $4, 'Preaching')`, [
        randomUUID(),
        id,
        memberId,
        name,
      ]);
    await part(m, null);
    await part(null, "Rev. Visitor");
    await expect(part(null, " ")).rejects.toThrow(/write a name/);
    const list = await as<{ id: string; name: string }>(
      "secretary",
      `select * from ${s}.event_part_list($1)`,
      [id],
    );
    expect(list.map((p) => p.name)).toEqual(["Preacher Test", "Rev. Visitor"]);
    await as("secretary", `select ${s}.remove_event_part($1)`, [list[0]?.id]);
    expect(await as("secretary", `select * from ${s}.event_part_list($1)`, [id])).toHaveLength(1);
  });

  it("CHU-19 keeps an event in its branch and the office", async () => {
    const id = await event();
    expect(await counts(id, "sinkorPastor")).toBeUndefined();
    await expect(event({ id }, "sinkorPastor")).rejects.toThrow(/not found/);
    await expect(event({}, "sinkorPastor")).rejects.toThrow(/branch/);
    for (const who of ["leader", "treasurer", "usher"] as const) {
      await expect(event({}, who)).rejects.toThrow(/role/);
      await expect(counts(id, who)).rejects.toThrow(/role/);
    }
  });
});

describe("messages", () => {
  type Due = { person: string; person_id: string; ref_id: string | null; stop_token: string };
  const due = (who: Person, kind: string, ref: string | null = null) =>
    as<Due>(who, `select * from ${s}.messages_due($1, $2)`, [kind, ref]);
  const isDue = async (who: Person, kind: string, person: string, ref: string | null = null) =>
    (await due(who, kind, ref)).some((d) => d.person_id === person);
  const log = async (
    who: Person,
    kind: string,
    person: string,
    m: { ref?: string; channel?: string; status?: string; body?: string } = {},
  ) =>
    (
      await as<{ id: string }>(who, `select ${s}.log_message($1, $2, $3, $4, $5, $6) as id`, [
        kind,
        m.ref ?? null,
        person,
        m.channel ?? "whatsapp",
        m.body ?? "Good morning",
        m.status ?? "sent",
      ])
    )[0]?.id ?? "";
  const announce = async (department: string | null = null) => {
    const id = randomUUID();
    await as("secretary", `select ${s}.save_broadcast($1, $2, $3, 'Clean-up', 'Come at 8')`, [
      id,
      main,
      department,
    ]);
    return id;
  };
  const birthday = () => `1990${today.slice(4)}`;

  it("CHU-17 leaves out everybody who asked for no messages, on every list", async () => {
    const quiet = await member("Quiet", { birthday: birthday(), quiet: true });
    const loud = await member("Loud", { birthday: birthday() });
    const mute = await member("No Phone", { birthday: birthday(), phone: null });
    const ref = await announce();
    for (const [kind, r] of [
      ["birthday", null],
      ["broadcast", ref],
    ] as const) {
      const ids = (await due("secretary", kind, r)).map((d) => d.person_id);
      expect([ids.includes(loud), ids.includes(quiet), ids.includes(mute)]).toEqual([
        true,
        false,
        false,
      ]);
      await expect(log("secretary", kind, quiet, r ? { ref: r } : {})).rejects.toThrow(
        /no longer want/,
      );
    }
    // They answered "please stop": gone from every list, and the profile says so.
    await as("secretary", `select ${s}.stop_person('birthday', $1)`, [loud]);
    expect(await isDue("secretary", "birthday", loud)).toBe(false);
    expect(await isDue("secretary", "broadcast", loud, ref)).toBe(false);
    const flag = await as("secretary", `select no_messages from ${s}.members where id = $1`, [
      loud,
    ]);
    expect(flag).toEqual([{ no_messages: true }]);
  });

  it("CHU-17 stops by the link in a text, only with its secret, and starts again when asked", async () => {
    const number = phone();
    const m = await member("Linked", { birthday: birthday(), phone: number });
    const token = (await due("secretary", "birthday")).find((d) => d.person_id === m)?.stop_token;
    await expect(as("secretary", `select ${s}.stop_by_link($1)`, [token])).rejects.toThrow(
      /permission denied/,
    );
    const stop = async (t: string | undefined) =>
      (await sql.unsafe<{ ok: boolean }[]>(`select ${s}.stop_by_link($1) as ok`, [t ?? null]))[0]
        ?.ok;
    expect(await stop(randomUUID())).toBe(false);
    expect(await isDue("secretary", "birthday", m)).toBe(true);
    expect(await stop(token)).toBe(true);
    expect(await isDue("secretary", "birthday", m)).toBe(false);
    // The same phone as a guest elsewhere stays stopped too.
    await guest("Same Phone", await service(day(-1)), false, number);
    expect((await due("secretary", "guest")).map((d) => d.person_id)).not.toContain(m);
    await as(
      "secretary",
      `select ${s}.save_member($1, $2, 'Linked', 'Test', null, $3, $4, null, '2020-01-01', false)`,
      [m, main, birthday(), number],
    );
    expect(await isDue("secretary", "birthday", m)).toBe(true);
  });

  it("sends each thing once, and puts it back when it was not sent", async () => {
    const m = await member("Once", { birthday: birthday() });
    const id = await log("secretary", "birthday", m);
    await expect(log("pastor", "birthday", m)).rejects.toThrow(/sent already/);
    expect(await isDue("secretary", "birthday", m)).toBe(false);
    await as("secretary", `select ${s}.put_message_back($1)`, [id]);
    expect(await isDue("secretary", "birthday", m)).toBe(true);
    const text = await log("secretary", "birthday", m, { channel: "sms" });
    await expect(as("secretary", `select ${s}.put_message_back($1)`, [text])).rejects.toThrow(
      /no longer/,
    );
    await as("secretary", `select ${s}.message_failed($1)`, [text]);
    expect(await isDue("secretary", "birthday", m)).toBe(true);
    await log("secretary", "birthday", m, { status: "skipped" });
    expect(await isDue("secretary", "birthday", m)).toBe(false);
  });

  it("thanks a guest once, from the day after the first visit", async () => {
    const number = phone();
    const early = await guest("Came Yesterday", await service(day(-1)), false, number);
    const now = await guest("Came Today", await service(today), false);
    const known = phone();
    await member("Known", { phone: known });
    const joined = await guest("Known Test", await service(day(-1)), false, known);
    const ids = (await due("secretary", "guest")).map((d) => d.person_id);
    expect([early, now, joined].map((g) => ids.includes(g))).toEqual([true, false, false]);
    await log("secretary", "guest", early);
    const second = await guest("Came Yesterday", await service(day(-1)), false, number);
    expect(await isDue("secretary", "guest", second)).toBe(false);
  });

  it("invites the people who have not answered, and tells a department only its own", async () => {
    const yes = await member("Answered");
    const none = await member("Silent");
    const id = randomUUID();
    await as(
      "secretary",
      `select ${s}.save_event($1, $2, 'Picnic', $3, '10:00', null, null, null, 'everyone', null)`,
      [id, main, day(5)],
    );
    await as("secretary", `select ${s}.answer_event($1, $2, 'yes')`, [id, yes]);
    expect([
      await isDue("secretary", "event", yes, id),
      await isDue("secretary", "event", none, id),
    ]).toEqual([false, true]);
    const lists = await as<{ kind: string; ref_id: string; people: number }>(
      "secretary",
      `select * from ${s}.message_lists()`,
    );
    expect(lists.find((l) => l.ref_id === id)?.people).toBe(
      (await due("secretary", "event", id)).length,
    );
    await as("secretary", `select ${s}.cancel_event($1, true)`, [id]);
    expect(await due("secretary", "event", id)).toEqual([]);

    const singer = await member("Tenor");
    await as("head", `select ${s}.set_department_member($1, $2, true, null)`, [team, singer]);
    const ref = await announce(team);
    expect(await isDue("secretary", "broadcast", singer, ref)).toBe(true);
    expect(await isDue("secretary", "broadcast", none, ref)).toBe(false);
    await as("secretary", `select ${s}.close_broadcast($1)`, [ref]);
    expect(await due("secretary", "broadcast", ref)).toEqual([]);
  });

  it("writes to a member who stayed away, until they come back", async () => {
    // Added long ago, and somebody else came on seven Sundays since.
    const [away, here] = [await member("Away"), await member("Here")];
    await sql.unsafe(
      `update ${s}.members set created_at = now() - interval '90 days' where id = $1`,
      [away],
    );
    for (let week = 1; week <= 7; week++) {
      const id = await service(day(-7 * week));
      await as("usher", `select ${s}.check_in($1, $2, null, 'name')`, [id, here]);
    }
    expect(await isDue("secretary", "away", away)).toBe(true);
    expect(await isDue("secretary", "away", here)).toBe(false);
    await as("secretary", `select ${s}.save_message_text('away', 'We miss you [name]', false)`);
    expect(await due("secretary", "away")).toEqual([]);
    await as("secretary", `select ${s}.save_message_text('away', 'We miss you [name]', true)`);
    await log("secretary", "away", away);
    expect(await isDue("secretary", "away", away)).toBe(false);
  });

  it("CHU-06 shows pledge reminders only to people who may see giving names", async () => {
    const m = await member("Promised");
    const [type] = await as<{ id: string }>(
      "treasurer",
      `select id from ${s}.giving_types where name = 'Building fund'`,
    );
    const c = randomUUID();
    await as("treasurer", `select ${s}.save_campaign($1, $2, 'Roof', $3, $4, null)`, [
      c,
      main,
      type?.id,
      day(-30),
    ]);
    const pledge = randomUUID();
    await as("treasurer", `select ${s}.save_pledge($1, $2, $3, 'USD', 5000)`, [pledge, c, m]);
    const [row] = await as<Row>("treasurer", `select * from ${s}.messages_due('pledge', $1)`, [c]);
    expect(row).toMatchObject({ person_id: m, ref_id: pledge, left_minor: "5000", label: "Roof" });
    for (const who of ["head", "secretary", "pastor", "usher", "leader"] as const) {
      await expect(due(who, "pledge", c)).rejects.toThrow(/role/);
    }
    await expect(due("treasurer", "birthday")).rejects.toThrow(/role/);
    await log("treasurer", "pledge", m, { ref: pledge, body: "USD 50.00 is left" });
    const seen = async (who: Person) =>
      (await as<{ body: string }>(who, `select body from ${s}.message_log()`)).some((x) =>
        x.body.includes("USD 50.00"),
      );
    expect([await seen("treasurer"), await seen("secretary"), await seen("head")]).toEqual([
      true,
      false,
      false,
    ]);
    expect(
      await as("head", `select 1 from ${s}.audit_events where table_name = 'messages'`),
    ).toEqual([]);
    const kinds = await as<{ kind: string }>("treasurer", `select kind from ${s}.message_log()`);
    expect(new Set(kinds.map((k) => k.kind))).toEqual(new Set(["pledge"]));
  });

  it("CHU-19 keeps lists and messages in their branch, away from everybody else", async () => {
    const m = await member("Sinkor Child", { branch: sinkor, birthday: birthday() });
    expect(await isDue("secretary", "birthday", m)).toBe(false);
    expect(await isDue("sinkorPastor", "birthday", m)).toBe(true);
    await expect(log("secretary", "birthday", m)).rejects.toThrow(/sent already/);
    await expect(as("secretary", `select ${s}.stop_person('birthday', $1)`, [m])).rejects.toThrow(
      /not found/,
    );
    const id = await log("sinkorPastor", "birthday", m);
    await expect(as("secretary", `select ${s}.put_message_back($1)`, [id])).rejects.toThrow(
      /not found/,
    );
    for (const who of ["usher", "leader"] as const) {
      await expect(due(who, "birthday")).rejects.toThrow(/role/);
      expect(await as(who, `select * from ${s}.message_log()`)).toEqual([]);
      expect(await as(who, `select * from ${s}.message_lists()`)).toEqual([]);
    }
    for (const table of ["messages", "message_phones", "events", "event_people"]) {
      await expect(as("head", `select * from ${s}.${table}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("forgets the messages of somebody who is removed", async () => {
    const m = await member("Forget Me", { birthday: birthday() });
    await log("secretary", "birthday", m, { body: "Happy birthday Forget" });
    await as("head", `select ${s}.erase_member($1)`, [m]);
    const left = await sql.unsafe(`select 1 from ${s}.messages where member_id = $1`, [m]);
    expect(left).toHaveLength(0);
    const audit = await sql.unsafe(
      `select 1 from ${s}.audit_events e where e::text like '%Happy birthday Forget%'`,
    );
    expect(audit).toHaveLength(0);
  });
});
