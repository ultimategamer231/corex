// Buying in Corex Finance: bills of suppliers and of customs, the same bill twice, what was paid,
// money paid ahead, credit from suppliers and money they give back.
// FIN-11, FIN-13, FIN-17, FIN-24, FIN-48, FIN-66, FIN-67.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let supplier: string;
let customs: string;
let usd: string;
let lrd: string;
let rent: string;
let goods: string;
let equipment: string;
let gst: string;

type Line = {
  description?: string;
  quantity?: number;
  price: number;
  discount?: number;
  tax?: string;
  tax_amount?: number;
  claim?: number;
  account?: string;
};
const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;

async function draft(lines: Line[], o: Row & { id?: string; who?: Person } = {}) {
  const { id = randomUUID(), who = "accountant", ...more } = o;
  await b.call(who, "save_bill", [
    id,
    {
      contact: supplier,
      currency: "USD",
      date: "2027-01-05",
      lines: lines.map((l) => ({ description: "Rice", quantity: 1, account: goods, ...l })),
      ...more,
    },
  ]);
  return id;
}
async function bill(lines: Line[], o: Parameters<typeof draft>[1] & { rate?: number } = {}) {
  const { rate = null, ...rest } = o;
  const id = await draft(lines, rest);
  await b.call(o.who ?? "accountant", "book_bill", [id, true, rate, false]);
  return id;
}
const state = (id: string) =>
  one(
    `select status, total_minor::int as total, tax_minor::int as tax, paid_minor::int as paid,
      credited_minor::int as credited from {s}.bills where id = $1`,
    [id],
  );
const lineIds = async (id: string) =>
  (
    await b.rows<{ id: string }>(
      `select id from {s}.bill_lines where bill_id = $1 order by line_no`,
      [id],
    )
  ).map((l) => l.id);
const pay = (
  amount: number,
  uses: { bill: string; amount: number }[],
  o: { id?: string; account?: string; date?: string; who?: Person; rate?: number } = {},
) =>
  b.call<string>(o.who ?? "accountant", "pay_supplier", [
    o.id ?? randomUUID(),
    supplier,
    amount,
    "bank",
    o.account ?? usd,
    o.date ?? "2027-01-10",
    uses,
    null,
    o.rate ?? null,
  ]);
const credit = (id: string) =>
  one(
    `select amount_minor::int as amount, used_minor::int as used, base_minor::int as base, used_base::int as used_base, status
     from {s}.supplier_credits where id = $1`,
    [id],
  );
/** The lines of the ledger for one document or payment: [key or name, debit, credit] in the main currency. */
const booked = async (id: string, purpose = "booking") =>
  (
    await b.rows<{ k: string; d: number; c: number }>(
      `select coalesce(c.key, c.name) as k, l.base_debit_minor::int as d, l.base_credit_minor::int as c
       from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
       where e.source_id = $1 and e.purpose = $2 order by l.line_no`,
      [id, purpose],
    )
  ).map((l) => [l.k, l.d, l.c]);

/** What must be true of the books whatever happened (FIN-01, FIN-11, FIN-31). */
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
      `select b.id, b.status, b.total_minor - b.paid_minor - b.credited_minor as open, x.open as booked, x.base
       from {s}.bills b left join lateral (
         select coalesce(sum(l.credit_minor - l.debit_minor), 0) as open, coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0) as base
         from {s}.journal_lines l where l.document_id = b.id) x on true
       where b.status not in ('draft', 'void') and (x.open <> b.total_minor - b.paid_minor - b.credited_minor
         or (x.open = 0 and x.base <> 0))
         or b.status = 'void' and (x.open <> 0 or x.base <> 0)`,
    ),
    "the ledger says the same about every bill",
  ).toEqual([]);
  expect(
    await b.rows(
      `select c.id from {s}.supplier_credits c left join lateral (
         select coalesce(sum(l.debit_minor - l.credit_minor), 0) as open, coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) as base
         from {s}.journal_lines l where l.document_id = c.id) x on true
       where case c.status when 'void' then x.open <> 0 or x.base <> 0
         else x.open <> c.amount_minor - c.used_minor or x.base <> c.base_minor - c.used_base end`,
    ),
    "and about every credit",
  ).toEqual([]);
  expect(
    await one(
      `select (select coalesce(sum(open_base), 0)::int from {s}.open_bills)
         - (select coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0)::int from {s}.journal_lines l
            join {s}.chart_accounts c on c.id = l.account_id where c.key = 'suppliers') as off`,
    ),
    "FIN-11: the open bills are what we owe suppliers",
  ).toEqual({ off: 0 });
  // On paid basis: what went out, less what came back, less what suppliers still have of ours.
  const sums = await one<{ cash: string; paid: string; credit: string; given: string }>(
    `select
       (select coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0) from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         join {s}.money_entries m on m.id = e.source_id
         where e.source_kind = 'money' and c.section = 'money' and m.for_kind in ('supplier_payment', 'supplier_refund')) as cash,
       (select coalesce(sum(base_debit_minor - base_credit_minor), 0) from {s}.paid_lines) as paid,
       (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) from {s}.journal_lines l
         join {s}.chart_accounts c on c.id = l.account_id where c.key = 'supplier_deposits') as credit,
       (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
         join {s}.supplier_refunds r on r.id = e.source_id where c.key = 'exchange') as given`,
  );
  expect(
    Number(sums.paid) + Number(sums.credit) + Number(sums.given),
    "paid basis is the cash",
  ).toBe(Number(sums.cash));
  // Every part of a bill that is paid in full was paid with exactly its amount.
  expect(
    await b.rows(
      `select b.id from {s}.bills b cross join lateral {s}.document_parts(b.id) p
       where b.status = 'paid' and p.paid <> p.amount`,
    ),
    "a paid bill is paid line by line",
  ).toEqual([]);
}

