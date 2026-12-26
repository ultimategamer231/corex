// Corex Admin fixture for local development and end-to-end tests: six active admins
// with passwords and authenticator apps already set up. Local stack only; never run
// against a real project.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";

/** What the seeders need: plain queries, inside or outside a transaction. */
type Db = Pick<Sql, "unsafe">;
import { totpCode } from "../admin/totp.ts";
import { USERNAME_EMAIL_DOMAIN } from "../admin/team.ts";
import { migrateSchema } from "../migrations.ts";
import { exposeSchemaLocally } from "../provision.ts";
import { assertSchemaName } from "../schema-name.ts";

export const ADMIN_FIXTURE_PASSWORD = "Admin-Fixture-2026";

export type AdminFixtureUser = {
  name: string;
  username: string;
  email: string | null;
  /** Base32 authenticator secret, for an authenticator app or `totpCode`. */
  secret: string;
};

/** Separate admins, so end-to-end tests never reuse one authenticator code at once. */
export const ADMIN_FIXTURE_KEYS = [
  "owner",
  "staff",
  "verifier",
  "plain",
  "trusted",
  "phone",
] as const;
export type AdminFixtureKey = (typeof ADMIN_FIXTURE_KEYS)[number];

export type AdminFixture = { schema: string; users: Record<AdminFixtureKey, AdminFixtureUser> };

/** Drops and rebuilds `schema` (product admin) with six active admins. */
export async function seedAdminFixture(
  sql: Sql,
  service: SupabaseClient,
  local: { apiUrl: string; anonKey: string },
  schemaName: string,
): Promise<AdminFixture> {
  const s = assertSchemaName(schemaName);
  const exists = await sql`select 1 from pg_namespace where nspname = ${s}`;
  const oldUsers = exists.length
    ? await sql.unsafe<{ user_id: string }[]>(`select user_id from ${s}.admins`)
    : [];
  await sql.unsafe(`drop schema if exists ${s} cascade`);
  for (const { user_id } of oldUsers) await service.auth.admin.deleteUser(user_id);
  await migrateSchema(sql, s, "admin");
  await exposeSchemaLocally(sql, s);

  const domain = `${s.replace(/_/g, "-")}.corex.test`;
  const people: { key: AdminFixtureKey; name: string; username: string; email: string | null }[] = [
    { key: "owner", name: "Fatu Admin", username: "owner", email: `owner@${domain}` },
    { key: "staff", name: "Maima Gbessay", username: "maima", email: null },
    { key: "verifier", name: "Ama Sirleaf", username: "ama", email: `ama@${domain}` },
    { key: "plain", name: "Kebeh Toe", username: "kebeh", email: null },
    { key: "trusted", name: "Joseph Flomo", username: "joseph", email: `joseph@${domain}` },
    { key: "phone", name: "Musu Kamara", username: "musu", email: null },
  ];
  const users = {} as AdminFixture["users"];
  for (const person of people) {
    const email =
      person.email ?? `${person.username}.${s.replace(/_/g, "-")}@${USERNAME_EMAIL_DOMAIN}`;
    const stale = await sql<{ id: string }[]>`select id from auth.users where email = ${email}`;
    for (const { id } of stale) await service.auth.admin.deleteUser(id);
    const created = await service.auth.admin.createUser({
      email,
      password: ADMIN_FIXTURE_PASSWORD,
      email_confirm: true,
      user_metadata: { name: person.name },
    });
    if (created.error) throw created.error;
    const userId = created.data.user.id;
    await sql.unsafe(
      `insert into ${s}.admins (user_id, username, name, email, status) values ($1, $2, $3, $4, 'active')`,
      [userId, person.username, person.name, person.email],
    );

    const client = createClient(local.apiUrl, local.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signedIn = await client.auth.signInWithPassword({
      email,
      password: ADMIN_FIXTURE_PASSWORD,
    });
    if (signedIn.error) throw signedIn.error;
    const enrolled = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "Fixture" });
    if (enrolled.error) throw enrolled.error;
    const verified = await client.auth.mfa.challengeAndVerify({
      factorId: enrolled.data.id,
      code: totpCode(enrolled.data.totp.secret),
    });
    if (verified.error) throw verified.error;
    await client.auth.signOut();
    users[person.key] = {
      name: person.name,
      username: person.username,
      email: person.email,
      secret: enrolled.data.totp.secret,
    };
  }
  await seedPhone(sql, s);
  await seedLeads(sql, s);
  await seedClients(sql, s);
  await seedBillingSettings(sql, s);
  await seedInvoices(sql, s);
  await seedPriceList(sql, s);
  await seedStatusChecks(sql, s);
  await seedMoneyAndSupport(sql, s);
  await seedToolsPeople(sql, s);
  return { schema: s, users };
}

