// A small, fully fictional hotel for local development and end-to-end tests: three room
// types, nine rooms and one sign-in per role. Local stack only; never run against a real
// project.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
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
     update ${s}.features set bought = true where id <> 'sms';`,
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
     insert into ${s}.rooms (number, type_id, floor)
     select r.number, t.id, r.floor
     from (values ('101', 'Standard', 0), ('102', 'Standard', 0), ('103', 'Standard', 0),
       ('104', 'Standard', 0), ('201', 'Deluxe', 1), ('202', 'Deluxe', 1), ('203', 'Deluxe', 1),
       ('301', 'Family', 2), ('302', 'Family', 2)) r (number, type, floor)
     join ${s}.room_types t on t.name = r.type;
     insert into ${s}.seasons (name, from_date, until_date, percent)
     select 'Christmas and New Year', make_date(y, 12, 20), make_date(y + 1, 1, 3), 20
     from (select extract(year from current_date + 60)::int) t (y);`,
  );
  await exposeSchemaLocally(sql, s);
  return { schema: s, users };
}
