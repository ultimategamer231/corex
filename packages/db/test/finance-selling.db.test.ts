// Selling in Corex Finance: taxes and discounts on a line, quotes, credit notes, deposits, credit
// of customers and refunds, the look of the documents, how to pay, private links, "I have paid"
// and the mark of a tax office. FIN-18 to FIN-21, FIN-87 to FIN-89, FIN-91, FIN-96.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let customer: string;
let other: string;
let usd: string;
let lrd: string;
let sales: string;
let services: string;
let gst: string;
let vat: string;

type Line = {
  description?: string;
  quantity?: number;
  price: number;
  discount?: number;
  tax?: string;
  account?: string;
};
type Doc = Row & { number: string; status: string; total: number; open: number; paper: Row };

const line = (l: Line) => ({ description: "Rice", quantity: 1, ...l });
const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

async function draft(
  lines: Line[],
  o: {
    contact?: string;
    currency?: string;
    due?: string | null;
    more?: Row;
    id?: string;
    who?: Person;
  } = {},
) {
  const id = o.id ?? randomUUID();
  await b.call(o.who ?? "accountant", "save_sales_invoice", [
    id,
    o.contact ?? customer,
    o.currency ?? "USD",
    o.due ?? null,
    null,
    lines.map(line),
    o.more ?? {},
  ]);
  return id;
}
async function invoice(
  lines: Line[],
  o: Parameters<typeof draft>[1] & { date?: string; rate?: number } = {},
) {
  const id = await draft(lines, o);
  await b.call(o.who ?? "accountant", "issue_sales_invoice", [
    id,
    o.date ?? "2027-01-05",
    o.rate ?? null,
    false,
  ]);
  return id;
}
const lineIds = async (id: string) =>
  (
    await b.rows<{ id: string }>(
      `select id from {s}.sales_lines where invoice_id = $1 order by line_no`,
      [id],
    )
  ).map((l) => l.id);
const state = (id: string) =>
  one(
    `select status, total_minor::int as total, tax_minor::int as tax, paid_minor::int as paid,
      credited_minor::int as credited from {s}.sales_invoices where id = $1`,
    [id],
  );
const receive = (
  amount: number,
  uses: { invoice: string; amount: number }[],
  o: { id?: string; account?: string; date?: string; who?: Person; contact?: string } = {},
) =>
  b.call<string>(o.who ?? "accountant", "receive_customer_money", [
    o.id ?? randomUUID(),
    o.contact ?? customer,
    amount,
    "bank",
    o.account ?? usd,
    o.date ?? "2027-01-10",
    uses,
  ]);
const credit = (id: string) =>
  one(
    `select amount_minor::int as amount, used_minor::int as used, base_minor::int as base, used_base::int as used_base, status
     from {s}.customer_credits where id = $1`,
    [id],
  );
const doc = (kind: string, id: string, params: Row = {}, who: Person = "accountant") =>
  b.call<Doc>(who, "read_document", [kind, id, params]);

/** What must be true of the books whatever happened (FIN-01, FIN-20, FIN-31). */
async function soundBooks() {
  expect(
    await b.rows(
      `select j.id from {s}.journal_entries j join {s}.journal_lines l on l.entry_id = j.id
       group by j.id having sum(l.base_debit_minor) <> sum(l.base_credit_minor)`,
    ),
    "every entry balances",
  ).toEqual([]);
  expect(
    await b.rows(
      `select i.id, i.total_minor - i.paid_minor - i.credited_minor as open, x.open as booked
       from {s}.sales_invoices i left join lateral (
         select coalesce(sum(l.debit_minor - l.credit_minor), 0) as open, coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) as base
         from {s}.journal_lines l where l.document_id = i.id) x on true
       where i.status not in ('draft', 'void') and (x.open <> i.total_minor - i.paid_minor - i.credited_minor
         or (x.open = 0 and x.base <> 0))
         or i.status = 'void' and (x.open <> 0 or x.base <> 0)`,
    ),
    "the ledger says the same about every invoice",
  ).toEqual([]);
  expect(
    await b.rows(
      `select c.id from {s}.customer_credits c left join lateral (
         select coalesce(sum(l.credit_minor - l.debit_minor), 0) as open, coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0) as base
         from {s}.journal_lines l where l.document_id = c.id) x on true
       where case c.status when 'void' then x.open <> 0 or x.base <> 0
         else x.open <> c.amount_minor - c.used_minor or x.base <> c.base_minor - c.used_base end`,
    ),
    "and about every credit",
  ).toEqual([]);
  // On paid basis: what came in, less what was given back, less what still belongs to customers.
  const sums = await one<{ cash: string; paid: string; credit: string; given: string }>(
    `select
       (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         join {s}.money_entries m on m.id = e.source_id
         where e.source_kind = 'money' and c.section = 'money' and m.for_kind in ('sales_payment', 'refund')) as cash,
       (select coalesce(sum(base_credit_minor - base_debit_minor), 0) from {s}.paid_lines) as paid,
       (select coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0) from {s}.journal_lines l
         join {s}.chart_accounts c on c.id = l.account_id where c.key = 'customer_credit') as credit,
       (select coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0) from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         join {s}.refunds r on r.id = e.source_id where c.key = 'exchange') as given`,
  );
  expect(
    Number(sums.paid) + Number(sums.credit) + Number(sums.given),
    "paid basis is the cash",
  ).toBe(Number(sums.cash));
}

