// A small, fully fictional church for local development and end-to-end tests: one branch,
// a few departments, members with families and excuses, eight past Sundays (Fatu Kamara came
// only to the first) and a service that began today. One sign-in per role. Local stack
// only; never run against a real project.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import { migrateSchema } from "../migrations.ts";
import { exposeSchemaLocally } from "../provision.ts";
import { assertSchemaName } from "../schema-name.ts";
import { FIXTURE_PASSWORD } from "./school.ts";

export const CHURCH_ROLES = [
  "admin",
  "pastor",
  "secretary",
  "treasurer",
  "usher",
  "dept_head",
] as const;
export type ChurchRole = (typeof CHURCH_ROLES)[number];

/** Sign-in email for a role, for example usher@e2e-church.corex.test. */
export function churchEmail(schema: string, role: ChurchRole): string {
  return `${role.replace("_", "-")}@${schema.replace(/_/g, "-")}.corex.test`;
}

const NAMES: Record<ChurchRole, string> = {
  admin: "Emmanuel Sumo",
  pastor: "Ruth Dahn",
  secretary: "Comfort Johnson",
  treasurer: "Moses Dennis",
  usher: "Hawa Flomo",
  dept_head: "Decontee Paye",
};

/** First name, last name, gender, phone, department and part. */
const MEMBERS = [
  ["Grace", "Toe", "female", "+231770002214", "Choir", "Alto"],
  ["Daniel", "Toe", "male", "+231770002215", null, null],
  ["James", "Pewee", "male", "+231880001031", "Deacons", null],
  ["Fatu", "Kamara", "female", "+231770004477", null, null],
  ["Mercy", "Tokpa", "female", "+231880003318", "Choir", "Soprano"],
  ["Joseph", "Flomo", "male", "+231550002259", "Ushers", null],
] as const;

export type ChurchFixture = {
  schema: string;
  users: Record<ChurchRole, { id: string; email: string; name: string }>;
};

/** Drops and rebuilds `schema` with the fixture data. */
export async function seedChurchFixture(
  sql: Sql,
  admin: SupabaseClient,
  schemaName: string,
): Promise<ChurchFixture> {
  const s = assertSchemaName(schemaName);
  const emails = CHURCH_ROLES.map((r) => churchEmail(s, r));
  const old = await sql<{ id: string }[]>`select id from auth.users where email = any(${emails})`;
  await sql.unsafe(`drop schema if exists ${s} cascade`);
  for (const { id } of old) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`Could not delete fixture user ${id}: ${error.message}`);
  }

  await migrateSchema(sql, s, "church");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, address, phone, base_currency)
     values ('Sample Community Church', 'Paynesville, Monrovia', '+231 770 000 500', 'USD')`,
  );
  const users = {} as ChurchFixture["users"];
  for (const role of CHURCH_ROLES) {
    const email = churchEmail(s, role);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: FIXTURE_PASSWORD,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create ${email}: ${error.message}`);
    users[role] = { id: data.user.id, email, name: NAMES[role] };
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [data.user.id, role, NAMES[role]],
    );
  }

  await sql.unsafe(
    `insert into ${s}.departments (branch_id, name, meets)
     select b.id, d.name, d.meets from ${s}.branches b,
       (values ('Choir', 'Thursdays, 5:00 pm'), ('Ushers', 'Sundays, 8:00 am'), ('Deacons', null))
         as d (name, meets)`,
  );
  await sql.unsafe(
    `insert into ${s}.department_heads (department_id, user_id)
     select id, $1 from ${s}.departments where name = 'Choir'`,
    [users.dept_head.id],
  );
  for (const [first, last, gender, phone, department, part] of MEMBERS) {
    await sql.unsafe(
      `with m as (
         insert into ${s}.members (branch_id, number, code, first_name, last_name, gender, phone, joined_on, created_at)
         select id, ${s}.new_member_number(), ${s}.new_member_code(), $1, $2, $3, $4, '2019-04-07', now() - interval '1 year'
         from ${s}.branches returning id)
       insert into ${s}.department_members (department_id, member_id, part)
       select d.id, m.id, $6 from m, ${s}.departments d where d.name = $5`,
      [first, last, gender, phone, department, part],
    );
  }
  await sql.unsafe(
    `with f as (insert into ${s}.families default values returning id),
       m as (update ${s}.members set family_id = f.id,
           family_role = case first_name when 'Grace' then 'wife' else 'husband' end
         from f where last_name = 'Toe')
     insert into ${s}.children (family_id, name, gender, birth_date)
     select id, 'Blessing Toe', 'female', '2024-05-02' from f`,
  );
  await sql.unsafe(
    `insert into ${s}.excuses (member_id, reason, note, from_date)
     select id, 'abroad', 'Visiting family', current_date - 60 from ${s}.members where first_name = 'Joseph'`,
  );
  await sql.unsafe(
    `insert into ${s}.services (branch_id, service_time_id, name, service_date, starts_at)
     select t.branch_id, t.id, t.name, sunday - 7 * n, t.starts_at
     from ${s}.service_times t, generate_series(0, 7) n,
       lateral (select current_date - (extract(dow from current_date - 1)::int + 1) as sunday) d`,
  );
  await sql.unsafe(
    `insert into ${s}.attendance (service_id, member_id, checked_in_at, method)
     select v.id, m.id, v.service_date + time '08:50', 'scan'
     from ${s}.services v, ${s}.members m
     where (m.first_name in ('Grace', 'Daniel', 'Mercy'))
       or (m.first_name = 'James' and v.service_date <> (select max(service_date) - 7 from ${s}.services))
       or (m.first_name = 'Fatu' and v.service_date = (select min(service_date) from ${s}.services))`,
  );
  await sql.unsafe(
    `insert into ${s}.guests (service_id, name, phone, invited_by, wants_visit, came_at)
     select id, 'Patience Cole', '+231770001122', 'Grace Toe', true, service_date + time '09:05'
     from ${s}.services order by service_date desc limit 1`,
  );
  await sql.unsafe(
    `with held as (
         insert into ${s}.department_meetings (department_id, held_on)
         select d.id, current_date - 7 * n from ${s}.departments d, generate_series(1, 3) n
         where d.name = 'Choir' returning id)
     insert into ${s}.department_attendance (meeting_id, member_id)
     select h.id, m.id from held h, ${s}.members m where m.first_name = 'Grace'`,
  );
  await sql.unsafe(
    `insert into ${s}.services (branch_id, name, service_date, starts_at, is_main)
     select id, 'Prayer day', current_date, '00:00', false from ${s}.branches`,
  );
  await seedGiving(sql, s, users);
  await exposeSchemaLocally(sql, s);
  return { schema: s, users };
}

