// The Hotel demo: Corex Guesthouse with eleven weeks of sample stays that add up, sample bookings
// that can be worked on but not cancelled or rewritten, and no real number ever kept.
import { randomBytes, randomUUID } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetDemo } from "../src/demo/reset.ts";
import { supabaseAdmin } from "../src/supabase-admin.ts";
import { asUser, localKeys, testDb } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const admin = supabaseAdmin({ url: keys.apiUrl, serviceRoleKey: keys.serviceRoleKey });
const s = DEMOS.hotel.schema;
const users: Record<string, string> = {};
const SAMPLE = /sample (records|bookings)/;
const SETTINGS = /change (settings|features|users or roles) in the demo/;

async function one<T>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await sql.unsafe<T[]>(query, params as never[]);
  if (!row) throw new Error(`no row: ${query}`);
  return row;
}
const count = async (from: string, params: unknown[] = []) =>
  Number((await one<{ n: string }>(`select count(*)::text as n from ${from}`, params)).n);
const id = async (from: string, params: unknown[] = []) =>
  (await one<{ id: string }>(`select x.id from ${s}.${from} limit 1`, params)).id;
const as = <T>(slug: string, query: string, params: unknown[] = []) =>
  asUser(sql, users[slug] ?? "", (tx) => tx.unsafe(query, params as never[])) as Promise<T[]>;

beforeAll(async () => {
  await resetDemo(sql, admin, "hotel", { exposeLocally: true });
  for (const a of [...DEMOS.hotel.accounts, ...DEMOS.hotel.staff]) {
    if (a.guest) continue;
    users[a.slug] = (
      await one<{ id: string }>(`select id from auth.users where email = $1`, [a.email])
    ).id;
  }
}, 180_000);

afterAll(async () => {
  await sql.end();
});

