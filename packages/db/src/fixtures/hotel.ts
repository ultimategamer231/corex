// A small, fully fictional hotel for local development and end-to-end tests: three room
// types, ten rooms and one sign-in per role. Local stack only; never run against a real
// project.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import { travel } from "../hotel-time.ts";
import { migrateSchema } from "../migrations.ts";
import { exposeSchemaLocally } from "../provision.ts";
import { assertSchemaName } from "../schema-name.ts";
import { FIXTURE_PASSWORD } from "./school.ts";

export const HOTEL_ROLES = ["admin", "manager", "front_desk", "housekeeper", "restaurant"] as const;
export type HotelRole = (typeof HOTEL_ROLES)[number];

/** Sign-in email for a role, for example front-desk@e2e-hotel.corex.test. */
export function hotelEmail(schema: string, role: HotelRole): string {
  return `${role.replace("_", "-")}@${schema.replace(/_/g, "-")}.corex.test`;
}

const NAMES: Record<HotelRole, string> = {
  admin: "Hawa Dukuly",
  manager: "Prince Togba",
  front_desk: "Lela Johnson",
  housekeeper: "Yamah Flomo",
  restaurant: "Sarah Nyema",
};

export type HotelFixture = {
  schema: string;
  users: Record<HotelRole, { id: string; email: string; name: string }>;
};

/** Drops and rebuilds `schema` with the fixture data. */
export async function seedHotelFixture(
  sql: Sql,
  admin: SupabaseClient,
  schemaName: string,
): Promise<HotelFixture> {
  const s = assertSchemaName(schemaName);
  const emails = HOTEL_ROLES.map((r) => hotelEmail(s, r));
  const old = await sql<{ id: string }[]>`select id from auth.users where email = any(${emails})`;
  await sql.unsafe(`drop schema if exists ${s} cascade`);
  for (const { id } of old) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`Could not delete fixture user ${id}: ${error.message}`);
  }

  await migrateSchema(sql, s, "hotel");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, address, phone, base_currency)
     values ('Sample Guesthouse', 'Congo Town, Monrovia', '+231 770 000 600', 'USD');
     update ${s}.features set bought = true where id <> 'sms';
     update ${s}.rules set online_pay_to = '+231 770 000 600 (mobile money)',
       online_note = 'Breakfast from 07:00. We have parking.';`,
  );
  const users = {} as HotelFixture["users"];
  for (const role of HOTEL_ROLES) {
    const email = hotelEmail(s, role);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: FIXTURE_PASSWORD,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create ${email}: ${error.message}`);
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [data.user.id, role, NAMES[role]],
    );
    users[role] = { id: data.user.id, email, name: NAMES[role] };
  }

  await sql.unsafe(
    `insert into ${s}.room_types (name, detail, sleeps, price_minor, weekend_minor, day_use_minor)
     values ('Standard', 'Double bed, fan, bathroom', 2, 4500, 5000, 2000),
            ('Deluxe', 'Double bed, air conditioner, television', 2, 6500, 7200, 3000),
            ('Family', 'Two rooms, air conditioner, kitchen', 5, 8500, 9500, null);
     insert into ${s}.rooms (number, type_id, floor, created_at)
     select r.number, t.id, r.floor, now() - interval '60 days'
     from (values ('101', 'Standard', 0), ('102', 'Standard', 0), ('103', 'Standard', 0),
       ('104', 'Standard', 0), ('201', 'Deluxe', 1), ('202', 'Deluxe', 1), ('203', 'Deluxe', 1), ('204', 'Deluxe', 1),
       ('301', 'Family', 2), ('302', 'Family', 2)) r (number, type, floor)
     join ${s}.room_types t on t.name = r.type;
     insert into ${s}.seasons (name, from_date, until_date, percent)
     select 'Christmas and New Year', make_date(y, 12, 20), make_date(y + 1, 1, 3), 20
     from (select extract(year from current_date + 60)::int) t (y);`,
  );
  await seedStays(sql, s, users);
  await seedHalls(sql, s, users);
  await exposeSchemaLocally(sql, s);
  return { schema: s, users };
}

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Two halls with packages, and events around today. */
async function seedHalls(sql: Sql, s: string, users: HotelFixture["users"]) {
  const desk = users.front_desk.id;
  const owner = users.admin.id;
  const [mesurado, garden, buffet, sound] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  await travel(sql, s, async ({ today, at, as }) => {
    await at(-20, "09:00");
    await as(owner, `select $s.save_hall($1, 'Mesurado Hall', 120, null, 35000, 7500)`, [mesurado]);
    await as(owner, `select $s.save_hall($1, 'Garden terrace', 60, 4000, 20000, 0)`, [garden]);
    await as(owner, `select $s.save_event_package($1, 'Buffet', true, 1200)`, [buffet]);
    await as(owner, `select $s.save_event_package($1, 'Sound system', false, 6000)`, [sound]);
    /** Times are "day time", the day counted from today. */
    const event = async (
      name: string,
      contact: [string, string],
      hall: string,
      [setup, from, until, clear]: [string, string, string, string],
      people: number,
      packages: string[],
      more: { by?: string; hold?: number; tables?: string; food?: string; paid?: number } = {},
    ) => {
      const id = randomUUID();
      const when = (text: string) => {
        const [day = "0", time = ""] = text.split(" ");
        return `${addDays(today, Number(day))} ${time}`;
      };
      const guest = await as(desk, `select $s.save_guest(null, $1, $2, null, null, true)`, contact);
      await as(
        desk,
        `select $s.save_event($1, $2, $3, null, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, null, null, $14)`,
        [
          id,
          name,
          guest,
          hall,
          when(setup),
          when(from),
          when(until),
          when(clear),
          more.by ?? "day",
          people,
          packages.map((p) => ({ id: p })),
          more.tables ?? null,
          more.food ?? null,
          more.hold ?? 0,
        ],
      );
      if (more.paid)
        await as(
          desk,
          `select $s.take_payment(null, (select id from $s.bills where event_id = $1), 'mobile_money', 'USD', $2, $3, true)`,
          [id, more.paid, `EV${more.paid}`],
        );
    };
    await event(
      "Teachers workshop",
      ["Comfort Sumo", "+231770000321"],
      mesurado,
      ["-5 08:00", "-5 09:00", "-5 16:00", "-5 17:00"],
      40,
      [],
      { paid: 35000 },
    );
    await event(
      "Kpadeh wedding",
      ["Mercy Kpadeh", "+231770000322"],
      mesurado,
      ["0 18:00", "1 12:00", "1 24:00", "1 24:00"],
      90,
      [buffet, sound],
      { paid: 100000, tables: "9 round tables, 10 chairs each", food: "15:00" },
    );
    await at(0, "08:00");
    await event(
      "Prayer breakfast",
      ["Joshua Paye", "+231770000323"],
      garden,
      ["3 09:00", "3 09:00", "3 11:30", "3 11:30"],
      30,
      [],
      { by: "hour", hold: 48 },
    );
  });
}

