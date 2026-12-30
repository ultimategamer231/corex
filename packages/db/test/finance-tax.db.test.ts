// Sales tax in Corex Finance: rates with their day and name, tax that may not be claimed back, tax that
// counts when the money comes, returns, changes after a return, money left over, and a return in
// another currency. FIN-25, FIN-26, FIN-67 to FIN-70.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seededRandom } from "../src/demo/random.ts";
import {
  type Business,
  EVERYBODY,
  openBusiness,
  type Person,
  type Row,
} from "./finance-helpers.ts";

let b: Business;
let customer: string;
let supplier: string;
let usd: string;
let lrd: string;
let sales: string;
let goods: string;
let gst: string;

type Line = {
  price: number;
  quantity?: number;
  tax?: string | null;
  tax_amount?: number;
  claim?: number;
};
const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;

/** A business of its own for each part, so the figures of one do not count in another. */
async function open() {
  b = await openBusiness("t_fin_tax");
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Sinkor Bakery', 'customer') returning id`,
  );
  supplier = await b.value(
    `insert into {s}.counterparties (name, type) values ('Waterside Wholesale', 'vendor') returning id`,
  );
  sales = await b.account("sales");
  goods = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  await b.call("owner", "use_currency", ["LRD", true]);
  usd = randomUUID();
  lrd = randomUUID();
  await b.call("owner", "add_money_account", [usd, "Bank", "bank", "USD", 0, "2026-01-01"]);
  await b.call("owner", "add_money_account", [lrd, "Bank LRD", "bank", "LRD", 0, "2026-01-01"]);
  gst = randomUUID();
  await b.call("owner", "save_tax", [gst, "GST", 10, null]);
}
const setup = (
  o: { months?: number; first?: number; from?: string; currency?: string; left?: string } = {},
) =>
  b.call("accountant", "save_tax_setup", [
    o.months ?? 1,
    o.first ?? 1,
    o.from ?? "2026-10-01",
    o.currency ?? "USD",
    21,
    o.left ?? "carry",
  ]);

async function invoice(lines: Line[], date: string, o: { currency?: string; rate?: number } = {}) {
  const id = randomUUID();
  await b.call("accountant", "save_sales_invoice", [
    id,
    customer,
    o.currency ?? "USD",
    date,
    null,
    lines.map((l) => ({ description: "Bread", quantity: 1, account: sales, tax: gst, ...l })),
  ]);
  await b.call("accountant", "issue_sales_invoice", [id, date, o.rate ?? null, true]);
  return id;
}
async function bill(lines: Line[], date: string, o: { currency?: string; rate?: number } = {}) {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    {
      contact: supplier,
      currency: o.currency ?? "USD",
      date,
      lines: lines.map((l) => ({
        description: "Flour",
        quantity: 1,
        account: goods,
        tax: gst,
        ...l,
      })),
    },
  ]);
  await b.call("accountant", "book_bill", [id, true, o.rate ?? null, true]);
  return id;
}
async function receive(
  id: string,
  amount: number,
  date: string,
  o: { account?: string; rate?: number } = {},
) {
  const pay = randomUUID();
  await b.call("accountant", "record_sales_payment", [
    pay,
    id,
    amount,
    "bank",
    o.account ?? usd,
    date,
    null,
    o.rate ?? null,
    true,
  ]);
  return pay;
}
async function paySupplier(
  id: string,
  amount: number,
  date: string,
  o: { account?: string; rate?: number } = {},
) {
  const pay = randomUUID();
  await b.call("accountant", "pay_supplier", [
    pay,
    supplier,
    amount,
    "bank",
    o.account ?? usd,
    date,
    [{ bill: id, amount }],
    null,
    o.rate ?? null,
    true,
  ]);
  return pay;
}
const firstLine = (table: string, column: string, id: string) =>
  b.value(`select id from {s}.${table} where ${column} = $1 order by line_no limit 1`, [id]);
async function creditInvoice(id: string, amount: number, date: string) {
  const note = randomUUID();
  await b.call("accountant", "credit_invoice", [
    note,
    id,
    date,
    "Sent back",
    [{ line: await firstLine("sales_lines", "invoice_id", id), amount }],
  ]);
  return note;
}
async function creditBill(id: string, amount: number, date: string) {
  const note = randomUUID();
  await b.call("accountant", "credit_bill", [
    note,
    id,
    date,
    null,
    "Sent back",
    [{ line: await firstLine("bill_lines", "bill_id", id), amount }],
  ]);
  return note;
}

/** The tax of a period: [side, percent, net, tax, not claimable]. */
const figures = async (from: string | null, to: string, open = false) =>
  (
    await b.rows<{ side: string; percent: string | null; net: string; tax: string; cost: string }>(
      `select side, percent::float::text as percent, net_minor::text as net, tax_minor::text as tax, cost_tax_minor::text as cost
       from {s}.tax_figures($1, $2, $3)`,
      [from, to, open],
    )
  ).map((f) => [
    f.side,
    f.percent === null ? null : Number(f.percent),
    Number(f.net),
    Number(f.tax),
    Number(f.cost),
  ]);
const file = async (to: string, more: Row = {}, who: Person = "accountant") => {
  const id = randomUUID();
  await b.call(who, "file_tax_return", [id, { to, ...more }]);
  return id;
};
const theReturn = (id: string) =>
  one(
    `select kind, status, from_date::text as from, to_date::text as to, currency, collected_minor::int as collected, paid_tax_minor::int as paid,
       brought_minor::int as brought, due_minor::int as due, due_base::int as due_base, left_minor::int as left, left_base::int as left_base,
       settled_minor::int as settled from {s}.tax_returns where id = $1`,
    [id],
  );
