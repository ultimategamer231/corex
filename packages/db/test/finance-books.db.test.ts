// Corex Finance, the ledger (docs/finance-plan.md, block F1): FIN-09, FIN-10, FIN-14 to
// FIN-16, FIN-64 and FIN-65.
import { randomUUID } from "node:crypto";
import { ALL_CURRENCIES, convertAmount, splitAmount } from "@corex/core/money-any";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, EVERYBODY, NOW, openBusiness, type Row } from "./finance-helpers.ts";

let b: Business;
beforeAll(async () => {
  b = await openBusiness("finbooks");
});
afterAll(() => b.close());

/** A small generator, so a failure can be repeated. */
function random(seed: number) {
  let x = seed;
  const next = () => (x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
  return {
    next,
    int: (from: number, to: number) => from + Math.floor(next() * (to - from + 1)),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T,
  };
}

describe("FIN-15 any currency, FIN-16 the last cent", () => {
  it("knows the same currencies as the code", async () => {
    const list = await b.rows(
      "select code, decimals, name, symbol from {s}.currencies order by code",
    );
    const code = [...ALL_CURRENCIES].sort((x, y) => (x.code < y.code ? -1 : 1));
    expect(list.map((r) => ({ ...r }))).toEqual(code.map((c) => ({ ...c })));
  });

  it("changes amounts exactly like the code does", async () => {
    const r = random(7);
    const cases = Array.from({ length: 5_000 }, () => ({
      minor: r.int(-1, 1) * r.int(0, 500_000),
      from: r.pick(["LRD", "JPY", "KWD", "EUR", "GNF"]),
      to: r.pick(["USD", "JPY", "KWD", "XOF"]),
      rate: (r.int(1, 9_999_999) / 10 ** r.int(0, 6)).toFixed(6),
      divides: r.next() < 0.5,
    }));
    const got = await b.rows<{ v: string }>(
      `select {s}.convert_minor((c->>'minor')::bigint, c->>'from', c->>'to',
         (c->>'rate')::numeric, (c->>'divides')::boolean)::text as v
       from jsonb_array_elements($1::text::jsonb) with ordinality x (c, n) order by n`,
      [JSON.stringify(cases)],
    );
    expect(got.map((g) => g.v)).toEqual(
      cases.map((c) => convertAmount(c.minor, c.from, c.to, c).toString()),
    );
  });

  // Both sides make the same splits from the same numbers and add them up in the same way,
  // so a million of them can be compared without sending them back and forth.
  it("divides a million random amounts exactly like the code does", async () => {
    const splits = Number(process.env.FINANCE_SPLITS ?? 1_000_000);
    const step = splits / 10;
    const mod = 2147483647n;
    const at = (i: bigint, k: bigint) => (i * (7919n + k * 104729n) + k * 15485863n) % mod;
    const ours: string[] = [];
    for (let part = 0; part < 10; part++) {
      let sum = 0n;
      for (let i = BigInt(part * step + 1); i <= BigInt((part + 1) * step); i++) {
        const total = at(i, 1n) - 1073741823n;
        const weights = [2n, 3n, 4n, 5n].slice(0, Number(i % 4n) + 1).map((k) => at(i, k) + 1n);
        splitAmount(total, weights).forEach((p, n) => {
          sum += p * BigInt(n + 1) * ((i % 97n) + 1n);
        });
      }
      ours.push(sum.toString());
    }
    const theirs = await Promise.all(
      ours.map(async (_x, part) => {
        const db = b.others[part % 4] as typeof b.sql;
        const [row] = await db.unsafe<{ v: string }[]>(
          `with n as (
             select i, (i * 112648 + 15485863) % 2147483647 - 1073741823 as total,
               array[
                 (i * 217377 + 30971726) % 2147483647 + 1, (i * 322106 + 46457589) % 2147483647 + 1,
                 (i * 426835 + 61943452) % 2147483647 + 1, (i * 531564 + 77429315) % 2147483647 + 1
               ]::numeric[] as w
             from generate_series($1::bigint, $2::bigint) i
           )
           select sum(p.v::numeric * p.k * (i % 97 + 1))::text as v
           from n, unnest(${b.s}.split_minor(n.total, n.w[1:(i % 4 + 1)::int])) with ordinality p (v, k)`,
          [part * step + 1, (part + 1) * step],
        );
        return row?.v;
      }),
    );
    expect(theirs).toEqual(ours);
  }, 120_000);

  it.each([
    ["JPY", 0],
    ["USD", 2],
    ["KWD", 3],
  ])("keeps books in %s, also with the largest amount", async (currency) => {
    const other = await openBusiness("finany", { currency });
    try {
      const max = 9_007_199_254_740_991n;
      const sales = await other.account("sales");
      const owed = await other.account("customers");
      const id = await other.book([
        { account: owed, debit: max },
        { account: sales, credit: max },
      ]);
      expect(
        await other.value(
          "select sum(base_debit_minor)::text from {s}.journal_lines where entry_id = $1",
          [id],
        ),
      ).toBe(max.toString());
      await expect(
        other.book([
          { account: owed, debit: max + 1n },
          { account: sales, credit: max + 1n },
        ]),
      ).rejects.toThrow();
      // The same price in three currencies with their own decimals.
      const three = await other.book([
        { account: owed, debit: 1000, currency: "JPY", rate: "0.5" },
        { account: owed, debit: 1000, currency: "GBP", rate: "2" },
        { account: owed, debit: 1000, currency: "OMR", rate: "2" },
        { key: "opening", credit: 500, currency: "JPY", rate: "0.5" },
        { key: "opening", credit: 500, currency: "JPY", rate: "0.5" },
        { key: "sales", credit: 1000, currency: "GBP", rate: "2" },
        { key: "sales", credit: 1000, currency: "OMR", rate: "2" },
      ]);
      expect(three).not.toBe("");
    } finally {
      // Twice the largest amount is more than any device can add up.
      await other.close({ copy: false });
    }
  });
});

/** A gift for one purpose, written straight into the table. */
const grant = () =>
  b.value(
    `insert into {s}.grants (id, kind, name, currency, income_account_id)
     select gen_random_uuid(), 'gift', gen_random_uuid()::text, 'USD', id from {s}.chart_accounts where key = 'sales'
     returning id`,
  );

describe("FIN-09 both sides are equal", () => {
  it("books thousands of random documents, always equal and complete", async () => {
    const r = random(42);
    const keys = ["customers", "suppliers", "sales", "rounding", "other_costs", "tax_collected"];
    await b.rows("select {s}.grant_accounts()");
    const grants = [null, await grant(), await grant()];
    const accounts = await Promise.all(keys.map((k) => b.account(k)));
    const documents = Array.from({ length: 3_000 }, () => {
      const [currency, rate, divides] = r.pick([
        ["USD", "1", false],
        ["LRD", (r.int(18_000, 20_000) / 100).toString(), true],
        ["JPY", "0.0067", false],
        ["KWD", "3.2541", false],
      ] as const);
      const lines: Row[] = [];
      // For each grant both sides have the same total, each in parts of its own.
      for (const grant of grants.slice(0, r.int(1, 3))) {
        const total = r.int(1, 5_000_000);
        for (const side of ["debit", "credit"]) {
          const parts = splitAmount(
            total,
            Array.from({ length: r.int(1, 4) }, () => r.int(1, 1000)),
          );
          for (const p of parts)
            if (p > 0n)
              lines.push({
                account: r.pick(accounts),
                [side]: Number(p),
                currency,
                rate,
                divides,
                grant,
              });
        }
      }
      return lines;
    });
    expect(accounts.filter((id) => typeof id !== "string")).toEqual([]);
    const saved = await b.rows<{ id: string }>(
      `select {s}.book('2026-06-01'::date + (n % 28)::int, 'test', gen_random_uuid(), d) as id
       from jsonb_array_elements($1::text::jsonb) with ordinality x (d, n)`,
      [JSON.stringify(documents)],
    );
    expect(saved).toHaveLength(3_000);
    expect(
      await b.value(
        `select count(*)::int from (
           select 1 from {s}.journal_lines group by entry_id, grant_id
           having sum(base_debit_minor) <> sum(base_credit_minor)) x`,
      ),
    ).toBe(0);
    // Every amount of the documents is in the books, beside what the grants add themselves.
    const total = documents.flat().reduce((sum, l) => sum + Number(l.debit ?? 0), 0);
    expect(
      Number(
        await b.value(
          "select sum(debit_minor)::text from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id where e.source_kind = 'test' and l.entry_date between '2026-06-01' and '2026-06-28' and l.document_id is null and not exists (select 1 from {s}.chart_accounts c where c.id = l.account_id and c.key = 'grants_between')",
        ),
      ),
    ).toBe(total);
    // Each one with a grant works out its money again: 0.02 seconds, a minute for all on a slow computer.
  }, 180_000);

  /** Writes rows into the tables without the booking function, as the owner of the database. */
  const write = (lines: Row[], date = "2026-12-02") =>
    b.sql.begin(async (tx) => {
      const id = randomUUID();
      await tx.unsafe(
        `insert into ${b.s}.journal_entries (id, entry_no, entry_date, source_kind, source_id)
         values ($1, ${b.s}.next_number('journal'), $2, 'test', gen_random_uuid())`,
        [id, date],
      );
      for (const [i, l] of lines.entries())
        await tx.unsafe(
          `insert into ${b.s}.journal_lines (entry_id, line_no, entry_date, account_id, currency,
             debit_minor, credit_minor, base_debit_minor, base_credit_minor, grant_id)
           values ($1, $2, $3, $4, 'USD', $5, $6, $5, $6, $7)`,
          [
            id,
            i + 1,
            date,
            (l.account ?? null) as string,
            Number(l.debit ?? 0),
            Number(l.credit ?? 0),
            (l.grant ?? null) as string | null,
          ],
        );
      return id;
    });

  it("refuses an entry that is one cent off, even written by the server itself", async () => {
    const sales = await b.account("sales");
    const owed = await b.account("customers");
    await expect(
      write([
        { account: owed, debit: 1001 },
        { account: sales, credit: 1000 },
      ]),
    ).rejects.toThrow(/not equal: 1001 and 1000/);
    await expect(write([{ account: owed, debit: 5 }])).rejects.toThrow(/at least two lines/);
    await expect(write([])).rejects.toThrow(/at least two lines/);
    await expect(
      write([
        { account: owed, debit: 1000 },
        { account: sales, credit: 1000 },
      ]),
    ).resolves.toBeTruthy();
    await expect(
      b.book([
        { account: owed, debit: 1001 },
        { account: sales, credit: 1000 },
      ]),
    ).rejects.toThrow(/not equal/);
  });

  it("FIN-64 refuses an entry that is equal in total but not for one grant", async () => {
    const sales = await b.account("sales");
    const owed = await b.account("customers");
    const [one, two] = [await grant(), await grant()];
    await expect(
      write([
        { account: owed, debit: 1000, grant: one },
        { account: sales, credit: 1000, grant: two },
      ]),
    ).rejects.toThrow(/not equal/);
    await expect(
      write([
        { account: owed, debit: 1000, grant: one },
        { account: sales, credit: 1000 },
      ]),
    ).rejects.toThrow(/not equal/);
    await expect(
      write([
        { account: owed, debit: 1000, grant: one },
        { account: sales, credit: 1000, grant: one },
        { account: owed, debit: 30 },
        { account: sales, credit: 30 },
      ]),
    ).resolves.toBeTruthy();
  });

  it("adds nothing to an entry that is booked, not even two equal lines", async () => {
    const owed = await b.account("customers");
    const id = await b.book([
      { key: "customers", debit: 700 },
      { key: "sales", credit: 700 },
    ]);
    await expect(
      b.rows(
        `insert into {s}.journal_lines (entry_id, line_no, entry_date, account_id, currency, debit_minor, base_debit_minor)
         values ($1, 9, '2026-12-01', $2, 'USD', 5, 5)`,
        [id, owed],
      ),
    ).rejects.toThrow(/Nothing can be added/);
  });

  it("keeps an amount in the main currency at one value, and an account in its currency", async () => {
    await expect(
      b.book([
        { key: "customers", debit: 700, base: 699 },
        { key: "sales", credit: 699 },
      ]),
    ).rejects.toThrow(/one value/);
    await b.rows(
      `insert into {s}.chart_accounts (code, name, type, section, cash_flow, currency)
       values ('1099', 'Box in LRD', 'asset', 'money', 'money', 'LRD')`,
    );
    const box = await b.value("select id from {s}.chart_accounts where code = '1099'");
    await expect(
      b.book([
        { account: box, debit: 700 },
        { key: "sales", credit: 700 },
      ]),
    ).rejects.toThrow(/kept in LRD/);
    // Only its value changes, for example at the end of a month.
    await b.book([
      { account: box, currency: "LRD", side: "debit", base: 12 },
      { key: "exchange", credit: 12 },
    ]);
  });
});

describe("FIN-10 what is booked never changes", () => {
  const attempts = [
    "update {s}.journal_entries set memo = 'x'",
    "update {s}.journal_lines set memo = 'x'",
    "delete from {s}.journal_entries",
    "delete from {s}.journal_lines",
    // The matching with the bank points at these lines: without cascade it is refused even earlier.
    "truncate {s}.journal_lines cascade",
    "truncate {s}.journal_entries cascade",
  ];

  it.each(attempts)("refuses to the owner of the database: %s", async (query) => {
    await expect(b.rows(query)).rejects.toThrow(/never changes/);
  });

  it("refuses every role and the server's own key, and lets nobody insert", async () => {
    const all = [
      ...attempts,
      "insert into {s}.journal_entries (entry_no, entry_date, source_kind, source_id) values (999999, '2026-12-01', 'test', gen_random_uuid())",
      "update {s}.months set state = 'open'",
      "update {s}.business set main_currency = 'EUR'",
      "update {s}.chart_accounts set type = 'cost'",
      "insert into {s}.chart_accounts (code, name, type, section) values ('9', 'x', 'cost', 'other')",
      "update {s}.number_sequences set last_number = 1",
      "select {s}.book('2026-12-01', 'test', gen_random_uuid(), '[]')",
      "select {s}.book_reversal(gen_random_uuid(), 'x')",
      "select {s}.next_number('journal')",
    ].map((q) => q.replaceAll("{s}", b.s));
    for (const query of all) {
      for (const who of EVERYBODY)
        await expect(
          b.as(who, (tx) => tx.unsafe(query)),
          `${who}: ${query}`,
        ).rejects.toThrow(/permission denied/);
      await expect(
        b.sql.begin(async (tx) => {
          await tx.unsafe("set local role service_role");
          await tx.unsafe(query);
        }),
        `server: ${query}`,
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("corrects with a new entry that turns the first one around and says why", async () => {
    const id = await b.book([
      { key: "customers", debit: 100_001, currency: "LRD", rate: "184.5", divides: true },
      { key: "sales", credit: 50_000, currency: "LRD", rate: "184.5", divides: true },
      { key: "other_income", credit: 50_001, currency: "LRD", rate: "184.5", divides: true },
    ]);
    await expect(b.rows("select {s}.book_reversal($1, ' ')", [id])).rejects.toThrow(/why/);
    await b.rows("select {s}.book_reversal($1, 'Written twice')", [id]);
    const left = await b.rows(
      `select l.account_id from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
       where e.id = $1 or e.corrects_id = $1 group by l.account_id
       having sum(l.debit_minor - l.credit_minor) <> 0 or sum(l.base_debit_minor - l.base_credit_minor) <> 0`,
      [id],
    );
    expect(left).toHaveLength(0);
    // Once: the second one finds it done.
    await expect(b.rows("select {s}.book_reversal($1, 'Again')", [id])).rejects.toThrow(
      /duplicate key/,
    );
  });

  it("books a document once, also when it is sent twice at the same moment", async () => {
    const id = randomUUID();
    const lines = [
      { key: "customers", debit: 700 },
      { key: "sales", credit: 700 },
    ];
    const results = await Promise.allSettled(
      b.others.slice(0, 5).map((db) => b.book(lines, { id, db })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await b.value("select count(*)::int from {s}.journal_entries where source_id = $1", [id]),
    ).toBe(1);
  });

  it("numbers the entries without a gap", async () => {
    expect(
      await b.value(
        "select max(entry_no) - count(*) = 0 and min(entry_no) = 1 from {s}.journal_entries",
      ),
    ).toBe(true);
  });
});

describe("FIN-32 a closed month takes nothing", () => {
  it("refuses entries, also written directly, and closes by itself after its time", async () => {
    const lines = [
      { key: "customers", debit: 700 },
      { key: "sales", credit: 700 },
    ];
    const old = await b.book(lines, { date: "2026-03-10" });
    await b.rows(
      "update {s}.months set state = 'closed', closed_at = now() where month = '2026-03-01'",
    );
    await expect(b.book(lines, { date: "2026-03-31" })).rejects.toThrow(/March 2026 is closed/);
    await expect(
      b.rows(
        "insert into {s}.journal_entries (entry_no, entry_date, source_kind, source_id) values (999999, '2026-03-05', 'test', gen_random_uuid())",
      ),
    ).rejects.toThrow(/March 2026 is closed/);
    // The correction goes into the open month (FIN-05).
    await b.rows("select {s}.book_reversal($1, 'Wrong customer')", [old]);
    expect(
      await b.value("select entry_date::text from {s}.journal_entries where corrects_id = $1", [
        old,
      ]),
    ).toBe("2027-01-15");
    await b.rows(
      "update {s}.months set state = 'open', open_until = clock_timestamp() + interval '1 second' where month = '2026-03-01'",
    );
    await b.book(lines, { date: "2026-03-31" });
    await b.rows("select pg_sleep(1.1)");
    await expect(b.book(lines, { date: "2026-03-31" })).rejects.toThrow(/is closed/);
    await b.rows("update {s}.months set state = 'open', open_until = null, closed_at = null");
  });
});

describe("FIN-14 the balance sheet balances", () => {
  it("on every day of the books", async () => {
    const off = await b.rows(
      `select d::date from generate_series('2026-01-01'::date, '2027-01-31', '1 day') d
       where (select coalesce(sum(debit_minor - credit_minor), 0) from {s}.account_totals(null, d::date)) <> 0`,
    );
    expect(off).toHaveLength(0);
  });
});

describe("FIN-65 the year and the clock of the business", () => {
  it("asks the clock where the business is", async () => {
    const auckland = await openBusiness("finnz", {
      country: "NZ",
      currency: "NZD",
      timeZone: "Pacific/Auckland",
      firstMonth: 4,
    });
    try {
      for (const at of ["2026-12-31 10:59:59+00", "2026-12-31 11:00:00+00"]) {
        await b.setClock(at);
        await auckland.setClock(at);
        expect(await b.value("select {s}.business_today()::text")).toBe("2026-12-31");
      }
      expect(await auckland.value("select {s}.business_today()::text")).toBe("2027-01-01");
      await auckland.setClock("2026-12-31 10:59:59+00");
      expect(await auckland.value("select {s}.business_today()::text")).toBe("2026-12-31");
      // The clock of the connection does not matter.
      const night = await b.sql.begin(async (tx) => {
        await tx.unsafe("set local timezone = 'Pacific/Kiritimati'");
        return tx.unsafe(`select ${b.s}.business_today()::text as d`);
      });
      expect(night[0]?.d).toBe("2026-12-31");
    } finally {
      await b.setClock(NOW);
      await auckland.close();
    }
  });

  it.each([
    [7, "2026-06-30", "2025-07-01", "2026-06-30", "2025/26"],
    [7, "2026-07-01", "2026-07-01", "2027-06-30", "2026/27"],
    [10, "2026-09-30", "2025-10-01", "2026-09-30", "2025/26"],
    [10, "2026-10-01", "2026-10-01", "2027-09-30", "2026/27"],
    [1, "2026-10-01", "2026-01-01", "2026-12-31", "2026"],
    [3, "2028-02-29", "2027-03-01", "2028-02-29", "2027/28"],
  ])("puts a year that begins in month %i around %s", async (first, day, from, to, name) => {
    const year = await b.sql
      .begin(async (tx) => {
        await tx.unsafe(`update ${b.s}.business set year_first_month = ${first}`);
        await tx.unsafe(`delete from ${b.s}.months; delete from ${b.s}.business_years`);
        await tx.unsafe(`select ${b.s}.ensure_month('${day}')`);
        const [row] = await tx.unsafe(
          `select starts_on::text, ends_on::text, name from ${b.s}.business_years`,
        );
        throw Object.assign(new Error("undo"), { row });
      })
      .catch((e: { row?: Row }) => e.row);
    expect({ ...year }).toEqual({ starts_on: from, ends_on: to, name });
  });

  it("lets only the Owner change the first month, and never after a closing", async () => {
    await expect(b.call("accountant", "set_year_first_month", [7])).rejects.toThrow(/your role/);
    await expect(b.call("admin", "set_year_first_month", [7])).rejects.toThrow(/your role/);
    await b.rows("select {s}.ensure_month('2026-06-01')");
    await b.call("owner", "set_year_first_month", [7]);
    expect(await b.value("select count(*)::int from {s}.months where year_id is null")).toBe(0);
    expect(
      await b.value(
        "select y.name from {s}.months m join {s}.business_years y on y.id = m.year_id where m.month = '2026-06-01'",
      ),
    ).toBe("2025/26");
    await b.call("owner", "set_year_first_month", [1]);
    await b.rows(
      "update {s}.months set state = 'closed', closed_at = now() where month = '2026-06-01'",
    );
    await expect(b.call("owner", "set_year_first_month", [7])).rejects.toThrow(/already closed/);
    await b.rows("update {s}.months set state = 'open', closed_at = null");
  });

  it("refuses a time zone that does not exist and dates outside the books", async () => {
    await expect(b.rows("update {s}.settings set timezone = 'Mars/Base'")).rejects.toThrow(
      /Unknown time zone/,
    );
    const lines = [
      { key: "customers", debit: 700 },
      { key: "sales", credit: 700 },
    ];
    await expect(b.book(lines, { date: "2025-12-31" })).rejects.toThrow(/start on 1 January 2026/);
    await expect(b.book(lines, { date: "2062-01-01" })).rejects.toThrow(/a year ahead/);
  });
});

describe("starting the books and the chart of accounts", () => {
  it.each(["shop", "services", "restaurant", "transport", "ngo"])(
    "gives a %s an own chart with everything the system books to",
    async (kind) => {
      const other = await openBusiness("finkind", { kind });
      try {
        const missing = await other.rows(
          `select k from unnest(array['customers','suppliers','sales','opening','kept_profit','exchange',
             'rounding','cash_difference','tax_collected','tax_paid','customer_credit','salaries',
             'salaries_due','goods_sold','bank_fees','staff_money','owner_in']) k
           where not exists (select 1 from {s}.chart_accounts where key = k)`,
        );
        expect(missing).toEqual([]);
        const [count] = await other.rows<{ n: number; everyday: number }>(
          "select count(*)::int as n, count(*) filter (where everyday)::int as everyday from {s}.chart_accounts",
        );
        expect(count?.n).toBeGreaterThan(50);
        expect(count?.everyday).toBeGreaterThan(18);
        expect(
          await other.value("select count(*)::int from {s}.chart_accounts where key = 'owner_out'"),
        ).toBe(kind === "ngo" ? 0 : 1);
      } finally {
        await other.close();
      }
    },
  );

  it("can be repeated until something is booked, by the Owner or Admin only", async () => {
    const other = await openBusiness("finstart");
    try {
      for (const who of ["accountant", "staff", "auditor", "outsider"] as const)
        await expect(
          other.call(who, "start_books", ["ngo", "LR", "USD", "Africa/Monrovia", 1, "2026-01-01"]),
        ).rejects.toThrow(/your role/);
      await other.startBooks({ kind: "ngo", currency: "LRD", firstMonth: 7 });
      expect(await other.value("select {s}.main_currency()")).toBe("LRD");
      expect(
        await other.value("select name from {s}.chart_accounts where key = 'kept_profit'"),
      ).toBe("Funds kept from earlier years");
      await expect(other.startBooks({ currency: "ABC" })).rejects.toThrow(/Choose a currency/);
      await other.book([
        { key: "customers", debit: 700 },
        { key: "sales", credit: 700 },
      ]);
      await expect(other.startBooks({ currency: "USD" })).rejects.toThrow(/cannot change/);
    } finally {
      await other.close();
    }
  });

  it("lets the office add and rename accounts, and protects what the system needs", async () => {
    const save = (who: "owner" | "accountant" | "staff" | "auditor", args: unknown[]) =>
      b.call<string>(who, "save_chart_account", args);
    for (const who of ["staff", "auditor"] as const)
      await expect(save(who, [null, "6500", "Gifts", "cost", "other"])).rejects.toThrow(
        /your role/,
      );
    const id = await save("accountant", [null, "6500", "Gifts", "cost", "other", true]);
    await save("accountant", [id, "6501", "Gifts to clients", "cost", "running", true]);
    await expect(
      save("owner", [null, "6502", "gifts to clients", "cost", "other"]),
    ).rejects.toThrow(/duplicate key/);
    await expect(save("owner", [null, "1001", "Safe", "asset", "money"])).rejects.toThrow(/Money/);
    await b.book([
      { account: id, debit: 700 },
      { key: "suppliers", credit: 700 },
    ]);
    await expect(
      save("owner", [id, "6501", "Gifts to clients", "income", "other"]),
    ).rejects.toThrow(/type cannot change/);
    const sales = await b.account("sales");
    await save("owner", [sales, "4000", "Shop sales", "income", "sales", true]);
    await expect(
      save("owner", [sales, "4000", "Shop sales", "income", "sales", true, false]),
    ).rejects.toThrow(/Only its name/);
    await b.call("accountant", "use_currency", ["LRD", true]);
    await expect(b.call("accountant", "use_currency", ["USD", false])).rejects.toThrow(/always/);
  });
});

describe("who sees the books", () => {
  it.each([
    ["owner", true],
    ["admin", true],
    ["accountant", true],
    ["auditor", true],
    ["staff", false],
    ["outsider", false],
  ] as const)("%s: %s", async (who, allowed) => {
    for (const table of ["journal_entries", "journal_lines", "months", "business_years"]) {
      const [row] = await b.as(who, (tx) =>
        tx.unsafe<{ n: number }[]>(`select count(*)::int as n from ${b.s}.${table}`),
      );
      expect((row?.n ?? 0) > 0, table).toBe(allowed);
    }
    const totals = await b.as(who, (tx) =>
      tx.unsafe(`select * from ${b.s}.account_totals(null, '2027-01-31')`),
    );
    expect(totals.length > 0).toBe(allowed);
    const chart = await b.as(who, (tx) =>
      tx.unsafe<{ everyday: boolean }[]>(`select everyday from ${b.s}.chart_accounts`),
    );
    if (allowed) expect(chart.some((c) => !c.everyday)).toBe(true);
    else expect(chart.every((c) => c.everyday)).toBe(true);
    expect(chart.length > 0).toBe(who !== "outsider");
  });

  it("writes every entry into the activity log with its person", async () => {
    expect(
      await b.value(
        `select count(*)::int from {s}.journal_entries e
         where not exists (select 1 from {s}.audit_events a
           where a.table_name = 'journal_entries' and a.record_id = e.id::text)`,
      ),
    ).toBe(0);
  });
});
