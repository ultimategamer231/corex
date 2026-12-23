// The member's own page in Corex Church (docs/church-plan.md, CHU-11, CHU-14 to CHU-16).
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
const s = uniqueSchema("chum");

const PEOPLE = {
  head: "admin",
  secretary: "secretary",
  treasurer: "treasurer",
  usher: "usher",
  leader: "dept_head",
  sinkorSecretary: "secretary",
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
/** As the app's server does it for a phone: with the service role. */
const server = async <T = unknown>(query: string, args: unknown[] = []) =>
  sql.begin(async (tx) => {
    await tx.unsafe("set local role service_role");
    return [...(await tx.unsafe(`select ${s}.${query} as r`, args as never[]))][0]?.r as T;
  });
const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);

async function member(first: string, branch = main, phone: string | null = null): Promise<string> {
  const [m] = await as<{ id: string }>(
    "head",
    `select ${s}.save_member(null, $1, $2, 'Page', null, null, $3, null, '2020-01-01', false) as id`,
    [branch, first, phone],
  );
  return m?.id ?? "";
}

type Home = {
  number: string;
  giving_open: boolean;
  giving_code: string | null;
  phone_id: string;
  phones: { id: string; label: string; giving_open: boolean }[];
  services: { held: number; came: number };
  events: { id: string; name: string; answer: string | null; part: string | null }[];
  pledges: { campaign: string; promised: number; paid: number; left_minor: number }[] | null;
};
const home = (phone: string) => server<Home | null>("member_home($1)", [hash(phone)]);
/** A new phone with this member's page on it. */
async function phoneOf(id: string, label = "Android phone"): Promise<string> {
  const [link, phone] = [randomUUID(), randomUUID()];
  await as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(link)]);
  expect(await server("member_open_link($1, $2, $3)", [hash(link), hash(phone), label])).toBe(true);
  return phone;
}
async function openGiving(id: string, phone: string) {
  const code = (await home(phone))?.giving_code;
  await as("treasurer", `select ${s}.open_member_giving($1, $2)`, [id, code]);
}
type Giving = {
  gifts: { id: string; amount_minor: number; counts: boolean; status: string; reason: string }[];
  pledges: { left_minor: number }[];
  types: { name: string }[];
};
const giving = (phone: string) =>
  server<Giving | null>("member_giving($1, $2, $3)", [hash(phone), day(-365), today]);
