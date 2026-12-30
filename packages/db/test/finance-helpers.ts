// A small business for the database tests of Corex Finance: every role, books that have
// started, and a clock the test can move.
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { expect } from "vitest";
import { migrateSchema } from "../src/migrations.ts";
import {
  asUser,
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const PEOPLE = {
  owner: "owner",
  admin: "admin",
  accountant: "accountant",
  staff: "staff",
  staff2: "staff",
  auditor: "auditor",
  /** Signed in, but not a member of this business. */
  outsider: null,
} as const;
export type Person = keyof typeof PEOPLE;
export const EVERYBODY = Object.keys(PEOPLE) as Person[];
export type Row = Record<string, unknown>;

/** Friday 15 January 2027, 14:20 in Monrovia (which is UTC). */
export const NOW = "2027-01-15 14:20+00";

type Start = {
  kind?: string;
  country?: string;
  currency?: string;
  timeZone?: string;
  firstMonth?: number;
  start?: string;
};

export async function openBusiness(prefix: string, start: Start = {}) {
  const sql = testDb();
  // "At the same moment" needs several connections; they open when they are first used.
  const others = Array.from({ length: 10 }, () => testDb());
  let turn = 0;
  const keys = localKeys();
  const s = uniqueSchema(prefix);
  await migrateSchema(sql, s, "finance");
  await sql.unsafe(
    `insert into ${s}.settings (org_name, base_currency) values ('Test Traders', 'USD');
     create table ${s}.test_clock (at timestamptz not null);
     alter table ${s}.test_clock enable row level security;
     revoke all on ${s}.test_clock from authenticated, service_role;
     insert into ${s}.test_clock values ('${NOW}');
     create or replace function ${s}.clock() returns timestamptz
       language sql stable security definer set search_path = '' as $$
         select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, at)
         from ${s}.test_clock $$;`,
  );
  const users = {} as Record<Person, string>;
  await Promise.all(
    EVERYBODY.map(async (who) => {
      users[who] = await createTestUser(keys, testEmail(`fin-${who}`), "Test@2026pass");
    }),
  );
  for (const who of EVERYBODY) {
    const role = PEOPLE[who];
    if (role)
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[who], role, who],
      );
  }

  const as = <T>(who: Person, fn: (tx: TransactionSql) => Promise<T>) =>
    asUser(sql, users[who], fn);
  /** The same, on a connection of its own. */
  const meanwhile = <T>(who: Person, fn: (tx: TransactionSql) => Promise<T>) =>
    asUser(others[turn++ % others.length] as Sql, users[who], fn);
  /** Rows of a query as the server itself (`{s}` is the schema). */
  const rows = <T extends Row = Row>(query: string, params: unknown[] = []) =>
    sql.unsafe<T[]>(query.replaceAll("{s}", s), params as never[]);
  const value = async <T = string>(query: string, params: unknown[] = []): Promise<T> => {
    const [row] = await rows(query, params);
    return (row ? Object.values(row)[0] : undefined) as T;
  };
  /** One function as a person: `call("owner", "use_currency", ["LRD", true])`. */
  const call = async <T = unknown>(who: Person, fn: string, args: unknown[] = []): Promise<T> =>
    as(who, async (tx) => {
      const marks = args.map((_a, i) => `$${i + 1}`).join(", ");
      const [row] = await tx.unsafe<Row[]>(`select ${s}.${fn}(${marks}) as v`, args as never[]);
      return row?.v as T;
    });
  const setClock = (at: string) => rows("update {s}.test_clock set at = $1::timestamptz", [at]);

  const startBooks = (o: Start = {}) => {
    const v = { ...start, ...o };
    return call("owner", "start_books", [
      v.kind ?? "shop",
      v.country ?? "LR",
      v.currency ?? "USD",
      v.timeZone ?? "Africa/Monrovia",
      v.firstMonth ?? 1,
      v.start ?? "2026-01-01",
    ]);
  };
  await startBooks();

  const account = (key: string) => value(`select id from {s}.chart_accounts where key = $1`, [key]);
  /** Books an entry the way the functions of the documents do. */
  const book = async (
    lines: Row[],
    o: { date?: string; kind?: string; id?: string; source?: string; db?: Sql } = {},
  ): Promise<string> => {
    const [row] = await (o.db ?? sql).unsafe<{ id: string }[]>(
      `select ${s}.book($1, $2, $3, $4::text::jsonb) as id`,
      [
        o.date ?? "2026-12-01",
        o.source ?? "test",
        o.id ?? randomUUID(),
        JSON.stringify(lines, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)),
      ],
    );
    return row?.id ?? "";
  };

  const close = async () => {
    // Whatever a test did, the reports of its books must be right.
    const [days] = await rows<{ first: string | null; last: string }>(
      `select min(entry_date)::text as first, max(entry_date)::text as last from {s}.journal_lines`,
    );
    const wrong =
      days?.first &&
      (await checkReports({ rows }, days.first, days.last).then(
        () => null,
        (e: unknown) => e,
      ));
    await dropSchemas(sql, s);
    await deleteTestUsers(keys, ...Object.values(users));
    await Promise.all([sql, ...others].map((c) => c.end()));
    if (wrong) throw wrong as Error;
  };
  return {
    sql,
    others,
    s,
    users,
    keys,
    as,
    meanwhile,
    rows,
    value,
    call,
    setClock,
    startBooks,
    account,
    book,
    close,
  };
}
export type Business = Awaited<ReturnType<typeof openBusiness>>;