const balance = async (key: string, until = "2100-01-01") =>
  Number(
    await b.value(
      `select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0)::text from {s}.journal_lines l
       join {s}.chart_accounts c on c.id = l.account_id where c.key = $1 and l.entry_date <= $2`,
      [key, until],
    ),
  );

/** What must be true whatever happened (FIN-01, FIN-26, FIN-68). */
async function soundTax() {
  expect(
    await b.rows(
      `select j.id from {s}.journal_entries j join {s}.journal_lines l on l.entry_id = j.id
       group by j.id having sum(l.base_debit_minor) <> sum(l.base_credit_minor)`,
    ),
    "every entry balances",
  ).toEqual([]);
  // On every day and for every rate, not only at the end.
  expect(
    await b.rows(
      `select x.day, x.side, x.rate, sum(x.counted) as counted, sum(x.booked) as booked from (
         select t.entry_date as day, t.side, t.tax_rate_id as rate, t.tax_minor as counted, 0 as booked from {s}.tax_lines t
         union all
         select l.entry_date, case c.key when 'tax_paid' then 'bought' else 'sold' end, l.tax_rate_id, 0,
           (l.base_debit_minor - l.base_credit_minor) * case c.key when 'tax_paid' then 1 else -1 end
         from {s}.journal_lines l join {s}.journal_entries j on j.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         where c.key in ('tax_paid', 'tax_collected') and j.source_kind <> 'tax_return') x
       group by 1, 2, 3 having sum(x.counted) <> sum(x.booked)`,
    ),
    "FIN-26: the summary is the tax accounts",
  ).toEqual([]);
  expect(
    await one(
      `select coalesce(sum(tax_minor) filter (where side = 'sold'), 0)::int as sold,
         coalesce(sum(tax_minor) filter (where side = 'bought'), 0)::int as bought from {s}.tax_lines where return_id is null`,
    ),
    "what is in no return yet is what stands on the tax accounts",
  ).toEqual({ sold: -(await balance("tax_collected")) + 0, bought: await balance("tax_paid") });
  expect(
    await one(
      `select coalesce(sum(due_base) filter (where left_over is null), 0)::int - coalesce(sum(settled_base) filter (where left_over is null), 0)::int as due,
         coalesce(sum(left_base - settled_base) filter (where left_over is not null and used_in is null), 0)::int as back
       from {s}.tax_returns where status = 'filed'`,
    ),
    "the open returns are what we owe the tax office and what it owes us",
  ).toEqual({ due: -(await balance("tax_due")) + 0, back: await balance("tax_refund") });
  // FIN-68: what waits is the tax of the part that is still open.
  expect(
    await b.rows(
      `with docs as (
         select i.id, i.status from {s}.sales_invoices i where i.tax_when = 'paid' and i.status in ('paid', 'void')
         union all select b.id, b.status from {s}.bills b where b.tax_when = 'paid' and b.status in ('paid', 'void'))
       select d.id, d.status, l.tax_rate_id, sum(l.debit_minor - l.credit_minor) as amount, sum(l.base_debit_minor - l.base_credit_minor) as base
       from docs d
       join {s}.journal_entries j on j.source_id = d.id
         or j.source_id in (select k.id from {s}.credit_notes k where k.invoice_id = d.id)
         or j.source_id in (select k.id from {s}.supplier_notes k where k.bill_id = d.id)
       join {s}.journal_lines l on l.entry_id = j.id join {s}.chart_accounts c on c.id = l.account_id
       where c.key in ('tax_paid_waiting', 'tax_collected_waiting')
       group by 1, 2, 3 having sum(l.debit_minor - l.credit_minor) <> 0 or sum(l.base_debit_minor - l.base_credit_minor) <> 0`,
    ),
    "nothing of a settled invoice or bill waits any more",
  ).toEqual([]);
}