beforeAll(async () => {
  b = await openBusiness("fin_sell", { start: "2026-01-01" });
  await b.call("owner", "use_currency", ["LRD", true]);
  sales = await b.account("sales");
  services = await b.call<string>("owner", "add_category", ["Service income", "income"]);
  usd = randomUUID();
  lrd = randomUUID();
  for (const [id, name, currency] of [
    [usd, "Bank", "USD"],
    [lrd, "Mobile money", "LRD"],
  ])
    await b.call("owner", "add_money_account", [id, name, "bank", currency]);
  customer = randomUUID();
  other = randomUUID();
  await b.rows(
    `insert into {s}.counterparties (id, name, type, address, phone) values
      ($1, 'Harbour Kitchen', 'customer', 'Broad Street', '+231770000001'),
      ($2, 'Second Customer', 'customer', null, null)`,
    [customer, other],
  );
  gst = randomUUID();
  vat = randomUUID();
  await b.call("owner", "save_tax", [gst, "GST", 12, null]);
  await b.call("owner", "save_tax", [vat, "VAT", 7.5, null]);
}, 120_000);
afterAll(async () => {
  await b.close();
});

describe("FIN-16, prices, discounts and taxes", () => {
  it("rounds the tax once for each rate and lets the lines share it", async () => {
    // Three times 12% of 0.33 is 0.1188 = 0.12, not 3 × 0.04.
    const id = await draft([
      { price: 33, tax: gst },
      { price: 33, tax: gst },
      { price: 33, tax: gst },
      { price: 1000, tax: vat, discount: 10 },
      { price: 500 },
    ]);
    expect(
      (
        await b.rows(
          `select amount_minor::int as a, tax_minor::int as t from {s}.sales_lines where invoice_id = $1 order by line_no`,
          [id],
        )
      ).map((l) => [l.a, l.t]),
    ).toEqual([
      [33, 4],
      [33, 4],
      [33, 4],
      [900, 68],
      [500, 0],
    ]);
    expect(await state(id)).toMatchObject({ total: 1579, tax: 80 });
  });

  it("rounds it for every line when the business wants that", async () => {
    await b.call("owner", "save_selling_settings", ["line", false, 30, 90]);
    const id = await draft([
      { price: 38, tax: gst },
      { price: 38, tax: gst },
    ]);
    expect(await state(id)).toMatchObject({ total: 86, tax: 10 });
    await b.call("owner", "save_selling_settings", ["invoice", false, 30, 90]);
    const again = await draft([
      { price: 38, tax: gst },
      { price: 38, tax: gst },
    ]);
    expect(await state(again)).toMatchObject({ total: 85, tax: 9 });
  });

  it("takes the tax out of prices that already include it", async () => {
    const id = await invoice(
      [
        { price: 11_200, tax: gst },
        { price: 999, tax: gst },
      ],
      {
        more: { tax_included: true },
      },
    );
    expect(await state(id)).toMatchObject({ total: 12_199, tax: 1307 });
    expect((await doc("invoice", id)).lines).toMatchObject([{ amount: 11_200 }, { amount: 999 }]);
  });

  it("books what was earned and the tax apart", async () => {
    const id = await invoice([
      { price: 10_000, tax: gst },
      { price: 5000, account: services },
    ]);
    const lines = await b.rows(
      `select c.key, c.name, l.debit_minor::int as d, l.credit_minor::int as c, l.tax_rate_id is not null as taxed
       from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
       where e.source_id = $1 order by l.line_no`,
      [id],
    );
    expect(lines).toMatchObject([
      { key: "customers", d: 16_200, c: 0 },
      { key: "sales", d: 0, c: 10_000, taxed: false },
      { name: "Service income", d: 0, c: 5000 },
      { key: "tax_collected", d: 0, c: 1200, taxed: true },
    ]);
  });

  it("uses the rate of the day of the invoice, and keeps it", async () => {
    const tax = randomUUID();
    await b.call("owner", "save_tax", [tax, "Levy", 10, "2026-01-01"]);
    await b.call("owner", "save_tax", [tax, "Levy", 15, "2027-01-08"]);
    const before = await invoice([{ price: 1000, tax }], { date: "2027-01-07" });
    const after = await invoice([{ price: 1000, tax }], { date: "2027-01-08" });
    expect(await state(before)).toMatchObject({ tax: 100 });
    expect(await state(after)).toMatchObject({ tax: 150 });
    await expect(b.call("owner", "save_tax", [tax, "Levy", 20, "2027-01-08"])).rejects.toThrow(
      /on invoices or bills already/,
    );
    await expect(invoice([{ price: 1000, tax }], { date: "2025-12-01" })).rejects.toThrow(
      /no rate on the day/,
    );
  });

  it("refuses lines that make no sense", async () => {
    for (const [l, say] of [
      [{ price: 100, quantity: 0 }, /quantity/],
      [{ price: -1 }, /price/],
      [{ price: 100, discount: 101 }, /discount/],
      [{ price: 100, description: " " }, /what is sold/],
      [{ price: 100, quantity: 1.23456 }, /four decimals/],
      [{ price: 100, account: await b.account("customers") }, /income category/],
    ] as const)
      await expect(draft([l as Line])).rejects.toThrow(say);
  });

  it("does not let two people overwrite each other", async () => {
    const id = await draft([{ price: 100 }]);
    await draft([{ price: 200 }], { id, more: { revision: 1 } });
    await expect(draft([{ price: 300 }], { id, more: { revision: 1 } })).rejects.toThrow(
      /Somebody else changed/,
    );
    // The same thing sent twice is no conflict.
    await draft([{ price: 200 }], { id, more: { revision: 1 } });
    expect(await state(id)).toMatchObject({ total: 200 });
  });
});