beforeAll(async () => {
  b = await openBusiness("fin_buy", { start: "2026-01-01" });
  await b.call("owner", "use_currency", ["LRD", true]);
  goods = await b.account("goods_sold");
  equipment = await b.account("equipment");
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  usd = randomUUID();
  lrd = randomUUID();
  for (const [id, name, currency] of [
    [usd, "Bank", "USD"],
    [lrd, "Mobile money", "LRD"],
  ])
    await b.call("owner", "add_money_account", [id, name, "bank", currency]);
  supplier = randomUUID();
  customs = randomUUID();
  await b.rows(
    `insert into {s}.counterparties (id, name, type) values ($1, 'Rice Importers', 'vendor'), ($2, 'Customs', 'vendor')`,
    [supplier, customs],
  );
  gst = randomUUID();
  await b.call("owner", "save_tax", [gst, "GST", 12, null]);
}, 120_000);
afterAll(async () => {
  await b.close();
});

describe("a bill", () => {
  it("books the cost, the tax and what we owe", async () => {
    const id = await bill([
      { price: 10_000, tax: gst },
      { price: 5000, account: rent },
      { price: 20_000, account: equipment },
    ]);
    expect(await booked(id)).toEqual([
      ["suppliers", 0, 36_200],
      ["goods_sold", 10_000, 0],
      ["Rent", 5000, 0],
      ["equipment", 20_000, 0],
      ["tax_paid", 1200, 0],
    ]);
    // Sent again it is still booked once.
    await b.call("accountant", "book_bill", [id]);
    expect(
      await b.value(`select count(*)::int from {s}.journal_entries where source_id = $1`, [id]),
    ).toBe(1);
    await expect(draft([{ price: 1 }], { id })).rejects.toThrow(/does not change/);
    await expect(
      b.rows(`update {s}.bills set total_minor = 1 where id = $1`, [id]),
    ).rejects.toThrow(/does not change/);
  });

  it("keeps the tax the way the supplier wrote it", async () => {
    // 12% of 33.33 is 4.00; the supplier wrote 4.01.
    const id = await bill([
      { price: 3333, tax: gst, tax_amount: 401 },
      { price: 100, tax: gst },
    ]);
    expect(await state(id)).toMatchObject({ total: 3846, tax: 413 });
    const inside = await bill([{ price: 1120, tax: gst, tax_amount: 119 }], { tax_included: true });
    expect(await state(inside)).toMatchObject({ total: 1120, tax: 119 });
    await expect(
      draft([{ price: 100, tax: gst, tax_amount: 101 }], { tax_included: true }),
    ).rejects.toThrow(/tax of a line/);
    await expect(draft([{ price: 100, tax_amount: 1 }])).rejects.toThrow(/tax of a line/);
  });

  it("FIN-66: can be only tax, as at customs, and point to the goods", async () => {
    const things = await bill([{ price: 100_000 }]);
    const before = await b.value(
      `select coalesce(sum(amount_minor), 0)::int from {s}.profit_by('2026-01-01', '2027-12-31', 'billed', '{}') where type = 'cost'`,
    );
    for (const o of [{ goods_bill: things }, {}]) {
      const id = await bill(
        [{ price: 0, tax: gst, tax_amount: 12_000, description: "GST on rice" }],
        {
          contact: customs,
          ...o,
        },
      );
      expect(await booked(id)).toEqual([
        ["suppliers", 0, 12_000],
        ["tax_paid", 12_000, 0],
      ]);
      expect(await b.value(`select goods_bill_id from {s}.bills where id = $1`, [id])).toBe(
        o.goods_bill ?? null,
      );
    }
    // It is no cost.
    expect(
      await b.value(
        `select coalesce(sum(amount_minor), 0)::int from {s}.profit_by('2026-01-01', '2027-12-31', 'billed', '{}') where type = 'cost'`,
      ),
    ).toBe(before);
    await expect(draft([{ price: 1 }], { goods_bill: randomUUID() })).rejects.toThrow(
      /bill of the goods/,
    );
  });

  it("FIN-67: puts the tax that may not be claimed back into the cost, to the last cent", async () => {
    for (const [claim, cost, tax] of [
      [100, 833, 100],
      [0, 933, 0],
      [50, 883, 50],
      [33.33, 900, 33],
    ] as const) {
      const id = await bill([{ price: 833, tax: gst, claim }]);
      expect(await booked(id), String(claim)).toEqual(
        [
          ["suppliers", 0, 933],
          ["goods_sold", cost, 0],
          ["tax_paid", tax, 0],
        ].filter((l) => l[1] || l[2]),
      );
    }
    await expect(draft([{ price: 1, tax: gst, claim: 101 }])).rejects.toThrow(/claim back/);
  });

  it("refuses what makes no sense", async () => {
    for (const [l, say] of [
      [{ price: 1, account: undefined }, /category/],
      [{ price: 1, account: await b.account("sales") }, /category/],
      [{ price: 1, account: await b.account("suppliers") }, /category/],
      [{ price: 1, account: await b.account("value_lost_so_far") }, /category/],
      [{ price: 1, description: "" }, /what was bought/],
    ] as const)
      await expect(draft([l as Line])).rejects.toThrow(say);
    await expect(bill([{ price: 0 }])).rejects.toThrow(/needs an amount/);
    await expect(bill([])).rejects.toThrow(/at least one line/);
    await expect(bill([{ price: 1 }], { date: "2027-01-05", due: "2027-01-04" })).rejects.toThrow();
  });

  it("counts from today when its month is closed already", async () => {
    await b.rows(`select {s}.ensure_month('2026-11-01')`);
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-11-01'`);
    const id = await bill([{ price: 700 }], { date: "2026-11-20" });
    expect(
      await one(
        `select bill_date::text as d, booked_on::text as on, (select entry_date::text from {s}.journal_entries where source_id = b.id) as e
         from {s}.bills b where id = $1`,
        [id],
      ),
    ).toEqual({ d: "2026-11-20", on: "2027-01-15", e: "2027-01-15" });
    await b.rows(`update {s}.months set state = 'open' where month = '2026-11-01'`);
  });

  it("is cancelled with a reason, and never while something is paid", async () => {
    const id = await bill([{ price: 1000, tax: gst }]);
    const payment = await pay(500, [{ bill: id, amount: 500 }]);
    await expect(b.call("accountant", "cancel_bill", [id, "Wrong"])).rejects.toThrow(/payments/);
    await b.call("accountant", "cancel_supplier_payment", [payment, "Wrong"]);
    await expect(b.call("accountant", "cancel_bill", [id, " "])).rejects.toThrow(/why/);
    await b.call("accountant", "cancel_bill", [id, "Wrong"]);
    expect(await state(id)).toMatchObject({ status: "void" });
    await expect(b.call("accountant", "cancel_bill", [id, "Again"])).rejects.toThrow(/already/);
    await soundBooks();
  });
});