describe("a tax and its rates (FIN-25, FIN-67)", () => {
  beforeAll(open, 60_000);
  afterAll(() => b.close());

  it("changes its rate and its name on one day, and older invoices keep both", async () => {
    const tax = randomUUID();
    await b.call("owner", "save_tax", [
      tax,
      "Sales tax",
      13,
      null,
      true,
      null,
      "GST",
      "Ministry of Finance",
    ]);
    await b.call("owner", "save_tax", [
      tax,
      "Sales tax",
      15,
      "2027-01-01",
      true,
      null,
      "VAT",
      "Act of 2024",
    ]);
    const before = await invoice([{ price: 10_000, tax }], "2026-12-31");
    const after = await invoice([{ price: 10_000, tax }], "2027-01-01");
    const line = (id: string) =>
      one(
        `select tax_name as name, tax_percent::float as percent, tax_minor::int as tax from {s}.sales_lines where invoice_id = $1`,
        [id],
      );
    expect(await line(before)).toEqual({ name: "GST", percent: 13, tax: 1_300 });
    expect(await line(after)).toEqual({ name: "VAT", percent: 15, tax: 1_500 });
    // A later rate without a name of its own keeps the last one.
    await b.call("owner", "save_tax", [tax, "Sales tax", 16, "2027-01-10"]);
    expect(await line(await invoice([{ price: 10_000, tax }], "2027-01-11"))).toEqual({
      name: "VAT",
      percent: 16,
      tax: 1_600,
    });
    expect(await line(before)).toEqual({ name: "GST", percent: 13, tax: 1_300 });
    await soundTax();
  });

  it("knows how much of a tax may be claimed back, and a line can say otherwise", async () => {
    const levy = randomUUID();
    await b.call("accountant", "save_tax", [levy, "Levy", 10, null, true, 50]);
    const split = async (id: string) =>
      one(
        `select sum(tax_minor)::int as tax, sum(cost_tax_minor)::int as cost from {s}.bill_lines where bill_id = $1`,
        [id],
      );
    expect(await split(await bill([{ price: 10_010, tax: levy }], "2026-11-02"))).toEqual({
      tax: 1_001,
      cost: 500,
    });
    expect(
      await split(await bill([{ price: 10_020, tax: levy, claim: 100 }], "2026-11-02")),
    ).toEqual({
      tax: 1_002,
      cost: 0,
    });
    expect(await split(await bill([{ price: 10_030, tax: levy, claim: 0 }], "2026-11-02"))).toEqual(
      {
        tax: 1_003,
        cost: 1_003,
      },
    );
    // The summary has it on a line of its own, and the cost holds it.
    expect((await figures("2026-11-01", "2026-11-30")).filter((f) => f[0] === "bought")).toEqual([
      ["bought", 10, 30_060, 1_503, 1_503],
    ]);
    await expect(
      b.call("accountant", "save_tax", [levy, "Levy", null, null, true, 101]),
    ).rejects.toThrow(/between 0 and 100/);
    await soundTax();
  });

  it("takes the tax out of money that went out or came in without an invoice", async () => {
    const put = async (
      kind: "in" | "out",
      amount: number,
      part: Row,
      who: Person = "accountant",
    ) => {
      const id = randomUUID();
      await b.call(who, "record_money", [
        id,
        kind,
        "2026-10-05",
        usd,
        amount,
        [{ account: kind === "in" ? sales : goods, amount, ...part }],
      ]);
      return id;
    };
    const lines = (id: string) =>
      b
        .rows<{ k: string; d: number; c: number }>(
          `select coalesce(c.key, c.name) as k, l.base_debit_minor::int as d, l.base_credit_minor::int as c from {s}.journal_lines l
           join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
           where e.source_id = $1 and e.purpose = 'booking' order by l.line_no`,
          [id],
        )
        .then((r) => r.map((l) => [l.k, l.d, l.c]));
    // 11.00 with 10% inside: 10.00 and 1.00.
    expect((await lines(await put("in", 1_100, { tax: gst }))).slice(1)).toEqual([
      ["sales", 0, 1_000],
      ["tax_collected", 0, 100],
    ]);
    expect((await lines(await put("out", 2_200, { tax: gst, claim: 50 }))).slice(1)).toEqual([
      ["Rent", 2_100, 0],
      ["tax_paid", 100, 0],
    ]);
    // As the receipt says it, not as it would be worked out.
    const typed = await put("out", 1_000, { tax: gst, tax_amount: 90 });
    expect((await lines(typed)).slice(1)).toEqual([
      ["Rent", 910, 0],
      ["tax_paid", 90, 0],
    ]);
    expect(await figures("2026-10-05", "2026-10-05")).toEqual([
      ["sold", 10, 1_000, 100, 0],
      ["bought", 10, 2_910, 190, 100],
    ]);
    await b.call("accountant", "cancel_money", [typed, "Wrong receipt"]);
    expect(await figures("2026-10-05", "2026-10-05")).toEqual([
      ["sold", 10, 1_000, 100, 0],
      ["bought", 10, 2_000, 100, 100],
    ]);
    // A correction carries its tax too.
    const wrong = await put("out", 1_100, { tax: gst });
    await b.call("accountant", "correct_money", [
      wrong,
      "It was 5.50",
      {
        id: randomUUID(),
        kind: "out",
        date: "2026-10-05",
        account: usd,
        amount: 550,
        parts: [{ account: goods, amount: 550, tax: gst }],
      },
    ]);
    expect((await figures("2026-10-05", "2026-10-05"))[1]).toEqual(["bought", 10, 2_500, 150, 100]);
    for (const part of [
      { tax: randomUUID() },
      { tax_amount: 5 },
      { tax: gst, claim: 120 },
      { tax: gst, tax_amount: 1_001 },
    ])
      await expect(put("out", 1_000, part)).rejects.toThrow(/tax of this entry is not right/);
    await soundTax();
  });

  it("does not change a rate that is on an everyday entry", async () => {
    const tax = randomUUID();
    await b.call("owner", "save_tax", [tax, "Fee", 5, "2026-02-01"]);
    await b.call("accountant", "record_money", [
      randomUUID(),
      "out",
      "2026-10-06",
      usd,
      105,
      [{ account: goods, amount: 105, tax }],
    ]);
    await expect(b.call("owner", "save_tax", [tax, "Fee", 6, "2026-02-01"])).rejects.toThrow(
      /on invoices or bills already/,
    );
    await expect(
      b.call("accountant", "record_money", [
        randomUUID(),
        "out",
        "2026-01-15",
        usd,
        105,
        [{ account: goods, amount: 105, tax }],
      ]),
    ).rejects.toThrow(/tax of this entry is not right/);
  });
});