describe("items", () => {
  it("keeps the list of what is sold", async () => {
    const id = randomUUID();
    await b.call("accountant", "save_item", [
      id,
      "Rice 25 kg",
      "R25",
      null,
      "USD",
      2400,
      gst,
      null,
    ]);
    await b.call("accountant", "save_item", [
      id,
      "Rice 25 kg",
      "R25",
      null,
      "USD",
      2500,
      gst,
      null,
    ]);
    expect(
      await one(`select price_minor::int as p, account_id from {s}.items where id = $1`, [id]),
    ).toEqual({ p: 2500, account_id: sales });
    await expect(
      b.call("accountant", "save_item", [randomUUID(), "Other", "r25", null, "USD", 1, null, null]),
    ).rejects.toThrow(/already has this code/);
    await expect(
      b.call("staff", "save_item", [randomUUID(), "Mine", null, null, "USD", 1, null, null]),
    ).rejects.toThrow(/role/);
    expect(await b.as("staff", (tx) => tx.unsafe(`select id from ${b.s}.items`))).toHaveLength(1);
  });
});

describe("FIN-18, numbers", () => {
  it("gives the next number and keeps the start of that day", async () => {
    const a = await invoice([{ price: 100 }]);
    await b.call("owner", "save_document_look", [
      { invoice_prefix: "sh/", invoice_title: "Tax invoice" },
    ]);
    const c = await invoice([{ price: 100 }]);
    const [x, y] = [await doc("invoice", a), await doc("invoice", c)];
    expect(x.number).toMatch(/^INV-\d{6}$/);
    expect(y.number).toMatch(/^SH\/\d{6}$/);
    expect(Number(y.number.slice(3))).toBe(Number(x.number.slice(4)) + 1);
    expect((x.paper.look as Row).invoice_title).toBe("Invoice");
    expect((y.paper.look as Row).invoice_title).toBe("Tax invoice");
    await b.call("owner", "save_document_look", [
      { invoice_prefix: "INV-", invoice_title: "Invoice" },
    ]);
    expect((await doc("invoice", c)).number).toBe(y.number);
  });

  it("goes on from the old paper, and never back", async () => {
    await b.call("owner", "set_next_number", ["quote", 500]);
    await expect(b.call("owner", "set_next_number", ["quote", 499])).rejects.toThrow(
      /used already/,
    );
    await expect(b.call("accountant", "set_next_number", ["quote", 900])).rejects.toThrow(/role/);
    const next = (who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe<Row[]>(`select kind, next::int from ${b.s}.next_numbers() order by kind`),
      );
    expect(await next("owner")).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "quote", next: 500 })]),
    );
    // Quotes, invoices, credit notes, receipts and orders.
    expect(await next("owner")).toHaveLength(5);
    await expect(next("accountant")).rejects.toThrow(/role/);
    const id = randomUUID();
    await b.call("accountant", "save_quote", [
      id,
      customer,
      "USD",
      null,
      null,
      [line({ price: 5 })],
    ]);
    expect(Number(await b.call("accountant", "send_quote", [id, "2027-01-05"]))).toBe(500);
  });

  it("numbers twenty invoices sent at the same moment without a gap", async () => {
    const ids = await Promise.all(Array.from({ length: 20 }, () => draft([{ price: 100 }])));
    const numbers = await Promise.all(
      ids.map((id) =>
        b.meanwhile("accountant", async (tx) =>
          Number(
            (await tx.unsafe(`select ${b.s}.issue_sales_invoice('${id}', '2027-01-06') as n`))[0]
              ?.n,
          ),
        ),
      ),
    );
    numbers.sort((x, y) => x - y);
    expect(numbers).toEqual(numbers.map((_n, i) => (numbers[0] ?? 0) + i));
  });
});

describe("quotes", () => {
  const quote = async (valid: string | null = "2027-01-31") => {
    const id = randomUUID();
    await b.call("accountant", "save_quote", [
      id,
      customer,
      "USD",
      valid,
      "Delivery in two days",
      [line({ price: 1000, quantity: 2.5, tax: gst })],
      { reference: "PO 7", tax_included: true },
    ]);
    return id;
  };

  it("becomes one invoice, also when two people press at the same moment", async () => {
    const id = await quote();
    await b.call("accountant", "send_quote", [id, "2027-01-05"]);
    await expect(
      b.call("accountant", "save_quote", [id, customer, "USD", null, null, []]),
    ).rejects.toThrow(/does not change/);
    const made = await Promise.all(
      Array.from({ length: 5 }, () =>
        b.meanwhile("accountant", async (tx) =>
          String(
            (await tx.unsafe(`select ${b.s}.quote_to_invoice('${id}', '${randomUUID()}') as v`))[0]
              ?.v,
          ),
        ),
      ),
    );
    expect(new Set(made).size).toBe(1);
    expect(
      await one(
        `select status, total_minor::int as total, tax_minor::int as tax, reference, notes, tax_included from {s}.sales_invoices where id = $1`,
        [made[0]],
      ),
    ).toEqual({
      status: "draft",
      total: 2500,
      tax: 268,
      reference: "PO 7",
      notes: "Delivery in two days",
      tax_included: true,
    });
    expect((await doc("quote", id)).status).toBe("accepted");
    await expect(b.call("accountant", "answer_quote", [id, false])).rejects.toThrow(
      /invoice already/,
    );
    // A draft that is thrown away gives the quote back.
    await b.call("accountant", "delete_sales_draft", [made[0]]);
    await b.call("accountant", "answer_quote", [id, false]);
    expect((await doc("quote", id)).status).toBe("declined");
  });

  it("books nothing", async () => {
    const before = await b.value(`select count(*)::int from {s}.journal_entries`);
    await b.call("accountant", "send_quote", [await quote(null), "2027-01-05"]);
    expect(await b.value(`select count(*)::int from {s}.journal_entries`)).toBe(before);
    await expect(
      b.call("accountant", "send_quote", [await quote("2027-01-01"), "2027-01-05"]),
    ).rejects.toThrow(/last day/);
  });
});

