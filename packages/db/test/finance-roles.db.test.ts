// FIN-44: every table and every function of Finance, as every role. The demo has something in nearly
// every table, so what a role sees is counted there against what is really in it.
import { DEMOS } from "@corex/core/demo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDemo } from "../src/demo/reset.ts";
import { supabaseAdmin } from "../src/supabase-admin.ts";
import { asUser, localKeys, testDb } from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const s = DEMOS.finance.schema;
const users: Record<string, string> = {};
const ROLES = ["owner", "accountant", "auditor", "staff"] as const;

beforeAll(async () => {
  await resetDemo(
    sql,
    supabaseAdmin({ url: keys.apiUrl, serviceRoleKey: keys.serviceRoleKey }),
    "finance",
    { exposeLocally: true },
  );
  for (const m of await sql.unsafe<{ user_id: string; role: string }[]>(
    `select user_id, role from ${s}.memberships`,
  ))
    users[m.role] = m.user_id;
}, 180_000);
afterAll(() => sql.end());

/** What each role sees of a table with something in it: all of it, some of it, nothing, or no access. */
type Sees = readonly [owner: string, accountant: string, auditor: string, staff: string];
const EVERYBODY: Sees = ["all", "all", "all", "all"];
const READERS: Sees = ["all", "all", "all", "none"];
const NOBODY: Sees = ["closed", "closed", "closed", "closed"];
const EXPECTED: [Sees, string][] = [
  [
    NOBODY,
    "_migrations connection_keys demo_rate_limits device_people device_photo_parts rates_seen",
  ],
  [NOBODY, "document_sequences link_keys password_checks payment_connection_keys"],
  // Where suppliers get their money, without where employees get theirs.
  [["all", "all", "some", "none"], "payee_details"],
  // An account shows staff no balance; that is tested in finance.db.test.ts.
  [EVERYBODY, "account_balances accounts business counterparties currencies device_rules"],
  [EVERYBODY, "exchange_rates features items package settings tax_rates taxes"],
  // Staff choose a project and a branch, and see only their own hours (FIN-104).
  [EVERYBODY, "branches projects"],
  // The staff of the demo keep the stock: they see counts and what broke, and no cost (finance-stock.db.test.ts).
  [EVERYBODY, "staff_rights stock_changes stock_counts"],
  [["all", "all", "all", "some"], "chart_accounts hours money_entries money_entry_parts"],
  // What single people earn.
  [["all", "all", "none", "none"], "employees employee_components payslips payslip_lines"],
  [["all", "all", "none", "none"], "pay_changes staff_loans staff_loan_steps"],
  [["all", "none", "all", "none"], "readers"],
  // An auditor sees who works here, for the names in the history.
  [["all", "some", "all", "some"], "memberships"],
  [["all", "none", "all", "none"], "audit_events history"],
  // Nobody asks this table; the functions do.
  [["none", "none", "none", "none"], "number_sequences"],
];

/** What the rule of a table says that is empty in the demo. */
const EMPTY: [rule: RegExp, string][] = [
  [
    /can_read_books/,
    "bank_columns connections device_entries devices field_conflicts payment_connections",
  ],
  [/can_read_books/, "month_openings month_requests moved_figures place_changes purpose_uses"],
  [/can_read_books/, "starting_balances tax_due_rules"],
  [/may_read_sales/, "document_links paid_messages refunds tax_office_marks"],
  [/may_read_bills/, "bill_files supplier_refunds"],
  [/may_read_pay/, "pay_openings pay_rule_exceptions"],
  [/may_draft/, "draft_versions"],
  // They follow the entry, the work or the invoice they belong to.
  [/EXISTS/, "device_photos money_files waiting_numbers"],
  [/is_admin/, "announcements exports files"],
  [/is_member/, "categories"],
  // From before the ledger, or shared with the other products. Finance does not use them.
  [/is_admin|can_bill|is_finance_manager/, "invoice_lines invoices payments receipts transactions"],
];
const VIEWS = ["invoice_balances", "payable_salaries", "tax_changes"];

/** Every function that changes something and lets a person of this role past its first check. */
const MAY_DO = {
  auditor: "demo_write_allowed log_login log_view note_export settle_draft_version",
  // They ask for a large expense, and may take back only their own (finance-control.db.test.ts). The same
  // with their hours (finance-projects.db.test.ts).
  staff:
    "add_device count_stock decline_expense demo_write_allowed drop_hours keep_photo_part log_login log_view note_export record_money save_hours settle_draft_version spend",
  // It says "not found" to everybody; whose draft it is comes after that.
  outsider: "demo_write_allowed settle_draft_version",
};

const words = (list: string) => list.split(" ");
const visibleTo = (role: string, name: string) =>
  asUser(sql, users[role] ?? "", (tx) =>
    tx.unsafe<{ n: number }[]>(`select count(*)::int as n from ${s}."${name}"`),
  ).then(
    ([row]) => row?.n ?? 0,
    (e: { code?: string }) => {
      if (e.code === "42501") return null;
      throw e;
    },
  );