/** Push token of the fixture phone, for tests of what is sent to it. */
export const FIXTURE_PUSH_TOKEN = "fcm:fixture-phone-0123456789abcdef";

/** A phone of Ama Sirleaf that is set up, signed in and allows notifications. */
async function seedPhone(sql: Db, s: string): Promise<void> {
  await sql.unsafe(
    `with phone as (
       insert into ${s}.admin_devices (admin_id, name, app_version, install_hash, push_token)
       select id, 'Tecno Spark', '1.0.0', encode(sha256(gen_random_uuid()::text::bytea), 'hex'), $1
       from ${s}.admins where username = 'ama'
       returning id, admin_id
     )
     insert into ${s}.admin_sessions (user_id, session_id, method, device_id)
     select a.user_id, gen_random_uuid(), 'authenticator', phone.id
     from phone join ${s}.admins a on a.id = phone.admin_id`,
    [FIXTURE_PUSH_TOKEN],
  );
}

/** The fixture admin by username; in a real schema (sample data) the first admin, if any. */
function adminId(ids: Record<string, string>, username: string): string | null {
  return ids[username] ?? Object.values(ids)[0] ?? null;
}

/**
 * Leads from the mockup (Leads.dc.html): website requests at several stages and one
 * added by hand. Stage changes go through the database rules, so each has its timeline.
 */
async function seedLeads(sql: Db, s: string): Promise<void> {
  const ids = Object.fromEntries(
    (
      await sql.unsafe<{ id: string; username: string }[]>(`select id, username from ${s}.admins`)
    ).map((a) => [a.username, a.id]),
  );
  const website = `insert into ${s}.leads
      (name, organization, country, product, plan_interest, phone, email, message, consent, source_page, created_at)
    values ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, now() - make_interval(days => $10))
    returning id`;
  const add = async (values: (string | number | null)[]) => {
    const [row] = await sql.unsafe<{ id: string }[]>(website, values);
    if (!row) throw new Error("lead not inserted");
    return row.id;
  };
  await add([
    "Musu Kollie",
    "Greenfield Academy",
    "Liberia",
    "school-highschool",
    "managed",
    "+231 77 555 0101",
    "musu@greenfield.example",
    "We have 450 students and want report cards on the computer.",
    "/software/school",
    0,
  ]);
  await add([
    "Ibrahim Konneh",
    "Mano River Logistics",
    "Sierra Leone",
    "finance",
    "unsure",
    "+232 76 555 020",
    null,
    "We need to track trips, fuel and payments.",
    "/contact",
    1,
  ]);
  const clinic = await add([
    "Comfort Pewee",
    "Saint Luke's Clinic",
    "Liberia",
    "clinic",
    "unsure",
    "0886 555 030",
    "comfort@stlukes.example",
    "Two doctors, about 40 patients a day.",
    "/software/clinic",
    5,
  ]);
  await sql.unsafe(
    `update ${s}.leads set stage = 'contacted', assigned_admin_id = $2,
       follow_up_on = current_date + 1, next_step = 'Book a demo' where id = $1`,
    [clinic, adminId(ids, "maima")],
  );
  const college = await add([
    "Joseph Wleh",
    "St. Peter's College",
    "Liberia",
    "school-college",
    "handover",
    "+231 77 555 0404",
    "registrar@stpeters.example",
    "We have about 900 students across 4 programs and keep grades in Excel.",
    "/software/school",
    17,
  ]);
  await sql.unsafe(
    `insert into ${s}.lead_activities (lead_id, type, body, admin_id) values ($1, 'call', $2, $3)`,
    [college, "First call. 900 students, 4 programs, grades in Excel.", adminId(ids, "maima")],
  );
  await sql.unsafe(
    `update ${s}.leads set stage = 'quoted', assigned_admin_id = $2, follow_up_on = current_date + 6,
       quote_amount_minor = 400000, quote_currency = 'USD', quote_sent_on = current_date - 2,
       quote_note = 'College edition, Handover plan, data migration from Excel' where id = $1`,
    [college, adminId(ids, "owner")],
  );
  await add([
    "Fatu Kamara",
    "Paynesville Women's Cooperative",
    "Liberia",
    "finance",
    "managed",
    "+231 77 555 0606",
    "fatu@pwc.example",
    "About 300 members; savings and small loans.",
    "/software/finance",
    10,
  ]);
  const [pharmacy] = await sql.unsafe<{ id: string }[]>(
    `insert into ${s}.leads (source, name, organization, country, product, phone, message, created_at)
     values ('manual', 'Grace Flomo', 'Unity Pharmacy', 'Liberia', 'on-request', '0777 555 050',
             'Met at the business fair; asked about stock control.', now() - interval '119 days')
     returning id`,
  );
  await sql.unsafe(
    `update ${s}.leads set stage = 'lost', lost_reason = 'Chose a cheaper supplier' where id = $1`,
    [pharmacy?.id ?? null],
  );
}

