// The Loyalty demo: Corex Restaurant and Bar with its sample guests, a guest for every
// visitor, skipping ahead to the next visit, and no real phone number ever kept.
import { createHash } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDemo } from "../src/demo/reset.ts";
import { supabaseAdmin } from "../src/supabase-admin.ts";
import { asUser, localKeys, testDb } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const admin = supabaseAdmin({ url: keys.apiUrl, serviceRoleKey: keys.serviceRoleKey });
const s = DEMOS.loyalty.schema;
const users: Record<string, string> = {};
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

type State = {
  id: string;
  code: string;
  name: string;
  stamps: number;
  visits: number;
  can_stamp_today: boolean;
  rewards: { id: string; percent: number | null; source: string; valid_from: string }[];
};

async function one<T>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await sql.unsafe<T[]>(query, params as never[]);
  if (!row) throw new Error(`no row: ${query}`);
  return row;
}
const count = async (from: string, params: unknown[] = []) =>
  Number((await one<{ n: string }>(`select count(*)::text as n from ${from}`, params)).n);
const visitor = (device: string) => sql.unsafe(`select ${s}.demo_visitor($1)`, [hash(device)]);
const state = async (device: string) =>
  (await one<{ state: State | null }>(`select ${s}.guest_state($1) as state`, [hash(device)]))
    .state;
const card = async (device: string): Promise<State> => {
  const found = await state(device);
  if (!found) throw new Error(`${device} has no card`);
  return found;
};
const next = async (device: string) =>
  (await one<{ ok: boolean }>(`select ${s}.demo_next_visit($1) as ok`, [hash(device)])).ok;
const as = <T>(slug: string, query: string, params: unknown[] = []) =>
  asUser(sql, users[slug] ?? "", (tx) => tx.unsafe(query, params as never[])) as Promise<T[]>;
const stamp = (guest: string, reward?: string) =>
  as("waiter", `select ${s}.record_visit(gen_random_uuid(), $1, 2400, $2)`, [
    guest,
    reward ?? null,
  ]);
/** Joins from a table's QR code; false when the number already has a card. */
const join = async (device: string, name: string, phone: string) =>
  (
    await one<{ ok: boolean }>(
      `select ${s}.guest_join($1, $2, null, false, 'table04', '', $3) as ok`,
      [name, phone, hash(device)],
    )
  ).ok;

beforeAll(async () => {
  await resetDemo(sql, admin, "loyalty", { exposeLocally: true });
  for (const a of [...DEMOS.loyalty.accounts, ...DEMOS.loyalty.staff]) {
    if (a.guest) continue;
    users[a.slug] = (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [a.email])
    ).id;
  }
}, 120_000);

afterAll(async () => {
  await sql.end();
});

describe("the sample restaurant", () => {
  it("has guests at every point of the card, and nobody to sign in as a guest", async () => {
    expect(await count(`${s}.guests`)).toBe(240);
    expect(await count(`${s}.guests where not is_seed`)).toBe(0);
    expect(await count(`${s}.tables`)).toBe(11);
    expect(await count(`${s}.menu_items`)).toBe(20);
    expect(await count(`${s}.visits`)).toBeGreaterThan(800);
    expect(await count(`${s}.memberships`)).toBe(5);
    expect(await count(`auth.users where email like 'guest@loyalty%'`)).toBe(0);
    expect(await count(`${s}.audit_events`)).toBe(0);
    // Birthday treats of this month are added when the owner opens the messages.
    for (const [source, statuses] of [
      ["card", ["ready", "used"]],
      ["referral", ["ready", "used"]],
      ["birthday", ["used"]],
    ] as const) {
      for (const status of statuses) {
        expect(
          await count(`${s}.rewards where source = $1 and status = $2`, [source, status]),
        ).toBeGreaterThan(0);
      }
    }
  });

  it("follows the rules of the real card", async () => {
    // Stamps count up without gaps; a discount belongs to a used reward and keeps its limit.
    expect(
      await count(`(select card_id from ${s}.visits group by card_id
        having max(visit_no) <> count(*) or max(visit_no) > 10) x`),
    ).toBe(0);
    expect(
      await count(`${s}.visits v left join ${s}.rewards r on r.id = v.reward_id
        where v.discount_minor > 0 and (r.status is distinct from 'used'
          or v.discount_minor > r.max_minor or r.visit_no <> v.visit_no or r.guest_id <> v.guest_id
          or v.date not between r.valid_from and r.valid_until)`),
    ).toBe(0);
    expect(await count(`${s}.visits where date >= ${s}.today()`)).toBe(0);
    expect(
      await count(`(select guest_id, date from ${s}.visits group by 1, 2 having count(*) > 1) x`),
    ).toBe(0);
    // Codes on cards are ones the app itself could have made.
    expect(await count(`${s}.codes where code !~ '^[A-Z]{2}-[2-9A-HJKMNP-Z]{4}$'`)).toBe(0);
  });

  it("gives the owner something on every page", async () => {
    const [row] = await as<{ d: { came_back: number; guests: number; rating_average: number } }>(
      "owner",
      `select ${s}.dashboard() as d`,
    );
    expect(row?.d.guests).toBe(240);
    expect((row?.d.came_back ?? 0) / 240).toBeGreaterThan(0.4);
    expect(row?.d.rating_average).toBeGreaterThan(3.5);
    const due = await as<{ kind: string }>("owner", `select kind from ${s}.messages_due()`);
    expect(new Set(due.map((d) => d.kind))).toEqual(new Set(["reward", "birthday", "miss_you"]));
    expect(due.length).toBeLessThan(60);
  });
});