describe("tax that counts when the money comes (FIN-68)", () => {
  beforeEach(open, 60_000);
  const close = () => b.close();

  it("counts each part payment in its own month, and exactly the tax in the end", async () => {
    await b.call("accountant", "save_tax_due_rule", ["2026-10-01", "paid"]);
    // 100.01 and 10% on it: 10.00.
    const id = await invoice([{ price: 10_001 }], "2026-10-20");
    expect(await figures("2026-10-01", "2026-10-31")).toEqual([]);
    expect(await balance("tax_collected_waiting")).toBe(-1_000);
    await receive(id, 3_667, "2026-10-25");
    await receive(id, 3_667, "2026-11-25");
    await receive(id, 3_667, "2026-12-05");
    const months = [
      await figures("2026-10-01", "2026-10-31"),
      await figures("2026-11-01", "2026-11-30"),
      await figures("2026-12-01", "2026-12-31"),
    ];
    // By hand: 36.67 of 110.01 is 33.337 and 3.333, so 33.34 and 3.33. Of the rest 36.67 is 33.335 and
    // 3.335: a tie, and the first part gets the cent. The last payment takes what is left.
    expect(months).toEqual([
      [["sold", 10, 3_334, 333, 0]],
      [["sold", 10, 3_334, 333, 0]],
      [["sold", 10, 3_333, 334, 0]],
    ]);
    expect(await balance("tax_collected_waiting")).toBe(0);
    expect(await balance("tax_collected")).toBe(-1_000);
    await soundTax();
    await close();
  });

  it("goes the same way for bills, with tax that may not be claimed back", async () => {
    await b.call("accountant", "save_tax_due_rule", ["2026-10-01", "paid"]);
    const id = await bill([{ price: 20_000, claim: 25 }], "2026-10-10");
    expect(await balance("tax_paid_waiting")).toBe(500);
    await paySupplier(id, 11_000, "2026-10-15");
    expect(await figures("2026-10-01", "2026-10-31")).toEqual([["bought", 10, 10_000, 250, 750]]);
    await paySupplier(id, 11_000, "2026-11-15");
    expect(await figures("2026-11-01", "2026-11-30")).toEqual([["bought", 10, 10_000, 250, 750]]);
    expect(await balance("tax_paid_waiting")).toBe(0);
    await soundTax();
    await close();
  });

  it("goes back when a payment is cancelled, and follows a credit note", async () => {
    await b.call("accountant", "save_tax_due_rule", ["2026-10-01", "paid"]);
    const id = await invoice([{ price: 10_000 }], "2026-10-20");
    const first = await receive(id, 5_500, "2026-10-21");
    expect(await figures(null, "2026-12-31")).toEqual([["sold", 10, 5_000, 500, 0]]);
    await b.call("accountant", "cancel_sales_payment", [first, "Cheque bounced"]);
    expect(await figures(null, "2026-12-31")).toEqual([["sold", 10, 0, 0, 0]]);
    expect(await balance("tax_collected_waiting")).toBe(-1_000);
    await soundTax();
    // Half is credited, the other half is paid: only that half is due.
    const note = await creditInvoice(id, 5_000, "2026-11-02");
    expect(await balance("tax_collected_waiting")).toBe(-500);
    await receive(id, 5_500, "2026-11-03");
    expect(await figures("2026-11-01", "2026-11-30")).toEqual([["sold", 10, 5_000, 500, 0]]);
    expect(await balance("tax_collected_waiting")).toBe(0);
    await b.call("accountant", "cancel_credit_note", [note, "A mistake"]);
    expect(await balance("tax_collected_waiting")).toBe(-500);
    await soundTax();
    await close();
  });

  it("takes it back when a paid invoice is credited", async () => {
    await b.call("accountant", "save_tax_due_rule", ["2026-10-01", "paid"]);
    const id = await invoice([{ price: 10_000 }], "2026-10-20");
    await receive(id, 11_000, "2026-10-21");
    await creditInvoice(id, 10_000, "2026-11-05");
    expect(await figures("2026-10-01", "2026-10-31")).toEqual([["sold", 10, 10_000, 1_000, 0]]);
    expect(await figures("2026-11-01", "2026-11-30")).toEqual([["sold", 10, -10_000, -1_000, 0]]);
    await soundTax();
    await close();
  });

  it("leaves open invoices as they were when the setting changes", async () => {
    const old = await invoice([{ price: 10_000 }], "2026-10-20");
    await b.call("accountant", "save_tax_due_rule", ["2026-11-01", "paid"]);
    const later = await invoice([{ price: 20_000 }], "2026-11-02");
    // The first counted when it was sent, so its payment counts nothing.
    await receive(old, 11_000, "2026-11-05");
    await receive(later, 22_000, "2026-11-06");
    expect(await figures("2026-10-01", "2026-10-31")).toEqual([["sold", 10, 10_000, 1_000, 0]]);
    expect(await figures("2026-11-01", "2026-11-30")).toEqual([["sold", 10, 20_000, 2_000, 0]]);
    // And back again: this one waits for its money, the next one does not.
    const waits = await invoice([{ price: 30_000 }], "2026-11-20");
    await b.call("accountant", "save_tax_due_rule", ["2026-12-01", "sent"]);
    await invoice([{ price: 40_000 }], "2026-12-02");
    await receive(waits, 33_000, "2026-12-03");
    expect(await figures("2026-12-01", "2026-12-31")).toEqual([["sold", 10, 70_000, 7_000, 0]]);
    await soundTax();
    await close();
  });

  it("keeps the value of the invoice when the rate moved before it was paid", async () => {
    await b.call("accountant", "save_tax_due_rule", ["2026-10-01", "paid"]);
    // 19,000 Liberian dollars and 1,900 tax at 190: US$100.00 and US$10.00.
    const id = await invoice([{ price: 1_900_000 }], "2026-10-20", { currency: "LRD", rate: 190 });
    await receive(id, 1_045_000, "2026-11-20", { account: lrd, rate: 200 });
    await receive(id, 1_045_000, "2026-12-20", { account: lrd, rate: 180 });
    expect(await figures("2026-11-01", "2026-11-30")).toEqual([["sold", 10, 5_000, 500, 0]]);
    expect(await figures("2026-12-01", "2026-12-31")).toEqual([["sold", 10, 5_000, 500, 0]]);
    await soundTax();
    await close();
  });
});