const send = (
  phone: string,
  more: Partial<Record<"id" | "type" | "currency" | "ref" | "on" | "method", string>> & {
    amount?: number;
  } = {},
) =>
  server("member_sent_money($1, $2, $3, $4, $5, $6, $7, $8)", [
    hash(phone),
    more.id ?? randomUUID(),
    types[more.type ?? "Tithes"],
    more.currency ?? "USD",
    more.amount ?? 2500,
    more.method ?? "orange_money",
    more.ref ?? randomUUID(),
    more.on ?? today,
  ]);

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
      users[name] = await createTestUser(keys, testEmail(`chum-${name}`), "Test@2026pass");
    }),
  );
  for (const [name, role] of Object.entries(PEOPLE))
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[name as Person], role, name],
    );
  sinkor =
    (await as<{ id: string }>("head", `select ${s}.save_branch(null, 'Sinkor', null) as id`))[0]
      ?.id ?? "";
  for (const name of Object.keys(PEOPLE) as Person[])
    if (name !== "head")
      await as("head", `select ${s}.set_staff_branches($1, false, $2)`, [
        users[name],
        [name === "sinkorSecretary" ? sinkor : main],
      ]);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("opening the page on a phone (CHU-15)", () => {
  it("needs a link from the office; a number, a card or a phone number opens nothing", async () => {
    const id = await member("Grace", main, "+231770005501");
    const [row] = await as<{ number: string; code: string; phone: string }>(
      "secretary",
      `select number, code, phone from ${s}.members where id = $1`,
      [id],
    );
    for (const known of [row?.number, row?.code, row?.phone, id]) {
      expect(await home(known ?? "")).toBeNull();
      expect(
        await server("member_open_link($1, $2, 'Phone')", [hash(known ?? ""), hash(randomUUID())]),
      ).toBe(false);
    }
    const phone = await phoneOf(id);
    expect(await home(phone)).toMatchObject({ number: row?.number, giving_open: false });
  });

  it("opens one phone with one link, within a day; a newer link replaces it", async () => {
    const id = await member("Once");
    const [old, link] = [randomUUID(), randomUUID()];
    const open = (l: string) =>
      server("member_open_link($1, $2, 'Phone')", [hash(l), hash(randomUUID())]);
    await as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(old)]);
    await as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(link)]);
    expect(await open(old)).toBe(false);
    // Two phones at the same moment: one gets it.
    expect((await Promise.all([open(link), open(link)])).sort()).toEqual([false, true]);
    expect(await open(link)).toBe(false);
    const late = randomUUID();
    await as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(late)]);
    await sql.unsafe(
      `update ${s}.member_links set expires_at = now() - interval '1 second' where token_hash = $1`,
      [hash(late)],
    );
    expect(await open(late)).toBe(false);
  });

  it("keeps three phones; the oldest closes, and a member closes a lost one", async () => {
    const id = await member("Three");
    const phones: string[] = [];
    for (const label of ["First", "Second", "Third", "Fourth"]) {
      phones.push(await phoneOf(id, label));
    }
    const [first, second, , fourth] = phones as [string, string, string, string];
    expect(await home(first)).toBeNull();
    const now = await home(fourth);
    expect(now?.phones.map((p) => p.label)).toEqual(["Second", "Third", "Fourth"]);
    const lost = now?.phones[0]?.id;
    // Not somebody else's.
    const other = await phoneOf(await member("Other"));
    expect(await server("member_close_phone($1, $2)", [hash(other), lost])).toBe(false);
    expect(await server("member_close_phone($1, $2)", [hash(fourth), lost])).toBe(true);
    expect(await home(second)).toBeNull();
  });

  it("replaces the entry of a phone that opens a new link", async () => {
    const id = await member("Again");
    const before = await phoneOf(id, "First");
    const link = randomUUID();
    await as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(link)]);
    const after = randomUUID();
    // A link that opens nothing closes nothing.
    await server("member_open_link($1, $2, 'First', $3)", [hash("x"), hash(after), hash(before)]);
    expect(await home(before)).not.toBeNull();
    await server("member_open_link($1, $2, 'First', $3)", [hash(link), hash(after), hash(before)]);
    expect(await home(before)).toBeNull();
    expect((await home(after))?.phones).toHaveLength(1);
  });

  it("says when a link may not go out as a message (CHU-17)", async () => {
    const send = async (id: string) =>
      (
        await as<{ ok: boolean }>("secretary", `select ${s}.create_member_link($1, $2) as ok`, [
          id,
          hash(randomUUID()),
        ])
      )[0]?.ok;
    const id = await member("Stops", main, "+231770005599");
    expect(await send(id)).toBe(true);
    await sql.unsafe(
      `insert into ${s}.message_phones (phone, stopped_at) values ('+231770005599', now())
       on conflict (phone) do update set stopped_at = now()`,
    );
    expect(await send(id)).toBe(false);
    expect(await send(await member("Nophone"))).toBe(false);
  });

  it("closes when the member leaves or the office closes the phone, for this branch only", async () => {
    const id = await member("Leaves");
    const phone = await phoneOf(id);
    await as("secretary", `select ${s}.set_member_status($1, 'left')`, [id]);
    expect(await home(phone)).toBeNull();
    await expect(
      as("secretary", `select ${s}.create_member_link($1, $2)`, [id, hash(randomUUID())]),
    ).rejects.toThrow(/active member/);
    await as("secretary", `select ${s}.set_member_status($1, 'active')`, [id]);
    const open = await home(phone);
    expect(open).not.toBeNull();
    await expect(
      as("sinkorSecretary", `select ${s}.close_member_phone($1)`, [open?.phone_id]),
    ).rejects.toThrow(/not in your branch/);
    await expect(
      as("sinkorSecretary", `select ${s}.create_member_link($1, $2)`, [id, hash(randomUUID())]),
    ).rejects.toThrow(/not in your branch/);
    expect(await as("sinkorSecretary", `select * from ${s}.member_phone_list($1)`, [id])).toEqual(
      [],
    );
    await as("secretary", `select ${s}.close_member_phone($1)`, [open?.phone_id]);
    expect(await home(phone)).toBeNull();
  });

  it("is the office's to send, and the phone functions are the server's alone", async () => {
    const id = await member("Guarded");
    for (const who of ["treasurer", "usher", "leader"] as const)
      await expect(
        as(who, `select ${s}.create_member_link($1, $2)`, [id, hash(randomUUID())]),
      ).rejects.toThrow(/role/);
    const phone = hash(await phoneOf(id));
    for (const call of [
      `member_home('${phone}')`,
      `member_giving('${phone}', '2026-01-01', '2026-12-31')`,
      `member_open_link('${phone}', '${phone}', 'x')`,
      `phone_of('${phone}')`,
      `pledge_rows(null)`,
      `member_event_rows('${id}')`,
      `church_welcome()`,
    ])
      await expect(as("head", `select ${s}.${call}`)).rejects.toThrow(/permission denied/);
    for (const table of ["member_phones", "member_links", "public_limits"])
      await expect(as("head", `select * from ${s}.${table}`)).rejects.toThrow(/permission denied/);
  });

  it("lists who has no page yet, without people who asked for no messages", async () => {
    const id = await member("Nopage", main, "+231770005502");
    const quiet = await member("Quiet", main, "+231770005503");
    await sql.unsafe(`update ${s}.members set no_messages = true where id = $1`, [quiet]);
    const names = async (who: Person) =>
      (await as<{ id: string }>(who, `select id from ${s}.members_without_page()`)).map(
        (m) => m.id,
      );
    expect(await names("secretary")).toContain(id);
    expect(await names("secretary")).not.toContain(quiet);
    expect(await names("sinkorSecretary")).not.toContain(id);
    await phoneOf(id);
    expect(await names("secretary")).not.toContain(id);
  });
});