describe("a visitor's own guest", () => {
  it("is Mary Kollie with three stamps, once per browser", async () => {
    await visitor("one");
    await visitor("one");
    const mary = await card("one");
    expect(mary).toMatchObject({
      name: "Mary Kollie",
      stamps: 3,
      visits: 3,
      can_stamp_today: true,
    });
    await visitor("two");
    const second = await card("two");
    expect(second.name).not.toBe("Mary Kollie");
    expect(second.id).not.toBe(mary.id);
    expect(await count(`${s}.guests where demo_visitor`)).toBe(2);
  });

  it("goes from the stamp to half price and through a full card by skipping ahead", async () => {
    await visitor("full");
    const guest = await card("full");
    expect(await next("full")).toBe(false);
    for (let no = 4; no <= 10; no++) {
      const before = await card("full");
      expect(before.stamps).toBe(no - 1);
      const reward = before.rewards.find((r) => r.source === "card");
      expect(reward?.percent ?? null).toBe(no === 5 ? 50 : no === 10 ? 90 : null);
      await stamp(guest.id, reward?.id);
      await expect(stamp(guest.id)).rejects.toThrow(/already has the stamp/);
      expect(await next("full")).toBe(true);
    }
    expect(await card("full")).toMatchObject({ stamps: 0, visits: 10, can_stamp_today: true });
    await stamp(guest.id);
    expect((await card("full")).stamps).toBe(1);
    // Rated twice on "different" days: both days stay.
    await sql.unsafe(`select ${s}.guest_rate($1, 5, 'Good')`, [hash("full")]);
    await next("full");
    await sql.unsafe(`select ${s}.guest_rate($1, 4, 'Good again')`, [hash("full")]);
    await stamp(guest.id);
    expect(await next("full")).toBe(true);
    expect(await count(`${s}.ratings where guest_id = $1`, [guest.id])).toBe(2);
  });

  it("can be joined from a table, and then filled with three visits", async () => {
    expect(await join("walk-in", "Visitor One", "+231770555001")).toBe(true);
    expect((await card("walk-in")).stamps).toBe(0);
    expect(await next("walk-in")).toBe(true);
    expect(await card("walk-in")).toMatchObject({ stamps: 3, can_stamp_today: true });
  });

  it("never keeps the number someone typed, but still knows it", async () => {
    const number = "+231886123456";
    expect(await join("phone", "Visitor Two", number)).toBe(true);
    const { id } = await card("phone");
    const { phone } = await one<{ phone: string }>(`select phone from ${s}.guests where id = $1`, [
      id,
    ]);
    expect(phone).toMatch(/^\+23100\d{8}$/);
    expect((await one<{ p: string }>(`select ${s}.demo_phone($1) as p`, [number])).p).toBe(phone);
    // The same number again is refused, as it is for clients.
    expect(await join("phone-2", "Someone Else", number)).toBe(false);
    expect(await count(`${s}.guests where phone = $1`, [number])).toBe(0);
    const everything = await sql.unsafe<{ t: string }[]>(
      `select to_jsonb(a)::text as t from ${s}.audit_events a`,
    );
    expect(everything.some((e) => e.t.includes("886123456"))).toBe(false);
    // Staff cannot store one either.
    await as("waiter", `select ${s}.add_guest('Visitor Three', '+231886999999', null, false)`);
    expect(await count(`${s}.guests where phone like '%886999999'`)).toBe(0);
  });

  it("is tidied away after four hours, with everything about it", async () => {
    await visitor("old");
    const guest = await card("old");
    await stamp(guest.id);
    await as("waiter", `select ${s}.create_guest_link($1, $2)`, [guest.id, hash("link")]);
    await sql.unsafe(`select ${s}.guest_rate($1, 5, 'Good')`, [hash("old")]);
    await sql.unsafe(
      `update ${s}.guest_devices set created_at = now() - interval '5 hours' where token_hash = $1`,
      [hash("old")],
    );
    await visitor("fresh");
    expect(await state("old")).toBeNull();
    expect(await count(`${s}.guests where id = $1`, [guest.id])).toBe(0);
    expect(await count(`${s}.visits where guest_id = $1`, [guest.id])).toBe(0);
    expect(await count(`${s}.codes where code = $1`, [guest.code])).toBe(0);
    // Guests in use, and those who joined by themselves, stay.
    expect((await card("one")).name).toBe("Mary Kollie");
    expect(await state("walk-in")).not.toBeNull();
  });
});