describe("the sample hotel", () => {
  it("has 24 rooms, one floor under repair and a full weekend", async () => {
    expect(await count(`${s}.rooms`)).toBe(24);
    expect(await count(`${s}.bookings where not is_seed`)).toBe(0);
    expect(await count(`${s}.bookings`)).toBeGreaterThan(500);
    expect(
      await count(`${s}.room_nights n join ${s}.rooms r on r.id = n.room_id
        where n.kind = 'repair' and r.floor = 2 and n.night = current_date`),
    ).toBe(4);
    // Every room of the two nights of the wedding is taken or closed.
    const full = await sql.unsafe<{ night: string }[]>(
      `select night::text from ${s}.room_nights where night > current_date
       group by night having count(*) = 24 order by night`,
    );
    expect(full.length).toBeGreaterThanOrEqual(2);
    expect(await count(`${s}.events where name = 'Kpadeh wedding'`)).toBe(1);
    expect(await count(`${s}.companies`)).toBe(1);
  });

  it("has free rooms tonight, for whoever tries a walk-in", async () => {
    const taken = await count(`${s}.room_nights where night = current_date`);
    expect(taken).toBeLessThanOrEqual(21);
    expect(taken).toBeGreaterThan(10);
  });

  it("adds up: the closed days, the bills and the box tell the same story", async () => {
    // Every evening was closed by somebody else than the one who counted.
    expect(
      await count(`${s}.closed_days d join ${s}.cash_counts c on c.id = d.count_id
        where d.closed_by = c.counted_by`),
    ).toBe(0);
    expect(await count(`${s}.closed_days`)).toBeGreaterThan(70);
    // Yesterday evening waits for the Manager, with money missing.
    const waiting = await one<{ short: string; note: string | null }>(
      `select (lrd_expected - lrd_minor)::text as short, note from ${s}.cash_counts where state = 'waiting'`,
    );
    expect(Number(waiting.short)).toBe(50_000);
    expect(waiting.note).toContain("wrong change");
    // Guests who left have paid, except the two of the story.
    expect(
      await count(`${s}.bill_list where kind = 'stay' and status = 'out' and balance_minor > 0
        and to_check_minor = 0`),
    ).toBe(2);
    expect(await count(`${s}.bill_list where balance_minor < 0`)).toBe(0);
    expect(await count(`${s}.expenses where asked_by = decided_by`)).toBe(0);
  });

  it("shows the Owner what the staff did since yesterday, at sensible times", async () => {
    const days = await one<{ first: string; last: string }>(
      `select min(created_at)::date::text as first, max(created_at)::date::text as last
       from ${s}.audit_events`,
    );
    const [today] = await sql.unsafe<{ d: string; y: string }[]>(
      `select current_date::text as d, (current_date - 1)::text as y`,
    );
    expect(days).toEqual({ first: today?.y, last: today?.d });
    // The log goes on with the real time.
    await as("housekeeper", `select ${s}.report_problem($1, null, 'Stairs', 'A loose step')`, [
      randomUUID(),
    ]);
    const { late } = await one<{ late: boolean }>(
      `select max(created_at) > now() - interval '1 minute' as late from ${s}.audit_events
       where after ->> 'what' = 'A loose step'`,
    );
    expect(late).toBe(true);
  });

  it("has work waiting for every role", async () => {
    const list = async (slug: string, from: string) =>
      Number((await as<{ n: string }>(slug, `select count(*)::text as n from ${from}`))[0]?.n);
    expect(await list("desk", `${s}.message_list()`)).toBeGreaterThan(0);
    expect(await list("manager", `${s}.requests where state = 'waiting'`)).toBeGreaterThan(0);
    expect(await list("manager", `${s}.expenses where state = 'waiting'`)).toBeGreaterThan(0);
    expect(await list("restaurant", `${s}.orders where state = 'open'`)).toBeGreaterThan(0);
    expect(await count(`${s}.rooms where state <> 'clean'`)).toBeGreaterThan(0);
    expect(await count(`${s}.found_things where state = 'here'`)).toBeGreaterThan(0);
    expect(await count(`${s}.bill_payments where state = 'to_check'`)).toBeGreaterThan(0);
    // The Manager looks at the phone every evening, so there are only a few.
    expect(await count(`${s}.bill_payments where state = 'to_check'`)).toBeLessThan(12);
  });
});