/**
 * Clients from the mockup (Clients.dc.html), one per status: setting up, renewal due,
 * not paid (can only look) and a Handover client in warranty. Dates are relative to today so the
 * statuses hold whenever the tests run.
 */
async function seedClients(sql: Db, s: string): Promise<void> {
  const base = {
    country: "Liberia",
    contact_title: "Administrator",
    currency: "USD",
    milestone_scheme: [50, 30, 20],
    hosting_cost_minor: 1000,
    hosting_cost_currency: "USD",
  };
  const create = async (details: Record<string, unknown>) => {
    const [row] = await sql.unsafe<{ id: string }[]>(
      `select ${s}.create_client(null, $1::jsonb) as id`,
      [details as never],
    );
    if (!row) throw new Error("client not created");
    return row.id;
  };
  const goLive = (clientId: string, daysAgo: number) =>
    sql.unsafe(
      `update ${s}.deployments set environment = 'live', went_live_on = current_date - $2::int
       where client_id = $1`,
      [clientId, daysAgo],
    );

  await create({
    ...base,
    name: "Hope Medical Center",
    city: "Ganta",
    contact_name: "Esther Dolo",
    contact_phone: "+231 88 555 0601",
    contact_email: "admin@hopemedical.example",
    product: "clinic",
    plan: "managed",
    total_minor: 250000,
    signed_on: "2026-09-16",
    renewal_minor: 60000,
    target_go_live: "2026-11-15",
  });
  const riverside = await create({
    ...base,
    name: "Riverside Traders",
    city: "Monrovia",
    contact_name: "Moses Toe",
    contact_phone: "+231 77 555 0602",
    product: "finance",
    plan: "managed",
    total_minor: 150000,
    signed_on: "2025-10-01",
    renewal_minor: 30000,
  });
  await goLive(riverside, 345);
  const bright = await create({
    ...base,
    name: "Bright Future NGO",
    country: "Sierra Leone",
    city: "Freetown",
    contact_name: "Aminata Sesay",
    contact_email: "finance@brightfuture.example",
    product: "finance",
    plan: "managed",
    total_minor: 150000,
    signed_on: "2025-09-20",
    renewal_minor: 30000,
  });
  await goLive(bright, 377);
  const lakeside = await create({
    ...base,
    name: "Lakeside Institute",
    city: "Buchanan",
    contact_name: "Daniel Kpoto",
    contact_phone: "+231 88 555 0604",
    product: "school_college",
    plan: "handover",
    total_minor: 400000,
    signed_on: "2026-08-12",
    renewal_minor: null,
  });
  await goLive(lakeside, 18);
}

