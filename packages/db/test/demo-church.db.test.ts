// The Church demo: Corex Community Church with its sample members, one member's page for
// every visitor, sample records that can be worked on but not rewritten, and no real phone
// number ever kept.
import { createHash, randomUUID } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDemo } from "../src/demo/reset.ts";
import { supabaseAdmin } from "../src/supabase-admin.ts";
import { asUser, localKeys, testDb } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const admin = supabaseAdmin({ url: keys.apiUrl, serviceRoleKey: keys.serviceRoleKey });
const s = DEMOS.church.schema;
const users: Record<string, string> = {};
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const SAMPLE = /sample records/;

async function one<T>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await sql.unsafe<T[]>(query, params as never[]);
  if (!row) throw new Error(`no row: ${query}`);
  return row;
}
const count = async (from: string, params: unknown[] = []) =>
  Number((await one<{ n: string }>(`select count(*)::text as n from ${from}`, params)).n);
const id = async (from: string, params: unknown[] = []) =>
  (await one<{ id: string }>(`select id from ${s}.${from} limit 1`, params)).id;
const as = <T>(slug: string, query: string, params: unknown[] = []) =>
  asUser(sql, users[slug] ?? "", (tx) => tx.unsafe(query, params as never[])) as Promise<T[]>;

type Home = {
  id: string;
  first_name: string;
  giving_open: boolean;
  phones: unknown[];
  pledges: { promised: number; paid: number }[];
  events: { part: string | null }[];
};
const openMember = (phone: string) =>
  sql.unsafe(`select ${s}.demo_member($1)`, [hash(phone)] as never[]);
const home = async (phone: string) =>
  (await one<{ me: Home | null }>(`select ${s}.member_home($1) as me`, [hash(phone)])).me;

beforeAll(async () => {
  await resetDemo(sql, admin, "church", { exposeLocally: true });
  for (const a of [...DEMOS.church.accounts, ...DEMOS.church.staff]) {
    if (a.guest) continue;
    users[a.slug] = (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [a.email])
    ).id;
  }
}, 120_000);

afterAll(async () => {
  await sql.end();
});

describe("the sample church", () => {
  it("has 486 members, a year of services and nobody checked in ahead of time", async () => {
    expect(await count(`${s}.members where status = 'active'`)).toBe(486);
    expect(await count(`${s}.members where not is_seed`)).toBe(0);
    expect(await count(`${s}.departments`)).toBe(9);
    expect(await count(`${s}.branches`)).toBe(1);
    expect(await count(`${s}.services where is_main and service_date < ${s}.today()`)).toBe(52);
    expect(
      await count(`${s}.attendance a join ${s}.services v on v.id = a.service_id
        where v.service_date >= ${s}.today()`),
    ).toBe(0);
    expect(await count(`${s}.audit_events`)).toBe(0);
    expect(await count(`auth.users where email like 'member@church%'`)).toBe(0);
  });

  it("tells the same story on every page", async () => {
    const list = async (where: string) =>
      Number((await as<{ n: string }>("pastor", `select count(*)::text as n from ${where}`))[0]?.n);
    // As on the approved screens.
    expect(await list(`${s}.member_list where away`)).toBe(9);
    expect(
      await list(`${s}.contact_list() where stage in ('new','contacted','visiting','ready')`),
    ).toBe(15);
    expect(await list(`${s}.contact_list() where stage = 'ready'`)).toBe(2);
    expect(await list(`${s}.certificate_list() where status = 'waiting'`)).toBe(3);
    expect(await list(`${s}.expense_list(p_open => true) where status = 'waiting'`)).toBe(2);
    const due = await as<{ kind: string; people: number }>(
      "secretary",
      `select kind, people from ${s}.message_lists()`,
    );
    expect(due.find((d) => d.kind === "birthday")?.people).toBeGreaterThan(0);
    expect(due.find((d) => d.kind === "guest")?.people).toBeGreaterThan(0);
  });

  it("follows the rules of a real church", async () => {
    // Nothing before somebody joined, and nobody counted twice.
    expect(
      await count(`${s}.attendance a join ${s}.services v on v.id = a.service_id
        join ${s}.members m on m.id = a.member_id where v.service_date < m.joined_on`),
    ).toBe(0);
    expect(
      await count(`${s}.gifts g join ${s}.members m on m.id = g.member_id
        where g.given_on < m.joined_on`),
    ).toBe(0);
    // Envelopes with a name are part of the count of the day, and two people counted.
    expect(
      await count(`(select day_id, type_id, currency, sum(amount_minor) as named
          from ${s}.gifts where day_id is not null group by 1, 2, 3) g
        left join ${s}.day_totals t using (day_id, type_id, currency)
        where coalesce(t.amount_minor, 0) < g.named`),
    ).toBe(0);
    expect(await count(`${s}.giving_days where counted_by = counted_again_by`)).toBe(0);
    // Whoever asked for money did not approve it.
    expect(await count(`${s}.expenses where asked_by = decided_by`)).toBe(0);
    expect(await count(`${s}.pledge_rows(null) where paid > promised`)).toBe(0);
    // The next member gets the next number.
    const [added] = await as<{ id: string }>(
      "secretary",
      `select ${s}.save_member($1, (select id from ${s}.branches), 'Korto', 'Visitor', 'female',
        null, null, null, ${s}.today(), false) as id`,
      [randomUUID()],
    );
    expect(
      (await one<{ n: string }>(`select number as n from ${s}.members where id = $1`, [added?.id]))
        .n,
    ).toBe("CCC-0507");
  });
});

