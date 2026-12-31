// What the business owns and loans in Corex Finance: value that is lost once each month and never below what is left
// at the end, selling in the middle of a month, and loan payments split into the loan and its interest until nothing
// is left. FIN-55, FIN-56, FIN-109, FIN-110. Worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let supplier = "";
let lender = "";
let bank = "";
let bankLrd = "";
const usd = (n: number) => Math.round(n * 100);

const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
const json = (who: Person, fn: string, id: string, p: Row, meanwhile = false) =>
  (meanwhile ? b.meanwhile : b.as)(who, (tx) =>
    tx.unsafe(`select ${b.s}.${fn}($1, $2::text::jsonb)`, [id, JSON.stringify(p)]),
  ).then(() => id);

/** A bill for something to keep, and where it stands in the books. */
async function buy(price: number, date = "2026-10-10", key = "vehicles") {
  const id = randomUUID();
  const account = await b.account(key);
  await b.call("accountant", "save_bill", [
    id,
    {
      contact: supplier,
      currency: "USD",
      date,
      lines: [{ description: `Bought ${price}`, quantity: 1, price: usd(price), account }],
    },
  ]);
  await b.call("accountant", "book_bill", [id, true, null, false]);
  return { source_kind: "bill", source_id: id, account };
}
const list = (o: Row, id = randomUUID(), meanwhile = false) =>
  json(
    "accountant",
    "list_thing",
    id,
    { name: "Van", first_month: "2026-10-01", months: 40, ...o },
    meanwhile,
  );
const thing = (id: string) =>
  one<{ lost: number; worth: number; state: string; months_left: number }>(
    `select (lost_minor / 100.0)::float as lost, (worth_minor / 100.0)::float as worth, state, months_left from {s}.thing_list where id = $1`,
    [id],
  );
/** What entries of something did to an account. */
const booked = async (id: string, key: string, to = "2030-01-01") =>
  (
    await one<{ sum: number }>(
      `select coalesce(sum(l.base_debit_minor - l.base_credit_minor) / 100.0, 0)::float as sum from {s}.journal_lines l
       join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
       where (e.source_id = $1 or l.document_id = $1) and c.key = $2 and e.entry_date <= $3`,
      [id, key, to],
    )
  ).sum;
const losses = (id: string) =>
  b.rows(
    `select e.entry_date::text as day, (l.base_debit_minor / 100.0)::float as lost from {s}.journal_entries e
     join {s}.journal_lines l on l.entry_id = e.id and l.base_debit_minor > 0
     where e.source_id = $1 and e.kind = 'normal' and not exists (select 1 from {s}.journal_entries c where c.corrects_id = e.id)
     order by e.entry_date, e.entry_no`,
    [id],
  );

const borrow = (o: Row = {}, id = randomUUID()) =>
  json("accountant", "add_loan", id, {
    name: "Loan of the bank",
    contact: lender,
    currency: "USD",
    amount: usd(1200),
    got: "money",
    account: bank,
    day: "2026-10-01",
    percent: 12,
    way: "parts",
    every: "month",
    payments: 4,
    first_on: "2026-11-01",
    ...o,
  });
const pay = (loan: string, o: Row, id = randomUUID(), meanwhile = false) =>
  json(
    "accountant",
    "spend",
    id,
    { what: "loan_payment", loan, account: bank, date: "2026-11-01", ...o },
    meanwhile,
  );
const steps = (id: string) =>
  b.rows(
    `select n, due_on::text as due, (part_minor / 100.0)::float as part, (interest_minor / 100.0)::float as interest
     from {s}.loan_steps where loan_id = $1 and state = 'waiting' order by n`,
    [id],
  );
const loan = (id: string) =>
  one<{ left: number; state: string; interest: number }>(
    `select (left_minor / 100.0)::float as left, state, (interest_paid / 100.0)::float as interest from {s}.loan_list where id = $1`,
    [id],
  );
const plan = async (way: string, amount: number, percent: number, payments: number) =>
  (
    await b.as("accountant", (tx) =>
      tx.unsafe<{ part: string; interest: string; left_minor: string }[]>(
        `select part, interest, left_minor from ${b.s}.try_loan($1, $2, $3, 'month', $4, '2027-02-01')`,
        [way, usd(amount), percent, payments],
      ),
    )
  ).map((s) => [Number(s.part) / 100, Number(s.interest) / 100, Number(s.left_minor) / 100]);