/**
 * What must be true of the reports on every day (FIN-73 to FIN-82): the balance sheet is in balance and has
 * the profit of the profit and loss, the open invoices and bills make their accounts, the cash flow ends at
 * the money there is, sales by customer and by product make the sales, and every number is the sum of the
 * entries behind it.
 */
export async function checkReports(b: Pick<Business, "rows">, from: string, to: string) {
  const wrong = await b.rows(
    `with days as (
       select d as day, {s}.year_start(d) as first from (
         select entry_date from {s}.journal_lines union select unnest(array[$1::date, $2::date])
         union select m::date from generate_series(date_trunc('year', $1::date), $2::date, interval '1 month') m
       ) x (d) where d between $1::date and $2::date
     ),
     sums as (
       select d.day, d.first,
         sum(x.balance) as all_accounts,
         coalesce(-sum(x.balance) filter (where c.type in ('income', 'cost')), 0) as profit,
         coalesce(sum(x.balance) filter (where c.section = 'money'), 0) as money,
         coalesce(sum(x.balance) filter (where c.key = 'customers'), 0) as customers,
         coalesce(-sum(x.balance) filter (where c.key = 'suppliers'), 0) as suppliers,
         coalesce(-sum(x.balance) filter (where c.type = 'income' and c.section = 'sales'), 0) as sales
       from days d
       left join lateral {s}.balances_on(d.day) x on true
       left join {s}.chart_accounts c on c.id = x.account_id
       group by d.day, d.first
     )
     select s.day::text, w.what, w.expected::text, w.found::text from sums s
     cross join lateral (values
       ('two sides', 0, coalesce(s.all_accounts, 0)),
       ('profit', s.profit, (select coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0)
         from {s}.profit_and_loss(s.first, s.day, 'billed') x join {s}.chart_accounts c on c.id = x.account_id)),
       ('open invoices', s.customers, (select coalesce(sum(x.open_base), 0) from {s}.open_on(s.day, 'customer') x)),
       ('open bills', s.suppliers, (select coalesce(sum(x.open_base), 0) from {s}.open_on(s.day, 'supplier') x)),
       ('money', s.money, (select coalesce(sum(x.amount), 0) from {s}.cash_flow($1::date, s.day) x)
         + (select coalesce(sum(x.balance), 0) from {s}.balances_on($1::date - 1) x
            join {s}.chart_accounts c on c.id = x.account_id and c.section = 'money')),
       ('sales by customer', s.sales, (select coalesce(sum(x.amount), 0) from {s}.sales_by(s.first, s.day, 'billed', 'contact') x)),
       ('sales by product', s.sales, (select coalesce(sum(x.amount), 0) from {s}.sales_by(s.first, s.day, 'billed', 'item') x))
     ) w (what, expected, found)
     where w.expected <> w.found order by s.day limit 10`,
    [from, to],
  );
  expect(wrong).toEqual([]);

  const behind = await b.rows(
    `with first as (select {s}.year_start($1::date) as day),
     numbers as (
       select 'profit' as report, x.account_id as id, y.basis, null as part, x.amount
       from first, (values ('billed'), ('paid')) y (basis), {s}.profit_and_loss(first.day, $1::date, y.basis) x
       union all
       select 'balance', x.account_id, 'billed', null, x.balance * case when c.type in ('asset', 'cost') then 1 else -1 end
       from {s}.balances_on($1::date) x join {s}.chart_accounts c on c.id = x.account_id
       union all
       select 'cash', x.account_id, 'billed', x.part, x.amount from first, {s}.cash_flow(first.day, $1::date) x
       union all
       select y.side || 's', x.document_id, 'billed', null, x.open_base
       from (values ('customer'), ('supplier')) y (side), {s}.open_on($1::date, y.side) x
       union all
       select 'sales_' || case y.by when 'item' then 'item' else 'customer' end, x.id, z.basis, null, x.amount
       from first, (values ('item'), ('contact')) y (by), (values ('billed'), ('paid')) z (basis),
         {s}.sales_by(first.day, $1::date, z.basis, y.by) x
     )
     select n.*, e.amount as found from numbers n cross join first
     cross join lateral (select coalesce(sum(x.amount), 0) as amount
       from {s}.entries_behind(n.report, n.id, first.day, $1::date, n.basis, n.part) x) e
     where n.amount <> e.amount limit 10`,
    [to],
  );
  expect(behind).toEqual([]);

  // Paid and billed differ by exactly what the report says.
  const [gap] = await b.rows(
    `select billed - invoices_billed + bills_billed - rates + invoices_paid - bills_paid - paid as gap
     from {s}.basis_difference($1::date, $2::date)`,
    [from, to],
  );
  expect(Number(gap?.gap)).toBe(0);
  // The ledger has every account at the balance of the trial balance.
  expect(
    await b.rows(
      `select coalesce(x.account_id, y.account_id) as id from {s}.ledger_accounts($1::date, $2::date) x
       full join {s}.balances_on($2::date) y on y.account_id = x.account_id
       where coalesce(x.after, 0) <> coalesce(y.balance, 0)`,
      [from, to],
    ),
  ).toEqual([]);
}
