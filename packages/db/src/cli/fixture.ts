// pnpm db:fixture --schema dev_school [--product school|finance|finance-start|clinic|loyalty|church|church-branches|hotel|admin] [--out file.json]
// Rebuilds a local fixture with one sign-in per role (password Test@2026pass):
// a school (College and High School data), a finance business or a clinic. The admin
// fixture prints its sign-ins and authenticator secrets, and writes them to --out.
// Local Supabase only.
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { connect } from "../db.ts";
import { LOCAL_DATABASE_URL } from "../env.ts";
import { ADMIN_FIXTURE_PASSWORD, seedAdminFixture } from "../fixtures/admin.ts";
import { seedChurchFixture } from "../fixtures/church.ts";
import { seedClinicFixture } from "../fixtures/clinic.ts";
import { seedFinanceFixture } from "../fixtures/finance.ts";
import { seedHotelFixture } from "../fixtures/hotel.ts";
import { seedLoyaltyFixture } from "../fixtures/loyalty.ts";
import { FIXTURE_PASSWORD, seedSchoolFixture } from "../fixtures/school.ts";
import { localSupabaseStatus } from "../local-supabase.ts";
import { parseOptions, run } from "./args.ts";

const options = parseOptions(
  "db:fixture --schema <name> [--product school|finance|finance-start|clinic|loyalty|church|church-branches|hotel|admin] [--out file.json]",
  {
    schema: z.string(),
    product: z
      .enum([
        "school",
        "finance",
        "finance-start",
        "clinic",
        "loyalty",
        "church",
        "church-branches",
        "hotel",
        "admin",
      ])
      .default("school"),
    out: z.string().optional(),
  },
);

run(async () => {
  const status = localSupabaseStatus();
  const sql = connect(LOCAL_DATABASE_URL);
  const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  try {
    if (options.product === "admin") {
      const fixture = await seedAdminFixture(
        sql,
        admin,
        { apiUrl: status.API_URL, anonKey: status.ANON_KEY },
        options.schema,
      );
      if (options.out) writeFileSync(options.out, JSON.stringify(fixture, null, 2));
      console.log(
        `Seeded ${fixture.schema}. Password ${ADMIN_FIXTURE_PASSWORD}; authenticator secrets:`,
      );
      for (const user of Object.values(fixture.users))
        console.log(`  ${user.username.padEnd(8)} ${(user.email ?? "").padEnd(36)} ${user.secret}`);
      return;
    }
    const fixture =
      options.product === "finance" || options.product === "finance-start"
        ? await seedFinanceFixture(sql, admin, options.schema, {
            started: options.product === "finance",
          })
        : options.product === "clinic"
          ? await seedClinicFixture(sql, admin, options.schema)
          : options.product === "loyalty"
            ? await seedLoyaltyFixture(sql, admin, options.schema)
            : options.product === "church" || options.product === "church-branches"
              ? await seedChurchFixture(sql, admin, options.schema, {
                  branches: options.product === "church-branches",
                })
              : options.product === "hotel"
                ? await seedHotelFixture(sql, admin, options.schema)
                : await seedSchoolFixture(sql, admin, options.schema);
    console.log(`Seeded ${fixture.schema}. Sign in with password ${FIXTURE_PASSWORD}:`);
    for (const [role, user] of Object.entries(fixture.users))
      console.log(`  ${role.padEnd(12)} ${user.email}`);
  } finally {
    await sql.end();
  }
});