describe("FIN-20, money from customers", () => {
  it("pays several invoices at once and keeps the rest as credit", async () => {
    const [a, c] = [await invoice([{ price: 1000 }]), await invoice([{ price: 2000, tax: gst }])];
    const id = await receive(3500, [
      { invoice: a, amount: 1000 },
      { invoice: c, amount: 2000 },
    ]);
    expect(await state(a)).toMatchObject({ status: "paid", paid: 1000 });
    expect(await state(c)).toMatchObject({ status: "partially_paid", paid: 2000 });
    expect(await credit(id)).toMatchObject({ amount: 500, used: 0 });
    const paper = await doc("receipt", id);
    expect(paper).toMatchObject({ total: 3500, credit: 500, method: "bank" });
    expect(paper.uses).toMatchObject([
      { amount: 1000, open: 0 },
      { amount: 2000, open: 240 },
    ]);
    await soundBooks();
  });

  it("refuses more than what is open, other customers and invoices listed twice", async () => {
    const a = await invoice([{ price: 1000 }]);
    const theirs = await invoice([{ price: 1000 }], { contact: other });
    await expect(receive(2000, [{ invoice: a, amount: 1001 }])).rejects.toThrow(
      /more than what is still open/,
    );
    await expect(receive(2000, [{ invoice: theirs, amount: 1000 }])).rejects.toThrow(/not found/);
    await expect(
      receive(2000, [
        { invoice: a, amount: 1 },
        { invoice: a, amount: 1 },
      ]),
    ).rejects.toThrow(/twice/);
    await expect(receive(500, [{ invoice: a, amount: 1000 }])).rejects.toThrow(
      /more than the money/,
    );
    await expect(
      receive(500, [{ invoice: a, amount: 500 }], { date: "2027-01-04" }),
    ).rejects.toThrow(/before the day/);
  });

  it("saves the same payment once, and lets only one of two pay the last of an invoice", async () => {
    const a = await invoice([{ price: 1000 }]);
    const id = randomUUID();
    const uses = JSON.stringify([{ invoice: a, amount: 600 }]);
    const pay = (key: string) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(
          `select ${b.s}.receive_customer_money('${key}', '${customer}', 600, 'cash', '${usd}', '2027-01-10', '${uses}')`,
        ),
      );
    await Promise.all([pay(id), pay(id), pay(id)]);
    expect(await state(a)).toMatchObject({ paid: 600 });
    const tries = await Promise.allSettled([pay(randomUUID()), pay(randomUUID())]);
    expect(tries.every((t) => t.status === "rejected")).toBe(true);
    await expect(receive(700, [{ invoice: a, amount: 400 }], { id })).rejects.toThrow(
      /other details/,
    );
    await soundBooks();
  });

  it("uses a deposit for an invoice, once", async () => {
    const deposit = await receive(1000, []);
    const [a, c] = [await invoice([{ price: 800, tax: gst }]), await invoice([{ price: 800 }])];
    const use = (key: string, to: string, amount: number) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(
          `select ${b.s}.use_credit('${key}', '${deposit}', '${to}', ${amount}, '2027-01-12')`,
        ),
      );
    const tries = await Promise.allSettled([use(randomUUID(), a, 600), use(randomUUID(), c, 600)]);
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    expect(await credit(deposit)).toMatchObject({ used: 600 });
    await expect(
      b.call("accountant", "cancel_sales_payment", [deposit, "Mistake"]),
    ).rejects.toThrow(/used already/);
    const used = await b.value(`select id from {s}.allocations where credit_id = $1`, [deposit]);
    await soundBooks();
    await b.call("accountant", "cancel_credit_use", [used, "Wrong invoice"]);
    expect(await credit(deposit)).toMatchObject({ used: 0, used_base: 0 });
    await b.call("accountant", "cancel_sales_payment", [deposit, "Mistake"]);
    expect(await credit(deposit)).toMatchObject({ status: "void" });
    await soundBooks();
  });

  it("never uses the credit of one customer for another", async () => {
    const deposit = await receive(1000, []);
    const theirs = await invoice([{ price: 1000 }], { contact: other });
    await expect(
      b.call("accountant", "use_credit", [randomUUID(), deposit, theirs, 100, "2027-01-12"]),
    ).rejects.toThrow(/another customer/);
  });

  it("gives money back only from credit, and only once", async () => {
    const deposit = await receive(1000, []);
    const back = (key: string, amount: number) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(
          `select ${b.s}.refund_customer('${key}', '${deposit}', ${amount}, 'bank', '${usd}', '2027-01-12')`,
        ),
      );
    const id = randomUUID();
    await Promise.all([back(id, 700), back(id, 700)]);
    await expect(back(randomUUID(), 301)).rejects.toThrow(/more than what is left/);
    expect(await credit(deposit)).toMatchObject({ used: 700 });
    await soundBooks();
    await b.call("accountant", "cancel_refund", [id, "The bank sent it back"]);
    await expect(b.call("accountant", "cancel_refund", [id, "Again"])).rejects.toThrow(/already/);
    expect(await credit(deposit)).toMatchObject({ used: 0, used_base: 0 });
    await soundBooks();
  });

  it("takes money in another currency for one invoice", async () => {
    const a = await invoice([{ price: 1000, tax: gst }]);
    const id = randomUUID();
    await b.call("accountant", "record_sales_payment", [
      id,
      a,
      200_000,
      "mobile_money",
      lrd,
      "2027-01-10",
      null,
      0.005,
      false,
      false,
      1000,
    ]);
    expect(await state(a)).toMatchObject({ status: "partially_paid", paid: 1000 });
    expect((await doc("receipt", id)).uses).toMatchObject([
      { currency: "USD", amount: 1000, open: 120 },
    ]);
    await soundBooks();
  });
});

