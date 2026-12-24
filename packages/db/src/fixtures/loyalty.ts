// A small, fully fictional restaurant for local development and end-to-end tests: a stamp
// card, tables, a short menu, and guests at different points of their card. One sign-in
// per role. Local stack only; never run against a real project.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import { migrateSchema } from "../migrations.ts";
import { exposeSchemaLocally } from "../provision.ts";
import { assertSchemaName } from "../schema-name.ts";
import { FIXTURE_PASSWORD } from "./school.ts";

export const LOYALTY_ROLES = ["owner", "manager", "waiter"] as const;
export type LoyaltyRole = (typeof LOYALTY_ROLES)[number];

/** Sign-in email for a role, for example waiter@e2e-loyalty.corex.test. */
export function loyaltyEmail(schema: string, role: LoyaltyRole): string {
  return `${role}@${schema.replace(/_/g, "-")}.corex.test`;
}

const NAMES: Record<LoyaltyRole, string> = {
  owner: "Hawa Sackor",
  manager: "Prince Kollie",
  waiter: "Varney Toe",
};

export type LoyaltyFixture = {
  schema: string;
  users: Record<LoyaltyRole, { id: string; email: string; name: string }>;
};

/** Drops and rebuilds `schema` with the fixture data. */
export async function seedLoyaltyFixture(
  sql: Sql,
  admin: SupabaseClient,
  schemaName: string,
): Promise<LoyaltyFixture> {
  const s = assertSchemaName(schemaName);
  const emails = LOYALTY_ROLES.map((r) => loyaltyEmail(s, r));
  const old = await sql<{ id: string }[]>`select id from auth.users where email = any(${emails})`;
  await sql.unsafe(`drop schema if exists ${s} cascade`);
  for (const { id } of old) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`Could not delete fixture user ${id}: ${error.message}`);
  }

  await migrateSchema(sql, s, "loyalty");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, address, phone, base_currency, config)
     values ('Sample Restaurant', 'Tubman Boulevard, Monrovia', '+231 770 000 400', 'USD',
       '{"business": "restaurant", "google_review_url": "https://g.page/r/sample/review"}')`,
  );
  const users = {} as LoyaltyFixture["users"];
  for (const role of LOYALTY_ROLES) {
    const email = loyaltyEmail(s, role);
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

  const as = (user: string, query: string, values: (string | number | null)[]) =>
    sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
      return tx.unsafe<{ v: string }[]>(query, values);
    });

  await as(
    users.owner.id,
    `select ${s}.save_program(10, 500, 1, 30, 'Free dessert', 'Free drink', $1::text::jsonb) as v`,
    [
      JSON.stringify([
        { visit_no: 5, kind: "percent", percent: 50, max_minor: 1500 },
        { visit_no: 10, kind: "percent", percent: 90, max_minor: 2500 },
      ]),
    ],
  );
  await sql.unsafe(
    `insert into ${s}.tables (label, code)
     select 'Table ' || n, 'table' || lpad(n::text, 2, '0') from generate_series(1, 6) n`,
  );
  await sql.unsafe(
    `insert into ${s}.menu_items (section, name, description, price_minor, tags, allergens, position) values
     ('Starters', 'Spicy Fried Plantain', 'Ripe plantain with hot pepper sauce', 500, '{spicy,vegetarian}', '{}', 1),
     ('Starters', 'Garden Salad', 'Lettuce, tomato, cucumber and lime', 500, '{vegetarian,vegan,gluten-free}', '{}', 2),
     ('Mains', 'Grilled Chicken with Jollof', 'Half a chicken with jollof rice', 1400, '{popular,gluten-free}', '{}', 3),
     ('Mains', 'Palm Butter with Rice', 'Palm nut stew with fish', 1500, '{popular}', '{fish}', 4),
     ('Desserts', 'Kanya', 'Sweet peanut and rice bar', 400, '{vegan}', '{peanut}', 5),
     ('Drinks', 'Fresh Ginger Juice', 'Made every morning', 300, '{vegan,gluten-free}', '{}', 6)`,
  );

  // [name, phone, says yes to messages, days since each visit, birthday this month]
  const guests: [string, string, boolean, number[], boolean?][] = [
    ["Mary Kollie", "+231770001234", true, [40, 25, 12, 4]],
    ["James Pewee", "+231770005521", true, [20, 9]],
    ["Fatu Sheriff", "+231880004410", true, [90, 80, 70, 60, 50, 40, 30, 20, 10]],
    ["Prince Gbowee", "+231550002047", true, [33]],
    ["Emmanuel Dolo", "+231770009302", false, [30, 24, 16, 8]],
    ["Kebeh Zaza", "+231550007785", true, [15, 3], true],
  ];
  for (const [name, phone, consent, visits, birthday] of guests) {
    const [added] = await as(
      users.waiter.id,
      `select ${s}.add_guest($1, $2, case when $3 = 1 then extract(month from ${s}.today())::int end, $4 = 1) as v`,
      [name, phone, birthday ? 1 : 0, consent ? 1 : 0],
    );
    const guest = added?.v ?? "";
    for (const [i, days] of visits.entries()) {
      await as(users.waiter.id, `select ${s}.record_visit($1, $2, $3) as v`, [
        randomUUID(),
        guest,
        1200 + i * 150,
      ]);
      // Time passes until the next visit, or until today.
      const pass = days - (visits[i + 1] ?? 0);
      await sql.unsafe(`update ${s}.visits set date = date - $2::int where guest_id = $1`, [
        guest,
        pass,
      ]);
      await sql.unsafe(
        `update ${s}.rewards set valid_from = valid_from - $2::int, valid_until = valid_until - $2::int
         where guest_id = $1 and source = 'card'`,
        [guest, pass],
      );
    }
  }
  await sql.unsafe(
    `insert into ${s}.ratings (guest_id, date, stars, comment)
     select id, ${s}.today() - 3, 5, 'Best pepper soup in town.' from ${s}.guests where name = 'Kebeh Zaza'
     union all
     select id, ${s}.today() - 9, 3, 'Good food, but the music was too loud.' from ${s}.guests where name = 'James Pewee'`,
  );

  await exposeSchemaLocally(sql, s);
  return { schema: s, users };
}