describe("giving on the phone (CHU-14, CHU-16)", () => {
  it("stays closed until the treasurer types the number that phone shows", async () => {
    const id = await member("Giver");
    const phone = await phoneOf(id);
    expect(await giving(phone)).toBeNull();
    expect((await home(phone))?.pledges).toBeNull();
    await expect(send(phone)).rejects.toThrow(/not open on this phone/);
    const code = (await home(phone))?.giving_code;
    expect(code).toMatch(/^\d{6}$/);
    for (const who of ["secretary", "head"] as const)
      await expect(as(who, `select ${s}.open_member_giving($1, $2)`, [id, code])).rejects.toThrow(
        /role/,
      );
    // Not with another number, and not for another member.
    const other = await member("Notgiver");
    for (const [who, number] of [
      [id, code === "000000" ? "000001" : "000000"],
      [id, ""],
      [other, code],
    ])
      await expect(
        as("treasurer", `select ${s}.open_member_giving($1, $2)`, [who, number]),
      ).rejects.toThrow(/No phone of this member/);
    await as("treasurer", `select ${s}.open_member_giving($1, $2)`, [
      id,
      `${code?.slice(0, 3)} ${code?.slice(3)}`,
    ]);
    expect(await home(phone)).toMatchObject({ giving_open: true, giving_code: null, pledges: [] });
    expect(await giving(phone)).toMatchObject({ gifts: [] });
  });

  it("does not open on a second phone, where the secretary could have opened the link", async () => {
    const id = await member("Second");
    const own = await phoneOf(id);
    await openGiving(id, own);
    const secret = await phoneOf(id, "Another phone");
    expect(await giving(secret)).toBeNull();
    // The member sees that phone; the office sees that there is one, never the number.
    expect((await home(own))?.phones.map((p) => p.giving_open)).toEqual([true, false]);
    const list = await as("secretary", `select * from ${s}.member_phone_list($1)`, [id]);
    expect(list).toHaveLength(2);
    expect(JSON.stringify(list)).not.toContain((await home(secret))?.giving_code ?? "?");
  });

  it("closes again, and the old number does not open it a second time", async () => {
    const id = await member("Closed");
    const phone = await phoneOf(id);
    const code = (await home(phone))?.giving_code;
    await openGiving(id, phone);
    const at = (await home(phone))?.phone_id;
    await expect(as("secretary", `select ${s}.close_member_giving($1)`, [at])).rejects.toThrow(
      /role/,
    );
    await as("treasurer", `select ${s}.close_member_giving($1)`, [at]);
    expect(await giving(phone)).toBeNull();
    expect((await home(phone))?.giving_code).not.toBe(code);
  });

  it("writes in the log who opened what, without any secret", async () => {
    const id = await member("Logged");
    const phone = await phoneOf(id);
    const code = (await home(phone))?.giving_code ?? "";
    await openGiving(id, phone);
    const log = await sql.unsafe<Row[]>(
      `select actor_id, action, before, after from ${s}.audit_events
       where table_name in ('member_phones', 'member_links') and after ->> 'member_id' = $1
       order by id`,
      [id],
    );
    expect(log.map((l) => l.actor_id)).toContain(users.treasurer);
    expect(JSON.stringify(log)).not.toContain(hash(phone));
    expect(JSON.stringify(log)).not.toContain(code);
  });
});