beforeAll(async () => {
  b = await openBusiness("t_fin_things");
  bank = randomUUID();
  bankLrd = randomUUID();
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.rows(
    `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values
     ('2026-01-01', 'USD', 'LRD', 200), ('2026-12-01', 'USD', 'LRD', 160)`,
  );
  const add = (id: string, name: string, currency: string, minor: number) =>
    b.call("owner", "add_money_account", [id, name, "bank", currency, minor, "2026-01-01"]);
  await add(bank, "Bank", "USD", usd(100_000));
  await add(bankLrd, "Bank LRD", "LRD", 500_000_000);
  supplier = await b.value(
    `insert into {s}.counterparties (name, type) values ('Garage', 'vendor') returning id`,
  );
  lender = await b.value(
    `insert into {s}.counterparties (name, type) values ('First Bank', 'both') returning id`,
  );
}, 60_000);
afterAll(() => b.close());

describe("FIN-55 value that is lost once each month", () => {
  it("counts each month on its last day, and not the month that is not over", async () => {
    // (12,000 - 2,000) / 40 = 250 a month.
    const van = await list({ ...(await buy(12_000)), cost: usd(12_000), end: usd(2000) });
    expect(await losses(van)).toEqual([
      { day: "2026-10-31", lost: 250 },
      { day: "2026-11-30", lost: 250 },
      { day: "2026-12-31", lost: 250 },
    ]);
    expect(await thing(van)).toEqual({
      lost: 750,
      worth: 11_250,
      state: "running",
      months_left: 37,
    });
  });

  it("does it once, also when ten people open the books at the same moment", async () => {
    const id = await list({
      ...(await buy(1200, "2026-12-03")),
      cost: usd(1200),
      months: 12,
      first_month: "2026-12-01",
    });
    await b.setClock("2027-02-28 23:00+00");
    await Promise.all(
      Array.from({ length: 10 }, () =>
        b.meanwhile("accountant", (tx) => tx.unsafe(`select ${b.s}.run_months()`)),
      ),
    );
    expect(await losses(id)).toEqual([
      { day: "2026-12-31", lost: 100 },
      { day: "2027-01-31", lost: 100 },
      { day: "2027-02-28", lost: 100 },
    ]);
    // Nobody wrote it: it came by itself.
    expect(
      await b.rows(
        `select distinct created_by from {s}.journal_entries where source_id = $1 and entry_date > '2027-01-15'`,
        [id],
      ),
    ).toEqual([{ created_by: null }]);
    await b.setClock(NOW);
  });

  it("ends exactly at what is left, whatever cents remain", async () => {
    // 1,000 over 3 months down to 0.01: 999.99 is 333.33 each. Over 7 months 1,000 is not even.
    const three = await list({
      ...(await buy(1000, "2026-10-05")),
      cost: usd(1000),
      end: 1,
      months: 3,
    });
    expect(await thing(three)).toEqual({
      lost: 999.99,
      worth: 0.01,
      state: "done",
      months_left: 0,
    });
    const seven = await list({
      ...(await buy(1000, "2026-06-05")),
      cost: usd(1000),
      months: 7,
      first_month: "2026-06-01",
    });
    const parts = (await losses(seven)).map((l) => l.lost as number);
    expect(parts).toHaveLength(7);
    expect(Math.max(...parts) - Math.min(...parts)).toBeCloseTo(0.01);
    expect(await thing(seven)).toMatchObject({ worth: 0, state: "done" });
    await b.call("accountant", "run_months");
    expect(await thing(seven)).toMatchObject({ lost: 1000, worth: 0 });
  });

  it("never loses value when nobody said how long, like land", async () => {
    const land = await list({
      ...(await buy(30_000, "2026-10-01", "buildings")),
      name: "Land",
      cost: usd(30_000),
      months: null,
      first_month: null,
    });
    expect(await losses(land)).toEqual([]);
    expect(await thing(land)).toMatchObject({ worth: 30_000, state: "running" });
  });

  it("counts together today what belongs to closed months", async () => {
    const source = await buy(600, "2026-03-04", "equipment");
    await b.rows(
      `select {s}.ensure_month(m::date) from generate_series(date '2026-03-01', date '2026-05-01', interval '1 month') m`,
    );
    await b.rows(
      `update {s}.months set state = 'closed' where month between '2026-03-01' and '2026-05-01'`,
    );
    const id = await list({ ...source, cost: usd(600), months: 12, first_month: "2026-03-01" });
    const all = await losses(id);
    // June to December each on their day, March to May today.
    expect(all.filter((l) => l.lost === 50)).toHaveLength(7);
    expect(all.at(-1)).toEqual({ day: "2027-01-15", lost: 150 });
    await b.rows(
      `update {s}.months set state = 'open' where month between '2026-03-01' and '2026-05-01'`,
    );
    // Sold in April after those months were opened again: March stays lost, the rest goes back.
    await json("accountant", "end_thing", id, { what: "gone", day: "2026-04-20", reason: "Burnt" });
    expect(await booked(id, "value_lost")).toBe(50);
    expect(await booked(id, "things_sold")).toBe(550);
    expect(await booked(id, "value_lost_so_far")).toBe(0);
  });

  it("shares what is left over a new number of months, and leaves the booked ones", async () => {
    const id = await list({
      ...(await buy(1200, "2026-11-02")),
      cost: usd(1200),
      months: 12,
      first_month: "2026-11-01",
    });
    expect(await thing(id)).toMatchObject({ lost: 200, months_left: 10 });
    await json("accountant", "change_thing", id, {
      name: "Van",
      end: usd(100),
      months: 5,
      place: "Yard",
      revision: 0,
    });
    // 1,200 - 200 - 100 = 900 over 5 months.
    expect(await thing(id)).toMatchObject({ lost: 200, months_left: 5 });
    expect(await b.value(`select next_minor::int from {s}.thing_list where id = $1`, [id])).toBe(
      usd(180),
    );
    await expect(
      json("accountant", "change_thing", id, { name: "Van", end: usd(1100), months: 5 }),
    ).rejects.toThrow(/worth less than this already/);
    await expect(
      json("accountant", "change_thing", id, { name: "Van", end: 0, months: 5, revision: 0 }),
    ).rejects.toThrow(/in the meantime/);
    // Only a new name: the plan stays.
    await json("accountant", "change_thing", id, {
      name: "White van",
      end: usd(100),
      months: 5,
      revision: 1,
    });
    expect(
      await b.value(
        `select count(*)::int from {s}.thing_steps where thing_id = $1 and state = 'dropped'`,
        [id],
      ),
    ).toBe(10);
  });

  it("holds a month open until its value is lost", async () => {
    const id = await list({
      ...(await buy(240, "2026-11-02")),
      cost: usd(240),
      months: 24,
      first_month: "2026-11-01",
    });
    await b.setClock("2027-02-03 10:00+00");
    await b.rows(`select {s}.ensure_month('2027-01-01')`);
    await expect(
      b.rows(`update {s}.months set state = 'closed' where month = '2027-01-01'`),
    ).rejects.toThrow(/has not lost its value of this month/);
    await b.call("accountant", "run_months");
    await b.rows(`update {s}.months set state = 'closed' where month = '2027-01-01'`);
    await b.rows(`update {s}.months set state = 'open' where month = '2027-01-01'`);
    await b.setClock(NOW);
    expect(await thing(id)).toMatchObject({ lost: 30 });
  });
});