describe("FIN-24, the same bill twice", () => {
  it("compares numbers the way people type them", async () => {
    const key = (n: string) => b.value<string | null>(`select {s}.bill_key($1)`, [n]);
    for (const same of ["INV-0012", "inv 12", " Inv/00012 ", "INV12", "inv.0012"])
      expect(await key(same), same).toBe("INV12");
    for (const same of ["2024-001", "2024/1", "2024 01"]) expect(await key(same)).toBe("2024-1");
    expect(await key("1-11")).not.toBe(await key("11-1"));
    expect(await key("0")).toBe("0");
    expect(await key("100")).toBe("100");
    expect(await key("A-0")).toBe("A0");
    expect(await key(" -- ")).toBeNull();
    // Letters of other languages count too.
    expect(await key("Ọ-1")).not.toBe(await key("1"));
  });

  it("refuses the same number of the same supplier, also from two people at once", async () => {
    await bill([{ price: 100 }], { number: "RI-0077" });
    await expect(draft([{ price: 999 }], { number: "ri 77" })).rejects.toThrow(/already here/);
    // Another supplier may use it too.
    await draft([{ price: 100 }], { number: "RI-0077", contact: customs });
    const two = await Promise.allSettled(
      ["ri-78", "RI 0078"].map((number) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.save_bill($1, $2)`, [
            randomUUID(),
            {
              contact: supplier,
              currency: "USD",
              date: "2027-01-05",
              number,
              lines: [{ description: "Rice", quantity: 1, price: 5, account: goods }],
            } as never,
          ]),
        ),
      ),
    );
    expect(two.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(
      String((two.find((r) => r.status === "rejected") as PromiseRejectedResult).reason),
    ).toMatch(/already here/);
  });

  it("lets a cancelled bill be entered again", async () => {
    const id = await bill([{ price: 100 }], { number: "RI-80" });
    await b.call("accountant", "cancel_bill", [id, "Wrong amount"]);
    await bill([{ price: 200 }], { number: "RI-80" });
  });

  it("asks about the same amount on nearly the same day", async () => {
    const first = await bill([{ price: 43_210 }], { number: "A-1", date: "2027-01-03" });
    const id = await draft([{ price: 43_210 }], { date: "2027-01-08" });
    const error = await b.call("accountant", "book_bill", [id]).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "23505" });
    expect(JSON.parse((error as { detail: string }).detail)).toEqual({ similar: first });
    expect(await state(id)).toMatchObject({ status: "draft" });
    // Somebody looked: it is another one.
    await b.call("accountant", "book_bill", [id, true]);
    expect(await state(id)).toMatchObject({ status: "booked" });
    // A week later it is not asked about.
    const later = await draft([{ price: 43_210 }], { date: "2027-01-14" });
    await b.call("accountant", "book_bill", [later]);
  });
});

describe("paying", () => {
  it("pays several bills and keeps the rest as money paid ahead", async () => {
    const [x, y] = [await bill([{ price: 1000 }]), await bill([{ price: 2000, tax: gst }])];
    const id = await pay(3500, [
      { bill: x, amount: 1000 },
      { bill: y, amount: 2240 },
    ]);
    expect(await state(x)).toMatchObject({ status: "paid" });
    expect(await state(y)).toMatchObject({ status: "paid" });
    expect(await credit(id)).toMatchObject({ amount: 260, used: 0 });
    expect(await booked(id)).toEqual([
      ["suppliers", 1000, 0],
      ["suppliers", 2240, 0],
      ["supplier_deposits", 260, 0],
      ["Bank", 0, 3500],
    ]);
    await soundBooks();
    await b.call("accountant", "cancel_supplier_payment", [id, "Did not arrive"]);
    expect(await state(x)).toMatchObject({ status: "booked", paid: 0 });
    expect(await credit(id)).toMatchObject({ status: "void" });
    await soundBooks();
  });

  it("FIN-48: never pays a bill twice, whoever is faster", async () => {
    const x = await bill([{ price: 5000 }]);
    const id = randomUUID();
    const send = (key: string) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(
          `select ${b.s}.pay_supplier('${key}', '${supplier}', 5000, 'bank', '${usd}', '2027-01-10',
            '[{"bill":"${x}","amount":5000}]')`,
        ),
      );
    // The same form twice, and two other people with a form of their own.
    const all = await Promise.allSettled([
      send(id),
      send(id),
      send(randomUUID()),
      send(randomUUID()),
    ]);
    const kept = await b.rows(
      `select payment_id from {s}.bill_allocations where bill_id = $1 and status = 'posted'`,
      [x],
    );
    expect(kept).toHaveLength(1);
    for (const r of all)
      if (r.status === "rejected") expect(String(r.reason)).toMatch(/already paid/);
    expect(await state(x)).toMatchObject({ status: "paid", paid: 5000 });
    await expect(pay(1, [{ bill: x, amount: 1 }])).rejects.toThrow(/already paid/);
    await soundBooks();
  });

  it("refuses more than is open, drafts, and a day before the bill", async () => {
    const x = await bill([{ price: 1000 }], { date: "2027-01-09" });
    await expect(pay(1001, [{ bill: x, amount: 1001 }])).rejects.toThrow(/still open/);
    await expect(pay(500, [{ bill: x, amount: 600 }])).rejects.toThrow(/more than the money/);
    await expect(pay(10, [{ bill: x, amount: 10 }], { date: "2027-01-08" })).rejects.toThrow(
      /before the day/,
    );
    await expect(
      pay(10, [
        { bill: x, amount: 5 },
        { bill: x, amount: 5 },
      ]),
    ).rejects.toThrow(/twice/);
    const d = await draft([{ price: 1000 }]);
    await expect(pay(10, [{ bill: d, amount: 10 }])).rejects.toThrow(/into the books first/);
    const theirs = await bill([{ price: 1000 }], { contact: customs });
    await expect(pay(10, [{ bill: theirs, amount: 10 }])).rejects.toThrow(/not found/);
  });

  it("cannot be undone from the list of money, where the bill would not notice", async () => {
    const x = await bill([{ price: 1000 }]);
    const id = await pay(1000, [{ bill: x, amount: 1000 }]);
    await expect(b.call("accountant", "cancel_money", [id, "x"])).rejects.toThrow(
      /Cancel it there/,
    );
  });

  it("FIN-17: books the gain or loss of a rate that changed, by hand", async () => {
    // 20,000.00 LRD at 0.005 is 100.00 USD.
    const x = await bill([{ price: 2_000_000 }], { currency: "LRD", rate: 0.005 });
    // Half of it when a dollar costs more: 10,000.00 at 0.004 = 40.00, booked with 50.00.
    const half = await pay(1_000_000, [{ bill: x, amount: 1_000_000 }], {
      account: lrd,
      rate: 0.004,
    });
    expect(await booked(half)).toEqual([
      ["suppliers", 5000, 0],
      ["Mobile money", 0, 4000],
      ["exchange", 0, 1000],
    ]);
    // The other half when it costs less: 60.00.
    const rest = await pay(1_000_000, [{ bill: x, amount: 1_000_000 }], {
      account: lrd,
      rate: 0.006,
    });
    expect(await booked(rest)).toEqual([
      ["suppliers", 5000, 0],
      ["Mobile money", 0, 6000],
      ["exchange", 1000, 0],
    ]);
    await soundBooks();
    // On paid basis it cost what was paid: 40 and 60.
    expect(
      await b.rows(
        `select p.base_debit_minor::int as d from {s}.paid_lines p join {s}.bill_lines l on l.id = p.source_line_id
         where l.bill_id = $1 order by 1`,
        [x],
      ),
    ).toMatchObject([{ d: 4000 }, { d: 6000 }]);
  });

  it("pays a bill in another currency", async () => {
    const x = await bill([{ price: 1_000_000 }], { currency: "LRD", rate: 0.005 });
    const id = await pay(5100, [{ bill: x, amount: 1_000_000 }]);
    expect(await state(x)).toMatchObject({ status: "paid" });
    expect(await booked(id)).toEqual([
      ["suppliers", 5000, 0],
      ["Bank", 0, 5100],
      ["exchange", 100, 0],
    ]);
    await soundBooks();
  });

  it("uses money paid ahead, gives it free again, and takes money back from it", async () => {
    const ahead = await pay(3000, []);
    const x = await bill([{ price: 1000 }]);
    const use = randomUUID();
    await b.call("accountant", "use_supplier_credit", [use, ahead, x, 1000, "2027-01-12"]);
    await b.call("accountant", "use_supplier_credit", [use, ahead, x, 1000, "2027-01-12"]);
    expect(await state(x)).toMatchObject({ status: "paid" });
    expect(await credit(ahead)).toMatchObject({ used: 1000 });
    await expect(b.call("accountant", "cancel_supplier_payment", [ahead, "x"])).rejects.toThrow(
      /used already/,
    );
    await soundBooks();
    await b.call("accountant", "cancel_supplier_credit_use", [use, "Other bill"]);
    expect(await credit(ahead)).toMatchObject({ used: 0, used_base: 0 });
    await soundBooks();
    const back = randomUUID();
    const send = (key: string, amount: number) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(
          `select ${b.s}.supplier_gives_back('${key}', '${ahead}', ${amount}, 'bank', '${usd}', '2027-01-13')`,
        ),
      );
    await Promise.all([send(back, 2500), send(back, 2500)]);
    await expect(send(randomUUID(), 501)).rejects.toThrow(/what is left/);
    expect(await booked(back)).toEqual([
      ["Bank", 2500, 0],
      ["supplier_deposits", 0, 2500],
    ]);
    await b.call("accountant", "cancel_supplier_refund", [back, "The bank sent it back"]);
    expect(await credit(ahead)).toMatchObject({ used: 0 });
    const theirs = await bill([{ price: 1000 }], { contact: customs });
    await expect(
      b.call("accountant", "use_supplier_credit", [randomUUID(), ahead, theirs, 1, null]),
    ).rejects.toThrow(/another supplier/);
    await soundBooks();
  });
});

describe("credit from a supplier", () => {
  it("makes the bill smaller first, and what was paid becomes credit", async () => {
    const x = await bill([
      { price: 10_000, tax: gst },
      { price: 5000, tax: gst, claim: 0 },
    ]);
    await pay(14_000, [{ bill: x, amount: 14_000 }]);
    const [first, second] = await lineIds(x);
    const id = randomUUID();
    // 50.00 of the first line with 6.00 tax, and all of the second: 50.00 with 6.00 tax that was a cost.
    const args = [
      id,
      x,
      "2027-01-12",
      "CR-1",
      "Bags were torn",
      [
        { line: first, amount: 5000 },
        { line: second, amount: 5000 },
      ],
    ];
    await b.call("accountant", "credit_bill", args);
    await b.call("accountant", "credit_bill", args);
    // 112.00 of credit; 28.00 were open.
    expect(await state(x)).toMatchObject({ status: "paid", credited: 2800 });
    expect(await credit(id)).toMatchObject({ amount: 8400 });
    expect(await booked(id)).toEqual([
      ["goods_sold", 0, 10_600],
      ["tax_paid", 0, 600],
      ["suppliers", 2800, 0],
      ["supplier_deposits", 8400, 0],
    ]);
    await soundBooks();
    await expect(
      b.call("accountant", "credit_bill", [
        randomUUID(),
        x,
        null,
        null,
        "More",
        [{ line: second, amount: 1 }],
      ]),
    ).rejects.toThrow(/what is left/);
    await expect(
      b.call("accountant", "credit_bill", [
        randomUUID(),
        x,
        null,
        "cr 01",
        "Again",
        [{ line: first, amount: 1 }],
      ]),
    ).rejects.toThrow(/already here/);
    await b.call("accountant", "cancel_supplier_note", [id, "Not agreed"]);
    expect(await state(x)).toMatchObject({ status: "partially_paid", credited: 0 });
    await soundBooks();
  });

  it("also takes a part of a line that is only tax", async () => {
    const x = await bill([{ price: 0, tax: gst, tax_amount: 1200 }]);
    const [line] = await lineIds(x);
    await b.call("accountant", "credit_bill", [
      randomUUID(),
      x,
      "2027-01-12",
      null,
      "Customs corrected it",
      [{ line, amount: 200 }],
    ]);
    expect(await state(x)).toMatchObject({ credited: 200 });
    await soundBooks();
  });
});

describe("whatever happens", () => {
  it("keeps the books right through 200 random steps in two currencies", async () => {
    let seed = 20_270_115;
    const dice = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const pick = <T>(list: readonly T[]) => list[dice(list.length)] as T;
    const who = randomUUID();
    await b.rows(
      `insert into {s}.counterparties (id, name, type) values ($1, 'Random', 'vendor')`,
      [who],
    );
    let done = 0;
    for (let turn = 0; turn < 200; turn++) {
      const foreign = dice(2) === 0;
      const day = `2027-01-${String(1 + Math.floor((turn / 200) * 14)).padStart(2, "0")}`;
      const rate = (4 + dice(3)) / 1000;
      const open = await b.rows<{ id: string; currency: string; open: number }>(
        `select id, currency, open_minor::int as open from {s}.open_bills where contact_id = $1 order by id`,
        [who],
      );
      const credits = await b.rows<{ id: string; currency: string; open: number }>(
        `select id, currency, (amount_minor - used_minor)::int as open from {s}.supplier_credits
         where contact_id = $1 and status = 'posted' and used_minor < amount_minor order by id`,
        [who],
      );
      const step = dice(10);
      try {
        if (step <= 1 || open.length < 2) {
          await bill(
            Array.from({ length: 1 + dice(3) }, () => ({
              price: 1 + dice(90_000),
              quantity: 1 + dice(400) / 100,
              tax: pick([gst, undefined as unknown as string]),
              claim: pick([100, 50, 0, 33.33]),
              account: pick([goods, rent, equipment]),
            })),
            {
              contact: who,
              currency: foreign ? "LRD" : "USD",
              date: day,
              rate: foreign ? rate : 1,
              tax_included: dice(2) === 0,
            },
          );
        } else if (step <= 3) {
          const kind = foreign ? "LRD" : "USD";
          const uses = open
            .filter((o) => o.currency === kind)
            .slice(0, dice(4))
            .map((o) => ({ bill: o.id, amount: dice(2) ? o.open : 1 + dice(o.open) }));
          await b.call("accountant", "pay_supplier", [
            randomUUID(),
            who,
            uses.reduce((s, u) => s + u.amount, 0) + (uses.length && dice(2) ? 0 : 1 + dice(5000)),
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
          await b.call("accountant", "use_supplier_credit", [
            randomUUID(),
            c.id,
            i.id,
            1 + dice(Math.min(c.open, i.open)),
            day,
          ]);
        } else if (step === 5) {
          const lines = await b.rows<{ id: string; bill_id: string }>(
            `select l.id, l.bill_id from {s}.bill_lines l join {s}.bills b on b.id = l.bill_id
             where b.contact_id = $1 and b.status not in ('draft', 'void') order by l.id`,
            [who],
          );
          const l = pick(lines);
          await b.call("accountant", "credit_bill", [
            randomUUID(),
            l.bill_id,
            day,
            null,
            "Back",
            [{ line: l.id, amount: 1 + dice(30_000) }],
          ]);
        } else if (step === 6 && credits.length) {
          const c = pick(credits);
          await b.call("accountant", "supplier_gives_back", [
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
            ["supplier_payments", "cancel_supplier_payment"],
            ["supplier_notes", "cancel_supplier_note"],
            ["supplier_refunds", "cancel_supplier_refund"],
          ] as const);
          const list = await b.rows<{ id: string }>(
            `select id from {s}.${table} where contact_id = $1 and status <> 'void' order by id`,
            [who],
          );
          if (!list.length) continue;
          await b.call("accountant", fn, [pick(list).id, "Mistake"]);
        } else {
          const list = await b.rows<{ id: string }>(
            `select a.id from {s}.bill_allocations a join {s}.bills i on i.id = a.bill_id
             where i.contact_id = $1 and a.credit_id is not null and a.status = 'posted' order by a.id`,
            [who],
          );
          if (!list.length) continue;
          await b.call("accountant", "cancel_supplier_credit_use", [pick(list).id, "Mistake"]);
        }
        done += 1;
      } catch (e) {
        expect((e as { code?: string }).code, `${turn}: ${(e as Error).message}`).toBe("23514");
      }
      if (turn % 20 === 19) await soundBooks();
    }
    expect(done).toBeGreaterThan(100);
    await soundBooks();
    // FIN-83: the statement of the supplier ends with what is open, less what was paid ahead.
    const ends = await b.rows(
      `select distinct on (currency) currency, open::int from {s}.contact_statement($1, '2027-01-01', '2027-01-31', 'supplier')
       order by currency, line desc`,
      [who],
    );
    const now = await b.rows(
      `select currency, sum(open)::int as open from (
         select currency, total_minor - paid_minor - credited_minor as open from {s}.bills
           where contact_id = $1 and status in ('booked', 'partially_paid')
         union all select currency, used_minor - amount_minor from {s}.supplier_credits where contact_id = $1 and status = 'posted'
       ) x group by currency order by currency`,
      [who],
    );
    expect(ends).toEqual(now);
  }, 120_000);

  it("FIN-17: values open foreign bills at the end of the month and takes it back the next day", async () => {
    const owed = () =>
      b.value<number>(
        `select coalesce(sum(l.base_credit_minor - l.base_debit_minor), 0)::int from {s}.journal_lines l
         where l.document_id = $1 and l.entry_date <= $2`,
        [x, day],
      );
    let day = "2026-12-31";
    const x = await bill([{ price: 2_000_000 }], {
      currency: "LRD",
      rate: 0.005,
      date: "2026-12-10",
    });
    await b.call("accountant", "value_month", ["2026-12-01", { LRD: { rate: 0.006 } }]);
    expect(await owed()).toBe(12_000);
    day = "2027-01-01";
    expect(await owed()).toBe(10_000);
  });
});

describe("FIN-13, open bills on the first day", () => {
  it("takes them with the starting balances, once, and gives them back together", async () => {
    const c = await openBusiness("fin_owe", { start: "2026-01-01" });
    try {
      const bank = randomUUID();
      await c.call("owner", "add_money_account", [bank, "Bank", "bank", "USD"]);
      const [suppliers, opening] = [await c.account("suppliers"), await c.account("opening")];
      const bankLine = await c.value(`select id from {s}.chart_accounts where name = 'Bank'`);
      const lines = [
        { account: bankLine, debit: 100_000 },
        { account: suppliers, credit: 30_000 },
        { account: opening, credit: 70_000 },
      ];
      const open = [
        {
          name: "Rice Importers",
          number: "7781",
          date: "2025-12-01",
          due: "2025-12-31",
          amount: 20_000,
        },
        { name: "Landlord", number: "Dec", date: "2025-12-20", amount: 10_000 },
      ];
      const id = randomUUID();
      const send = (bills: Row[]) =>
        c.call("accountant", "book_starting_balances", [id, lines, [], bills]);
      await expect(send([open[0] as Row])).rejects.toThrow(/open bills do not make/);
      await expect(send([])).rejects.toThrow(/open bills do not make/);
      await expect(send([{ ...open[0], number: "" }, open[1] as Row])).rejects.toThrow(
        /Open bill 1 is not complete/,
      );
      await send(open);
      await send(open);
      expect(
        await c.rows(
          `select p.name, p.type, b.number, b.status, b.open_minor::int as open from {s}.open_bills o
           join {s}.bills x on x.id = o.id join {s}.counterparties p on p.id = o.contact_id
           cross join lateral (select x.number, x.status, o.open_minor) b order by p.name`,
        ),
      ).toEqual([
        { name: "Landlord", type: "vendor", number: "Dec", status: "booked", open: 10_000 },
        { name: "Rice Importers", type: "vendor", number: "7781", status: "booked", open: 20_000 },
      ]);
      // Paying one of them works as with every bill, and then they stay.
      const [first] = await c.rows<{ id: string; contact_id: string }>(
        `select id, contact_id from {s}.open_bills where open_minor = 20000`,
      );
      await expect(c.call("accountant", "cancel_bill", [first?.id, "x"])).rejects.toThrow(
        /starting balances/,
      );
      const paid = randomUUID();
      await c.call("accountant", "pay_supplier", [
        paid,
        first?.contact_id,
        20_000,
        "bank",
        bank,
        "2026-01-05",
        [{ bill: first?.id, amount: 20_000 }],
      ]);
      await expect(
        c.call("accountant", "take_back_starting_balances", [id, "Wrong file"]),
      ).rejects.toThrow(/open bills was paid/);
      await c.call("accountant", "cancel_supplier_payment", [paid, "Mistake"]);
      await c.call("accountant", "take_back_starting_balances", [id, "Wrong file"]);
      expect(await c.rows(`select 1 from {s}.open_bills`)).toHaveLength(0);
      expect(
        await c.value(
          `select coalesce(sum(credit_minor - debit_minor), 0)::int from {s}.journal_lines where account_id = $1`,
          [suppliers],
        ),
      ).toBe(0);
    } finally {
      await c.close();
    }
  }, 60_000);
});

describe("who may", () => {
  it("lets staff enter bills when the Owner allows it, but never pay them", async () => {
    await expect(draft([{ price: 1 }], { who: "staff" })).rejects.toThrow(
      /cannot do this with bills/,
    );
    await b.call("owner", "set_staff_right", [b.users.staff, "buy", true]);
    const x = await bill([{ price: 1234 }], { who: "staff" });
    // Only everyday categories.
    await expect(draft([{ price: 1, account: equipment }], { who: "staff" })).rejects.toThrow(
      /category/,
    );
    // This right is not the right to sell.
    expect(await b.call("staff", "may_sell")).toBe(false);
    const [line] = await lineIds(x);
    for (const [fn, args] of [
      ["pay_supplier", [randomUUID(), supplier, 1, "cash", usd, null, []]],
      ["cancel_bill", [x, "x"]],
      ["credit_bill", [randomUUID(), x, null, null, "x", [{ line, amount: 1 }]]],
      ["use_supplier_credit", [randomUUID(), randomUUID(), x, 1, null]],
      ["supplier_gives_back", [randomUUID(), randomUUID(), 1, "cash", usd, null]],
    ] as const)
      await expect(b.call("staff", fn, [...args]), fn).rejects.toThrow(/role/);
    for (const table of [
      "bills",
      "bill_lines",
      "supplier_payments",
      "supplier_credits",
      "open_bills",
    ]) {
      expect(
        await b.as("staff2", (tx) => tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)),
        table,
      ).toHaveLength(0);
      expect(
        await b.as("auditor", (tx) => tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)),
        table,
      ).toHaveLength(1);
      await expect(
        b.as("owner", (tx) => tx.unsafe(`delete from ${b.s}.${table} where true`)),
        table,
      ).rejects.toThrow(/permission denied/);
    }
    for (const who of ["auditor", "outsider", "staff2"] as const) {
      await expect(draft([{ price: 1 }], { who }), who).rejects.toThrow(/cannot do this/);
      await expect(pay(1, [], { who }), who).rejects.toThrow(/role/);
    }
    await b.call("owner", "set_staff_right", [b.users.staff, "buy", false]);
    await expect(draft([{ price: 1 }], { who: "staff" })).rejects.toThrow(/cannot do this/);
  });
});