describe("I sent mobile money (CHU-11)", () => {
  it("waits for the treasurer, counts after the check, and says when it was not found", async () => {
    const id = await member("Sender");
    const phone = await phoneOf(id);
    await openGiving(id, phone);
    const [found, lost] = [randomUUID(), randomUUID()];
    await send(phone, { id: found, ref: "PP 2212.0001", amount: 2500 });
    // The same press twice.
    await send(phone, { id: found, ref: "PP 2212.0001", amount: 2500 });
    await send(phone, { id: lost, ref: "PP 2212.0002", amount: 9900 });
    expect((await giving(phone))?.gifts.map((g) => [g.status, g.counts])).toEqual([
      ["waiting", false],
      ["waiting", false],
    ]);
    const [seen] = await as<{ from_member: boolean; written_by: string | null }>(
      "treasurer",
      `select from_member, written_by from ${s}.gift_list(p_member => $1) limit 1`,
      [id],
    );
    expect(seen).toEqual({ from_member: true, written_by: null });
    await as("treasurer", `select ${s}.check_gift($1, true, null, null)`, [found]);
    await as("treasurer", `select ${s}.check_gift($1, false, null, 'Not in our account')`, [lost]);
    const gifts = (await giving(phone))?.gifts ?? [];
    expect(gifts.find((g) => g.id === found)).toMatchObject({ counts: true, amount_minor: 2500 });
    expect(gifts.find((g) => g.id === lost)).toMatchObject({
      counts: false,
      status: "rejected",
      reason: "Not in our account",
    });
  });

  it("refuses a payment that was written down before, cash, odd dates and floods", async () => {
    const id = await member("Careful");
    const phone = await phoneOf(id);
    await openGiving(id, phone);
    await send(phone, { ref: "PP3312001" });
    await expect(send(phone, { ref: "pp-3312.001" })).rejects.toThrow(/already written down/);
    await expect(send(phone, { method: "cash" })).rejects.toThrow(/how you sent it/);
    await expect(send(phone, { ref: "--" })).rejects.toThrow(/number of the payment/);
    await expect(send(phone, { amount: 0 })).rejects.toThrow(/amount/);
    await expect(send(phone, { currency: "EUR" })).rejects.toThrow(/currency/);
    for (const on of [day(1), day(-61)]) await expect(send(phone, { on })).rejects.toThrow(/date/);
    // Another member cannot take over a payment by its id.
    const taken = randomUUID();
    await send(phone, { id: taken });
    const other = await member("Taker");
    const theirs = await phoneOf(other);
    await openGiving(other, theirs);
    await expect(send(theirs, { id: taken })).rejects.toThrow(/did not work/);
    for (let i = 0; i < 8; i++) await send(phone);
    await expect(send(phone)).rejects.toThrow(/Ten payments/);
  });

  it("shows the member the same numbers as the treasurer, and nobody else's", async () => {
    const [id, other] = [await member("Same"), await member("Else")];
    const phone = await phoneOf(id);
    await openGiving(id, phone);
    for (const who of [id, other])
      await as(
        "treasurer",
        `select ${s}.add_gift(gen_random_uuid(), $1, $2, $3, null, $4, 'USD', 5000, 'bank', $5, true)`,
        [main, today, who, types["Building fund"] ?? types.Tithes, `SAME-${who.slice(0, 8)}`],
      );
    const mine = await giving(phone);
    const [theirs] = await as<{ amount_minor: string }>(
      "treasurer",
      `select amount_minor from ${s}.giving_statements(null, $1, $2, $3)`,
      [day(-365), today, id],
    );
    expect(mine?.gifts).toHaveLength(1);
    expect(mine?.gifts[0]?.amount_minor).toBe(Number(theirs?.amount_minor));
  });

  it("counts a payment on the member's own pledge (CHU-12)", async () => {
    const id = await member("Pledger");
    const phone = await phoneOf(id);
    await openGiving(id, phone);
    const [t] = await sql.unsafe<{ id: string }[]>(
      `select id from ${s}.giving_types where name not in ('Tithes', 'Offering') order by name limit 1`,
    );
    const campaign = randomUUID();
    await as("treasurer", `select ${s}.save_campaign($1, $2, 'Roof 2026', $3, $4, null)`, [
      campaign,
      main,
      t?.id,
      day(-30),
    ]);
    await as("treasurer", `select ${s}.save_pledge($1, $2, $3, 'USD', 30000)`, [
      randomUUID(),
      campaign,
      id,
    ]);
    await as(
      "treasurer",
      `select ${s}.add_gift(gen_random_uuid(), $1, $2, $3, null, $4, 'USD', 22500, 'bank', 'ROOF-1', true)`,
      [main, today, id, t?.id],
    );
    expect((await home(phone))?.pledges).toEqual([
      expect.objectContaining({ campaign: "Roof 2026", promised: 30000, left_minor: 7500 }),
    ]);
    const list = await as("treasurer", `select left_minor from ${s}.pledge_list(p_member => $1)`, [
      id,
    ]);
    expect(Number(list[0]?.left_minor)).toBe(7500);
  });
});