describe("FIN-19, credit notes", () => {
  const give = (
    invoiceId: string,
    lines: Row[],
    o: { id?: string; date?: string; who?: Person } = {},
  ) =>
    b.call<string>(o.who ?? "accountant", "credit_invoice", [
      o.id ?? randomUUID(),
      invoiceId,
      o.date ?? "2027-01-12",
      "Damaged",
      lines,
    ]);

  it("makes smaller what is open, by quantity or amount, and never more than the invoice", async () => {
    const a = await invoice([{ price: 333, quantity: 3, tax: gst }, { price: 1000 }]);
    const [rice, beans] = (await lineIds(a)) as [string, string];
    const id = randomUUID();
    await give(a, [{ line: rice, quantity: 1 }], { id });
    // Sent again it is the same credit note.
    await give(a, [{ line: rice, quantity: 1 }], { id });
    expect(await state(a)).toMatchObject({ status: "issued", total: 2119, credited: 373 });
    await expect(give(a, [{ line: rice, quantity: 2.5 }])).rejects.toThrow(
      /more than what is left/,
    );
    await expect(give(a, [{ line: beans, amount: 1001 }])).rejects.toThrow(
      /more than what is left/,
    );
    await give(a, [
      { line: rice, quantity: 2 },
      { line: beans, amount: 1000 },
    ]);
    expect(await state(a)).toMatchObject({ status: "paid", credited: 2119, paid: 0 });
    // Everything that was sold and taxed is gone again.
    expect(
      await b.rows(
        `select c.key, sum(l.base_debit_minor - l.base_credit_minor)::int as left from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         where e.source_id = $1 or e.source_id in (select id from {s}.credit_notes where invoice_id = $1)
         group by c.key having sum(l.base_debit_minor - l.base_credit_minor) <> 0`,
        [a],
      ),
    ).toEqual([]);
    await soundBooks();
  });

  it("gives back as credit what was paid already", async () => {
    const a = await invoice([{ price: 1000, tax: gst }]);
    const [only] = (await lineIds(a)) as [string];
    await receive(620, [{ invoice: a, amount: 620 }]);
    const id = randomUUID();
    await give(a, [{ line: only, amount: 1000 }], { id });
    expect(await state(a)).toMatchObject({ status: "paid", paid: 620, credited: 500 });
    expect(await credit(id)).toMatchObject({ amount: 620 });
    await soundBooks();
    await b.call("accountant", "refund_customer", [
      randomUUID(),
      id,
      100,
      "cash",
      usd,
      "2027-01-13",
    ]);
    await expect(b.call("accountant", "cancel_credit_note", [id, "No"])).rejects.toThrow(
      /used already/,
    );
    await soundBooks();
  });

  it("can be taken back while its credit is unused", async () => {
    const a = await invoice([
      { price: 1000, tax: gst },
      { price: 777, account: services },
    ]);
    const ids = await lineIds(a);
    await receive(1500, [{ invoice: a, amount: 1500 }]);
    const id = randomUUID();
    await give(a, [{ line: ids[0], amount: 900 }], { id });
    await b.call("accountant", "cancel_credit_note", [id, "Wrong invoice"]);
    expect(await state(a)).toMatchObject({ status: "partially_paid", paid: 1500, credited: 0 });
    expect(await credit(id)).toMatchObject({ status: "void" });
    await soundBooks();
    await expect(b.call("accountant", "cancel_credit_note", [id, "Again"])).rejects.toThrow(
      /already/,
    );
  });

  it("lets only one of two credit the same thing", async () => {
    const a = await invoice([{ price: 1000 }]);
    const [only] = await lineIds(a);
    const tries = await Promise.allSettled(
      [1, 2].map(() =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(
            `select ${b.s}.credit_invoice('${randomUUID()}', '${a}', '2027-01-12', 'Back', '[{"line":"${only}","quantity":1}]')`,
          ),
        ),
      ),
    );
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    expect(await state(a)).toMatchObject({ credited: 1000 });
  });

  it("stands in the way of cancelling the invoice, and never changes", async () => {
    const a = await invoice([{ price: 1000 }]);
    const [only] = await lineIds(a);
    const id = randomUUID();
    await give(a, [{ line: only, amount: 100 }], { id });
    await expect(b.call("accountant", "cancel_sales_invoice", [a, "No"])).rejects.toThrow(
      /credit notes of this invoice first/,
    );
    for (const change of [
      `update {s}.credit_notes set total_minor = 1 where id = $1`,
      `delete from {s}.credit_notes where id = $1`,
      `delete from {s}.credit_note_lines where credit_note_id = $1`,
    ])
      await expect(b.rows(change, [id])).rejects.toThrow();
  });
});