describe("the sample member's page", () => {
  it("opens for every visitor with giving, a pledge and a part in an event", async () => {
    await openMember("one");
    await openMember("one");
    await openMember("two");
    const me = await home("one");
    expect(me).toMatchObject({ first_name: "Grace", giving_open: true });
    expect(me?.pledges[0]).toMatchObject({ promised: 30_000, paid: 22_500 });
    expect((await home("two"))?.id).toBe(me?.id);
    expect(await count(`${s}.member_phones where member_id = $1`, [me?.id])).toBe(2);
  });

  it("loses the phones and the waiting payments of earlier visitors", async () => {
    await openMember("old");
    await sql.unsafe(
      `select ${s}.member_sent_money($1, gen_random_uuid(), (select id from ${s}.giving_types
        where name = 'Tithes'), 'USD', 500, 'orange_money', 'PP123456', ${s}.today())`,
      [hash("old")] as never[],
    );
    expect(await count(`${s}.gifts where not is_seed`)).toBe(1);
    await sql.unsafe(`update ${s}.member_phones set created_at = now() - interval '5 hours'
      where token_hash = '${hash("old")}'`);
    await sql.unsafe(`update ${s}.gifts set created_at = now() - interval '3 hours'
      where not is_seed`);
    await openMember("fresh");
    expect(await home("old")).toBeNull();
    expect(await home("one")).not.toBeNull();
    expect(await count(`${s}.gifts where not is_seed`)).toBe(0);
    // The sample payment that waits for the treasurer stays.
    expect(await count(`${s}.gifts where status = 'waiting'`)).toBe(4);
  });
});

describe("what visitors can and cannot do with sample records", () => {
  it("lets each role do its work on them", async () => {
    const expense = await id(`expenses where status = 'waiting'`);
    await as("pastor", `select ${s}.decide_expense($1, true, null)`, [expense]);
    await as("treasurer", `select ${s}.pay_expense($1, 1000, ${s}.today(), 'cash', 'Receipt 9')`, [
      expense,
    ]);
    const gift = await id(`gifts where status = 'waiting' and method = 'mtn_momo'`);
    await as("treasurer", `select ${s}.check_gift($1, true, null, null)`, [gift]);
    const contact = await id(`contacts where stage = 'visiting'`);
    await as("pastor", `select ${s}.move_contact($1, 'ready')`, [contact]);
    expect(await count(`${s}.expenses where id = $1 and status = 'paid'`, [expense])).toBe(1);
    expect(await count(`${s}.gifts where id = $1 and status = 'confirmed'`, [gift])).toBe(1);
    expect(await count(`${s}.contacts where id = $1 and stage = 'ready'`, [contact])).toBe(1);
  });

  it("keeps their names, and never cancels or erases them", async () => {
    const m = await one<{ id: string; branch_id: string }>(
      `select id, branch_id from ${s}.members where number = 'CCC-0001'`,
    );
    await expect(
      as(
        "secretary",
        `select ${s}.save_member($1, $2, 'Rude', 'Word', 'male', null, null, null, ${s}.today(), false)`,
        [m.id, m.branch_id],
      ),
    ).rejects.toThrow(SAMPLE);
    await expect(as("pastor", `select ${s}.erase_member($1)`, [m.id])).rejects.toThrow(SAMPLE);
    await expect(
      as("secretary", `select ${s}.set_member_status($1, 'left')`, [m.id]),
    ).rejects.toThrow(SAMPLE);
    await expect(
      as("pastor", `select ${s}.cancel_expense($1, 'No')`, [
        await id(`expenses where status = 'paid' and is_seed and paid_by <> decided_by`),
      ]),
    ).rejects.toThrow(SAMPLE);
    await expect(
      as("secretary", `select ${s}.cancel_event($1, true)`, [
        await id(`events where event_date > ${s}.today()`),
      ]),
    ).rejects.toThrow(SAMPLE);
  });

  it("keeps the settings", async () => {
    await expect(as("pastor", `select ${s}.set_giving_names(true)`)).rejects.toThrow(
      /change settings in the demo/,
    );
  });

  it("never keeps a number somebody typed", async () => {
    const number = "+231886123456";
    const [added] = await as<{ id: string }>(
      "secretary",
      `select ${s}.save_member($1, (select id from ${s}.branches), 'Second', 'Visitor', 'male',
        null, $2, null, ${s}.today(), false) as id`,
      [randomUUID(), number],
    );
    const { phone } = await one<{ phone: string }>(`select phone from ${s}.members where id = $1`, [
      added?.id,
    ]);
    expect(phone).toMatch(/^\+23100\d{8}$/);
    const log = await sql.unsafe<{ t: string }[]>(
      `select to_jsonb(a)::text as t from ${s}.audit_events a`,
    );
    expect(log.length).toBeGreaterThan(0);
    expect(log.some((e) => e.t.includes("886123456"))).toBe(false);
  });

  it("gives the demo's own functions to the server only", async () => {
    for (const call of [
      `select ${s}.demo_member('${hash("x")}')`,
      `select ${s}.demo_phone('+231770000001')`,
      `select secret from ${s}.demo_number_key`,
    ])
      await expect(as("pastor", call)).rejects.toThrow(/permission denied/);
  });
});