/** Guests and bookings around today, made with the same functions the pages use. */
async function seedStays(sql: Sql, s: string, users: HotelFixture["users"]) {
  const desk = users.front_desk.id;
  const manager = users.manager.id;
  const housekeeper = users.housekeeper.id;
  const bar = users.restaurant.id;
  const owner = users.admin.id;
  await travel(sql, s, async ({ today, at, as }) => {
    const guest = (name: string, phone: string | null, note: string | null = null) =>
      as(desk, `select $s.save_guest(null, $1, $2, null, $3, true)`, [name, phone, note]);
    /** `from` and `nights` count from the real today, whatever the clock says. */
    const book = async (who: string, from: number, nights: number, rooms: string[], hold = 0) => {
      const id = randomUUID();
      await as(
        desk,
        `select $s.add_booking($1, $2, $7::date + $3::int, $7::date + $4::int, false,
           (select jsonb_agg(jsonb_build_object('type', type_id, 'room', id)) from $s.rooms
            where number = any (string_to_array($5, ','))), 2, 0, 'phone', '15:00', null, $6)`,
        [id, who, from, from + nights, rooms.join(","), hold, today],
      );
      return id;
    };
    const checkIn = (id: string) => as(desk, `select $s.check_in($1, null)`, [id]);

    const pay = (
      id: string,
      method: string,
      currency: string,
      amount: number,
      ref: string | null,
    ) =>
      as(
        desk,
        `select $s.take_payment(null, (select id from $s.bills where booking_id = $1), $2, $3, $4, $5, false)`,
        [id, method, currency, amount, ref],
      );
    const extra = (id: string, name: string) =>
      as(
        desk,
        `select $s.add_extra(null, (select id from $s.bills where booking_id = $1),
           (select id from $s.extras where name = $2), 1, null, null)`,
        [id, name],
      );

    /** Days from today to a day of an earlier month. */
    const before = (months: number, day: number) => {
      const [y = 0, m = 0] = today.split("-").map(Number);
      return Math.round((Date.UTC(y, m - 1 - months, day) - Date.parse(today)) / 86_400_000);
    };
    await at(before(2, 3), "08:00");
    for (const [name, price] of [
      ["Laundry", 500],
      ["Breakfast", 800],
      ["Ride to the airport", 6000],
    ] as const)
      await as(owner, `select $s.save_extra(null, $1, $2)`, [name, price]);

    // A company account: one month paid, one month to send, and a guest who is here now.
    const water = await as(
      manager,
      `select $s.save_company(null, 'Rivercess Water Project', 'Ruth Kollie', '+231770000310',
         'office@water.example', 'Tubman Boulevard, Sinkor', null, 30)`,
    );
    await as(
      manager,
      `select $s.save_company_pays($1, true, true, 2000, '{"Beer and wine"}',
         array(select id from $s.extras where name = 'Laundry'))`,
      [water],
    );
    await as(
      owner,
      `select $s.save_company_price($1, (select id from $s.room_types where name = 'Deluxe'), 6000, null)`,
      [water],
    );
    const naomi = await guest("Naomi Reeves", "+231770000311");
    const joseph = await guest("Joseph Gaye", "+231770000312");
    for (const who of [naomi, joseph])
      await as(manager, `select $s.set_company_guest($1, $2, true)`, [water, who]);
    const stayFor = async (who: string, from: number, nights: number) => {
      const id = randomUUID();
      await as(
        desk,
        `select $s.add_booking($1, $2, $3::date, $4::date, false,
           (select jsonb_agg(jsonb_build_object('type', type_id, 'room', id)) from $s.rooms where number = '204'),
           1, 0, 'phone', '15:00', null, 0, $5)`,
        [id, who, addDays(today, from), addDays(today, from + nights), water],
      );
      await at(from, "15:00");
      await checkIn(id);
      return id;
    };
    const leave = async (id: string, day: number) => {
      await at(day, "10:00");
      await as(
        desk,
        `select $s.check_out(id, null, null, null) from $s.booking_rooms where booking_id = $1`,
        [id],
      );
      await as(desk, `select $s.set_room_state(id, 'clean') from $s.rooms where number = '204'`);
    };
    await leave(await stayFor(naomi, before(2, 5), 4), before(2, 9));
    await at(before(1, 1), "09:00");
    await as(manager, `select $s.send_invoice(id) from $s.bills where company_id = $1`, [water]);
    await as(
      manager,
      `select $s.pay_company(gen_random_uuid(), $1, 'bank', 'USD', 24000, 'Transfer 118', true)`,
      [water],
    );
    const josephStay = await stayFor(joseph, before(1, 5), 3);
    await extra(josephStay, "Laundry");
    await leave(josephStay, before(1, 8));

    await at(-2, "08:00");
    await as(manager, `select $s.set_rate(190)`);
    const move = (currency: string, amount: number, into: boolean, why: string) =>
      as(manager, `select $s.move_cash(null, $1, $2, $3, $4)`, [currency, amount, into, why]);
    await move("USD", 10000, true, "Change for the start");
    await move("LRD", 500000, true, "Change for the start");
    const expense = (
      kind: string,
      what: string,
      detail: string | null,
      amount: number,
      how: string,
    ) =>
      as(
        desk,
        `with e as (select gen_random_uuid() as id)
         select e.id from e, lateral $s.ask_expense(e.id, $1, $2, $3, $4, 'USD', $5)`,
        [kind, what, detail, amount, how],
      );
    const approve = (id: string) => as(manager, `select $s.decide_expense($1, true, null)`, [id]);
    await at(-2, "15:00");
    const daniel = await guest("Daniel Weah", "+231770000304", "Likes a quiet room");
    const danielStay = await book(daniel, -2, 2, ["101"]);
    await checkIn(danielStay);
    await pay(danielStay, "cash", "USD", 4500, null);
    const samuel = await guest("Samuel Toe", "+231770000305");
    const samuelStay = await book(samuel, -2, 5, ["201"]);
    await checkIn(samuelStay);
    await at(-1, "14:00");
    await stayFor(naomi, -1, 4);
    await at(-1, "19:00");
    await as(desk, `select $s.catch_up()`);
    await extra(danielStay, "Laundry");
    await pay(danielStay, "cash", "LRD", 380000, null);
    await extra(samuelStay, "Breakfast");

    const soap = await expense("cleaning", "Cleaning products", null, 1200, "cash");
    await approve(soap);
    await as(desk, `select $s.pay_expense($1)`, [soap]);
    // The evening before is closed, with one note missing.
    await at(-1, "21:30");
    const count = await as(desk, `select $s.count_cash(null, $1, $2::jsonb)`, [
      addDays(today, -1),
      { USD: { 50: 2, 20: 1, 10: 1, 1: 3 }, LRD: { 1000: 8, 100: 3 } },
    ]);
    await as(desk, `select $s.explain_count($1, 'Wrong change in the evening')`, [count]);
    await as(manager, `select $s.close_day($1, 3300, 300000, null)`, [count]);

    await at(0, "10:00");
    await expense("fuel", "Diesel for the generator", "40 gallons at US$4.50", 18000, "cash");
    await approve(await expense("power", "Electricity, last month", null, 9500, "bank"));
    const patience = await guest("Patience Nimely", "+231770000301");
    const kebbeh = await guest("Kebbeh Varnie", "+231770000302", "Likes the ground floor");
    const emmanuel = await guest("Emmanuel Brown", "+231880000303");
    const linda = await guest("Linda Cole", null);
    await book(patience, 0, 2, ["102"]);
    await book(kebbeh, 1, 3, ["103", "104"]);
    await book(emmanuel, 0, 1, ["202"]);
    await book(linda, 3, 4, ["203"], 48);
    await book(patience, 20, 5, ["301"]);
    await pay(samuelStay, "mobile_money", "USD", 7000, "MP4471 K20");
    await pay(samuelStay, "cash", "USD", 9000, null);
    await as(
      desk,
      `select $s.ask_refund(null, id, 1000, 'cash', 'USD', 'No water in the evening')
       from $s.bills where booking_id = $1`,
      [samuelStay],
    );
    await as(
      desk,
      `select $s.set_room_state(id, 'dirty') from $s.rooms where number in ('103', '202')`,
    );
    await as(
      desk,
      `select $s.report_problem(null, id, null, 'The tap drips') from $s.rooms where number = '104'`,
    );

    const lamp = randomUUID();
    await as(housekeeper, `select $s.report_problem($1, null, 'Stairs', 'The lamp is broken')`, [
      lamp,
    ]);
    await as(desk, `select $s.set_fixer($1, 'Moses the electrician')`, [lamp]);
    const bulb = randomUUID();
    await as(
      desk,
      `select $s.ask_expense($1, 'repairs', 'Stairs: a new lamp', null, 2500, 'USD', 'bank', $2)`,
      [bulb, lamp],
    );
    await approve(bulb);
    await as(desk, `select $s.pay_expense($1)`, [bulb]);
    await as(
      housekeeper,
      `select $s.found_thing(null, id, null, 'A black phone charger', null) from $s.rooms where number = '101'`,
    );

    const menu: Record<string, [name: string, price: number][]> = {
      Mains: [
        ["Grilled snapper and plantain", 1700],
        ["Cassava leaf with rice", 1300],
        ["Palm butter", 1500],
        ["Pepper chicken", 1200],
        ["Jollof rice with beef", 1200],
        ["Club sandwich", 1000],
      ],
      Starters: [
        ["Goat pepper soup", 900],
        ["Fried plantain", 400],
      ],
      Desserts: [["Fruit salad", 500]],
      "Beer and wine": [["Club beer", 400]],
      "Soft drinks": [["Homemade ginger beer", 300]],
    };
    for (const [part, items] of Object.entries(menu))
      for (const [name, price] of items)
        await as(owner, `select $s.save_menu_item(null, $1, $2, $3)`, [part, name, price]);
    await as(
      bar,
      `select $s.set_sold_out(id, true) from $s.menu_items where name = 'Jollof rice with beef'`,
    );
    await as(
      bar,
      `select $s.save_order(gen_random_uuid(), 'Table 2', (select jsonb_agg(jsonb_build_object(
         'id', gen_random_uuid(), 'item', id, 'count', 2)) from $s.menu_items
         where name in ('Pepper chicken', 'Club beer')))`,
    );
  });
}