describe("events and services on the phone", () => {
  it("shows events meant for this member, and takes an answer", async () => {
    const [id, other] = [await member("Comes"), await member("Chosen")];
    const [phone, second] = [await phoneOf(id), await phoneOf(other)];
    const [all, chosen] = [randomUUID(), randomUUID()];
    for (const [event, name, audience] of [
      [all, "Watch Night", "everyone"],
      [chosen, "Leaders meeting", "people"],
    ])
      await as(
        "secretary",
        `select ${s}.save_event($1, $2, $3, $4, '21:00', 'Main hall', 'Psalm 100', 'Office only', $5, null)`,
        [event, main, name, day(8), audience],
      );
    await as("secretary", `select ${s}.set_event_person($1, $2, true)`, [chosen, other]);
    const events = async (p: string) => (await home(p))?.events ?? [];
    expect((await events(phone)).map((e) => e.name)).toEqual(["Watch Night"]);
    expect((await events(second)).map((e) => e.name).sort()).toEqual([
      "Leaders meeting",
      "Watch Night",
    ]);
    expect(JSON.stringify(await events(phone))).not.toContain("Office only");
    const answer = (p: string, event: string, a: string | null) =>
      server("member_answer($1, $2, $3)", [hash(p), event, a]);
    expect(await answer(phone, all, "yes")).toBe(true);
    expect((await events(phone))[0]?.answer).toBe("yes");
    expect(await answer(phone, chosen, "yes")).toBe(false);
    expect(await answer(phone, all, "maybe")).toBe(false);
    expect(await answer(randomUUID(), all, "yes")).toBe(false);
    const [counted] = await as<{ coming: number }>(
      "secretary",
      `select coming from ${s}.event_list(null, null, $1)`,
      [all],
    );
    expect(counted?.coming).toBe(1);
    await as("secretary", `select ${s}.cancel_event($1, true)`, [all]);
    expect(await answer(phone, all, "no")).toBe(false);
  });

  it("goes with everything else when a member's details are removed", async () => {
    const id = await member("Erased");
    const phone = await phoneOf(id);
    await as("head", `select ${s}.erase_member($1)`, [id]);
    expect(await home(phone)).toBeNull();
    const [left] = await sql.unsafe<{ n: number }[]>(
      `select ((select count(*) from ${s}.member_phones where member_id = $1)
        + (select count(*) from ${s}.member_links where member_id = $1))::int as n`,
      [id],
    );
    expect(left?.n).toBe(0);
  });
});