describe("a long and wild month", () => {
  it("keeps the books right whatever is pressed in whatever order", async () => {
    // The same dice every time.
    let seed = 20_270_115;
    const dice = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * n);
    };
    const pick = <T>(list: T[]) => list[dice(list.length)] as T;
    const who = randomUUID();
    await b.rows(
      `insert into {s}.counterparties (id, name, type) values ($1, 'Wild Customer', 'customer')`,
      [who],
    );
    const invoices: string[] = [];
    let done = 0;
    for (let turn = 0; turn < 160; turn += 1) {
      const day = `2027-01-${String(3 + Math.floor(turn / 14)).padStart(2, "0")}`;
      const foreign = dice(3) === 0;
      const open = await b.rows<{ id: string; currency: string; open: number }>(
        `select id, currency, (total_minor - paid_minor - credited_minor)::int as open from {s}.sales_invoices
         where contact_id = $1 and status in ('issued', 'partially_paid') order by id`,
        [who],
      );
      const credits = await b.rows<{ id: string; currency: string; open: number }>(
        `select id, currency, (amount_minor - used_minor)::int as open from {s}.customer_credits
         where contact_id = $1 and status = 'posted' and used_minor < amount_minor order by id`,
        [who],
      );
      const step = dice(9);
      const rate = 0.004 + dice(20) / 10_000;
      try {
        if (step <= 1 || invoices.length < 3) {
          invoices.push(
            await invoice(
              Array.from({ length: 1 + dice(3) }, () => ({
                price: 1 + dice(90_000),
                quantity: 1 + dice(400) / 100,
                discount: dice(4) * 5,
                tax: pick([gst, vat, undefined as unknown as string]),
                account: pick([sales, services]),
              })),
              {
                contact: who,
                currency: foreign ? "LRD" : "USD",
                date: day,
                rate: foreign ? rate : 1,
                more: { tax_included: dice(2) === 0 },
              },
            ),
          );
        } else if (step <= 3) {
          const kind = foreign ? "LRD" : "USD";
          const mine = open.filter((o) => o.currency === kind).slice(0, dice(4));
          const uses = mine.map((o) => ({ invoice: o.id, amount: 1 + dice(o.open) }));
          await b.call("accountant", "receive_customer_money", [
            randomUUID(),
            who,
            uses.reduce((s, u) => s + u.amount, 0) +
              (dice(2) ? 1 + dice(5000) : uses.length ? 0 : 9),
            "bank",
            foreign ? lrd : usd,
            day,
            uses,
            null,
            foreign ? rate : 1,
          ]);
        } else if (step === 4 && credits.length) {
          const c = pick(credits);
          const to = open.filter((o) => o.currency === c.currency);
          if (!to.length) continue;
          const i = pick(to);
          await b.call("accountant", "use_credit", [
            randomUUID(),
            c.id,
            i.id,
            1 + dice(Math.min(c.open, i.open)),
            day,
          ]);
        } else if (step === 5) {
          const id = pick(invoices);
          const l = pick(await lineIds(id));
          await b.call("accountant", "credit_invoice", [
            randomUUID(),
            id,
            day,
            "Back",
            [dice(2) ? { line: l, amount: 1 + dice(30_000) } : { line: l, quantity: 1 }],
          ]);
        } else if (step === 6 && credits.length) {
          const c = pick(credits);
          await b.call("accountant", "refund_customer", [
            randomUUID(),
            c.id,
            1 + dice(c.open),
            "bank",
            c.currency === "LRD" ? lrd : usd,
            day,
            null,
            c.currency === "LRD" ? rate : 1,
          ]);
        } else if (step === 7) {
          const [table, fn] = pick([
            ["sales_payments", "cancel_sales_payment"],
            ["credit_notes", "cancel_credit_note"],
            ["refunds", "cancel_refund"],
          ] as const);
          const list = await b.rows<{ id: string }>(
            `select id from {s}.${table} where contact_id = $1 and status <> 'void' order by id`,
            [who],
          );
          if (!list.length) continue;
          await b.call("accountant", fn, [pick(list).id, "Mistake"]);
        } else {
          const list = await b.rows<{ id: string }>(
            `select a.id from {s}.allocations a join {s}.sales_invoices i on i.id = a.invoice_id
             where i.contact_id = $1 and a.credit_id is not null and a.status = 'posted' order by a.id`,
            [who],
          );
          if (!list.length) continue;
          await b.call("accountant", "cancel_credit_use", [pick(list).id, "Mistake"]);
        }
        done += 1;
      } catch (e) {
        // Only the reasons a person would be told.
        expect((e as { code?: string }).code, `${turn}: ${(e as Error).message}`).toBe("23514");
      }
      if (turn % 20 === 19) await soundBooks();
    }
    expect(done).toBeGreaterThan(100);
    await soundBooks();
    // The statement ends with what is open, less the credit.
    const ends = await b.rows<{ currency: string; open: number }>(
      `select distinct on (currency) currency, open::int from {s}.contact_statement($1, '2027-01-01', '2027-01-31')
       order by currency, line desc`,
      [who],
    );
    const now = await b.rows<{ currency: string; open: number }>(
      `select currency, sum(open)::int as open from (
         select currency, total_minor - paid_minor - credited_minor as open from {s}.sales_invoices
           where contact_id = $1 and status in ('issued', 'partially_paid')
         union all select currency, used_minor - amount_minor from {s}.customer_credits where contact_id = $1 and status = 'posted'
       ) x group by currency order by currency`,
      [who],
    );
    expect(ends).toEqual(now);
  }, 120_000);
});