describe("what visitors can and cannot do", () => {
  it("lets each role do its work on the sample bookings", async () => {
    const arriving = await id(`bookings x join ${s}.booking_rooms r on r.booking_id = x.id
      where r.status = 'booked' and r.from_date = current_date
        and not exists (select 1 from ${s}.booking_rooms o where o.room_id = r.room_id and o.status = 'in')`);
    await as(
      "desk",
      `select ${s}.set_room_state(room_id, 'clean') from ${s}.booking_rooms where booking_id = $1`,
      [arriving],
    );
    const now = await one<{ ok: boolean }>(`select ${s}.today() = current_date as ok`);
    // Before six in the morning the hotel still has the day before.
    if (now.ok) {
      await as("desk", `select ${s}.check_in($1, null)`, [arriving]);
      expect(
        await count(`${s}.booking_rooms where booking_id = $1 and status = 'in'`, [arriving]),
      ).toBe(1);
    }
    const asked = await id(`requests x where state = 'waiting'`);
    await as("manager", `select ${s}.decide_request($1, true, null)`, [asked]);
    const money = await id(`bill_payments x where state = 'to_check'`);
    await as("manager", `select ${s}.check_payment($1, true)`, [money]);
    const waiting = await id(`cash_counts x where state = 'waiting'`);
    await as("manager", `select ${s}.close_day($1, 0, 0, null)`, [waiting]);
    await as("housekeeper", `select ${s}.set_room_state($1, 'cleaning')`, [
      await id(`rooms x where state = 'dirty'`),
    ]);
  });

  it("never cancels a sample booking or event, and keeps the names", async () => {
    const stay = await one<{ booking: string; guest: string }>(
      `select b.id as booking, b.guest_id as guest from ${s}.bookings b
       join ${s}.booking_rooms r on r.booking_id = b.id
       where b.is_seed and b.hold_until is null and r.status = 'booked' and r.from_date > current_date limit 1`,
    );
    await expect(
      as("desk", `select ${s}.cancel_booking($1, null, 'No')`, [stay.booking]),
    ).rejects.toThrow(SAMPLE);
    await expect(
      as("desk", `select ${s}.save_guest($1, 'Rude Word', null, null, null, false)`, [stay.guest]),
    ).rejects.toThrow(SAMPLE);
    await expect(
      as(
        "manager",
        `select ${s}.cancel_event((select id from ${s}.events where name = 'Kpadeh wedding'), 'No', 0)`,
      ),
    ).rejects.toThrow(SAMPLE);
    const left = await id(`guests x where is_seed and not exists (select 1 from ${s}.bookings b
      join ${s}.booking_rooms r on r.booking_id = b.id where b.guest_id = x.id and r.status in ('booked', 'in'))
      and not exists (select 1 from ${s}.bookings b join ${s}.bill_list l on l.booking_id = b.id
        where b.guest_id = x.id and l.balance_minor > 0)
      and not exists (select 1 from ${s}.events e where e.guest_id = x.id)
      and exists (select 1 from ${s}.messages m where m.guest_id = x.id)`);
    await expect(as("owner", `select ${s}.forget_guest($1)`, [left])).rejects.toThrow(SAMPLE);
  });

  it("lets a booking nobody paid end by itself, so that no page breaks", async () => {
    await sql.unsafe(`update ${s}.bookings set hold_until = now() - interval '1 minute'
      where hold_until is not null and not exists (select 1 from ${s}.bills x
        join ${s}.bill_payments p on p.bill_id = x.id where x.booking_id = bookings.id)`);
    await sql.unsafe(`update ${s}.events set hold_until = now() - interval '1 minute'
      where hold_until is not null`);
    await as("desk", `select ${s}.catch_up()`);
    expect(
      await count(`${s}.booking_rooms where reason = 'The deposit did not come in time'
        and status = 'cancelled'`),
    ).toBeGreaterThan(0);
    expect(await count(`${s}.events where status = 'cancelled'`)).toBe(1);
  });

  it("moves a sample stay to another room", async () => {
    const stay = await one<{ id: string; type: string; from: string; until: string; room: string }>(
      `select r.id, r.type_id as type, r.from_date::text as from, r.until_date::text as until, r.room_id as room
       from ${s}.booking_rooms r join ${s}.bookings b on b.id = r.booking_id
       where b.is_seed and r.status = 'booked' and r.from_date > current_date + 5 and b.company_id is null
         and b.event_id is null and exists (select 1 from ${s}.rooms o where o.type_id = r.type_id and o.floor < 2
           and o.id <> r.room_id and not exists (select 1 from ${s}.room_nights n
             where n.room_id = o.id and n.night >= r.from_date and n.night < r.until_date))
       limit 1`,
    );
    const free = await id(
      `rooms x where x.type_id = $1 and x.floor < 2 and x.id <> $4 and not exists (select 1 from ${s}.room_nights n
         where n.room_id = x.id and n.night >= $2::date and n.night < $3::date)`,
      [stay.type, stay.from, stay.until, stay.room],
    );
    await as("desk", `select ${s}.move_room($1, $2, false)`, [stay.id, free]);
    expect(await count(`${s}.booking_rooms where id = $1 and room_id = $2`, [stay.id, free])).toBe(
      1,
    );
  });

  it("keeps rooms, prices, rules and the words of the messages", async () => {
    const type = await one<{ id: string }>(`select id from ${s}.room_types where name = 'Suite'`);
    for (const [query, params] of [
      [`select ${s}.save_room_type($1, 'Cheap', null, 2, 100, null, null)`, [type.id]],
      [`select ${s}.save_extra(null, 'Rude word', 100)`, []],
      [`select ${s}.save_hall(null, 'Rude word', 10, 100, null, 0)`, []],
      [`select ${s}.add_rooms($1, 0, array['999'])`, [type.id]],
      [`select ${s}.save_kept_rooms(5)`, []],
      [`select ${s}.add_computer('Mine', '${randomBytes(32).toString("hex")}')`, []],
      [`select ${s}.set_feature('lost_found', false)`, []],
    ] as [string, unknown[]][])
      await expect(as("owner", query, params), query).rejects.toThrow(SETTINGS);
    await expect(as("manager", `select ${s}.set_rate(1)`)).rejects.toThrow(/between 150 and 250/);
    await as("manager", `select ${s}.set_rate(192)`);
  });

  it("never keeps a phone number, an e-mail or an ID number somebody typed", async () => {
    const guest = randomUUID();
    await as(
      "desk",
      `select ${s}.save_guest($1, 'Second Visitor', '+231886123456', 'me@visitor.example', null, true)`,
      [guest],
    );
    await as("desk", `select ${s}.save_id($1, 'passport', 'PP886123456')`, [guest]);
    const row = await one<{ phone: string; email: string | null }>(
      `select phone, email from ${s}.guests where id = $1`,
      [guest],
    );
    expect(row.phone).toMatch(/^\+23100\d{8}$/);
    expect(row.email).toBeNull();
    const log = await sql.unsafe<{ t: string }[]>(
      `select to_jsonb(a)::text as t from ${s}.audit_events a
       union all select to_jsonb(i)::text from ${s}.guest_ids i`,
    );
    expect(log.some((e) => /886123456|visitor\.example/.test(e.t))).toBe(false);
  });

  it("takes a booking from the page of the guests, with a made-up number", async () => {
    const booking = randomUUID();
    const type = await id(`room_types x where name = 'Standard'`);
    await sql.unsafe(
      `select ${s}.online_book($1, $2, $3, current_date + 25, current_date + 26, 1, 0, 'Third Visitor',
        '+231886999888', true, null, 'MP 12345', 'USD')`,
      [booking, randomBytes(32).toString("hex"), type] as never[],
    );
    const { phone } = await one<{ phone: string }>(
      `select g.phone from ${s}.guests g join ${s}.bookings b on b.guest_id = g.id where b.id = $1`,
      [booking],
    );
    expect(phone).toMatch(/^\+23100\d{8}$/);
    // Their own booking may end.
    await as("desk", `select ${s}.cancel_booking($1, null, 'Tried it')`, [booking]);
    expect(
      await count(`${s}.booking_rooms where booking_id = $1 and status = 'cancelled'`, [booking]),
    ).toBe(1);
  });

  it("gives the demo's own functions to nobody", async () => {
    for (const call of [
      `select ${s}.demo_phone('+231770000001')`,
      `select secret from ${s}.demo_number_key`,
    ])
      await expect(as("owner", call)).rejects.toThrow(/permission denied/);
  });
});

// Last, because it builds the sample hotel again. The story depends on the weekday: what was
// tested on a Friday stopped the nightly rebuild on the days after it.
describe("the nightly rebuild", () => {
  it("works on every day of the week", async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now");
    try {
      // The six days to come, and today again at the end.
      for (const later of [1, 2, 3, 4, 5, 6, 0]) {
        clock.mockReturnValue(now + later * 86_400_000);
        const night = testDb();
        try {
          const { summary } = await resetDemo(night, admin, "hotel", { exposeLocally: true });
          expect(Number.parseInt(summary), `${later} days from now`).toBeGreaterThan(500);
        } finally {
          await night.end();
        }
      }
    } finally {
      clock.mockRestore();
    }
  }, 400_000);
});