/**
 * Invoices from the mockup (Invoices.dc.html): Hope Medical's first milestone sent and
 * paid, Bright Future's renewal sent and overdue, Riverside's renewal still a draft.
 * Written through the billing functions, so numbers, totals and receipts are real.
 */
async function seedBillingSettings(sql: Db, s: string): Promise<void> {
  await sql.unsafe(`update ${s}.settings set config = config || $1::jsonb`, [
    {
      company_address: "[Office address], Monrovia, Liberia",
      company_phone: "+231 [number]",
      company_email: "billing@corex.example",
      payment_instructions:
        "Orange Money: +231 [number] (Corex Digital Solutions)\nBank transfer: [Bank], account [number]",
    } as never,
  ]);
}

async function seedInvoices(sql: Db, s: string): Promise<void> {
  const client = async (name: string) => {
    const [row] = await sql.unsafe<{ id: string; contract_id: string; next: string | null }[]>(
      `select c.id, k.id as contract_id, s.next_renewal_on::text as next
       from ${s}.clients c join ${s}.contracts k on k.client_id = c.id
       left join ${s}.subscriptions s on s.contract_id = k.id
       where c.name = $1 order by c.created_at desc limit 1`,
      [name],
    );
    if (!row) throw new Error(`fixture client ${name} is missing`);
    return row;
  };
  const draft = async (details: Record<string, unknown>) => {
    const [row] = await sql.unsafe<{ id: string }[]>(
      `select ${s}.save_invoice_draft(null, $1::jsonb) as id`,
      [details as never],
    );
    if (!row) throw new Error("invoice not created");
    return row.id;
  };

  const hope = await client("Hope Medical Center");
  const milestone = await draft({
    client_id: hope.id,
    kind: "milestone",
    contract_id: hope.contract_id,
    milestone_no: 1,
    currency: "USD",
    lines: [
      {
        description: "Milestone 1 of 3 (50%)",
        details: "Clinic Management, contract",
        quantity: 1,
        unit_amount_minor: 125000,
      },
    ],
  });
  await sql.unsafe(`select ${s}.issue_invoice($1)`, [milestone]);
  await sql.unsafe(
    `select * from ${s}.record_payment(gen_random_uuid(), $1, 125000, 'USD', 'orange_money', 'OM-55021')`,
    [milestone],
  );

  const bright = await client("Bright Future NGO");
  const overdue = await draft({
    client_id: bright.id,
    kind: "renewal",
    contract_id: bright.contract_id,
    renewal_for: bright.next,
    currency: "USD",
    lines: [
      {
        description: "Yearly renewal",
        details: "Financial Management",
        quantity: 1,
        unit_amount_minor: 30000,
      },
    ],
  });
  await sql.unsafe(`select ${s}.issue_invoice($1)`, [overdue]);
  await sql.unsafe(
    `update ${s}.invoices set issue_date = current_date - 42, due_date = current_date - 12 where id = $1`,
    [overdue],
  );

  const riverside = await client("Riverside Traders");
  await draft({
    client_id: riverside.id,
    kind: "renewal",
    contract_id: riverside.contract_id,
    renewal_for: riverside.next,
    currency: "USD",
    lines: [
      {
        description: "Yearly renewal",
        details: "Financial Management",
        quantity: 1,
        unit_amount_minor: 30000,
      },
    ],
  });
}

/**
 * The price list from the mockup (Settings.dc.html): starting prices from the business
 * plan, still to be confirmed. A range is stored as its lowest price.
 */
