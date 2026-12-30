// Moving over (docs/finance-plan.md, FIN-11): a Finance schema as it was before the ledger is
// filled with the demo of that time and with awkward cases, then moved. Every figure is
// compared by the move itself, and once more here by hand.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seededRandom } from "../src/demo/random.ts";
import { day } from "../src/demo/seed.ts";
import { loadMigrations, migrateSchema } from "../src/migrations.ts";
import { checkReports } from "./finance-helpers.ts";
import { seedOldFinance } from "./finance-old.ts";
import {
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const all = loadMigrations("finance");
const old = all.filter((m) => m.id.startsWith("core/") || m.id === "finance/0001_finance");
const users: Record<string, string> = {};
const made: string[] = [];

type Row = Record<string, unknown>;

/** A schema as it was before the ledger. One person belongs to one business only. */
async function before(prefix: string, members = false) {
  const s = uniqueSchema(prefix);
  made.push(s);
  await migrateSchema(sql, s, "finance", old);
  for (const role of members ? ["owner", "accountant", "staff"] : [])
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $2)`,
      [users[role] ?? "", role],
    );
  const rows = <T extends Row = Row>(query: string, params: unknown[] = []) =>
    sql.unsafe<T[]>(query.replaceAll("{s}", s), params as never[]);
  const value = async <T = string>(query: string, params: unknown[] = []): Promise<T> => {
    const [row] = await rows(query, params);
    return (row ? Object.values(row)[0] : undefined) as T;
  };
  return { s, rows, value, move: () => migrateSchema(sql, s, "finance") };
}

beforeAll(async () => {
  for (const role of ["owner", "accountant", "staff"])
    users[role] = await createTestUser(keys, testEmail(`move-${role}`), "Test@2026pass");
});

afterAll(async () => {
  await dropSchemas(sql, ...made);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("the demo of before the ledger", () => {
  let b: Awaited<ReturnType<typeof before>>;
  const was = {} as Record<"balances" | "result" | "entries" | "photos", unknown>;

  beforeAll(async () => {
    b = await before("finmove", true);
    await sql.begin((tx) =>
      seedOldFinance({ tx, schema: b.s, random: seededRandom(20_261_024), users }),
    );
    was.balances = await b.rows(
      `select account_id, balance_minor::text from {s}.account_balances order by 1`,
    );
    was.result = await b.rows(
      `select type, sum(base_amount_minor)::text as sum, count(*)::text as n from {s}.ledger
       where type <> 'transfer' group by type order by type`,
    );
    await b.move();
    // The reports of the moved books are right from the first day (FIN-73 to FIN-82).
    const [days] = await b.rows<{ first: string; last: string }>(
      `select min(entry_date)::text as first, max(entry_date)::text as last from {s}.journal_lines`,
    );
    await checkReports(b, days?.first ?? "", days?.last ?? "");
  }, 240_000);

  it("keeps the balance of every account", async () => {
    expect(
      await b.rows(`select account_id, balance_minor::text from {s}.account_balances order by 1`),
    ).toEqual(was.balances);
  });

  it("keeps what was earned and spent, on paid basis", async () => {
    const now = await b.rows<{ type: string; sum: string }>(
      `select type, sum(amount_minor)::text as sum
       from {s}.profit_by('2000-01-01', '2999-01-01', 'paid', '{}') group by type order by type desc`,
    );
    const [expense, income] = (was.result as { sum: string }[]).map((r) => r.sum);
    expect(now).toEqual([
      { type: "income", sum: income },
      { type: "cost", sum: String(-Number(expense)) },
    ]);
  });

  it("compared every figure and kept the result", async () => {
    const kinds = await b.rows(
      `select what, count(*)::int as n from {s}.moved_figures group by what order by what`,
    );
    expect(kinds.map((k) => k.what)).toEqual([
      "amount of an invoice",
      "balance of an account by day",
      "earned or spent by category and month",
      "earned or spent by customer or supplier",
      "last invoice number",
      "number of entries",
      "number of invoices",
      "paid of an invoice",
      "pay for a month",
      "photos of receipts",
      "receipt of a payment",
    ]);
    expect(Number(kinds.find((k) => k.what === "balance of an account by day")?.n)).toBeGreaterThan(
      300,
    );
  });

  it("balances every single day and books every document once", async () => {
    expect(
      await b.value<number>(
        `select count(*)::int from (select entry_date from {s}.journal_lines group by entry_date
         having sum(base_debit_minor) <> sum(base_credit_minor)) x`,
      ),
    ).toBe(0);
    expect(
      await b.value<number>(
        `select count(*)::int from {s}.money_entries m where (select count(*) from {s}.journal_entries e
         where e.source_kind = 'money' and e.source_id = m.id) <> case m.status when 'void' then 2 else 1 end`,
      ),
    ).toBe(0);
  });

  it("marks what was paid for payroll, and goes on counting invoices and receipts", async () => {
    expect(
      await b.value<number>(
        `select count(*)::int from {s}.money_entries where for_kind = 'payroll'`,
      ),
    ).toBe(24);
    expect(
      await b.value(
        `select last_number::text from {s}.number_sequences where name = 'sales_invoice'`,
      ),
    ).toBe("30");
  });

  it("closes the old tables for writing, also for the server", async () => {
    await expect(b.rows(`update {s}.transactions set memo = 'x'`)).rejects.toThrow(
      /can only be read/,
    );
    await expect(b.rows(`delete from {s}.invoice_lines`)).rejects.toThrow(/can only be read/);
    await expect(
      b.rows(`insert into {s}.categories (name, type) values ('New', 'income')`),
    ).rejects.toThrow(/can only be read/);
  });

  it("does nothing the second time", async () => {
    const n = await b.value(`select count(*)::text from {s}.journal_entries`);
    expect((await b.move()).applied).toEqual([]);
    expect(await b.value(`select count(*)::text from {s}.journal_entries`)).toBe(n);
  });
});

describe("awkward cases", () => {
  const id = {
    cash: randomUUID(),
    lrd: randomUUID(),
    empty: randomUUID(),
    sales: randomUUID(),
    sales2: randomUUID(),
    fees: randomUUID(),
    fuel: randomUUID(),
    customer: randomUUID(),
  };
  let b: Awaited<ReturnType<typeof before>>;
  const invoices: Record<string, string> = {};
  const payments: Record<string, string> = {};

  /** An invoice of the old kind, sent on a day. */
  async function invoice(name: string, currency: string, date: string, amounts: number[]) {
    const inv = await b.value(
      `insert into {s}.invoices (party_type, party_id, currency) values ('counterparty', $1, $2) returning id`,
      [id.customer, currency],
    );
    for (const [n, a] of amounts.entries())
      await b.rows(
        `insert into {s}.invoice_lines (invoice_id, description, quantity, unit_amount_minor, amount_minor)
         values ($1, $2, 1, $3, $3)`,
        [inv, `Line ${n + 1}`, a],
      );
    await b.rows(`select {s}.issue_invoice($1)`, [inv]);
    await b.rows(`update {s}.invoices set issue_date = $2 where id = $1`, [inv, date]);
    invoices[name] = inv;
    return inv;
  }
  async function pay(
    name: string,
    inv: string,
    amount: number,
    date: string,
    category: string,
    rate: number | null,
  ) {
    const p = randomUUID();
    payments[name] = p;
    const account =
      (await b.value(`select currency from {s}.invoices where id = $1`, [inv])) === "USD"
        ? id.cash
        : id.lrd;
    await b.rows(
      `select * from {s}.record_invoice_payment($1, $2, $3, 'cash', $4, $5, $6, 'REF', $7)`,
      [p, inv, amount, account, category, date, rate],
    );
  }

  beforeAll(async () => {
    b = await before("finodd");
    await b.rows(
      `insert into {s}.settings (org_name, base_currency) values ('Odd Traders', 'USD')`,
    );
    await b.rows(
      `insert into {s}.accounts (id, name, type, currency, opening_balance_minor, opened_on, active) values
       ($1, 'Cash box', 'cash', 'USD', -1250, '2026-02-01', true),
       ($2, 'Mobile money', 'mobile_money', 'LRD', 7654321, '2026-02-01', true),
       ($3, 'Old bank', 'bank', 'USD', 0, '2026-02-01', false)`,
      [id.cash, id.lrd, id.empty],
    );
    await b.rows(
      `insert into {s}.categories (id, name, type, active) values
       ($1, 'Sales', 'income', true), ($2, 'sales', 'income', false), ($3, 'Fees', 'income', true),
       ($4, 'Fuel', 'expense', true)`,
      [id.sales, id.sales2, id.fees, id.fuel],
    );
    await b.rows(`insert into {s}.counterparties (id, name, type) values ($1, 'Kollie', 'both')`, [
      id.customer,
    ]);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values
       ('2026-03-01', 'USD', 'LRD', 187.5), ('2026-05-01', 'LRD', 'USD', 0.005301)`,
    );
    // Before the account was opened, and one cent of a Liberian dollar, worth nothing in US dollars.
    await b.rows(`select {s}.record_transaction($1, 'income', '2026-01-20', $2, 333, $3)`, [
      randomUUID(),
      id.cash,
      id.sales2,
    ]);
    await b.rows(
      `select {s}.record_transaction($1, 'expense', '2026-04-02', $2, 1, $3, null, $4, 0.0053)`,
      [randomUUID(), id.lrd, id.fuel, id.customer],
    );
    await b.rows(
      `select {s}.record_transaction($1, 'expense', '2026-04-03', $2, 99999, $3, null, $4, 0.005333)`,
      [randomUUID(), id.lrd, id.fuel, id.customer],
    );
    const undone = randomUUID();
    await b.rows(`select {s}.record_transaction($1, 'expense', '2026-04-04', $2, 5000, $3)`, [
      undone,
      id.cash,
      id.fuel,
    ]);
    await b.rows(`select {s}.void_transaction($1, 'Entered twice')`, [undone]);

    // Paid in three parts at three rates and under two categories, one part taken back.
    const three = await invoice("three", "LRD", "2026-03-10", [100_001, 33_333, 66_667]);
    await pay("a", three, 70_000, "2026-03-15", id.sales, 0.0052);
    await pay("b", three, 60_000, "2026-04-15", id.fees, 0.0054);
    await b.rows(`select {s}.void_invoice_payment($1, 'Bounced')`, [payments.b]);
    await pay("c", three, 60_000, "2026-04-16", id.fees, 0.0054);
    await pay("d", three, 70_001, "2026-05-15", id.sales, null);
    // Part paid, never paid, nothing to pay, and cancelled after its payment was cancelled.
    await pay(
      "e",
      await invoice("part", "USD", "2026-03-11", [10_000]),
      3_333,
      "2026-03-12",
      id.fees,
      null,
    );
    await invoice("open", "LRD", "2026-02-02", [55_555]);
    await invoice("free", "USD", "2026-03-13", [0]);
    const gone = await invoice("gone", "USD", "2026-03-14", [4_200]);
    await pay("f", gone, 4_200, "2026-03-20", id.sales, null);
    await b.rows(`select {s}.void_invoice_payment($1, 'Wrong invoice')`, [payments.f]);
    await b.rows(`select {s}.void_invoice($1, 'Wrong customer')`, [gone]);
    await b.rows(
      `insert into {s}.invoices (party_type, party_id, currency, due_date, notes) values ('counterparty', $1, 'USD', '2026-12-31', 'Later')`,
      [id.customer],
    );
    await b.move();
  }, 120_000);

  it("keeps rates, dates and amounts of every entry", async () => {
    expect(
      await b.rows(
        `select m.kind, m.entry_date::text as day, m.amount_minor::int as amount, m.base_minor::int as base
         from {s}.money_entries m where m.currency = 'LRD' and for_kind = 'direct' order by m.entry_date`,
      ),
    ).toEqual([
      { kind: "out", day: "2026-04-02", amount: 1, base: 0 },
      { kind: "out", day: "2026-04-03", amount: 99_999, base: 533 },
    ]);
  });

  it("starts the books on the first day anything happened", async () => {
    expect(await b.value(`select books_start::text from {s}.business`)).toBe("2026-01-20");
    expect(
      await b.value(
        `select entry_date::text from {s}.journal_entries where kind = 'opening' and source_id = $1`,
        [id.cash],
      ),
    ).toBe("2026-01-20");
  });

  it("keeps two categories that differ only in capital letters", async () => {
    expect(
      await b.rows(
        `select id, name, everyday, key from {s}.chart_accounts where lower(name) like 'sales%' order by name`,
      ),
    ).toEqual([
      { id: id.sales, name: "Sales", everyday: true, key: "sales" },
      { id: id.sales2, name: "sales (2)", everyday: false, key: null },
    ]);
  });

  it("settles an invoice paid at three rates to exactly nothing, with the gain or loss apart", async () => {
    expect(
      await b.value(
        `select sum(l.base_debit_minor - l.base_credit_minor)::text from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id
         where l.account_id = {s}.account_for('customers') and (e.source_id = $1
           or e.source_id in (select payment_id from {s}.allocations where invoice_id = $1))`,
        [invoices.three],
      ),
    ).toBe("0");
    // 200,001 at 187.5 is 1,067 cents; paid were 364 + 324 + 371 = 1,059. A loss of 8.
    const exchange = await b.value(
      `select sum(l.base_debit_minor - l.base_credit_minor)::text from {s}.journal_lines l
       where l.account_id = {s}.account_for('exchange')`,
    );
    expect(exchange).toBe("8");
    expect(
      await b.value(`select status from {s}.sales_invoices where id = $1`, [invoices.three]),
    ).toBe("paid");
  });

  it("counts each line of a paid invoice once on paid basis", async () => {
    expect(
      await b.rows(
        `select l.amount_minor::int as amount, (select sum(p.amount_minor)::int from {s}.paid_lines p where p.source_line_id = l.id) as paid
         from {s}.sales_lines l where l.invoice_id = $1 order by l.line_no`,
        [invoices.three],
      ),
    ).toEqual([
      { amount: 100_001, paid: 100_001 },
      { amount: 33_333, paid: 33_333 },
      { amount: 66_667, paid: 66_667 },
    ]);
  });

  it("ends both bases at the same profit once everything is paid, except for open invoices", async () => {
    const total = async (basis: string) =>
      Number(
        await b.value(
          `select sum(case type when 'income' then amount_minor else -amount_minor end)::text
           from {s}.profit_by('2000-01-01', '2999-01-01', $1, '{}')`,
          [basis],
        ),
      );
    // Open: 66.67 US dollars and 555.55 Liberian dollars at 187.5, which is 2.96.
    expect((await total("billed")) - (await total("paid"))).toBe(6_667 + 296);
  });

  it("gives every invoice the state it had", async () => {
    const state = async (name: string) =>
      b.value(`select status from {s}.sales_invoices where id = $1`, [invoices[name]]);
    expect(await state("part")).toBe("partially_paid");
    expect(await state("open")).toBe("issued");
    expect(await state("free")).toBe("paid");
    expect(await state("gone")).toBe("void");
    expect(
      await b.value(
        `select count(*)::int from {s}.sales_invoices where status = 'draft' and number is null`,
      ),
    ).toBe(1);
  });
});