describe("FIN-109 the list is the books", () => {
  it("takes only what stands in the books and is not on the list yet, once", async () => {
    const source = await buy(500, "2026-11-20", "equipment");
    const open = async () =>
      (
        await b.as("auditor", (tx) =>
          tx.unsafe<{ open: number; name: string }[]>(
            `select open_minor::int as open, name from ${b.s}.things_to_list() where source_id = $1`,
            [source.source_id],
          ),
        )
      )[0];
    expect(await open()).toEqual({ open: usd(500), name: "Bought 500" });
    const id = randomUUID();
    const one = {
      ...source,
      name: "Two chairs",
      cost: usd(200),
      months: 10,
      first_month: "2026-11-01",
    };
    await Promise.all(Array.from({ length: 4 }, () => list(one, id, true)));
    expect(await open()).toEqual({ open: usd(300), name: "Bought 500" });
    await expect(list({ ...one, cost: usd(301) })).rejects.toThrow(/more than what is left/);
    // Two people take the rest at the same moment: one gets it.
    const both = await Promise.allSettled(
      [1, 2].map(() => list({ ...one, cost: usd(300) }, randomUUID(), true)),
    );
    expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await open()).toBeUndefined();
    await expect(list({ ...one, cost: usd(100) }, id)).rejects.toThrow(/other details/);
  });

  it("begins no earlier than the books, and asks for what was lost before", async () => {
    const source = await buy(500, "2026-11-20", "equipment");
    await expect(list({ ...source, cost: usd(500), first_month: "2026-10-01" })).rejects.toThrow(
      /came into these books in November 2026/,
    );
    await expect(
      list({ ...source, cost: usd(500), first_month: "2026-11-01", before: usd(100) }),
    ).rejects.toThrow(/Value lost so far/);
    await expect(
      list({ ...source, cost: usd(500), first_month: "2026-11-01", end: usd(501) }),
    ).rejects.toThrow(/more than it cost/);
    // Taken over from other books: 4,000 bought before, 1,500 of it lost.
    const start = randomUUID();
    await b.book(
      [
        { account: await b.account("vehicles"), debit: usd(4000) },
        { account: await b.account("value_lost_so_far"), credit: usd(1500) },
        { account: await b.account("opening"), credit: usd(2500) },
      ],
      { date: "2026-01-01", id: start, source: "starting_balances", kind: "opening" },
    );
    const old = await list({
      source_kind: "starting_balances",
      source_id: start,
      account: await b.account("vehicles"),
      name: "Old truck",
      cost: usd(4000),
      before: usd(1500),
      bought_on: "2024-05-02",
      first_month: "2026-01-01",
      months: 25,
    });
    // 2,500 over 25 months: a year is 1,200.
    expect(await thing(old)).toMatchObject({ lost: 2700, worth: 1300, months_left: 13 });
    expect(await b.value(`select bought_on::text from {s}.things where id = $1`, [old])).toBe(
      "2024-05-02",
    );
    // Sold with what it lost before: nothing of it stays behind.
    await json("accountant", "end_thing", old, { what: "sold", day: "2027-01-10" });
    expect(await booked(old, "vehicles")).toBe(-4000);
    expect(await booked(old, "value_lost_so_far")).toBe(1500);
    expect(await booked(old, "things_sold")).toBe(1300);
    expect(await b.value(`select {s}.lost_before_open()::int`)).toBe(0);
  });

  it("does not let the bill go while something on the list was bought with it", async () => {
    const source = await buy(800, "2026-12-01", "equipment");
    const id = await list({ ...source, cost: usd(800), months: 8, first_month: "2026-12-01" });
    await expect(b.call("accountant", "cancel_bill", [source.source_id, "Wrong"])).rejects.toThrow(
      /Take it off that list first/,
    );
    await b.call("accountant", "undo_thing", [id, "Not ours"]);
    expect(await booked(id, "value_lost")).toBe(0);
    expect(await thing(id)).toMatchObject({ state: "undone", worth: 0 });
    await b.call("accountant", "cancel_bill", [source.source_id, "Wrong"]);
    await expect(b.call("accountant", "undo_thing", [id, "Again"])).rejects.toThrow(
      /not on the list any more/,
    );
  });

  it("says on every day what the books say, with what is not on the list", async () => {
    // One line for each category that has something without a place on the list.
    const loose = async () => {
      const [r] = await b.as("auditor", (tx) =>
        tx.unsafe<{ cost: number }[]>(
          `select coalesce(sum(cost), 0)::int as cost from ${b.s}.things_on('2027-01-15') where id is null`,
        ),
      );
      return r?.cost ?? 0;
    };
    const before = await loose();
    await buy(77, "2026-12-09", "equipment");
    expect((await loose()) - before).toBe(usd(77));
    for (const day of ["2026-10-31", "2026-12-31", "2027-01-15"]) {
      const [r] = await b.as("auditor", (tx) =>
        tx.unsafe(
          `select (select sum(worth) from ${b.s}.things_on($1))::text as list,
             (select sum(x.balance) from ${b.s}.balances_on($1) x join ${b.s}.chart_accounts c on c.id = x.account_id and c.section = 'keep')::text as books`,
          [day],
        ),
      );
      expect(r?.list).toBe(r?.books);
    }
  });
});