describe("returns (FIN-26, FIN-69)", () => {
  beforeEach(open, 60_000);
  const close = () => b.close();

  it("finds the next period for every length and first month", async () => {
    const next = async (o: Parameters<typeof setup>[0]) => {
      await setup(o);
      const p = await one<{ f: string; t: string }>(
        `select from_date::text as f, to_date::text as t from {s}.next_tax_period()`,
      );
      return [p.f, p.t];
    };
    expect(await next({ months: 1 })).toEqual(["2026-10-01", "2026-10-31"]);
    expect(await next({ months: 3 })).toEqual(["2026-10-01", "2026-12-31"]);
    // Somebody who starts in the middle of a period files the rest of it.
    expect(await next({ months: 3, first: 2 })).toEqual(["2026-10-01", "2026-10-31"]);
    expect(await next({ months: 2, from: "2026-02-01" })).toEqual(["2026-02-01", "2026-02-28"]);
    expect(await next({ months: 6, from: "2026-09-01" })).toEqual(["2026-09-01", "2026-12-31"]);
    expect(await next({ months: 12, first: 7 })).toEqual(["2026-10-01", "2027-06-30"]);
    await expect(setup({ from: "2025-12-01" })).rejects.toThrow(/before the start of these books/);
    await close();
  });

  it("does not begin after the first tax, and takes in what is written down late", async () => {
    await invoice([{ price: 7_000, tax: null }], "2026-03-02");
    await setup({ from: "2026-08-01" });
    await invoice([{ price: 10_000 }], "2026-08-20");
    await expect(setup({ from: "2026-10-01" })).rejects.toThrow(/tax in the books before/);
    await setup({ from: "2026-08-01" });
    await invoice([{ price: 5_000 }], "2026-07-31");
    // Before the first return the month can still move, but never past what is there.
    await expect(setup({ from: "2026-08-01" })).rejects.toThrow(/tax in the books before/);
    const august = await file("2026-08-31");
    expect(await theReturn(august)).toMatchObject({ collected: 1_500, due: 1_500 });
    // What was sold without tax before the first return is in none.
    const { figures } = await one<{ figures: { net: number }[] }>(
      "select figures from {s}.tax_returns where id = $1",
      [august],
    );
    expect(figures.map((f) => f.net)).toEqual([15_000]);
    await invoice([{ price: 1_000 }], "2026-07-31");
    await setup({ from: "2026-08-01", left: "ask_back" });
    await soundTax();
  });

  it("carries over what is left, three periods in a row", async () => {
    await setup();
    // October: 100 collected, 160 paid. November: 50 and 20. December: 90 and 10.
    await invoice([{ price: 100_000 }], "2026-10-05");
    await bill([{ price: 160_000 }], "2026-10-06");
    await invoice([{ price: 50_000 }], "2026-11-05");
    await bill([{ price: 20_000 }], "2026-11-06");
    await invoice([{ price: 90_000 }], "2026-12-05");
    await bill([{ price: 10_000 }], "2026-12-06");
    const october = await file("2026-10-31");
    expect(await theReturn(october)).toMatchObject({
      collected: 10_000,
      paid: 16_000,
      due: 0,
      left: 6_000,
    });
    await soundTax();
    const november = await file("2026-11-30");
    expect(await theReturn(november)).toMatchObject({ brought: 6_000, due: 0, left: 3_000 });
    await soundTax();
    const december = await file("2026-12-31");
    expect(await theReturn(december)).toMatchObject({
      collected: 9_000,
      paid: 1_000,
      brought: 3_000,
      due: 5_000,
      left: 0,
    });
    expect(await balance("tax_refund")).toBe(0);
    expect(await balance("tax_due")).toBe(-5_000);
    await soundTax();
    // One is taken back only after the ones that follow it.
    await expect(b.call("accountant", "take_back_tax_return", [october, "x"])).rejects.toThrow(
      /later return/,
    );
    await b.call("accountant", "take_back_tax_return", [december, "Wrong month"]);
    expect(await balance("tax_refund")).toBe(3_000);
    await soundTax();
    expect(await theReturn(await file("2026-12-31"))).toMatchObject({ brought: 3_000, due: 5_000 });
    await soundTax();
    await close();
  });

  it("asks for it back, and books the money once", async () => {
    await setup({ left: "ask_back" });
    await bill([{ price: 60_000 }], "2026-10-06");
    await invoice([{ price: 50_000 }], "2026-11-05");
    await invoice([{ price: 10_000 }], "2026-12-05");
    const october = await file("2026-10-31");
    const november = await file("2026-11-30");
    expect(await theReturn(november)).toMatchObject({ brought: 0, due: 5_000, left: 0 });
    await file("2026-12-31");
    expect(await balance("tax_refund")).toBe(6_000);
    const back = randomUUID();
    const come = (id: string, amount: number, who: Person = "accountant") =>
      b.meanwhile(who, (tx) =>
        tx.unsafe(`select ${b.s}.pay_tax($1, $2, $3, $4, '2027-01-10')`, [
          id,
          october,
          usd,
          amount,
        ]),
      );
    // The same press twice at the same moment, and somebody else who enters it too.
    const said = await Promise.allSettled([
      come(back, 6_000),
      come(back, 6_000),
      come(randomUUID(), 6_000, "owner"),
    ]);
    expect(said.filter((x) => x.status === "rejected").length).toBeGreaterThanOrEqual(1);
    expect(await balance("tax_refund")).toBe(0);
    expect((await theReturn(october)).settled).toBe(6_000);
    await expect(come(randomUUID(), 1)).rejects.toThrow(/more than what is open/);
    // Handing over in two parts.
    const first = randomUUID();
    await b.call("accountant", "pay_tax", [first, november, usd, 2_000, "2026-12-10"]);
    await b.call("accountant", "pay_tax", [randomUUID(), november, usd, 3_000, "2026-12-11"]);
    expect(await balance("tax_due")).toBe(-1_000);
    await soundTax();
    await expect(b.call("accountant", "cancel_money", [first, "x"])).rejects.toThrow(
      /belongs to a tax return/,
    );
    await expect(b.call("accountant", "take_back_tax_return", [november, "x"])).rejects.toThrow(
      /Cancel the payments/,
    );
    await b.call("accountant", "cancel_tax_payment", [first, "Twice"]);
    await expect(b.call("accountant", "cancel_tax_payment", [first, "Twice"])).rejects.toThrow(
      /already cancelled/,
    );
    expect((await theReturn(november)).settled).toBe(3_000);
    await soundTax();
    await close();
  });

  it("keeps the figures of a filed period and lists what changed later", async () => {
    await setup();
    const id = await invoice([{ price: 100_000 }], "2026-10-05");
    await bill([{ price: 30_000, claim: 50 }], "2026-10-06");
    const october = await file("2026-10-31", { reference: "LRA-1", filed_on: "2026-11-15" });
    const kept = () =>
      one(`select figures, due_minor::int as due from {s}.tax_returns where id = $1`, [october]);
    const before = await kept();
    expect(before).toMatchObject({
      due: 8_500,
      figures: [
        { side: "sold", net: 100_000, tax: 10_000, cost: 0, name: "GST", percent: 10 },
        { side: "bought", net: 30_000, tax: 1_500, cost: 1_500 },
      ],
    });
    expect(await b.rows(`select * from {s}.tax_changes`)).toEqual([]);

    // A credit note, a late bill and a cancelled entry, all with a day in October.
    await creditInvoice(id, 20_000, "2026-10-28");
    await bill([{ price: 5_000 }], "2026-10-30");
    await invoice([{ price: 40_000 }], "2026-11-03");
    expect(
      await b.rows(`select id, entries::int, tax_minor::int as tax from {s}.tax_changes`),
    ).toEqual([{ id: october, entries: 2, tax: -2_500 }]);
    expect(await kept()).toEqual(before);
    await expect(
      b.rows(`update {s}.tax_returns set due_minor = 1 where id = $1`, [october]),
    ).rejects.toThrow(/keeps its figures/);
    await expect(b.rows(`update {s}.tax_lines set tax_minor = 1`)).rejects.toThrow(/never changes/);
    await expect(b.rows(`delete from {s}.tax_lines`)).rejects.toThrow(/never changes/);

    // They go into the next return by themselves.
    const november = await file("2026-11-30");
    expect(await theReturn(november)).toMatchObject({ collected: 2_000, paid: 500, due: 1_500 });
    expect(await b.rows(`select * from {s}.tax_changes`)).toEqual([]);
    await soundTax();

    // Or into a correction of the old one.
    await b.call("accountant", "take_back_tax_return", [november, "Correct October first"]);
    const correction = randomUUID();
    await b.call("accountant", "file_tax_return", [
      correction,
      { corrects: october, left_over: "ask_back" },
    ]);
    expect(await theReturn(correction)).toMatchObject({
      kind: "correction",
      from: "2026-10-01",
      to: "2026-10-31",
      collected: -2_000,
      paid: 500,
      left: 2_500,
    });
    expect(await theReturn(await file("2026-11-30"))).toMatchObject({
      collected: 4_000,
      paid: 0,
      due: 4_000,
    });
    await expect(
      b.call("accountant", "file_tax_return", [randomUUID(), { corrects: october }]),
    ).rejects.toThrow(/Nothing changed/);
    await soundTax();
    await close();
  });

  it("goes into a closed month from today, and refuses what is not over", async () => {
    await setup();
    await invoice([{ price: 100_000 }], "2026-10-05");
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-10-01'`);
    const id = await file("2026-10-31");
    expect(
      await b.value(`select entry_date::text from {s}.journal_entries where source_id = $1`, [id]),
    ).toBe("2027-01-15");
    await file("2026-11-30");
    await file("2026-12-31");
    await expect(file("2027-01-31")).rejects.toThrow(/not over yet/);
    await expect(file("2026-12-31")).rejects.toThrow(/filed already/);
    await soundTax();
    await close();
  });

  it("is filed once, whoever is faster, and not with figures that changed", async () => {
    await setup();
    await invoice([{ price: 100_000 }], "2026-10-05");
    await expect(file("2026-10-31", { seen: { collected: 9_000, paid: 0 } })).rejects.toThrow(
      /changed in the meantime/,
    );
    const same = randomUUID();
    const go = (id: string, who: Person) =>
      b.meanwhile(who, (tx) =>
        tx.unsafe(`select ${b.s}.file_tax_return($1, $2::text::jsonb)`, [
          id,
          JSON.stringify({ to: "2026-10-31" }),
        ]),
      );
    await Promise.allSettled([
      go(same, "accountant"),
      go(same, "accountant"),
      go(randomUUID(), "owner"),
    ]);
    expect(await b.rows(`select count(*)::int as n from {s}.tax_returns`)).toEqual([{ n: 1 }]);
    expect(await balance("tax_due")).toBe(-10_000);
    await soundTax();
    await close();
  });

  it("counts a starting balance on a tax account and an entry by hand", async () => {
    const collected = await b.account("tax_collected");
    await setup();
    await b.book(
      [
        { account: collected, credit: 700 },
        { account: usd, debit: 700 },
      ],
      { date: "2026-10-02" },
    );
    expect(await figures(null, "2026-10-31")).toEqual([["sold", null, 0, 700, 0]]);
    expect(await theReturn(await file("2026-10-31"))).toMatchObject({ collected: 700, due: 700 });
    await soundTax();
    await close();
  });
});