describe("a move that cannot be right", () => {
  it("stops, saves nothing and says which figure differs", async () => {
    const b = await before("finbad");
    await b.rows(`insert into {s}.settings (org_name, base_currency) values ('Bad', 'USD')`);
    const account = await b.value(
      `insert into {s}.accounts (name, type, currency, opened_on) values ('Cash', 'cash', 'USD', '2026-01-01') returning id`,
    );
    const category = await b.value(
      `insert into {s}.categories (name, type) values ('Sales', 'income') returning id`,
    );
    const customer = await b.value(
      `insert into {s}.counterparties (name, type) values ('K', 'customer') returning id`,
    );
    const inv = await b.value(
      `insert into {s}.invoices (party_type, party_id, currency) values ('counterparty', $1, 'USD') returning id`,
      [customer],
    );
    await b.rows(
      `insert into {s}.invoice_lines (invoice_id, description, unit_amount_minor, amount_minor) values ($1, 'x', 1000, 1000)`,
      [inv],
    );
    await b.rows(`select {s}.issue_invoice($1)`, [inv]);
    // A payment somebody wrote past the functions, without its money.
    await b.rows(`select * from {s}.record_payment($1, $2, 400, 'USD', 'cash')`, [
      randomUUID(),
      inv,
    ]);
    await b.rows(`select {s}.record_transaction($1, 'income', $4, $2, 100, $3)`, [
      randomUUID(),
      account,
      category,
      day(),
    ]);
    await expect(b.move()).rejects.toThrow(
      /figures differ after moving over[\s\S]*paid of an invoice/,
    );
    expect(await b.value(`select to_regclass('{s}.journal_entries')::text`)).toBeNull();
    expect(await b.value(`select count(*)::int from {s}.transactions`)).toBe(1);
  });

  it("asks for a rate when there is none for another currency", async () => {
    const b = await before("finrate");
    await b.rows(`insert into {s}.settings (org_name, base_currency) values ('Rate', 'USD')`);
    await b.rows(
      `insert into {s}.accounts (name, type, currency, opening_balance_minor, opened_on) values ('Mobile', 'mobile_money', 'LRD', 100, '2026-01-01')`,
    );
    await expect(b.move()).rejects.toThrow(/Save an exchange rate for LRD first/);
  });
});

describe("a schema without entries", () => {
  it("has nothing to move and waits for its first steps", async () => {
    const b = await before("finnew");
    await b.rows(`insert into {s}.settings (org_name, base_currency) values ('New', 'USD')`);
    await b.move();
    expect(await b.value(`select count(*)::int from {s}.business`)).toBe(0);
    await b.rows(`select {s}.start_books('shop', 'LR', 'USD', 'Africa/Monrovia', 1, '2026-01-01')`);
    expect(
      await b.value(`select count(*)::int from {s}.chart_accounts where everyday`),
    ).toBeGreaterThan(20);
  });
});