describe("FIN-110 sold, or gone", () => {
  it("leaves the month of the sale out, and says what was won or lost", async () => {
    // October and November count: 500. It was worth 11,500 and brought 11,000.
    const id = await list({ ...(await buy(12_000)), cost: usd(12_000), end: usd(2000) });
    const money = randomUUID();
    const sale = {
      what: "sold",
      day: "2026-12-20",
      money: { id: money, account: bank, amount: usd(11_000) },
    };
    await Promise.all(
      Array.from({ length: 3 }, () => json("accountant", "end_thing", id, sale, true)),
    );
    expect(await booked(id, "value_lost")).toBe(500);
    expect((await booked(id, "things_sold")) + (await booked(money, "things_sold"))).toBe(500);
    expect(await booked(id, "vehicles")).toBe(-12_000);
    expect(await booked(id, "value_lost_so_far")).toBe(0);
    expect(await thing(id)).toMatchObject({ state: "sold", worth: 0 });
    // The money is from things to keep, not from daily work.
    expect(
      await b.rows(
        `select part, (sum(amount) / 100)::int as amount from {s}.cash_lines('2026-12-20', '2026-12-20') group by part`,
      ),
    ).toEqual([{ part: "keep", amount: 11_000 }]);
    // It loses nothing more.
    await b.setClock("2027-04-01 10:00+00");
    await b.call("accountant", "run_months");
    expect(await booked(id, "value_lost")).toBe(500);

    // Taken back: first the money, then all months it was still there.
    await expect(b.call("accountant", "undo_thing", [id, "Not sold"])).rejects.toThrow(
      /Cancel the money of this sale first/,
    );
    await b.call("accountant", "cancel_money", [money, "Not sold"]);
    await b.call("accountant", "undo_thing", [id, "Not sold"]);
    expect(await thing(id)).toEqual({
      lost: 1500,
      worth: 10_500,
      state: "running",
      months_left: 34,
    });
    expect(await booked(id, "things_sold")).toBe(0);
    await b.setClock(NOW);
  });

  it("asks why something is gone, and refuses days that cannot be", async () => {
    const id = await list({
      ...(await buy(100, "2026-12-05", "equipment")),
      cost: usd(100),
      months: 10,
      first_month: "2026-12-01",
    });
    const end = (o: Row) =>
      json("accountant", "end_thing", id, {
        what: "gone",
        day: "2027-01-02",
        reason: "Stolen",
        ...o,
      });
    await expect(end({ reason: " " })).rejects.toThrow(/Write down why/);
    await expect(end({ day: "2026-12-04" })).rejects.toThrow(/not in the books yet/);
    await expect(end({ day: "2027-01-16" })).rejects.toThrow(/Choose the day/);
    await end({});
    // December counted: 90 was lost with it.
    expect(await booked(id, "things_sold")).toBe(90);
    await expect(end({ day: "2027-01-03" })).rejects.toThrow(/not on the list any more/);
  });
});

