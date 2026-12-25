// A small hotel for the database tests of Corex Hotel: every role, three room types, eight
// rooms and a clock the test can move.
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

const PEOPLE = {
  owner: "admin",
  owner2: "admin",
  manager: "manager",
  manager2: "manager",
  desk: "front_desk",
  desk2: "front_desk",
  house: "housekeeper",
  bar: "restaurant",
} as const;
export type Person = keyof typeof PEOPLE;
export const EVERYBODY = Object.keys(PEOPLE) as Person[];
export type Row = Record<string, unknown>;

export const FEATURES = [
  "online_booking",
  "booking_deposit",
  "whatsapp",
  "sms",
  "offline_walk_ins",
  "id_numbers",
  "restaurant",
  "repairs",
  "lost_found",
  "companies",
  "halls",
];

/** Friday 15 January 2027, 14:20 in Monrovia (which is UTC). */
export const NOW = "2027-01-15 14:20+00";

export async function openHotel(prefix: string) {
  const sql = testDb();
  // One connection does one thing at a time, so "at the same moment" needs several people
  // with a connection each. They open when they are first used.
  const people = Array.from({ length: 10 }, () => testDb());
  let turn = 0;
  const nextPerson = () => people[turn++ % people.length] as typeof sql;
  const keys = localKeys();
  const s = uniqueSchema(prefix);
  await migrateSchema(sql, s, "hotel");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, base_currency) values ('Test Hotel', 'USD');
     update ${s}.features set bought = true where id <> 'x';
     create table ${s}.test_clock (at timestamptz not null);
     revoke all on ${s}.test_clock from authenticated, service_role;
     insert into ${s}.test_clock values ('${NOW}');
     create or replace function ${s}.clock() returns timestamptz
       language sql stable security definer set search_path = '' as $$
         select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, at)
         from ${s}.test_clock $$;`,
  );
  const users = {} as Record<Person, string>;
  await Promise.all(
    EVERYBODY.map(async (who) => {
      users[who] = await createTestUser(keys, testEmail(who), "Test@2026pass");
    }),
  );
  for (const who of EVERYBODY)
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], PEOPLE[who], who],
    );
  await sql.unsafe(
    `insert into ${s}.room_types (name, sleeps, price_minor, weekend_minor, day_use_minor)
     values ('Standard', 2, 4500, 5000, 2000), ('Deluxe', 2, 6500, 7200, 3000),
            ('Family', 4, 8500, 9500, null);
     insert into ${s}.rooms (number, type_id, floor)
     select r.number, t.id, r.floor
     from (values ('101', 'Standard', 0), ('102', 'Standard', 0), ('103', 'Standard', 0),
       ('201', 'Deluxe', 1), ('202', 'Deluxe', 1), ('301', 'Family', 2)) r (number, type, floor)
     join ${s}.room_types t on t.name = r.type;`,
  );

  /** Runs one statement as a person, the way the app does. `$s` is the schema. */
  const as = <T extends Row = Row>(who: Person | null, query: string, args: unknown[] = []) =>
    asUser(nextPerson(), who && users[who], async (tx) => [
      ...(await tx.unsafe<T[]>(query.replaceAll("$s", s), args as never[])),
    ]);
  const one = async <T = unknown>(who: Person | null, query: string, args: unknown[] = []) =>
    (await as<{ v: T }>(who, `select ${query} as v`, args))[0]?.v as T;
  /** The same from a front desk computer, which shows its secret with every question. */
  const from = async <T = unknown>(
    secret: string,
    who: Person,
    query: string,
    args: unknown[] = [],
  ) =>
    asUser(nextPerson(), users[who], async (tx) => {
      const headers = JSON.stringify({ "x-corex-desk": secret });
      await tx`select set_config('request.headers', ${headers}, true)`;
      const [row] = await tx.unsafe<{ v: T }[]>(
        `select ${query.replaceAll("$s", s)} as v`,
        args as never[],
      );
      return row?.v as T;
    });
  /** As the app's server, which has the service key. */
  const server = <T extends Row = Row>(query: string, args: unknown[] = []) =>
    nextPerson().begin(async (tx) => {
      await tx`set local role service_role`;
      return [...(await tx.unsafe<T[]>(query.replaceAll("$s", s), args as never[]))];
    });
  /** As the database itself, for looking behind the policies. */
  const raw = async <T extends Row = Row>(query: string, args: unknown[] = []) => [
    ...(await sql.unsafe<T[]>(query.replaceAll("$s", s), args as never[])),
  ];
  /** Moves the clock, for example "2027-01-16 03:00". */
  const clock = (at: string) =>
    raw(`update $s.test_clock set at = $1::timestamptz where at is not null`, [
      at.includes("+") ? at : `${at}+00`,
    ]);
  const typeId = async (name: string) =>
    (await raw<{ id: string }>(`select id from $s.room_types where name = $1`, [name]))[0]
      ?.id as string;
  const roomId = async (number: string) =>
    (await raw<{ id: string }>(`select id from $s.rooms where number = $1`, [number]))[0]
      ?.id as string;
  const close = async () => {
    await Promise.all(people.map((p) => p.end()));
    await dropSchemas(sql, s);
    await deleteTestUsers(keys, ...Object.values(users));
    await sql.end();
  };
  return { sql, s, users, as, one, from, server, raw, clock, typeId, roomId, close };
}
export type Hotel = Awaited<ReturnType<typeof openHotel>>;

/** How many of the promises worked, and why the others did not. */
export async function race(work: Promise<unknown>[]): Promise<{ won: number; why: string[] }> {
  const done = await Promise.allSettled(work);
  return {
    won: done.filter((d) => d.status === "fulfilled").length,
    why: done.flatMap((d) =>
      d.status === "rejected" ? [String((d.reason as Error).message)] : [],
    ),
  };
}