describe("FIN-44, every table and function as every role", () => {
  it("shows each role what the plan says, table by table", async () => {
    const expected = new Map(EXPECTED.flatMap(([sees, list]) => words(list).map((t) => [t, sees])));
    const empty = new Map(EMPTY.flatMap(([rule, list]) => words(list).map((t) => [t, rule])));
    const tables = await sql.unsafe<{ name: string; rules: string }[]>(
      `select c.relname as name, coalesce((select string_agg(qual, ' ' order by policyname) from pg_policies p
         where p.schemaname = '${s}' and p.tablename = c.relname and p.cmd = 'SELECT'), '') as rules
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = '${s}' and c.relkind in ('r', 'v') order by 1`,
    );
    const wrong: string[] = [];
    const checked = new Set<string>();
    for (const { name, rules } of tables) {
      const [total] = await sql.unsafe<{ n: number }[]>(
        `select count(*)::int as n from ${s}."${name}"`,
      );
      const seen = await Promise.all(ROLES.map((role) => visibleTo(role, name)));
      if (!total?.n && !seen.includes(null)) {
        const rule = empty.get(name);
        if (!VIEWS.includes(name) && !rule?.test(rules)) wrong.push(`${name} is empty: ${rules}`);
        continue;
      }
      checked.add(name);
      const found = seen.map((n) =>
        n === null ? "closed" : n === total?.n ? "all" : n === 0 ? "none" : "some",
      );
      const wanted = expected.get(name) ?? READERS;
      if (found.join() !== wanted.join()) wrong.push(`${name}: ${found.join()}`);
    }
    expect(wrong).toEqual([]);
    expect([...expected.keys()].filter((t) => !checked.has(t))).toEqual([]);
  }, 120_000);

  it("lets nobody write to a table, except the few the forms write to", async () => {
    const grants = await sql.unsafe<{ what: string }[]>(
      `select table_name || ' ' || string_agg(lower(privilege_type), ' ' order by privilege_type) as what
       from information_schema.role_table_grants
       where table_schema = '${s}' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
       group by table_name order by 1`,
    );
    const all = "delete insert update";
    expect(grants.map((g) => g.what)).toEqual(
      [
        "announcements",
        "counterparties",
        "employee_components",
        "employees",
        "exchange_rates",
        "files",
        "memberships",
        "pay_components",
        "settings",
      ].map((table) => `${table} ${all}`),
    );
    // As a reader, through every one of them.
    for (const g of grants) {
      const [table] = g.what.split(" ");
      const changed = await asUser(sql, users.auditor ?? "", (tx) =>
        tx.unsafe(`delete from ${s}.${table} returning 1`),
      ).catch(() => []);
      expect(changed, g.what).toHaveLength(0);
    }
  });

  it("stops everybody without the role at the door of every function that changes something", async () => {
    const functions = await sql.unsafe<{ name: string; args: number }[]>(
      `select p.proname as name, p.pronargs as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = '${s}' and p.prorettype <> 'trigger'::regtype and p.provolatile = 'v'
         and has_function_privilege('authenticated', p.oid, 'execute') order by 1`,
    );
    expect(functions.length).toBeGreaterThan(90);
    const passed = async (user: string) => {
      const list: string[] = [];
      for (const f of functions) {
        const nulls = Array.from({ length: f.args }, () => "null").join(", ");
        const code = await asUser(sql, user, async (tx) => {
          await tx.unsafe(`select ${s}.${f.name}(${nulls})`);
          throw Object.assign(new Error("It ran."), { code: "ran" });
        }).catch((e: { code?: string }) => e.code);
        if (code !== "42501") list.push(f.name);
      }
      return list.join(" ");
    };
    expect(await passed(users.auditor ?? "")).toBe(MAY_DO.auditor);
    expect(await passed(users.staff ?? "")).toBe(MAY_DO.staff);
    expect(await passed("00000000-0000-4000-8000-000000000001")).toBe(MAY_DO.outsider);
  }, 120_000);

  it("has a rule in every function that reads around the rules of the tables", async () => {
    const open = await sql.unsafe<{ name: string }[]>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = '${s}' and p.prosecdef and p.provolatile <> 'v'
         and has_function_privilege('authenticated', p.oid, 'execute')
         and p.prosrc !~ '(can_read_books|require_[a-z]+|has_role|may_[a-z_]+|is_member|is_admin|is_finance_[a-z]+|auth\\.uid)'
       order by 1`,
    );
    // Only these, and none tells a figure of the business: days, rates and which parts are on.
    expect(open.map((f) => f.name)).toEqual([
      "business_today",
      "feature_on",
      "is_demo",
      "month_to_open",
      "next_tax_period",
      "rate_on",
      "year_start",
    ]);
  });
});
