// What a client bought, and an outside accountant who only reads until a day (docs/finance-plan.md,
// "The packages" and "Who can do what"). FIN-46, FIN-44, FINANCE-126 to 130.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Row } from "./finance-helpers.ts";

let b: Business;
let bank: string;
let salaries: string;
let person: string;
/** The server itself, as `pnpm finance:package` calls it. */
const corex = (name: string, devices: number | null = null) =>
  b.rows("select {s}.set_package($1, $2)", [name, devices]);
const on = () => b.call<boolean>("staff", "feature_on", ["payroll"]);
const prepare = (month: string) =>
  b.call<string>("accountant", "prepare_payroll_run", [`${month}-01`]);
const pay = (run: string) =>
  b.call("owner", "pay_payroll_run", [run, "2027-01-14", salaries, { USD: bank }, {}]);
const hire = (tx: TransactionSql, name: string) =>
  tx.unsafe<Row[]>(
    `insert into ${b.s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
     values ($1, 'Doe', 'E-' || $1, '2026-01-01', 50000, 'USD') returning id`,
    [name],
  );

beforeAll(async () => {
  b = await openBusiness("t_fin_pack");
  salaries = await b.account("salaries");
  bank = randomUUID();
  await b.call("owner", "add_money_account", [bank, "Bank", "bank", "USD", 0, "2026-01-01"]);
  const [row] = await b.as("accountant", (tx) => hire(tx, "Mary"));
  person = row?.id as string;
}, 60_000);
afterAll(() => b.close());

