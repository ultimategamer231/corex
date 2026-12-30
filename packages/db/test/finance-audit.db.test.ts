// The audit of Corex Finance (docs/audits/finance.md): somebody who wants to steal or hide something and
// goes past the app, straight to the database. What the other tests already try is not here again.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let cash = "";
let sales = "";
let rent = "";

beforeAll(async () => {
  b = await openBusiness("fin_audit", { start: "2026-01-01" });
  cash = await b.call<string>("accountant", "add_money_account", [
    null,
    "Cash box",
    "cash",
    "USD",
    75_000,
    "2026-01-01",
  ]);
  sales = await b.value("select id from {s}.chart_accounts where key = 'sales'");
  rent = await b.value("select id from {s}.chart_accounts where name = 'Rent'");
  await b.sql.unsafe(
    `insert into ${b.s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency, payment_method)
     values ('Korpo', 'Wleh', 'E-1', '2026-01-01', 45000, 'USD', 'cash')`,
  );
});
afterAll(() => b?.close());

const read = (who: Person, text: string) =>
  b.meanwhile(who, (tx) => tx.unsafe<Row[]>(text.replaceAll("{s}", b.s)));
const refused = (who: Person, text: string) =>
  expect(read(who, text), `${who}: ${text}`).rejects.toMatchObject({ code: "42501" });

describe("what somebody can read past the app", () => {
  it("never shows Staff what was or is in an account", async () => {
    for (const who of ["staff", "accountant"] as const)
      await refused(who, "select opening_balance_minor from {s}.accounts");
    expect(await read("staff", "select name from {s}.accounts")).toEqual([{ name: "Cash box" }]);
    expect(
      await read("staff", "select balance_minor, base_minor from {s}.account_balances"),
    ).toEqual([{ balance_minor: null, base_minor: null }]);
    const lines = await read(
      "staff",
      `select balance from {s}.account_statement('${cash}', '2026-01-01', '2026-12-31')`,
    );
    expect(lines.every((l) => Number(l.balance) === 0)).toBe(true);
  });

  it("never shows Staff a salary", async () => {
    for (const table of [
      "employees",
      "employee_components",
      "payroll_runs",
      "payslips",
      "payslip_lines",
      "pay_changes",
      "staff_loans",
      "staff_loan_steps",
    ])
      expect(await read("staff", `select * from {s}.${table}`), table).toEqual([]);
    expect(await read("accountant", "select base_salary_minor from {s}.employees")).toHaveLength(1);
  });

  it("answers a stranger with nothing, from every table and view", async () => {
    const all = await b.rows<{ name: string }>(
      `select c.relname as name from pg_class c where c.relnamespace = '{s}'::regnamespace
       and c.relkind in ('r', 'v') and has_any_column_privilege('authenticated', c.oid, 'select')`,
    );
    expect(all.length).toBeGreaterThan(60);
    for (const { name } of all)
      expect(await read("outsider", `select 1 from {s}.${name}`), name).toEqual([]);
  });

  it("gives nothing at all without signing in", async () => {
    expect(
      await b.rows(
        `select c.relname from pg_class c where c.relnamespace = '{s}'::regnamespace
         and c.relkind in ('r', 'v', 'S') and has_table_privilege('anon', c.oid, 'select')
         union all select p.proname from pg_proc p where p.pronamespace = '{s}'::regnamespace
         and has_function_privilege('anon', p.oid, 'execute')`,
      ),
    ).toEqual([]);
  });
});