describe("FIN-96, the look", () => {
  it("stays on a document that was sent", async () => {
    const a = await invoice([{ price: 100 }]);
    await b.call("owner", "save_document_look", [
      {
        color: "#0B6E4F",
        layout: "band",
        invoice_words: "Thank you",
        tax_number: "500 123",
        show_price: false,
      },
    ]);
    await b.rows(`update {s}.counterparties set address = 'New Road' where id = $1`, [customer]);
    const c = await invoice([{ price: 100 }]);
    const [x, y] = [(await doc("invoice", a)).paper, (await doc("invoice", c)).paper];
    expect(x).toMatchObject({ look: { layout: "classic" }, buyer: { address: "Broad Street" } });
    expect(y).toMatchObject({
      look: { layout: "band", color: "#0b6e4f", invoice_words: "Thank you", show_price: false },
      seller: { name: "Test Traders", tax_number: "500 123" },
      buyer: { address: "New Road" },
    });
  });

  it("belongs to the Owner and the Admin, and takes no nonsense", async () => {
    for (const who of ["accountant", "staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "save_document_look", [{ color: "#000000" }]), who).rejects.toThrow(
        /role/,
      );
    for (const wrong of [{ color: "red" }, { layout: "other" }, { invoice_prefix: "a b" }])
      await expect(b.call("owner", "save_document_look", [wrong])).rejects.toThrow();
  });
});

describe("FIN-88, how to pay", () => {
  const add = (id: string, who: Person = "owner", replaces: string | null = null) =>
    b.call(who, "add_pay_detail", [
      id,
      "bank",
      "Test Bank",
      "Test Traders",
      "001-22",
      null,
      replaces,
    ]);
  const pays = async () => (await doc("invoice", await invoice([{ price: 1 }]))).paper.pay as Row[];

  it("prints nothing that a second person has not confirmed", async () => {
    const id = randomUUID();
    await add(id);
    expect(await pays()).toEqual([]);
    await expect(b.call("owner", "confirm_pay_detail", [id])).rejects.toThrow(/second person/);
    await expect(b.call("staff", "confirm_pay_detail", [id])).rejects.toThrow(/role/);
    await b.call("accountant", "confirm_pay_detail", [id]);
    expect(await pays()).toMatchObject([{ number: "001-22" }]);
    // New details take the place of the old ones only when they are confirmed too.
    const next = randomUUID();
    await add(next, "admin", id);
    expect(await pays()).toHaveLength(1);
    await expect(b.call("admin", "confirm_pay_detail", [next])).rejects.toThrow(/second person/);
    await b.call("owner", "confirm_pay_detail", [next]);
    expect(await b.value(`select state from {s}.pay_details where id = $1`, [id])).toBe("replaced");
    expect(await pays()).toHaveLength(1);
    await expect(
      b.rows(`update {s}.pay_details set number = '999' where id = $1`, [next]),
    ).rejects.toThrow(/never change/);
    await b.call("owner", "remove_pay_detail", [next]);
    expect(await pays()).toEqual([]);
  });

  it("lets one person alone confirm when the Owner chose that, and says so", async () => {
    await expect(b.call("admin", "set_one_person", [true])).rejects.toThrow(/role/);
    await b.call("owner", "set_one_person", [true]);
    const id = randomUUID();
    await add(id);
    await b.call("owner", "confirm_pay_detail", [id]);
    expect(
      await one(`select state, confirmed_alone from {s}.pay_details where id = $1`, [id]),
    ).toEqual({
      state: "confirmed",
      confirmed_alone: true,
    });
    await b.call("owner", "set_one_person", [false]);
    await b.call("owner", "remove_pay_detail", [id]);
  });
});

describe("FIN-21 and FIN-89, private links", () => {
  const server = <T>(query: string, params: unknown[] = []) =>
    b.sql.begin(async (tx) => {
      await tx.unsafe("set local role service_role");
      const [row] = await tx.unsafe<Row[]>(query.replaceAll("{s}", b.s), params as never[]);
      return (row ? Object.values(row)[0] : undefined) as T;
    });
  const open = (token: string) =>
    server<Doc | null>(`select {s}.linked_document($1)`, [hash(token)]);
  const link = async (kind: string, id: string, params: Row = {}) => {
    const token = randomUUID() + randomUUID();
    await b.call("accountant", "make_link", [hash(token), kind, id, params]);
    return token;
  };

  it("opens exactly one document, until it is closed or ends", async () => {
    const a = await invoice([{ price: 100 }]);
    const token = await link("invoice", a);
    expect((await open(token))?.id).toBe(a);
    expect(await open(`${token}x`)).toBeNull();
    expect(await b.value(`select seen from {s}.document_links where document_id = $1`, [a])).toBe(
      0,
    );
    await server(`select {s}.link_seen($1)`, [hash(token)]);
    expect(await b.value(`select seen from {s}.document_links where document_id = $1`, [a])).toBe(
      1,
    );
    await b.setClock("2027-04-20 12:00+00");
    expect(await open(token)).toBeNull();
    await b.setClock("2027-01-15 14:20+00");
    expect(await open(token)).not.toBeNull();
    await b.call("accountant", "close_links", [a]);
    expect(await open(token)).toBeNull();
  });

  it("is never made for a draft, and keeps the link itself nowhere", async () => {
    await expect(link("invoice", await draft([{ price: 1 }]))).rejects.toThrow(
      /Finish the document/,
    );
    await expect(link("invoice", randomUUID())).rejects.toThrow(/Finish the document/);
    for (const who of ["owner", "accountant"] as const)
      await expect(
        b.as(who, (tx) => tx.unsafe(`select token_hash from ${b.s}.link_keys`)),
      ).rejects.toThrow(/permission denied/);
    await expect(
      b.as("owner", (tx) => tx.unsafe(`select ${b.s}.linked_document('x')`)),
    ).rejects.toThrow(/permission denied/);
    // The log of changes does not give it away either.
    expect(
      await b.value(
        `select count(*)::int from {s}.audit_events where after::text ~ '"token_hash"' or table_name = 'link_keys'`,
      ),
    ).toBe(0);
  });

  it("shows a statement of one customer for its own days", async () => {
    const token = await link("statement", other, { from: "2027-01-01", to: "2027-01-31" });
    const page = await open(token);
    expect(page).toMatchObject({ kind: "statement", contact: other, from: "2027-01-01" });
    expect((page?.rows as Row[]).length).toBeGreaterThan(1);
  });

  it("takes the message that a customer paid, and books nothing", async () => {
    const a = await invoice([{ price: 1000 }]);
    const token = await link("invoice", a);
    const say = () =>
      server<string>(`select {s}.leave_paid_message($1, 'mobile_money', 'TX 55', 'Paid today')`, [
        hash(token),
      ]);
    const before = await b.value(`select count(*)::int from {s}.journal_entries`);
    expect(await say()).toBe("saved");
    expect(await b.value(`select count(*)::int from {s}.journal_entries`)).toBe(before);
    expect(await state(a)).toMatchObject({ status: "issued", paid: 0 });
    expect(
      ((await b.call<Row>("accountant", "waiting_work", [])) as { messages: number }).messages,
    ).toBe(1);
    expect([await say(), await say(), await say()]).toEqual(["saved", "saved", "enough"]);
    await b.rows(`update {s}.paid_messages set done_at = now() where invoice_id = $1`, [a]);
    await receive(1000, [{ invoice: a, amount: 1000 }]);
    expect(await say()).toBe("paid");
    await b.call("accountant", "close_links", [a]);
    expect(await say()).toBe("gone");
  });
});

describe("FIN-91, the mark of a tax office", () => {
  it("is added once to an invoice that was sent", async () => {
    const a = await invoice([{ price: 1000 }]);
    const mark = (number: string, id = a) =>
      b.call("accountant", "add_tax_office_mark", [id, number, "QR-DATA", "2027-01-05 10:00+00"]);
    await mark("TX-1");
    await mark("TX-1");
    await expect(mark("TX-2")).rejects.toThrow(/already has a number/);
    await expect(mark("TX-3", await draft([{ price: 1 }]))).rejects.toThrow(/Send the invoice/);
    expect((await doc("invoice", a)).mark).toMatchObject({ number: "TX-1", code: "QR-DATA" });
    const c = await invoice([{ price: 1000 }]);
    await b.call("accountant", "cancel_sales_invoice", [c, "Mistake"]);
    await mark("TX-4", c);
    await expect(
      b.rows(`delete from {s}.tax_office_marks where invoice_id = $1`, [c]),
    ).rejects.toThrow();
  });
});

describe("who may sell", () => {
  it("lets staff sell only when the Owner allows it", async () => {
    await expect(draft([{ price: 1 }], { who: "staff" })).rejects.toThrow(
      /cannot do this with invoices/,
    );
    await expect(b.call("admin", "set_staff_right", [b.users.staff, "sell", true])).rejects.toThrow(
      /role/,
    );
    await expect(
      b.call("owner", "set_staff_right", [b.users.auditor, "sell", true]),
    ).rejects.toThrow(/staff/);
    await b.call("owner", "set_staff_right", [b.users.staff, "sell", true]);
    const a = await invoice([{ price: 1000 }], { who: "staff" });
    const id = await receive(1000, [{ invoice: a, amount: 1000 }], { who: "staff" });
    expect((await doc("receipt", id, {}, "staff")).total).toBe(1000);
    // But not take anything back.
    const [only] = await lineIds(a);
    for (const [fn, args] of [
      ["cancel_sales_payment", [id, "x"]],
      ["cancel_sales_invoice", [a, "x"]],
      ["credit_invoice", [randomUUID(), a, null, "x", [{ line: only, amount: 1 }]]],
      ["refund_customer", [randomUUID(), id, 1, "cash", usd, null]],
      ["save_document_look", [{}]],
      ["add_pay_detail", [randomUUID(), "bank", "a", "b", "c"]],
    ] as const)
      await expect(b.call("staff", fn, [...args]), fn).rejects.toThrow(/role/);
    // Another person of the staff sees none of it.
    for (const table of [
      "sales_invoices",
      "quotes",
      "credit_notes",
      "customer_credits",
      "pay_details",
    ])
      expect(
        await b.as("staff2", (tx) => tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)),
        table,
      ).toHaveLength(0);
    await b.call("owner", "set_staff_right", [b.users.staff, "sell", false]);
    await expect(draft([{ price: 1 }], { who: "staff" })).rejects.toThrow(/cannot do this/);
  });

  it("lets the auditor read and nobody from outside in", async () => {
    const a = await invoice([{ price: 1000 }]);
    expect((await doc("invoice", a, {}, "auditor")).id).toBe(a);
    for (const who of ["staff2", "outsider"] as const)
      await expect(doc("invoice", a, {}, who), who).rejects.toThrow(/role/);
    await expect(draft([{ price: 1 }], { who: "auditor" })).rejects.toThrow(/cannot do this/);
    for (const table of [
      "items",
      "taxes",
      "quotes",
      "credit_notes",
      "pay_details",
      "paid_messages",
      "document_look",
    ])
      expect(
        await b.as("outsider", (tx) => tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)),
        table,
      ).toHaveLength(0);
  });

  it("lets nobody write around the functions", async () => {
    for (const table of [
      "items",
      "taxes",
      "quotes",
      "credit_notes",
      "customer_credits",
      "pay_details",
      "document_look",
      "staff_rights",
      "refunds",
    ])
      await expect(
        b.as("owner", (tx) => tx.unsafe(`delete from ${b.s}.${table}`)),
        table,
      ).rejects.toThrow(/permission denied/);
  });
});