describe("what visitors cannot change", () => {
  const sample = () =>
    one<{ id: string; name: string; phone: string }>(
      `select id, name, phone from ${s}.guests where is_seed order by created_at limit 1`,
    );

  it("keeps the names of sample guests, who can still get stamps", async () => {
    const guest = await sample();
    await expect(
      as("owner", `select ${s}.update_guest($1, 'Rude Word', $2, null, false)`, [
        guest.id,
        guest.phone,
      ]),
    ).rejects.toThrow(/sample records/);
    await expect(as("owner", `select ${s}.erase_guest($1)`, [guest.id])).rejects.toThrow(
      /sample records/,
    );
    expect((await sample()).name).toBe(guest.name);
    await stamp(guest.id);
    expect(await count(`${s}.visits where guest_id = $1 and not is_seed`, [guest.id])).toBe(1);
  });

  it("brings a sold-out dish back by itself, as the sample menu had it", async () => {
    const dish = await one<{ id: string }>(
      `select id from ${s}.menu_items where name = 'Chocolate Cake'`,
    );
    const available = async () =>
      (
        await one<{ a: boolean }>(`select available as a from ${s}.menu_items where id = $1`, [
          dish.id,
        ])
      ).a;
    await as("waiter", `select ${s}.set_menu_available($1, false)`, [dish.id]);
    await visitor("menu-1");
    expect(await available()).toBe(false);
    await sql.unsafe(
      `update ${s}.menu_items set demo_changed_at = now() - interval '31 minutes' where id = $1`,
      [dish.id],
    );
    await visitor("menu-2");
    expect(await available()).toBe(true);
    // The snapper is sold out in the sample menu itself.
    expect(await count(`${s}.menu_items where not available`)).toBe(1);
  });

  it("gives the demo's own functions to the server only", async () => {
    for (const call of [
      `select ${s}.demo_visitor('${hash("x")}')`,
      `select ${s}.demo_next_visit('${hash("one")}')`,
      `select ${s}.demo_phone('+231770000001')`,
      `select secret from ${s}.demo_number_key`,
    ]) {
      await expect(as("owner", call)).rejects.toThrow(/permission denied/);
    }
  });

  it("starts fresh when it is rebuilt", async () => {
    await resetDemo(sql, admin, "loyalty", { exposeLocally: true });
    expect(await count(`${s}.guests where not is_seed`)).toBe(0);
    expect(await state("one")).toBeNull();
    await visitor("one");
    expect((await card("one")).name).toBe("Mary Kollie");
  }, 60_000);
});