describe("the books past the app", () => {
  it("cannot be changed, taken away or added to by anybody", async () => {
    for (const who of ["owner", "accountant", "staff"] as const)
      for (const table of [
        "journal_entries",
        "journal_lines",
        "money_entries",
        "sales_payments",
        "bills",
      ]) {
        await refused(who, `delete from {s}.${table} where true`);
        await refused(
          who,
          `update {s}.${table} set ${table === "journal_lines" ? "entry_id = entry_id" : "id = id"} where true`,
        );
      }
    // Not even with the key of the server.
    for (const table of ["journal_entries", "journal_lines"])
      await expect(b.sql.unsafe(`delete from ${b.s}.${table} where true`)).rejects.toThrow();
  });

  it("does not let Staff take back a sale and keep the cash", async () => {
    const id = "0b9b0f0e-0000-4000-8000-000000000001";
    const sale = [id, "in", "2027-01-15", cash, 5_000, [{ account: sales, amount: 5_000 }]];
    await b.call("staff", "record_money", sale);
    await expect(b.call("staff", "cancel_money", [id, "Customer left"])).rejects.toThrow(/Only/);
    await expect(b.call("staff2", "cancel_money", [id, "Customer left"])).rejects.toThrow(/Only/);
    // The Accountant can, and it stays visible: both entries, the reason and who did it.
    await b.call("accountant", "cancel_money", [id, "Written down twice"]);
    const [event] = await b.rows<Row>(
      `select actor_id, reason from {s}.audit_events where record_id = $1 order by created_at desc limit 1`,
      [id],
    );
    expect(event?.actor_id).toBe(b.users.accountant);
    expect(
      await b.value("select count(*)::int from {s}.journal_entries where source_id = $1", [id]),
    ).toBe(2);
  });

  it("does not take a day far in the future from a device with a wrong clock", async () => {
    await expect(
      b.call("staff", "record_money", [
        null,
        "out",
        "2037-01-15",
        cash,
        5_000,
        [{ account: rent, amount: 5_000 }],
      ]),
    ).rejects.toThrow();
  });
});

describe("who decides who is who", () => {
  const add = (who: Person, role: string, user: Person) =>
    b.meanwhile(who, (tx) =>
      tx.unsafe(
        `insert into ${b.s}.memberships (user_id, role, display_name) values ($1, $2, 'X')`,
        [b.users[user], role],
      ),
    );

  it("lets only an Owner make, change or stop an Owner", async () => {
    await expect(add("admin", "owner", "admin")).rejects.toThrow(/Only the Owner/);
    await refused("admin", "update {s}.memberships set role = 'owner' where role = 'admin'");
    await refused("admin", "update {s}.memberships set status = 'suspended' where role = 'owner'");
    // Everybody else is the work of an Admin.
    await add("admin", "accountant", "admin");
    await add("owner", "owner", "admin");
    await read(
      "owner",
      `delete from {s}.memberships where user_id = '${b.users.admin}' and role = 'owner'`,
    );
  });

  it("lets nobody below an Admin change a role, not their own either", async () => {
    for (const who of ["accountant", "staff"] as const) {
      await expect(add(who, "admin", who)).rejects.toMatchObject({ code: "42501" });
      await read(
        who,
        `update {s}.memberships set role = 'admin' where user_id = '${b.users[who]}'`,
      );
      expect(
        await b.value(
          "select count(*)::int from {s}.memberships where user_id = $1 and role = 'admin'",
          [b.users[who]],
        ),
      ).toBe(0);
    }
  });
});

describe("the latest exchange rates", () => {
  it("has one for each currency in use, in the direction it was written down", async () => {
    await b.sql.unsafe(
      `insert into ${b.s}.exchange_rates (date, from_currency, to_currency, rate) values
       ('2026-12-01', 'USD', 'LRD', 180), ('2027-01-02', 'USD', 'LRD', 185), ('2027-01-03', 'EUR', 'USD', 1.1),
       ('2027-01-04', 'GBP', 'USD', 1.3)`,
    );
    await b.sql.unsafe(`update ${b.s}.currencies set used = code in ('USD', 'LRD', 'EUR')`);
    const list = (who: Person) =>
      read(
        who,
        "select currency, rate::float8 as rate, divides from {s}.latest_rates() order by 1",
      );
    expect(await list("staff")).toEqual([
      { currency: "EUR", rate: 1.1, divides: false },
      { currency: "LRD", rate: 185, divides: true },
    ]);
    expect(await list("outsider")).toEqual([]);
  });
});