describe("a return in another currency (FIN-70)", () => {
  beforeAll(open, 60_000);
  afterAll(() => b.close());

  it("is worked out at the official rate, kept, and paid in either currency", async () => {
    await setup({ currency: "LRD" });
    await invoice([{ price: 100_000 }], "2026-10-05"); // US$100.00 tax
    await bill([{ price: 40_000 }], "2026-10-06"); // US$40.00 tax
    await expect(file("2026-10-31", { rate: 190.5, divides: true })).rejects.toThrow(
      /where the rate comes from/,
    );
    await expect(file("2026-10-31")).rejects.toThrow(/Enter the exchange rate/);
    const id = await file("2026-10-31", {
      rate: 190.5,
      divides: true,
      rate_source: "Central Bank, 31 October 2026",
    });
    // By hand: 100 x 190.50 = 19,050.00; 40 x 190.50 = 7,620.00; the difference 11,430.00, worth US$60.00.
    expect(await theReturn(id)).toMatchObject({
      currency: "LRD",
      collected: 1_905_000,
      paid: 762_000,
      due: 1_143_000,
      due_base: 6_000,
    });
    expect(
      await one(
        `select rate::float as rate, rate_source, figures from {s}.tax_returns where id = $1`,
        [id],
      ),
    ).toMatchObject({
      rate: 190.5,
      rate_source: "Central Bank, 31 October 2026",
      figures: [
        { side: "sold", net_own: 19_050_000, tax_own: 1_905_000 },
        { side: "bought", net_own: 7_620_000, tax_own: 762_000 },
      ],
    });
    // Half is paid in Liberian dollars when one US dollar buys 200: US$28.58 instead of US$30.00.
    await b.call("accountant", "pay_tax", [
      randomUUID(),
      id,
      lrd,
      571_500,
      "2026-11-10",
      null,
      null,
      200,
      true,
    ]);
    expect(await balance("tax_due")).toBe(-3_000);
    expect(await balance("exchange")).toBe(-142);
    // The other half from the bank in US dollars.
    await expect(
      b.call("accountant", "pay_tax", [randomUUID(), id, usd, 2_900, "2026-11-11"]),
    ).rejects.toThrow(/how much of the return/);
    await b.call("accountant", "pay_tax", [
      randomUUID(),
      id,
      usd,
      2_900,
      "2026-11-11",
      null,
      571_500,
    ]);
    expect(await balance("tax_due")).toBe(0);
    expect(await balance("exchange")).toBe(-242);
    await soundTax();
  });

  it("carries money left over at the value it had", async () => {
    await bill([{ price: 20_000 }], "2026-11-06"); // US$20.00
    const november = await file("2026-11-30", {
      rate: 200,
      divides: true,
      rate_source: "Central Bank",
    });
    expect(await theReturn(november)).toMatchObject({ left: 400_000, left_base: 2_000 });
    await invoice([{ price: 50_000 }], "2026-12-05"); // US$50.00
    // At 160: 8,000.00 collected, less 4,000.00 from November, makes 4,000.00 or US$25.00. The 4,000.00
    // from November were US$20.00 in the books and are US$25.00 now: a gain of US$5.00.
    const december = await file("2026-12-31", {
      rate: 160,
      divides: true,
      rate_source: "Central Bank",
    });
    expect(await theReturn(december)).toMatchObject({
      brought: 400_000,
      due: 400_000,
      due_base: 2_500,
    });
    expect(await balance("exchange")).toBe(-742);
    expect(await balance("tax_refund")).toBe(0);
    await soundTax();
  });
});