describe("FIN-56 every payment is the loan and its interest", () => {
  it("makes a plan that ends at zero, in four ways", async () => {
    const equal = await plan("equal", 12_000, 12, 12);
    expect(equal[0]).toEqual([946.19, 120, 11_053.81]);
    // The same each time; the last one takes the cents.
    expect(new Set(equal.slice(0, -1).map(([p = 0, i = 0]) => (p + i).toFixed(2)))).toEqual(
      new Set(["1066.19"]),
    );
    expect(equal.at(-1)?.[2]).toBe(0);
    expect(equal.reduce((sum, [p = 0]) => sum + Math.round(p * 100), 0)).toBe(usd(12_000));
    expect(await plan("parts", 1200, 12, 3)).toEqual([
      [400, 12, 800],
      [400, 8, 400],
      [400, 4, 0],
    ]);
    expect(await plan("flat", 1200, 12, 3)).toEqual([
      [400, 12, 800],
      [400, 12, 400],
      [400, 12, 0],
    ]);
    expect(await plan("end", 1200, 12, 3)).toEqual([
      [0, 12, 1200],
      [0, 12, 1200],
      [1200, 12, 0],
    ]);
    expect(await plan("equal", 1000, 0, 3)).toEqual([
      [333.34, 0, 666.66],
      [333.34, 0, 333.32],
      [333.32, 0, 0],
    ]);
  });

  it("books the money that came, and each payment in two parts until nothing is left", async () => {
    const id = await borrow();
    expect(await booked(id, "loans")).toBe(-1200);
    const due = [12, 9, 6, 3];
    for (const [i, interest] of due.entries()) {
      const payment = randomUUID();
      const p = {
        amount: usd(300 + interest),
        date: ["2026-11-01", "2026-12-01", "2027-01-01", "2027-01-15"][i],
      };
      await Promise.all(Array.from({ length: 3 }, () => pay(id, p, payment, true)));
      expect(await booked(payment, "interest_paid")).toBe(interest);
      expect(await booked(payment, "loans")).toBe(300);
      expect(await loan(id)).toMatchObject({ left: 900 - i * 300 });
    }
    expect(await loan(id)).toEqual({ left: 0, state: "done", interest: 30 });
    expect(await booked(id, "loans")).toBe(0);
    await expect(pay(id, { amount: 100 })).rejects.toThrow(/Nothing is open/);
  });

  it("makes fewer or smaller payments after an extra one", async () => {
    const [shorter, smaller] = [await borrow(), await borrow()];
    await pay(shorter, { amount: usd(612) });
    expect(await steps(shorter)).toEqual([
      { n: 2, due: "2026-12-01", part: 300, interest: 6 },
      { n: 3, due: "2027-01-01", part: 300, interest: 3 },
    ]);
    await pay(smaller, { amount: usd(612), after: "smaller" });
    expect(await steps(smaller)).toEqual([
      { n: 2, due: "2026-12-01", part: 200, interest: 6 },
      { n: 3, due: "2027-01-01", part: 200, interest: 4 },
      { n: 4, due: "2027-02-01", part: 200, interest: 2 },
    ]);
    // All of it at once: no interest of months that will not come.
    await pay(smaller, { amount: usd(606), date: "2026-12-01" });
    expect(await loan(smaller)).toEqual({ left: 0, state: "done", interest: 18 });
    expect(await steps(smaller)).toEqual([]);
  });

  it("takes what the bank says about the interest, and puts the difference into the last payment", async () => {
    const id = await borrow();
    await pay(id, { amount: usd(312), interest: usd(15) });
    expect((await loan(id)).left).toBe(903);
    expect((await steps(id)).map((s) => s.part)).toEqual([300, 300, 303]);
    await expect(pay(id, { amount: usd(10), interest: usd(11) })).rejects.toThrow(
      /part of the payment/,
    );
    await expect(pay(id, { amount: usd(1000), interest: 0 })).rejects.toThrow(
      /more than what is still open/,
    );
    await expect(pay(id, { amount: usd(10), date: "2026-09-30" })).rejects.toThrow(
      /before the day of the loan/,
    );
  });

  it("keeps a payment open that came in two halves, with the interest first", async () => {
    const id = await borrow();
    await pay(id, { amount: usd(100) });
    expect(await loan(id)).toMatchObject({ left: 1112, interest: 12 });
    expect((await steps(id))[0]).toMatchObject({ n: 1, due: "2026-11-01" });
    expect(await b.value(`select next_minor::int from {s}.loan_list where id = $1`, [id])).toBe(
      usd(212),
    );
    await pay(id, { amount: usd(212), date: "2026-11-09" });
    expect(await loan(id)).toMatchObject({ left: 900, interest: 12 });
    expect((await steps(id)).map((s) => s.n)).toEqual([2, 3, 4]);
  });

  it("puts the plan back when the last payment is cancelled, and makes a new one for an older payment", async () => {
    const id = await borrow();
    const before = await steps(id);
    const first = await pay(id, { amount: usd(612) });
    await b.call("accountant", "cancel_money", [first, "Not sent"]);
    expect(await steps(id)).toEqual(before);
    expect(await booked(id, "loans")).toBe(-1200);

    const again = await pay(id, { amount: usd(312) });
    await pay(id, { amount: usd(309), date: "2026-12-01" });
    await b.call("accountant", "cancel_money", [again, "Came back"]);
    // 900 is open again and two payments were left: now there are three.
    expect(await loan(id)).toMatchObject({ left: 900, state: "running" });
    expect((await steps(id)).map((s) => s.part)).toEqual([300, 300, 300]);
    await expect(b.call("accountant", "undo_loan", [id, "Mistake"])).rejects.toThrow(
      /Cancel those payments first/,
    );
  });

  it("counts two payments at the same moment one after the other", async () => {
    const id = await borrow();
    await Promise.all([1, 2].map(() => pay(id, { amount: usd(312) }, randomUUID(), true)));
    // The second is 3 more than its own plan: 9 interest, 303 of the loan.
    expect(await loan(id)).toMatchObject({ left: 597, interest: 21 });
  });

  it("follows a loan in another currency at the rate it came with", async () => {
    // 200,000 at 200 is 1,000. Half goes back at 160: it was worth 500 and costs 625.
    const id = await borrow({
      currency: "LRD",
      account: bankLrd,
      amount: 20_000_000,
      percent: 0,
      payments: 2,
    });
    expect(await booked(id, "loans")).toBe(-1000);
    const payment = await pay(id, { account: bankLrd, amount: 10_000_000, date: "2026-12-05" });
    expect(await booked(payment, "loans")).toBe(500);
    expect(await booked(payment, "exchange")).toBe(125);
    // The rest from the bank in dollars: 100,000 for 620.
    const last = await pay(id, {
      account: bank,
      amount: 10_000_000,
      paid: usd(620),
      date: "2027-01-05",
    });
    expect(await booked(last, "loans")).toBe(500);
    expect(await booked(last, "exchange")).toBe(120);
    expect(await booked(id, "loans")).toBe(0);
    expect(await loan(id)).toMatchObject({ state: "done" });
  });

  it("gives the interest its own value in another currency", async () => {
    // 200,000 at 12% a year: 2,000 interest is 12.50 at 160.
    const id = await borrow({
      currency: "LRD",
      account: bankLrd,
      amount: 20_000_000,
      way: "end",
      payments: 3,
      first_on: "2026-12-05",
    });
    const payment = await pay(id, { account: bankLrd, amount: 200_000, date: "2026-12-05" });
    expect(await booked(payment, "interest_paid")).toBe(12.5);
    expect(await booked(payment, "loans")).toBe(0);
    // A month is valued: the loan gets its new value and gives it back the next day.
    await b.call("accountant", "value_month", ["2026-12-01"]);
    expect(await booked(id, "loans", "2026-12-31")).toBe(-1250);
    expect(await booked(id, "loans", "2027-01-01")).toBe(-1000);
  });

  it("takes a loan from the books, and never more than stands there", async () => {
    await b.book(
      [
        { account: await b.account("opening"), debit: usd(5000) },
        { account: await b.account("loans"), credit: usd(5000) },
      ],
      { date: "2026-01-01" },
    );
    const old = { got: "books", account: undefined, day: "2027-01-10", first_on: "2027-02-01" };
    await expect(borrow({ ...old, amount: usd(5001) })).rejects.toThrow(/So much does not stand/);
    const both = await Promise.allSettled(
      [1, 2].map(() =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.add_loan($1, $2::text::jsonb)`, [
            randomUUID(),
            JSON.stringify({
              name: "Old loan",
              currency: "USD",
              amount: usd(3000),
              percent: 10,
              way: "equal",
              every: "month",
              payments: 6,
              ...old,
            }),
          ]),
        ),
      ),
    );
    expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [rest] = await b.as("auditor", (tx) =>
      tx.unsafe(`select minor::int as minor from ${b.s}.loans_open()`),
    );
    expect(rest?.minor).toBe(usd(2000));
    const id = await b.value(`select id from {s}.loans where name = 'Old loan'`);
    await b.call("accountant", "undo_loan", [id, "Typed twice"]);
    const [all] = await b.as("auditor", (tx) =>
      tx.unsafe(`select minor::int as minor from ${b.s}.loans_open()`),
    );
    expect(all?.minor).toBe(usd(5000));
  });

  it("changes the plan for what is left", async () => {
    const id = await borrow();
    await pay(id, { amount: usd(312) });
    const change = {
      name: "Loan",
      contact: lender,
      percent: 24,
      way: "parts",
      every: "week",
      payments: 3,
      first_on: "2027-01-20",
      revision: 1,
    };
    await json("accountant", "change_loan", id, change);
    // 900 at 24%: a week is 900 * 0.24 / 52 = 4.15.
    expect(await steps(id)).toEqual([
      { n: 2, due: "2027-01-20", part: 300, interest: 4.15 },
      { n: 3, due: "2027-01-27", part: 300, interest: 2.77 },
      { n: 4, due: "2027-02-03", part: 300, interest: 1.38 },
    ]);
    await expect(json("accountant", "change_loan", id, change)).rejects.toThrow(/in the meantime/);
    await expect(borrow({ way: "equal", each: usd(5) })).rejects.toThrow(/never be paid back/);
  });

  it("books what the lender lets go as income, and takes it back", async () => {
    const id = await borrow();
    await pay(id, { amount: usd(312) });
    await b.call("owner", "waive_loan", [id, "2027-01-05", "The bank closed it"]);
    expect(await booked(id, "other_income")).toBe(-900);
    expect(await booked(id, "loans")).toBe(0);
    expect(await loan(id)).toMatchObject({ state: "waived" });
    await b.call("owner", "undo_loan", [id, "It did not"]);
    expect(await booked(id, "loans")).toBe(-900);
    expect(await steps(id)).toHaveLength(3);
  });

  it("takes a loan off that was a mistake", async () => {
    const id = await borrow();
    await b.call("accountant", "undo_loan", [id, "Twice"]);
    expect(await booked(id, "loans")).toBe(0);
    expect(await loan(id)).toMatchObject({ state: "void" });
    expect(await b.value(`select status from {s}.money_entries where id = $1`, [id])).toBe("void");
  });

  it("lets a second person agree above the limit (FIN-52)", async () => {
    const id = await borrow();
    await b.call("owner", "set_expense_limit", [usd(300)]);
    const payment = await pay(id, { amount: usd(312) });
    expect(await loan(id)).toMatchObject({ left: 1200 });
    await expect(b.call("accountant", "approve_expense", [payment, false])).rejects.toThrow();
    await b.call("owner", "approve_expense", [payment, false]);
    expect(await loan(id)).toMatchObject({ left: 900 });
    await b.call("owner", "set_expense_limit", [null]);
  });

  it("stands in the forecast and in the signs", async () => {
    // Everything before this is paid or taken off, so only this one counts.
    const id = await borrow({ day: "2027-01-01", first_on: "2027-01-10" });
    const due = await b.rows(
      `select due::text, (amount / 100.0)::float as amount from {s}.expected_money('2027-03-15') where source_id = $1 order by due`,
      [id],
    );
    expect(due).toEqual([
      { due: "2027-01-10", amount: -312 },
      { due: "2027-02-10", amount: -309 },
      { due: "2027-03-10", amount: -306 },
    ]);
    const signs = await b.call<{ loans: { late: number } }>("auditor", "waiting_work");
    expect(signs.loans.late).toBeGreaterThan(0);
  });
});

describe("who may", () => {
  it("is for the office; an auditor reads, staff see nothing", async () => {
    const source = await buy(50, "2026-12-01", "equipment");
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(
        json(who, "list_thing", randomUUID(), { ...source, name: "X", cost: 100 }),
      ).rejects.toThrow();
      await expect(json(who, "add_loan", randomUUID(), { name: "X" })).rejects.toThrow();
      await expect(b.call(who, "run_months")).rejects.toThrow();
    }
    const seen = async (who: Person) =>
      Number(
        (
          await b.as(who, (tx) =>
            tx.unsafe(
              `select (select count(*) from ${b.s}.thing_list) + (select count(*) from ${b.s}.loan_list) as n`,
            ),
          )
        )[0]?.n,
      );
    expect(await seen("auditor")).toBeGreaterThan(5);
    expect(await seen("staff")).toBe(0);
    expect(
      await b.as("staff", (tx) => tx.unsafe(`select * from ${b.s}.loans_open()`)),
    ).toHaveLength(0);
    expect(
      await b.as("staff", (tx) => tx.unsafe(`select * from ${b.s}.things_on('2027-01-15')`)),
    ).toHaveLength(0);
  });

  it("goes on by itself when the part is not in the package any more", async () => {
    const id = await list({
      ...(await buy(1200, "2026-12-01", "equipment")),
      cost: usd(1200),
      months: 12,
      first_month: "2026-12-01",
    });
    await expect(b.call("owner", "set_feature", ["things", false])).rejects.toThrow(
      /still loses value/,
    );
    await b.rows(`update {s}.features set bought = false where id in ('things', 'loans')`);
    await b.setClock("2027-01-31 10:00+00");
    await b.call("accountant", "run_months");
    expect(await thing(id)).toMatchObject({ lost: 200 });
    await expect(borrow()).rejects.toThrow();
    await b.rows(`update {s}.features set bought = true where id in ('things', 'loans')`);
    await b.setClock(NOW);
  });
});