/**
 * Giving, written through the same functions as in the app: one closed Sunday with a
 * correction that waits, the last Sunday counted once, and two payments to check.
 */
async function seedGiving(sql: Sql, s: string, users: ChurchFixture["users"]) {
  await sql.begin(async (tx) => {
    const as = (role: ChurchRole) =>
      tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: users[role].id, role: "authenticated" })}, true)`;
    const run = async <T = Record<string, unknown>>(query: string, args: unknown[] = []) =>
      [...(await tx.unsafe(query, args as never[]))] as T[];
    const [place] = await run<{ branch: string; before: string; last: string }>(
      `select b.id as branch, max(v.service_date)::text as last, (max(v.service_date) - 7)::text as before
       from ${s}.branches b join ${s}.services v on v.branch_id = b.id and v.is_main group by b.id`,
    );
    const types = Object.fromEntries(
      (await run<{ id: string; name: string }>(`select id, name from ${s}.giving_types`)).map(
        (t) => [t.name, t.id],
      ),
    );
    const people = Object.fromEntries(
      (
        await run<{ id: string; first_name: string }>(`select id, first_name from ${s}.members`)
      ).map((m) => [m.first_name, m.id]),
    );
    const day = async (on: string | undefined) =>
      (await run<{ id: string }>(`select ${s}.open_day($1, $2) as id`, [place?.branch, on]))[0]?.id;
    const count = (id: string | undefined, lines: [string, string, number][]) =>
      run(`select ${s}.submit_count($1, $2::text::jsonb)`, [
        id,
        JSON.stringify(
          lines.map(([t, currency, amount]) => ({ type: types[t], currency, amount })),
        ),
      ]);
    const give = (
      on: string | undefined,
      who: string,
      type: string,
      currency: string,
      amount: number,
      method = "cash",
    ) =>
      run(
        `select ${s}.add_gift(gen_random_uuid(), $1, $2, $3, null, $4, $5, $6, $7, null, false)`,
        [place?.branch, on, people[who], types[type], currency, amount, method],
      );
    const counted: [string, string, number][] = [
      ["Tithes", "LRD", 4_850_000],
      ["Tithes", "USD", 64_200],
      ["Offering", "LRD", 3_625_000],
      ["Offering", "USD", 31_850],
    ];
    await as("treasurer");
    const closed = await day(place?.before);
    await give(place?.before, "Grace", "Tithes", "USD", 2_000);
    await give(place?.before, "Mercy", "Offering", "LRD", 250_000);
    await count(closed, counted);
    await as("secretary");
    await count(closed, counted);
    await as("treasurer");
    await run(`select ${s}.close_day($1)`, [closed]);
    await run(
      `select ${s}.ask_correction(gen_random_uuid(), $1, null, null, null, $2, 'LRD', -50000, true, 'One envelope was entered twice')`,
      [closed, types.Tithes],
    );
    const open = await day(place?.last);
    await give(place?.last, "Grace", "Tithes", "USD", 2_000);
    await count(open, [
      ["Tithes", "USD", 5_000],
      ["Offering", "LRD", 90_000],
    ]);
    await give(place?.last, "Grace", "Tithes", "USD", 2_500, "orange_money");
    await give(place?.last, "James", "Building fund", "LRD", 300_000, "mtn_momo");
  });
}