describe("FIN-46, a part that was not bought is closed in the database too", () => {
  it("a client has what they had before, until Corex sets the package", async () => {
    expect(await b.value("select name from {s}.package")).toBe("business");
    expect(await on()).toBe(true);
  });

  it("only Corex sets it", async () => {
    for (const who of ["owner", "admin", "accountant", "staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "set_package", ["ngo", 100])).rejects.toThrow(/permission denied/);
    await expect(corex("gold")).rejects.toThrow(/Choose basic/);
    for (const table of ["package", "features", "readers", "exports"])
      await expect(
        b.as("owner", (tx) => tx.unsafe(`delete from ${b.s}.${table}`)),
        table,
      ).rejects.toThrow(/permission denied/);
  });

  it("a smaller package stops writing at once, and everything can still be read", async () => {
    const [paid, waits] = [await prepare("2026-11"), await prepare("2026-12")];
    await b.call("owner", "approve_payroll_run", [paid]);
    await pay(paid);
    await corex("basic");
    expect(await on()).toBe(false);
    expect(await b.value("select most from {s}.device_rules")).toBe(3);

    await expect(prepare("2027-01")).rejects.toThrow(/not in your package/);
    await expect(prepare("2026-12")).rejects.toThrow(/not in your package/);
    await expect(b.call("owner", "approve_payroll_run", [waits])).rejects.toThrow(
      /not in your package/,
    );
    await expect(b.as("accountant", (tx) => hire(tx, "John"))).rejects.toThrow(/row-level/);
    await b.as("accountant", async (tx) => {
      for (const [table, set] of [
        ["employees", "base_salary_minor = 1"],
        ["pay_components", "active = false"],
      ])
        expect(await tx.unsafe(`update ${b.s}.${table} set ${set} returning id`)).toHaveLength(0);
      expect(await tx.unsafe(`select 1 from ${b.s}.employees`)).toHaveLength(1);
      expect((await tx.unsafe(`select 1 from ${b.s}.payslips`)).length).toBeGreaterThan(0);
    });
  });

  it("what was approved before is still paid, because the money is owed", async () => {
    await corex("business");
    const run = await prepare("2026-12");
    await b.call("owner", "approve_payroll_run", [run]);
    await corex("basic", 4);
    expect(await b.value("select most from {s}.device_rules")).toBe(4);
    await pay(run);
    expect(await b.value("select status from {s}.payroll_runs where id = $1", [run])).toBe("paid");
  });

  it("a larger package works at once, without moving anything", async () => {
    const before = await b.value("select count(*)::int from {s}.payslips");
    await corex("ngo");
    expect(await on()).toBe(true);
    expect(await b.value("select most from {s}.device_rules")).toBe(10);
    expect(await b.value("select count(*)::int from {s}.payslips")).toBe(before);
    await b.call("owner", "approve_payroll_run", [await prepare("2026-10")]);
  });

  it("the client's Admin hides a part they do not use, not while a salary is owed", async () => {
    const set = (who: "admin" | "accountant" | "staff" | "auditor", value: boolean) =>
      b.call(who, "set_feature", ["payroll", value]);
    for (const who of ["accountant", "staff", "auditor"] as const)
      await expect(set(who, false)).rejects.toThrow(/role/);
    await expect(set("admin", false)).rejects.toThrow(/not paid yet/);
    await pay(await b.value("select id from {s}.payroll_runs where status = 'approved'"));
    await set("admin", false);
    expect(await on()).toBe(false);
    // A change of the package does not bring back what the client hides.
    await corex("business");
    expect(await on()).toBe(false);
    await set("admin", true);
    expect(await on()).toBe(true);
    await corex("basic");
    await expect(set("admin", true)).rejects.toThrow(/Ask Corex/);
    await expect(b.call("admin", "set_feature", ["rockets", true])).rejects.toThrow(/Choose/);
    await corex("business");
  });

  it("a rule about an unknown part is a mistake in the code, and it says so", async () => {
    await expect(b.call("owner", "feature_on", ["rockets"])).rejects.toThrow(/Unknown part/);
  });

  it("every change is in the activity log", async () => {
    const log = await b.rows(
      `select distinct table_name from {s}.audit_events where table_name in ('package', 'features') and action = 'update'`,
    );
    expect(log).toHaveLength(2);
  });
});

describe("FIN-44, an outside accountant reads and changes nothing", () => {
  const until = (day: string, pay: boolean | null = null, who: "owner" | "admin" = "owner") =>
    b.call(who, "set_reader", [b.users.auditor, day, pay]);
  const seen = (table: string) =>
    b.as("auditor", async (tx) => (await tx.unsafe(`select 1 from ${b.s}.${table}`)).length);

  it("sees a payroll as a whole, and what one person earns only if the Owner shows it", async () => {
    const totals = () =>
      b.as("auditor", (tx) =>
        tx.unsafe<Row[]>(`select * from ${b.s}.payroll_totals('2026-01-01', '2026-12-31')`),
      );
    expect(await totals()).toHaveLength(3);
    expect((await totals())[0]).toMatchObject({ people: 1, net_minor: "50000", currency: "USD" });
    const pages = ["employees", "payslips", "payslip_lines"];
    for (const table of pages) expect(await seen(table), table).toBe(0);
    expect(await seen("audit_events where table_name in ('employees', 'payslips')")).toBe(0);
    expect(await seen("audit_events where table_name = 'payroll_runs'")).toBeGreaterThan(0);
    expect(await seen("payroll_runs")).toBe(3);

    await expect(until("2027-12-31", true, "admin")).rejects.toThrow(/role/);
    await until("2027-12-31", true);
    for (const table of pages) expect(await seen(table), table).toBeGreaterThan(0);
    expect(await seen("audit_events where table_name = 'employees'")).toBeGreaterThan(0);
    // An Admin moves the last day, and what the Owner showed stays.
    await until("2027-06-30", null, "admin");
    expect(await seen("employees")).toBe(1);
    await until("2027-06-30", false);
    expect(await seen("employees")).toBe(0);
    for (const who of ["staff", "outsider"] as const)
      expect(
        await b.as(who, (tx) =>
          tx.unsafe(`select * from ${b.s}.payroll_totals('2026-01-01', '2026-12-31')`),
        ),
      ).toHaveLength(0);
  });

  it("cannot change a salary, add a customer, or ask for a device, also with salaries shown", async () => {
    await until("2027-06-30", true);
    await b.as("auditor", async (tx) => {
      expect(
        await tx.unsafe(`update ${b.s}.employees set base_salary_minor = 1 returning id`),
      ).toHaveLength(0);
    });
    await expect(
      b.as("auditor", (tx) =>
        tx.unsafe(`insert into ${b.s}.counterparties (name, type) values ('X', 'customer')`),
      ),
    ).rejects.toThrow(/row-level/);
    await expect(
      b.call("auditor", "add_device", [person, "Phone", "x".repeat(40)]),
    ).rejects.toThrow(/role/);
    await until("2027-06-30", false);
  });

  it("the last day counts whole, where the business is, and after it nothing is open", async () => {
    await until("2027-01-20");
    await b.setClock("2027-01-20 23:59+00");
    expect(await seen("journal_entries")).toBeGreaterThan(0);
    await b.setClock("2027-01-21 00:00+00");
    for (const table of [
      "journal_entries",
      "chart_accounts",
      "counterparties",
      "business",
      "settings",
      "payroll_runs",
      "audit_events",
      "exports",
    ])
      expect(await seen(table), table).toBe(0);
    await expect(b.call("auditor", "note_export", ["Ledger", "xlsx"])).rejects.toThrow(/role/);
    expect(await b.call("auditor", "is_member")).toBe(false);
    // They still learn why: their own membership and their own last day.
    expect(await seen("memberships")).toBe(1);
    expect(await seen("readers")).toBe(1);
    await until("2027-06-30");
    expect(await seen("journal_entries")).toBeGreaterThan(0);
  });

  it("the last day is chosen by the Owner or an Admin, at most two years ahead", async () => {
    for (const who of ["accountant", "staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "set_reader", [b.users.auditor, "2027-06-30"]), who).rejects.toThrow(
        /role/,
      );
    await expect(until("2027-01-20")).rejects.toThrow(/next two years/);
    await expect(until("2030-01-01")).rejects.toThrow(/next two years/);
    await expect(b.call("owner", "set_reader", [b.users.staff, "2027-06-30"])).rejects.toThrow(
      /Choose an outside accountant/,
    );
  });

  it("has no second role, also when both are given at the same moment", async () => {
    const add = (user: string, role: string) =>
      b.meanwhile("owner", (tx) =>
        tx.unsafe(
          `insert into ${b.s}.memberships (user_id, role, display_name) values ($1, $2, 'Two')`,
          [user, role],
        ),
      );
    await expect(add(b.users.auditor, "accountant")).rejects.toThrow(/only reads/);
    await expect(add(b.users.staff, "auditor")).rejects.toThrow(/only reads/);
    const both = await Promise.allSettled([
      add(b.users.outsider, "auditor"),
      add(b.users.outsider, "accountant"),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await b.rows("update {s}.memberships set status = 'suspended' where user_id = $1", [
      b.users.outsider,
    ]);
    // Without a chosen day the access ends after 30 days.
    await add(b.users.outsider, "auditor").catch(() => undefined);
    await b.rows("update {s}.memberships set status = 'active' where role = 'auditor'");
    expect(
      await b.value("select (until - {s}.business_today()) from {s}.readers where user_id = $1", [
        b.users.outsider,
      ]),
    ).toBe(30);
    await b.rows("update {s}.memberships set status = 'suspended' where user_id = $1", [
      b.users.outsider,
    ]);
  });

  it("every file somebody takes out is written down, for good", async () => {
    await b.call("auditor", "note_export", ["Profit and loss", "xlsx", "2026-01-01", "2026-12-31"]);
    await b.call("accountant", "note_export", ["Invoice INV-000001", "pdf"]);
    expect(await seen("exports where by_name = 'auditor'")).toBe(1);
    expect((await b.as("admin", (tx) => tx.unsafe(`select 1 from ${b.s}.exports`))).length).toBe(2);
    expect(
      await b.as("accountant", (tx) => tx.unsafe(`select 1 from ${b.s}.exports`)),
    ).toHaveLength(0);
    await expect(b.call("outsider", "note_export", ["Ledger", "xlsx"])).rejects.toThrow(/role/);
    await expect(b.call("auditor", "note_export", ["", "xlsx"])).rejects.toThrow(/check/);
    await expect(b.as("auditor", (tx) => tx.unsafe(`delete from ${b.s}.exports`))).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("FIN-44, who did what, for the Owner and an outside accountant", () => {
  const read = (
    who: "owner" | "admin" | "accountant" | "staff" | "auditor" | "outsider",
    where: string,
  ) => b.as(who, (tx) => tx.unsafe<Row[]>(`select * from ${b.s}.history where ${where}`));

  it("shows a step with its person, what it was before and after, and its part of the books", async () => {
    const id = randomUUID();
    await b.as("staff", (tx) =>
      tx.unsafe(
        `insert into ${b.s}.counterparties (id, name, phone, type) values ($1, 'Kou Shop', '0777', 'customer')`,
        [id],
      ),
    );
    await b.as("accountant", (tx) =>
      tx.unsafe(`update ${b.s}.counterparties set phone = '0888' where id = $1`, [id]),
    );
    for (const who of ["owner", "admin", "auditor"] as const) {
      const steps = await read(who, `record_id = '${id}' order by created_at, id`);
      expect(steps.map((r) => [r.actor_id, r.action, r.area])).toEqual([
        [b.users.staff, "create", "contacts"],
        [b.users.accountant, "update", "contacts"],
      ]);
      expect(steps[1]).toMatchObject({ before: { phone: "0777" }, after: { phone: "0888" } });
    }
  });

  it("is not for the accountant's or the staff's eyes, and nobody changes it", async () => {
    expect(await read("outsider", "true")).toHaveLength(0);
    // Staff and accountants see at most their own steps (CORE-03).
    for (const who of ["accountant", "staff"] as const)
      for (const step of await read(who, "true")) expect(step.actor_id).toBe(b.users[who]);
    for (const who of ["owner", "auditor"] as const)
      for (const change of ["delete from", "update"])
        await expect(
          b.as(who, (tx) =>
            tx.unsafe(
              `${change} ${b.s}.audit_events${change === "update" ? " set reason = 'x'" : ""}`,
            ),
          ),
        ).rejects.toThrow(/permission denied/);
  });

  it("hides from an auditor what single people earn, until the Owner shows it", async () => {
    const pay = () =>
      read("auditor", "table_name in ('employees', 'payslips', 'employee_components')");
    await b.call("owner", "set_reader", [b.users.auditor, "2027-02-01", false]);
    expect(await pay()).toHaveLength(0);
    expect((await read("owner", "table_name = 'employees'")).length).toBeGreaterThan(0);
    await b.call("owner", "set_reader", [b.users.auditor, "2027-02-01", true]);
    expect((await pay()).length).toBeGreaterThan(0);
    await b.call("owner", "set_reader", [b.users.auditor, "2027-02-01", false]);
  });

  it("gives every table that is written down a part, so nothing is missing without a word", async () => {
    const lost = await b.rows<{ name: string }>(
      `select c.relname::text as name from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_proc p on p.oid = t.tgfoid
       where c.relnamespace = to_regnamespace('{s}') and p.proname ~ 'audit'
         and {s}.history_area(c.relname, 'update') is null
       group by 1 order by 1`,
    );
    // Each of these follows from a step that is shown, or is not a step of somebody who works here.
    expect(lost.map((t) => t.name)).toEqual([
      "allocations",
      "announcements",
      "audit_events",
      "bill_allocations",
      "cost_spread_steps",
      "customer_credits",
      "device_entries",
      "draft_versions",
      "field_conflicts",
      "invoice_lines",
      "invoices",
      "journal_entries",
      "month_reports",
      "paid_messages",
      "payments",
      "payroll_due_payments",
      "payroll_dues",
      "payslip_lines",
      "receipts",
      "sales_lines",
      "staff_loan_steps",
      "supplier_credits",
      "transactions",
    ]);
  });
});
