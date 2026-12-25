// One hotel never sees another (HOT-20). The staff of one hotel try every table and every
// function of another one, also those that come later: nothing is listed here by name.
import { afterAll, beforeAll, expect, it } from "vitest";
import { type Hotel, openHotel } from "./hotel-helpers.ts";
import { asUser } from "./helpers.ts";

let ours: Hotel;
let theirs: Hotel;
beforeAll(async () => {
  ours = await openHotel("hot_iso_a");
  theirs = await openHotel("hot_iso_b");
}, 90_000);
afterAll(async () => {
  await ours.close();
  await theirs.close();
});

/** Functions that say nothing about the hotel or its people. */
const HARMLESS = ["today", "feature_on", "audit_row_visible", "billing_roles", "current_roles"];

it("shows an Owner of another hotel no row of any table", async () => {
  const tables = await theirs.raw<{ name: string }>(
    `select c.relname::text as name from pg_class c
     where c.relnamespace = '$s'::regnamespace and c.relkind in ('r', 'v')
       and has_table_privilege('authenticated', c.oid, 'select')`,
  );
  expect(tables.length).toBeGreaterThan(10);
  for (const { name } of tables) {
    const found = await asUser(theirs.sql, ours.users.owner, async (tx) => [
      ...(await tx.unsafe(`select * from ${theirs.s}.${name} limit 1`)),
    ]);
    expect(found, name).toEqual([]);
  }
});

it("answers an Owner of another hotel through no function", async () => {
  const functions = await theirs.raw<{ name: string; types: string[] }>(
    `select p.proname::text as name,
            array(select format_type(t, null) from unnest(p.proargtypes) t)::text[] as types
     from pg_proc p
     where p.pronamespace = '$s'::regnamespace
       and has_function_privilege('authenticated', p.oid, 'execute')
       and p.prorettype <> 'trigger'::regtype`,
  );
  expect(functions.length).toBeGreaterThan(10);
  const answered: string[] = [];
  for (const { name, types } of functions.filter((f) => !HARMLESS.includes(f.name))) {
    const args = types.map((t) => `null::${t}`).join(", ");
    const got = await asUser(theirs.sql, ours.users.owner, async (tx) => [
      ...(await tx.unsafe<{ v: unknown }[]>(`select ${theirs.s}.${name}(${args}) as v`)),
    ]).catch((error: Error) => {
      // A refusal must be about the person, not an accident of the empty question.
      if (!/cannot do this|Your role|not a member|Only |permission|You /.test(error.message))
        answered.push(`${name}: ${error.message}`);
      return [];
    });
    if (got.some((row) => row.v !== null && row.v !== false)) answered.push(name);
  }
  expect(answered).toEqual([]);
});

it("keeps the shared invoices, receipts and files closed, also for the Owner", async () => {
  for (const table of [
    "files",
    "announcements",
    "invoices",
    "invoice_lines",
    "payments",
    "receipts",
  ])
    await expect(ours.as("owner", `select * from $s.${table}`), table).rejects.toThrow(
      "permission denied",
    );
  const open = await ours.raw<{ name: string }>(
    `select proname::text as name from pg_proc p
     where p.pronamespace = '$s'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
       and proname in ('billing_roles', 'can_bill', 'issue_invoice', 'record_payment', 'void_payment',
         'void_invoice')`,
  );
  expect(open).toEqual([]);
});