async function seedPriceList(sql: Db, s: string): Promise<void> {
  const items: [string, string, number | null, number | null, number | null, string | null][] = [
    ["Financial Management (SME)", "product", 120000, 30000, 180000, null],
    ["School Management: High School", "product", 180000, 45000, 250000, null],
    ["Clinic Management", "product", 250000, 60000, 350000, null],
    ["School Management: College", "product", 300000, 75000, 400000, null],
    ["Data migration", "addon", 20000, null, 20000, "from, per project"],
    ["On-site training", "addon", 10000, null, 10000, "per day"],
    ["Custom work", "addon", 2500, null, 2500, "from, per hour"],
  ];
  let position = 0;
  for (const [name, kind, managed, renewal, handover, unit] of items) {
    position += 1;
    await sql.unsafe(
      `insert into ${s}.price_list_items
         (name, kind, managed_year1_minor, renewal_minor, handover_minor, unit_label, position)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [name, kind, managed, renewal, handover, unit, position],
    );
  }
}

/**
 * pnpm admin:seed (SPEC-ADMIN.md 13): the mockup's leads, clients, contracts, invoices
 * and prices, every row marked is_sample (the database marks what is written while
 * `corex.sample` is on). Company details and other settings are left as they are.
 */
export async function seedAdminSample(sql: Sql, schemaName: string): Promise<void> {
  const s = assertSchemaName(schemaName);
  await sql.begin(async (tx) => {
    const [loaded] = await tx.unsafe<{ has: boolean }[]>(`select ${s}.has_sample_data() as has`);
    if (loaded?.has) throw new Error("Sample data is already loaded. Run pnpm admin:unseed first.");
    await tx.unsafe(`select set_config('corex.sample', 'on', true)`);
    await seedLeads(tx, s);
    await seedClients(tx, s);
    await seedInvoices(tx, s);
    await seedPriceList(tx, s);
  });
}

/** pnpm admin:unseed: removes only rows marked is_sample (remove_sample_data). */
export async function removeAdminSample(
  sql: Sql,
  schemaName: string,
): Promise<Record<string, number>> {
  const s = assertSchemaName(schemaName);
  const [row] = await sql.unsafe<{ r: Record<string, number> }[]>(
    `select ${s}.remove_sample_data() as r`,
  );
  return row?.r ?? {};
}

/** Two rounds of status checks: the website up, a demo that went down 10 minutes ago. */
async function seedStatusChecks(sql: Db, s: string): Promise<void> {
  await sql.unsafe(
    `insert into ${s}.status_checks (target, url, ok, status_code, response_ms, error, checked_at) values
     ('Website', 'https://www.example.org', true, 200, 420, null, now() - interval '20 minutes'),
     ('Clinic demo', 'https://demo-clinic.example.org', true, 200, 610, null, now() - interval '20 minutes'),
     ('Website', 'https://www.example.org', true, 200, 380, null, now() - interval '10 minutes'),
     ('Clinic demo', 'https://demo-clinic.example.org', false, 503, 900, 'The site answered with status 503', now() - interval '10 minutes')`,
  );
}

/** Two of Corex's own expenses this month and two support items for Riverside Traders. */
async function seedMoneyAndSupport(sql: Db, s: string): Promise<void> {
  await sql.unsafe(
    `insert into ${s}.expenses (spent_on, category, description, amount_minor, currency) values
     (current_date, 'hosting', 'Vercel Pro', 2000, 'USD'),
     (current_date, 'domains', 'corexlr.com renewal', 1500, 'USD')`,
  );
  await sql.unsafe(
    `insert into ${s}.support_tickets (client_id, kind, priority, title, details, status, resolution)
     select id, 'issue', 'high', 'Receipts print blank', 'Since the printer was changed', 'open', null
     from ${s}.clients where name = 'Riverside Traders'
     union all
     select id, 'request', 'normal', 'Add a second cashier account', null, 'resolved', 'Account added'
     from ${s}.clients where name = 'Riverside Traders'`,
  );
}

/** Three invented people with a free account of Corex Tools; the first two said yes to news. */
async function seedToolsPeople(sql: Db, s: string): Promise<void> {
  await sql.unsafe(
    `insert into ${s}.tools_people (name, email, news, first_tool, created_at) values
     ('Comfort Gaye', 'comfort@goldenthread.example', true, 'invoices', now() - interval '1 day'),
     ('Martha Sumo', 'martha.sumo@mail.example', true, 'qr', now() - interval '9 days'),
     ('Edwin Tamba', 'e.tamba@brightharbor.example', false, 'invoices', now() - interval '2 days')`,
  );
}
