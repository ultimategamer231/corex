// A small business for the database tests of Corex Finance: every role, books that have
// started, and a clock the test can move.
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { expect } from "vitest";
import {
  type Answer,
  type Docs,
  EMPTY,
  joinDocs,
  type Month,
  readAnswer,
} from "../../../apps/finance/lib/books/copy.ts";
import { type Figures, figures } from "../../../apps/finance/lib/books/figures.ts";
import { addSums, noSums, type Sums } from "../../../apps/finance/lib/books/sums.ts";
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

  // The tests move the clock by years; the last day of a reader has tests of its own.
  await sql.unsafe(`update ${s}.readers set until = '2100-01-01'`);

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

  /** `copy`: false for amounts so large that no device could add them up. */
  const close = async ({ copy = true } = {}) => {
    // Whatever a test did, the reports of its books must be right.
    const [days] = await rows<{ first: string | null; last: string }>(
      `select min(entry_date)::text as first, max(entry_date)::text as last from {s}.journal_lines`,
    );
    const wrong =
      days?.first &&
      (await checkReports({ rows }, days.first, days.last)
        .then(() =>
          copy ? checkCopy({ rows, call, value }, days.first ?? "", days.last) : undefined,
        )
        .then(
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

  // FIN-53: every account added up over its projects, or over its branches, is the account of the whole business;
  // and each of those figures is the sum of the entries behind it.
  const parts = await b.rows(
    `with ways as (select x.basis, y.by from (values ('billed'), ('paid')) x (basis), (values ('project'), ('branch')) y (by)),
     parts as (
       select w.basis, w.by, p.place_id, p.account_id, p.amount from ways w, {s}.profit_by_place($1::date, $2::date, w.basis, w.by) p
     )
     select 'whole' as what, w.basis, w.by, x.account_id, x.amount::text, null as found from ways w
     cross join lateral {s}.profit_and_loss($1::date, $2::date, w.basis) x
     where x.amount <> coalesce((select sum(p.amount) from parts p where p.basis = w.basis and p.by = w.by and p.account_id = x.account_id), 0)
     union all
     select 'entries', p.basis, p.by, p.account_id, p.amount::text, e.amount::text from parts p
     cross join lateral (select coalesce(sum(x.amount), 0) as amount
       from {s}.entries_of_place(p.by, p.place_id, p.account_id, $1::date, $2::date, p.basis) x) e
     where not exists (select 1 from {s}.branches d where d.parent_id = p.place_id) and p.amount <> e.amount
     limit 10`,
    [from, to],
  );
  expect(parts).toEqual([]);

  // Paid and billed differ by exactly what the report says.
  const [gap] = await b.rows(
    `select billed - invoices_billed + bills_billed + salaries_billed + spread - rates - grants
       + invoices_paid - bills_paid - salaries_paid - paid as gap
     from {s}.basis_difference($1::date, $2::date)`,
    [from, to],
  );
  expect(Number(gap?.gap)).toBe(0);
  // FIN-54: the list of stock is worth what the ledger says, on every day; nothing is worth something without being there.
  expect(
    await b.rows(
      `with days as (select distinct entry_date as day from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id
         and c.key = 'items_in_stock' join {s}.journal_entries e using (entry_date))
       select d.day::text, x.list::text, y.ledger::text from days d
       cross join lateral (select coalesce(sum(v.amount), 0) as list from {s}.stock_values v where v.entry_date <= d.day) x
       cross join lateral (select coalesce(sum(z.balance), 0) as ledger from {s}.balances_on(d.day) z
         join {s}.chart_accounts c on c.id = z.account_id and c.key = 'items_in_stock') y
       where x.list <> y.ledger
       union all
       select n.item_id::text, n.value_minor::text, x.value::text from {s}.stock_now n
       cross join lateral (select coalesce(sum(v.amount), 0) as value from {s}.stock_values v where v.item_id = n.item_id) x
       cross join lateral (select coalesce(sum(m.quantity), 0) as quantity from {s}.stock_moves m where m.item_id = n.item_id) q
       where n.value_minor <> x.value or n.quantity <> q.quantity or (n.quantity = 0 and n.value_minor <> 0)
         or (n.quantity > 0 and n.value_minor < 0) or (n.quantity < 0 and n.value_minor > 0)
       limit 10`,
    ),
  ).toEqual([]);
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

/** The books as a device has them (lib/books/copy.ts), fetched in pieces of `limit` entries. */
export async function copyOf(
  { rows, call }: Pick<Business, "rows" | "call">,
  limit = 40,
): Promise<Figures> {
  const secret = randomUUID().repeat(2);
  await rows(`update {s}.device_rules set most = 99 where id`);
  await rows(`insert into {s}.devices (name, series, secret_hash, asked_name, answered_at)
    values ('Copy', {s}.free_series(), {s}.secret_hash('${secret}'), 'test', now())`);
  let book = EMPTY;
  const months = new Map<string, Month>();
  const sums = new Map<string, Sums>();
  const docs = new Map<string, Docs>();
  for (;;) {
    const answer = await call<Answer>("accountant", "books_since", [secret, book.last, limit]);
    const news = readAnswer(book, answer);
    for (const [m, list] of news.months) months.set(m, [...(months.get(m) ?? []), ...list]);
    for (const [m, sum] of news.sums) {
      const all = sums.get(m) ?? noSums();
      addSums(all, sum);
      sums.set(m, all);
    }
    for (const [m, some] of news.docs) docs.set(m, joinDocs(docs.get(m) ?? {}, some));
    book = news.overview;
    if (book.last >= answer.last) break;
  }
  const names = async (table: string) =>
    new Map(
      (await rows<{ id: string; name: string }>(`select id, name from {s}.${table}`)).map((r) => [
        r.id,
        r.name,
      ]),
    );
  return figures({
    book,
    month: (m) => Promise.resolve(months.get(m) ?? []),
    sums: (m) => Promise.resolve(sums.get(m) ?? noSums()),
    docs: (m) => Promise.resolve(docs.get(m) ?? {}),
    contacts: await names("counterparties"),
    items: await names("items"),
  });
}

/**
 * FIN-39: a device without internet shows the same figures as the server, to the cent, in every
 * report, for whole years, for days in the middle of a month and for every account.
 */
export async function checkCopy(
  b: Pick<Business, "rows" | "call" | "value">,
  from: string,
  to: string,
) {
  const copy = await copyOf(b);
  const day = (d: string, n: number) =>
    new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
  const middle = day(from, Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000 / 2));
  const numbers = (list: Row[]) =>
    list.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [
          k,
          k !== "number" && k !== "memo" && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)
            ? Number(v)
            : v,
        ]),
      ),
    );
  const sorted = (list: unknown[]) => list.map((r) => JSON.stringify(r)).sort();
  const same = async (what: string, query: string, params: unknown[], own: Promise<Row[]>) => {
    const theirs = numbers(await b.rows(query, params));
    const keys = (r: Row) => Object.fromEntries(Object.entries(r).sort());
    expect(sorted((await own).map(keys)), what).toEqual(sorted(theirs.map(keys)));
  };
  const pairs = (map: Map<string, number>, name: string) =>
    [...map].map(([account_id, n]) => ({ account_id, [name]: n }));
  const accounts = await b.rows<{ id: string; section: string }>(
    `select c.id, c.section from {s}.chart_accounts c
     where exists (select 1 from {s}.journal_lines l where l.account_id = c.id)`,
  );
  const contacts = await b.rows<{ id: string }>(
    `select distinct contact_id as id from {s}.journal_lines where contact_id is not null order by 1 limit 12`,
  );
  for (const p of [
    { from, to },
    { from: middle, to },
    { from: day(from, 9), to: day(middle, 3) },
    { from: `${middle.slice(0, 7)}-01`, to: middle },
  ]) {
    const both = [p.from, p.to];
    const name = `${p.from} to ${p.to}`;
    for (const basis of ["billed", "paid"] as const) {
      await same(
        `profit ${basis} ${name}`,
        `select * from {s}.profit_and_loss($1::date, $2::date, $3)`,
        [...both, basis],
        copy.profitAndLoss(p, basis).then((m) => pairs(m, "amount")),
      );
      for (const by of ["contact", "item"] as const)
        await same(
          `sales by ${by} ${basis} ${name}`,
          `select id, name, case when $3 = 'billed' then quantity end as quantity, amount
           from {s}.sales_by($1::date, $2::date, $3, $4)`,
          [...both, basis, by],
          copy.salesBy(p, basis, by),
        );
      await same(
        `months ${basis} ${name}`,
        `select to_char(month, 'YYYY-MM') as month,
           coalesce(sum(amount_minor) filter (where type = 'income'), 0) as income,
           coalesce(sum(amount_minor) filter (where type = 'cost'), 0) as costs
         from {s}.profit_by($1::date, $2::date, $3, array['month']) group by month
         having sum(amount_minor) filter (where type = 'income') <> 0 or sum(amount_minor) filter (where type = 'cost') <> 0`,
        [...both, basis],
        copy
          .profitMonths(p, basis)
          .then((all) => all.filter((m) => m.income !== 0 || m.costs !== 0)),
      );
    }
    await same(
      `two bases ${name}`,
      `select * from {s}.basis_difference($1::date, $2::date)`,
      both,
      copy.basisDifference(p).then((d) => [d]),
    );
    await same(
      `year end ${name}`,
      `select * from {s}.year_end_amounts($1::date, $2::date)`,
      both,
      copy.yearEndAmounts(p).then((m) => pairs(m, "amount")),
    );
    await same(
      `balances ${p.to}`,
      `select * from {s}.balances_on($1::date)`,
      [p.to],
      copy.balancesOn(p.to).then((m) => pairs(m, "balance")),
    );
    await same(
      `cash flow ${name}`,
      `select * from {s}.cash_flow($1::date, $2::date)`,
      both,
      copy.cashFlow(p),
    );
    await same(
      `tax ${name}`,
      `select * from {s}.tax_summary($1::date, $2::date)`,
      both,
      copy.taxSummary(p),
    );
    await same(
      `ledger ${name}`,
      `select * from {s}.ledger_accounts($1::date, $2::date)
       where before <> 0 or debit <> 0 or credit <> 0`,
      both,
      copy
        .ledgerAccounts(p)
        .then((all) => [...all].map(([account_id, r]) => ({ account_id, ...r }))),
    );
    for (const side of ["customer", "supplier"] as const)
      await same(
        `open ${side} ${p.to}`,
        // Every invoice and bill has its document; only a test books a debt without one.
        `select document_id, contact_id, contact, case when issued is not null then number end as number, issued::text,
           due::text, late, currency, open_minor, open_base
         from {s}.open_on($1::date, $2) where document_id is not null`,
        [p.to, side],
        copy.openOn(p.to, side),
      );
    for (const { id } of contacts)
      for (const side of ["customer", "supplier"] as const)
        await same(
          `statement of the ${side} ${id} ${name}`,
          `select currency, line, entry_date::text as date, source_kind as what, what as memo, charged, paid, open
           from {s}.contact_statement($1, $2::date, $3::date, $4)`,
          [id, ...both, side],
          copy.contactStatement(id, p, side),
        );
    for (const { id, section } of accounts) {
      await same(
        `lines of ${id} ${name}`,
        `select x.line, x.entry_no as entry, x.entry_date::text as date, x.source_kind as what, x.memo, x.contact, x.debit,
           x.credit, x.balance from {s}.ledger_lines($1, $2::date, $3::date) x`,
        [id, ...both],
        copy.ledgerLines(id, p),
      );
      if (section === "money")
        await same(
          `statement of ${id} ${name}`,
          `select x.line, e.entry_no as entry, x.entry_date::text as date, x.kind, x.source_kind as what, x.other_side,
             x.contact, x.memo, x.money_in, x.money_out, x.balance
           from {s}.account_statement($1, $2::date, $3::date) x left join {s}.journal_entries e on e.id = x.entry_id`,
          [id, ...both],
          copy.accountStatement(id, p),
        );
    }
    // What stands behind each number, with the entries themselves.
    const behind = async (report: string, id: string | null, basis: string, part: string | null) =>
      same(
        `behind ${report} ${id} ${basis} ${part} ${name}`,
        `select entry_no as entry, amount from {s}.entries_behind($1, $2, $3::date, $4::date, $5, $6)`,
        [report, id, ...both, basis, part],
        copy
          .entriesBehind(report, id, p, basis as "billed" | "paid", part)
          .then((all) => all.map(({ entry, amount }) => ({ entry, amount }))),
      );
    for (const basis of ["billed", "paid"] as const) {
      for (const id of (await copy.profitAndLoss(p, basis)).keys())
        await behind("profit", id, basis, null);
      for (const by of ["contact", "item"] as const)
        for (const { id } of await copy.salesBy(p, basis, by))
          await behind(`sales_${by === "item" ? "item" : "customer"}`, id, basis, null);
    }
    for (const id of (await copy.balancesOn(p.to)).keys()) {
      await behind("balance", id, "billed", null);
      await behind("balance", id, "billed", "without_year_end");
    }
    for (const c of await copy.cashFlow(p)) await behind("cash", c.account_id, "billed", c.part);
    for (const side of ["customer", "supplier"] as const)
      for (const o of await copy.openOn(p.to, side))
        await behind(`${side}s`, o.document_id, "billed", null);
  }
}