describe("who may", () => {
  beforeAll(open, 60_000);
  afterAll(() => b.close());

  it("lets the office file and pay, and others not", async () => {
    await setup();
    await invoice([{ price: 100_000 }], "2026-10-05");
    const work: [string, unknown[]][] = [
      ["save_tax_setup", [1, 1, "2026-10-01", "USD", 21, "carry"]],
      ["save_tax_due_rule", ["2028-01-01", "paid"]],
      ["file_tax_return", [randomUUID(), { to: "2026-10-31" }]],
      ["take_back_tax_return", [randomUUID(), "x"]],
      ["pay_tax", [randomUUID(), randomUUID(), usd, 100, "2026-11-01"]],
      ["cancel_tax_payment", [randomUUID(), "x"]],
    ];
    for (const who of EVERYBODY) {
      const may = ["owner", "admin", "accountant"].includes(who);
      for (const [name, args] of work) {
        const said = await b.call(who, name, args).then(
          () => "ok",
          (e: { code?: string }) => e.code ?? "?",
        );
        expect([who, name, said === "42501"]).toEqual([who, name, !may]);
      }
      const seen = await b
        .as(who, (tx) => tx.unsafe(`select count(*)::int as n from ${b.s}.tax_lines`))
        .then((r) => Number(r[0]?.n));
      expect([who, seen > 0]).toEqual([who, may || who === "auditor"]);
      await expect(
        b.as(who, (tx) => tx.unsafe(`update ${b.s}.tax_lines set return_id = null`)),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe("whatever happens", () => {
  beforeAll(open, 60_000);
  afterAll(() => b.close());

  it("says the same as the tax accounts after a long time of mixed work", async () => {
    const random = seededRandom(20_270_131);
    const half = randomUUID();
    await b.call("owner", "save_tax", [half, "Levy", 7.5, null, true, 50]);
    await setup({ months: 1, from: "2026-07-01", currency: "LRD" });
    await b.call("accountant", "save_tax_due_rule", ["2026-08-15", "paid"]);
    await b.call("accountant", "save_tax_due_rule", ["2026-11-15", "sent"]);
    const open: { id: string; bill: boolean; left: number; currency: string; pays: string[] }[] =
      [];
    let returns = 0;
    for (let step = 0; step < 170; step += 1) {
      const day = new Date(Date.UTC(2026, 6, 1) + Math.floor((step * 184) / 170) * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const lines = () =>
        Array.from({ length: random.int(1, 3) }, () => ({
          price: random.int(1, 900_000),
          tax: random.pick([gst, gst, half, null]),
        }));
      const currency = random.pick(["USD", "USD", "LRD"]);
      const rate = currency === "LRD" ? random.int(17_000, 21_000) / 100 : undefined;
      const act = random.int(1, 100);
      if (act <= 40) {
        const isBill = random.int(1, 2) === 1;
        const list = lines();
        const id = isBill
          ? await bill(list, day, { currency, rate })
          : await invoice(list, day, { currency, rate });
        const total = Number(
          await b.value(
            `select total_minor::text from {s}.${isBill ? "bills" : "sales_invoices"} where id = $1`,
            [id],
          ),
        );
        open.push({ id, bill: isBill, left: total, currency, pays: [] });
      } else if (act <= 75) {
        const list = open.filter((x) => x.left > 0);
        if (list.length === 0) continue;
        const d = random.pick(list);
        const amount = random.int(1, 3) === 1 ? d.left : random.int(1, d.left);
        const how = {
          account: d.currency === "USD" ? usd : lrd,
          rate: d.currency === "USD" ? undefined : random.int(170, 210),
        };
        d.pays.push(
          d.bill
            ? await paySupplier(d.id, amount, day, how)
            : await receive(d.id, amount, day, how),
        );
        d.left -= amount;
      } else if (act <= 83) {
        const list = open.filter((x) => x.pays.length > 0);
        if (list.length === 0) continue;
        const d = random.pick(list);
        const pay = d.pays.pop() as string;
        const amount = Number(
          await b.value(`select amount_minor::text from {s}.money_entries where id = $1`, [pay]),
        );
        await b.call("accountant", d.bill ? "cancel_supplier_payment" : "cancel_sales_payment", [
          pay,
          "Wrong",
        ]);
        d.left += amount;
      } else if (act <= 93) {
        if (open.length === 0) continue;
        const d = random.pick(open);
        const line = await one<{ amount: number }>(
          d.bill
            ? `select amount_minor::int as amount from {s}.bill_lines where bill_id = $1 order by line_no limit 1`
            : `select amount_minor::int as amount from {s}.sales_lines where invoice_id = $1 order by line_no limit 1`,
          [d.id],
        );
        const amount = random.int(1, Math.max(1, Math.floor(line.amount / 2)));
        // Credited twice, it can be more than what is left: then nothing may change.
        await (d.bill ? creditBill(d.id, amount, day) : creditInvoice(d.id, amount, day)).catch(
          () => null,
        );
        d.left = Number(
          await b.value(
            `select (total_minor - paid_minor - credited_minor)::text from {s}.${d.bill ? "bills" : "sales_invoices"} where id = $1`,
            [d.id],
          ),
        );
        // Money that became credit stays paid; those payments are left alone.
        d.pays = [];
      } else {
        const to = await b.value(`select to_date::text from {s}.next_tax_period()`);
        if (day > to) {
          await file(to, {
            rate: random.int(170, 210),
            divides: true,
            rate_source: "Central Bank",
            left_over: random.pick(["carry", "ask_back"]),
          });
          returns += 1;
        }
      }
      if (step % 17 === 0) await soundTax();
    }
    await soundTax();
    expect(returns).toBeGreaterThan(2);
    // Everything paid: nothing waits.
    for (const d of open.filter((x) => x.left > 0)) {
      const how = {
        account: d.currency === "USD" ? usd : lrd,
        rate: d.currency === "USD" ? undefined : 199,
      };
      await (d.bill
        ? paySupplier(d.id, d.left, "2027-01-14", how)
        : receive(d.id, d.left, "2027-01-14", how));
    }
    expect([await balance("tax_collected_waiting"), await balance("tax_paid_waiting")]).toEqual([
      0, 0,
    ]);
    await soundTax();
  }, 120_000);
});
