// Stock and purchase orders in Corex Finance: what goods cost on average in the order things happened, the list
// that is always the ledger, deliveries before their bill, and counts that are true for their own time.
// FIN-54, FIN-105, FIN-106, FIN-107, FIN-108. Worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let customer = "";
let supplier = "";
let bank = "";
const usd = (n: number) => Math.round(n * 100);

const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
const json = (who: Person, fn: string, id: string, p: Row, meanwhile = false) =>
  (meanwhile ? b.meanwhile : b.as)(who, (tx) =>
    tx.unsafe(`select ${b.s}.${fn}($1, $2::text::jsonb)`, [id, JSON.stringify(p)]),
  ).then(() => id);

let count = 0;
/** An item and whether it is counted, as the form saves it. */
async function saveItem(id: string, o: Row) {
  const v: Row = { currency: "USD", price: usd(50), ...o };
  await b.call("accountant", "save_item", [
    id,
    v.name,
    null,
    null,
    v.currency,
    v.price,
    null,
    await b.account("sales"),
  ]);
  await b.call("accountant", "set_item_stock", [id, v.tracked, v.unit ?? null, v.low ?? null]);
}
/** A new item that is counted. */
async function item(o: Row = {}) {
  count += 1;
  const id = randomUUID();
  await saveItem(id, {
    name: `Item ${count}`,
    currency: "USD",
    price: usd(50),
    tracked: true,
    unit: "bag",
    ...o,
  });
  return id;
}
type Line = { item?: string; quantity?: number; price?: number } & Row;
async function bill(lines: Line[], date = "2027-01-02", o: Row = {}) {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    {
      contact: supplier,
      currency: "USD",
      date,
      lines: lines.map((l) => ({
        description: "Goods",
        quantity: 1,
        ...l,
        price: usd(l.price ?? 0),
      })),
      ...o,
    },
  ]);
  await b.call("accountant", "book_bill", [id, true, o.rate ?? null, false]);
  return id;
}
async function draftSale(lines: Line[], date = "2027-01-05", who: Person = "accountant") {
  const id = randomUUID();
  await b.call(who, "save_sales_invoice", [
    id,
    customer,
    "USD",
    null,
    null,
    lines.map((l) => ({ description: "Goods", quantity: 1, ...l, price: usd(l.price ?? 50) })),
    { date },
  ]);
  return id;
}
async function sell(lines: Line[], date = "2027-01-05") {
  const id = await draftSale(lines, date);
  await b.call("accountant", "issue_sales_invoice", [id, date]);
  return id;
}
const now = (id: string) =>
  one<{ quantity: number; value: number }>(
    `select quantity::float as quantity, (value_minor / 100.0)::float as value from {s}.stock_now where item_id = $1`,
    [id],
  );
/** What the entries of documents did to an account of the ledger. */
const booked = async (ids: string[], key = "goods_sold", to = "2028-12-31") =>
  (
    await one<{ sum: number }>(
      `select coalesce(sum(l.base_debit_minor - l.base_credit_minor) / 100.0, 0)::float as sum from {s}.journal_lines l
       join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id
       where e.source_id = any ($1::uuid[]) and c.key = $2 and e.entry_date <= $3`,
      [ids, key, to],
    )
  ).sum;
const lineIds = async (table: string, column: string, id: string) =>
  (
    await b.rows<{ id: string }>(
      `select id from {s}.${table} where ${column} = $1 order by line_no`,
      [id],
    )
  ).map((l) => l.id);
const countOf = (lines: [string, number][], o: Row = {}, who: Person = "accountant") =>
  json(who, "count_stock", randomUUID(), {
    date: "2027-01-10",
    lines: lines.map(([i, counted]) => ({ item: i, counted })),
    ...o,
  });

beforeAll(async () => {
  b = await openBusiness("t_fin_stock");
  bank = randomUUID();
  await b.call("owner", "add_money_account", [
    bank,
    "Bank",
    "bank",
    "USD",
    usd(50_000),
    "2026-01-01",
  ]);
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Shop next door', 'customer') returning id`,
  );
  supplier = await b.value(
    `insert into {s}.counterparties (name, type) values ('Importer', 'vendor') returning id`,
  );
}, 60_000);
afterAll(() => b.close());

describe("FIN-54 the average cost, in the order things happened", () => {
  it("books what was sold with the average of that moment", async () => {
    const rice = await item();
    await bill([{ item: rice, quantity: 10, price: 20 }]);
    await bill([{ item: rice, quantity: 10, price: 30 }], "2027-01-04");
    const sale = await sell([{ item: rice, quantity: 5 }]);
    // 500.00 for 20 bags is 25.00 each.
    expect(await booked([sale])).toBe(125);
    expect(await now(rice)).toEqual({ quantity: 15, value: 375 });
    // The rest at 25.00, to the last cent.
    const rest = await sell([{ item: rice, quantity: 15 }], "2027-01-06");
    expect(await booked([rest])).toBe(375);
    expect(await now(rice)).toEqual({ quantity: 0, value: 0 });
  });

  it("gives every sale its right cost when a purchase is written down late", async () => {
    const oil = await item();
    await bill([{ item: oil, quantity: 10, price: 20 }], "2027-01-03");
    const sale = await sell([{ item: oil, quantity: 5 }], "2027-01-05");
    expect(await booked([sale])).toBe(100);
    // 10 more at 10.00 were there on the 2nd: 300.00 for 20 is 15.00 each.
    await bill([{ item: oil, quantity: 10, price: 10 }], "2027-01-02");
    expect(await booked([sale])).toBe(75);
    expect(await now(oil)).toEqual({ quantity: 15, value: 225 });
  });

  it("books a large recount once for each day, with the same result", async () => {
    const soap = await item();
    await bill([{ item: soap, quantity: 1000, price: 2 }], "2027-01-02");
    // 210 lines on three days, one each.
    const sales = [];
    for (const day of ["03", "04", "05"])
      sales.push(
        await sell(
          Array.from({ length: 70 }, () => ({ item: soap })),
          `2027-01-${day}`,
        ),
      );
    expect(await booked(sales)).toBe(420);
    // 1,000 more at 1.00 were there before: 3,000.00 for 2,000 is 1.50 each.
    const late = await bill([{ item: soap, quantity: 1000, price: 1 }], "2027-01-01");
    expect(await now(soap)).toEqual({ quantity: 1790, value: 2685 });
    const again = await b.rows(
      `select e.entry_date::text as day, (sum(l.base_debit_minor) / 100.0)::float as sum from {s}.journal_entries e
       join {s}.journal_lines l on l.entry_id = e.id where e.source_kind = 'stock_costs' group by e.id order by 1`,
    );
    expect(again).toEqual(["03", "04", "05"].map((d) => ({ day: `2027-01-${d}`, sum: 35 })));
    // Taken back, everything stands as before.
    await b.call("accountant", "cancel_bill", [late, "Not ours"]);
    expect(await now(soap)).toEqual({ quantity: 790, value: 1580 });
  });

  it("lets goods be sold before they are written down, and corrects the cost when they arrive", async () => {
    const cement = await item();
    const sale = await sell([{ item: cement, quantity: 2 }], "2027-01-04");
    // Nobody knows yet what they cost.
    expect(await booked([sale])).toBe(0);
    expect(await now(cement)).toEqual({ quantity: -2, value: 0 });
    const x = await bill([{ item: cement, quantity: 5, price: 10 }], "2027-01-06");
    expect(await now(cement)).toEqual({ quantity: 3, value: 30 });
    expect(await booked([sale, x])).toBe(20);
    // Below zero again, now at the last cost, and it comes for more.
    const second = await sell([{ item: cement, quantity: 5 }], "2027-01-07");
    expect(await booked([second])).toBe(50);
    expect(await now(cement)).toEqual({ quantity: -2, value: -20 });
    const y = await bill([{ item: cement, quantity: 4, price: 12 }], "2027-01-08");
    expect(await now(cement)).toEqual({ quantity: 2, value: 24 });
    expect(await booked([sale, x, second, y])).toBe(74);
  });

  it("does two sales of the last piece at the same moment, and says it is below zero", async () => {
    const pump = await item();
    await bill([{ item: pump, quantity: 1, price: 80 }]);
    const [p, q] = await Promise.all([draftSale([{ item: pump }]), draftSale([{ item: pump }])]);
    await Promise.all(
      [p, q].map((id) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.issue_sales_invoice($1, '2027-01-05')`, [id]),
        ),
      ),
    );
    expect(await now(pump)).toEqual({ quantity: -1, value: -80 });
    expect(await booked([p, q])).toBe(160);
    expect(
      (await b.call<Record<string, number>>("accountant", "stock_waiting")).below,
    ).toBeGreaterThan(0);
  });

  it("does the same thing twice only once", async () => {
    const rope = await item();
    const x = await bill([{ item: rope, quantity: 4, price: 5 }]);
    await b.call("accountant", "book_bill", [x, true]);
    const sale = await sell([{ item: rope }]);
    await b.call("accountant", "issue_sales_invoice", [sale, "2027-01-05"]);
    expect(await now(rope)).toEqual({ quantity: 3, value: 15 });
    const p = { date: "2027-01-10", lines: [{ item: rope, counted: 2 }] };
    const id = randomUUID();
    await json("accountant", "count_stock", id, p);
    await json("accountant", "count_stock", id, p);
    expect(await now(rope)).toEqual({ quantity: 2, value: 10 });
    await expect(json("accountant", "count_stock", id, { ...p, note: "Other" })).rejects.toThrow(
      /already saved/,
    );
  });

  it("shares cents so that nothing is left behind", async () => {
    const nails = await item();
    await bill([
      { item: nails, quantity: 3, price: 0 },
      { item: nails, quantity: 3, price: 3.3334 },
    ]);
    // 10.00 rounded per line (3 x 3.33 = 9.99) for six pieces.
    const sales = [];
    for (let i = 0; i < 6; i += 1) sales.push(await sell([{ item: nails }]));
    expect(await now(nails)).toEqual({ quantity: 0, value: 0 });
    expect(await booked(sales)).toBe(9.99);
  });

  it("puts the cost with the project and branch of the sale", async () => {
    const tile = await item();
    const [project, branch] = [randomUUID(), randomUUID()];
    await b.call("accountant", "save_project", [project, { name: "Roof", contact: customer }]);
    await b.call("accountant", "save_branch", [branch, { kind: "branch", name: "Ganta" }]);
    await bill([{ item: tile, quantity: 10, price: 4 }]);
    const sale = await sell([
      { item: tile, quantity: 2, project, branch },
      { item: tile, quantity: 1 },
    ]);
    const rows = await b.rows(
      `select l.project_id, l.branch_id, sum(l.base_debit_minor)::int as amount from {s}.journal_lines l
       join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id and c.key = 'goods_sold'
       where e.source_id = $1 group by 1, 2 order by 3`,
      [sale],
    );
    expect(rows).toEqual([
      { project_id: null, branch_id: null, amount: 400 },
      { project_id: project, branch_id: branch, amount: 800 },
    ]);
  });
});

describe("what comes back", () => {
  it("puts goods back at what they cost, only when they really came back", async () => {
    const chair = await item();
    await bill([{ item: chair, quantity: 4, price: 10 }]);
    const sale = await sell([{ item: chair, quantity: 4 }], "2027-01-04");
    await bill([{ item: chair, quantity: 1, price: 40 }], "2027-01-05");
    const [line] = await lineIds("sales_lines", "invoice_id", sale);
    const back = randomUUID();
    await b.call("accountant", "credit_invoice", [
      back,
      sale,
      "2027-01-06",
      "Too many",
      [{ line, quantity: 1 }],
    ]);
    // 40.00 for the new one and 10.00 for the one that came back.
    expect(await now(chair)).toEqual({ quantity: 2, value: 50 });
    expect(await booked([back])).toBe(-10);
    const broken = randomUUID();
    await b.call("accountant", "credit_invoice", [
      broken,
      sale,
      "2027-01-06",
      "Broken, not worth sending back",
      [{ line, quantity: 1, goods: 0 }],
    ]);
    expect(await now(chair)).toEqual({ quantity: 2, value: 50 });
    await b.call("accountant", "cancel_credit_note", [back, "It stays with them"]);
    expect(await now(chair)).toEqual({ quantity: 1, value: 40 });
    expect(await booked([back])).toBe(0);
    expect(await booked([sale])).toBe(40);
  });

  it("credits a whole line by its amount and puts the goods back with it", async () => {
    const lamp = await item();
    await bill([{ item: lamp, quantity: 3, price: 8 }]);
    const sale = await sell([{ item: lamp, quantity: 3 }]);
    const [line] = await lineIds("sales_lines", "invoice_id", sale);
    const [paid] = await b.rows<{ amount: number }>(
      `select amount_minor::int as amount from {s}.sales_lines where id = $1`,
      [line],
    );
    const credit = (amount: number, goods?: number) =>
      b.call("accountant", "credit_invoice", [
        randomUUID(),
        sale,
        "2027-01-14",
        "Sent back",
        [{ line, amount, ...(goods === undefined ? {} : { goods }) }],
      ]);
    // A lower price alone brings nothing back.
    await credit(1);
    expect(await now(lamp)).toEqual({ quantity: 0, value: 0 });
    await expect(credit(1, 4)).rejects.toThrow();
    await credit((paid?.amount ?? 0) - 1, 3);
    expect(await now(lamp)).toEqual({ quantity: 3, value: 24 });
  });

  it("takes a cancelled invoice back at the cost it had", async () => {
    const desk = await item();
    await bill([{ item: desk, quantity: 2, price: 60 }]);
    const sale = await sell([{ item: desk, quantity: 2 }]);
    await b.call("accountant", "cancel_sales_invoice", [sale, "Wrong customer"]);
    expect(await now(desk)).toEqual({ quantity: 2, value: 120 });
    expect(await booked([sale])).toBe(0);
    // A purchase of before that arrives late changes both, and they still cancel each other out.
    await bill([{ item: desk, quantity: 2, price: 20 }], "2027-01-01");
    expect(await booked([sale])).toBe(0);
    expect(await now(desk)).toEqual({ quantity: 4, value: 160 });
  });

  it("books a cancelled invoice of a closed month today", async () => {
    const lamp = await item();
    await bill([{ item: lamp, quantity: 3, price: 15 }], "2026-03-02");
    const sale = await sell([{ item: lamp, quantity: 2 }], "2026-03-05");
    await b.rows(
      `update {s}.months set state = 'closed', closed_at = now() where month = '2026-03-01'`,
    );
    await b.call("accountant", "cancel_sales_invoice", [sale, "Never fetched"]);
    expect(await booked([sale], "goods_sold", "2026-12-31")).toBe(30);
    expect(await booked([sale])).toBe(0);
    expect(await now(lamp)).toEqual({ quantity: 3, value: 45 });
    // A bill that is dated in the closed month counts today, so nothing in March moves.
    await bill([{ item: lamp, quantity: 1, price: 95 }], "2026-03-01");
    expect(await booked([sale], "goods_sold", "2026-12-31")).toBe(30);
    expect(await now(lamp)).toEqual({ quantity: 4, value: 140 });
    await b.rows(
      `update {s}.months set state = 'open', closed_at = null where month = '2026-03-01'`,
    );
  });

  it("sends goods back to the supplier, and knows it from a lower price", async () => {
    const tank = await item();
    const x = await bill([{ item: tank, quantity: 10, price: 30 }]);
    const sale = await sell([{ item: tank, quantity: 5 }]);
    const [line] = await lineIds("bill_lines", "bill_id", x);
    const back = randomUUID();
    await b.call("accountant", "credit_bill", [
      back,
      x,
      "2027-01-08",
      null,
      "Two were rusty",
      [{ line, amount: usd(60), quantity: 2 }],
    ]);
    expect(await now(tank)).toEqual({ quantity: 3, value: 90 });
    // 50.00 off all ten: 5.00 each, also for the five that were sold.
    const cheaper = randomUUID();
    await b.call("accountant", "credit_bill", [
      cheaper,
      x,
      "2027-01-09",
      null,
      "Discount",
      [{ line, amount: usd(50) }],
    ]);
    expect(await booked([sale])).toBe(125);
    expect((await now(tank)).quantity).toBe(3);
    // 300 - 50 - 125 - 60 = 65 for the three.
    expect((await now(tank)).value).toBe(65);
    await expect(
      b.call("accountant", "credit_bill", [
        randomUUID(),
        x,
        "2027-01-09",
        null,
        "More",
        [{ line, amount: usd(10), quantity: 9 }],
      ]),
    ).rejects.toThrow(/more than what came/);
    await b.call("accountant", "cancel_supplier_note", [cheaper, "Not agreed"]);
    await b.call("accountant", "cancel_supplier_note", [back, "Not agreed"]);
    expect(await now(tank)).toEqual({ quantity: 5, value: 150 });
    await b.call("accountant", "cancel_bill", [x, "Not ours"]);
    expect((await now(tank)).quantity).toBe(-5);
  });
});

describe("FIN-106 freight and customs belong to the goods", () => {
  it("shares them by what the goods are worth, also over what was sold already", async () => {
    const [phone, cable] = [await item(), await item()];
    const goods = await bill([
      { item: phone, quantity: 10, price: 90 },
      { item: cable, quantity: 100, price: 1 },
    ]);
    const sale = await sell([{ item: phone, quantity: 5 }]);
    expect(await booked([sale])).toBe(450);
    const shelf = await b.account("items_in_stock");
    // 100.00 of customs: 90.00 on the phones, 10.00 on the cables.
    const customs = await bill([{ price: 100, account: shelf }], "2027-01-09", {
      goods_bill: goods,
    });
    expect(await booked([sale])).toBe(495);
    expect(await now(phone)).toEqual({ quantity: 5, value: 495 });
    expect(await now(cable)).toEqual({ quantity: 100, value: 110 });
    await expect(b.call("accountant", "cancel_bill", [goods, "Wrong"])).rejects.toThrow(
      /Freight or customs/,
    );
    await b.call("accountant", "cancel_bill", [customs, "Wrong"]);
    expect(await booked([sale])).toBe(450);
    expect(await now(cable)).toEqual({ quantity: 100, value: 100 });
  });

  it("shares credit on the freight in the same way, and settles goods whose bill says nothing", async () => {
    const [pot, pan] = [await item(), await item()];
    const goods = await bill([
      { item: pot, quantity: 3, price: 20 },
      { item: pan, quantity: 2, price: 20 },
    ]);
    const shelf = await b.account("items_in_stock");
    const freight = await bill([{ price: 50, account: shelf }], "2027-01-06", {
      goods_bill: goods,
    });
    const [line] = await lineIds("bill_lines", "bill_id", freight);
    const note = randomUUID();
    await b.call("accountant", "credit_bill", [
      note,
      freight,
      "2027-01-08",
      null,
      "Too late",
      [{ line, amount: usd(10) }],
    ]);
    expect(await now(pot)).toEqual({ quantity: 3, value: 84 });
    expect(await now(pan)).toEqual({ quantity: 2, value: 56 });
    await b.call("accountant", "cancel_supplier_note", [note, "Not agreed"]);
    expect(await now(pot)).toEqual({ quantity: 3, value: 90 });

    // Came at 8.00 each, and the bill gives one of the two for nothing.
    const [lid, jar] = [await item(), await item()];
    const came = randomUUID();
    await json("accountant", "take_delivery", came, {
      contact: supplier,
      currency: "USD",
      date: "2027-01-05",
      lines: [
        { item: lid, quantity: 2, price: usd(8) },
        { item: jar, quantity: 2, price: usd(8) },
      ],
    });
    const lines = await lineIds("delivery_lines", "delivery_id", came);
    const x = await bill(
      [
        { item: lid, quantity: 2, price: 0, delivery: lines[0] },
        { item: jar, quantity: 2, price: 9, delivery: lines[1] },
      ],
      "2027-01-07",
    );
    expect(await now(lid)).toEqual({ quantity: 2, value: 0 });
    expect(await now(jar)).toEqual({ quantity: 2, value: 18 });
    await b.call("accountant", "cancel_bill", [x, "Wrong"]);
    expect(await now(lid)).toEqual({ quantity: 2, value: 16 });
    expect(await now(jar)).toEqual({ quantity: 2, value: 16 });
  });

  it("follows an item that is counted only later, or not any more", async () => {
    const mat = await item({ tracked: false });
    const draft = randomUUID();
    await b.call("accountant", "save_bill", [
      draft,
      {
        contact: supplier,
        currency: "USD",
        date: "2027-01-05",
        lines: [
          {
            description: "Mat",
            item: mat,
            quantity: 2,
            price: usd(8),
            account: await b.account("goods_sold"),
          },
        ],
      },
    ]);
    await saveItem(mat, {
      name: "Mat",
      currency: "USD",
      price: 100,
      tracked: true,
    });
    await b.call("accountant", "book_bill", [draft, true]);
    expect(await now(mat)).toEqual({ quantity: 2, value: 16 });

    // Came, was sold, is not counted any more, and only then the bill arrives: 2.00 more is a cost.
    const came = randomUUID();
    await json("accountant", "take_delivery", came, {
      contact: supplier,
      currency: "USD",
      date: "2027-01-06",
      lines: [{ item: mat, quantity: 2, price: usd(8) }],
    });
    const sale = await sell([{ item: mat, quantity: 4 }], "2027-01-07");
    await saveItem(mat, {
      name: "Mat",
      currency: "USD",
      price: 100,
      tracked: false,
    });
    const [line] = await lineIds("delivery_lines", "delivery_id", came);
    const x = await bill(
      [
        {
          item: mat,
          quantity: 2,
          price: 9,
          delivery: line,
          account: await b.account("goods_sold"),
        },
      ],
      "2027-01-09",
    );
    expect(await booked([came, x], "goods_received")).toBe(0);
    expect(await booked([sale])).toBe(34);
  });

  it("refuses them without goods, and an entry by hand on this account", async () => {
    const shelf = await b.account("items_in_stock");
    await expect(bill([{ price: 10, account: shelf }])).rejects.toThrow(/Choose the bill/);
    await expect(
      b.book([
        { account: shelf, debit: 100 },
        { key: "opening", credit: 100 },
      ]),
    ).rejects.toThrow(/Goods in stock are changed/);
  });
});

describe("FIN-105 orders, and goods that come before their bill", () => {
  const order = async (lines: Line[], o: Row = {}) => {
    const id = randomUUID();
    await json("accountant", "save_order", id, {
      contact: supplier,
      currency: "USD",
      date: "2027-01-02",
      expected: "2027-01-08",
      lines: lines.map((l) => ({
        description: "Goods",
        quantity: 1,
        ...l,
        price: usd(l.price ?? 0),
      })),
      ...o,
    });
    await b.call("accountant", "send_order", [id]);
    return { id, lines: await lineIds("order_lines", "order_id", id) };
  };
  const status = (id: string) =>
    b.value(`select status from {s}.purchase_orders where id = $1`, [id]);

  it("takes in a part of an order at its price, and the bill settles it", async () => {
    const drill = await item();
    const o = await order([{ item: drill, quantity: 10, price: 12 }]);
    const p = {
      order: o.id,
      date: "2027-01-05",
      lines: [{ order_line: o.lines[0], quantity: 6 }],
    };
    const came = randomUUID();
    await json("accountant", "take_delivery", came, p);
    await json("accountant", "take_delivery", came, p);
    expect(await now(drill)).toEqual({ quantity: 6, value: 72 });
    expect(await booked([came], "goods_received")).toBe(-72);
    expect(await status(o.id)).toBe("sent");
    const sale = await sell([{ item: drill, quantity: 3 }], "2027-01-06");
    expect(await booked([sale])).toBe(36);
    const [line] = await lineIds("delivery_lines", "delivery_id", came);
    await expect(
      bill([{ item: drill, quantity: 7, price: 13, delivery: line }], "2027-01-09"),
    ).rejects.toThrow(/not the one that came/);
    const x = await bill([{ item: drill, quantity: 6, price: 13, delivery: line }], "2027-01-09");
    // 78.00 instead of 72.00: 3.00 more for what was sold.
    expect(await now(drill)).toEqual({ quantity: 3, value: 39 });
    expect(await booked([sale])).toBe(39);
    expect(await booked([came, x], "goods_received")).toBe(0);
    await expect(
      bill([{ item: drill, quantity: 6, price: 13, delivery: line }], "2027-01-09"),
    ).rejects.toThrow(/Another bill has these goods/);
    await expect(b.call("accountant", "cancel_delivery", [came, "Wrong"])).rejects.toThrow(
      /Cancel the bill first/,
    );
    await b.call("accountant", "cancel_bill", [x, "Wrong price"]);
    expect(await now(drill)).toEqual({ quantity: 3, value: 36 });
    expect(await booked([came, x], "goods_received")).toBe(-72);
    await json("accountant", "take_delivery", randomUUID(), {
      order: o.id,
      date: "2027-01-10",
      lines: [{ order_line: o.lines[0], quantity: 4 }],
    });
    expect(await status(o.id)).toBe("done");
    await b.call("accountant", "cancel_delivery", [came, "It was another shop"]);
    expect(await status(o.id)).toBe("sent");
    expect(await booked([came], "goods_received")).toBe(0);
  });

  it("gives the goods of one delivery to one of two bills at the same moment", async () => {
    const saw = await item();
    const came = randomUUID();
    await json("accountant", "take_delivery", came, {
      contact: supplier,
      currency: "USD",
      date: "2027-01-05",
      lines: [{ item: saw, quantity: 2, price: usd(8) }],
    });
    const [line] = await lineIds("delivery_lines", "delivery_id", came);
    const drafts = [randomUUID(), randomUUID()];
    for (const id of drafts)
      await b.call("accountant", "save_bill", [
        id,
        {
          contact: supplier,
          currency: "USD",
          date: "2027-01-06",
          lines: [{ description: "Saw", item: saw, quantity: 2, price: usd(8), delivery: line }],
        },
      ]);
    const done = await Promise.allSettled(
      drafts.map((id) =>
        b.meanwhile("accountant", (tx) => tx.unsafe(`select ${b.s}.book_bill($1, true)`, [id])),
      ),
    );
    expect(done.map((d) => d.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await now(saw)).toEqual({ quantity: 2, value: 16 });
  });

  it("never changes an order that was sent, numbers it once and ends it with a reason", async () => {
    const o = await order([{ quantity: 1, price: 5, account: await b.account("goods_sold") }]);
    const n = await b.value(`select number::int from {s}.purchase_orders where id = $1`, [o.id]);
    await b.call("accountant", "send_order", [o.id]);
    expect(await b.value(`select number::int from {s}.purchase_orders where id = $1`, [o.id])).toBe(
      n,
    );
    await expect(
      json("accountant", "save_order", o.id, { contact: supplier, currency: "USD", lines: [] }),
    ).rejects.toThrow(/does not change/);
    await expect(b.call("accountant", "end_order", [o.id, " "])).rejects.toThrow(/Write down why/);
    await b.call("accountant", "end_order", [o.id, "Out of stock there"]);
    expect(await status(o.id)).toBe("cancelled");
    await expect(
      json("accountant", "take_delivery", randomUUID(), {
        order: o.id,
        lines: [{ order_line: o.lines[0], quantity: 1 }],
      }),
    ).rejects.toThrow(/not open/);
  });

  it("counts an order in another currency at the rate of the day", async () => {
    await b.call("owner", "use_currency", ["LRD", true]);
    const soap = await item();
    const o = await order([{ item: soap, quantity: 10, price: 200 }], { currency: "LRD" });
    const came = randomUUID();
    await json("accountant", "take_delivery", came, {
      order: o.id,
      date: "2027-01-05",
      rate: 200,
      divides: true,
      lines: [{ order_line: o.lines[0], quantity: 10 }],
    });
    expect(await now(soap)).toEqual({ quantity: 10, value: 10 });
  });
});

describe("FIN-107 a count is true for its own time", () => {
  it("books the difference, and changes it when an earlier sale is written down late", async () => {
    const flour = await item();
    await bill([{ item: flour, quantity: 20, price: 10 }]);
    const id = await countOf([[flour, 17]]);
    expect(await booked([id], "stock_differences")).toBe(30);
    expect(await now(flour)).toEqual({ quantity: 17, value: 170 });
    // Later sales are taken off.
    await sell([{ item: flour, quantity: 2 }], "2027-01-12");
    expect((await now(flour)).quantity).toBe(15);
    // Two of the missing ones were sold before the count.
    const late = await sell([{ item: flour, quantity: 2 }], "2027-01-09");
    expect(await booked([late])).toBe(20);
    expect(await booked([id], "stock_differences")).toBe(10);
    expect(await now(flour)).toEqual({ quantity: 15, value: 150 });
  });

  it("lets the later of two counts of a day count, whatever order they arrive in", async () => {
    const sugar = await item();
    await bill([{ item: sugar, quantity: 10, price: 10 }]);
    const at = async (time: string, n: number) => {
      const id = randomUUID();
      await b.as("accountant", async (tx) => {
        await tx.unsafe(`select set_config('corex.happened_at', $1, true)`, [time]);
        await tx.unsafe(`select ${b.s}.count_stock($1, $2::text::jsonb)`, [
          id,
          JSON.stringify({ date: "2027-01-11", lines: [{ item: sugar, counted: n }] }),
        ]);
      });
      return id;
    };
    const evening = await at("2027-01-11 18:00+00", 8);
    const morning = await at("2027-01-11 09:00+00", 9);
    expect(await now(sugar)).toEqual({ quantity: 8, value: 80 });
    expect(await booked([morning], "stock_differences")).toBe(10);
    expect(await booked([evening], "stock_differences")).toBe(10);
  });

  it("counts something that nobody knew was there at the last cost", async () => {
    const salt = await item();
    await bill([{ item: salt, quantity: 2, price: 7 }]);
    await sell([{ item: salt, quantity: 2 }]);
    const id = await countOf([[salt, 3]]);
    expect(await now(salt)).toEqual({ quantity: 3, value: 21 });
    expect(await booked([id], "stock_differences")).toBe(-21);
    await expect(countOf([[salt, -1]])).rejects.toThrow(/Choose goods/);
    await expect(countOf([[salt, 1]], { date: "2027-01-16" })).rejects.toThrow(/not come yet/);
  });
});

describe("FIN-108 what was there before, and what left without an invoice", () => {
  const change = (kind: string, lines: Row[], o: Row = {}, who: Person = "accountant") =>
    json(who, "change_stock", randomUUID(), { kind, date: "2027-01-03", lines, ...o });

  it("starts from the account Stock, never with more than stands there", async () => {
    await b.book(
      [
        { key: "stock", debit: usd(500) },
        { key: "opening", credit: usd(500) },
      ],
      { date: "2026-12-01" },
    );
    const paint = await item();
    await expect(
      change("start", [{ item: paint, quantity: 10, value: usd(501) }], { from: "stock" }),
    ).rejects.toThrow(/more than what stands/);
    const id = await change("start", [{ item: paint, quantity: 10, value: usd(400) }], {
      from: "stock",
    });
    expect(await now(paint)).toEqual({ quantity: 10, value: 400 });
    expect(await booked([id], "stock")).toBe(-400);
    // What was a cost when it was bought is no cost any more.
    const old = await change("start", [{ item: paint, quantity: 10, value: usd(200) }], {
      from: "cost",
    });
    expect(await booked([old])).toBe(-200);
    await b.call("accountant", "cancel_stock_change", [old, "Counted twice"]);
    expect(await now(paint)).toEqual({ quantity: 10, value: 400 });
  });

  it("books what broke, what the business used and what the owner took", async () => {
    const paper = await item();
    await bill([{ item: paper, quantity: 10, price: 6 }]);
    const office = await b.call<string>("owner", "add_category", ["Paper for the office", "cost"]);
    const lost = await change("lost", [{ item: paper, quantity: 1 }], {}, "accountant");
    const used = await change("used", [{ item: paper, quantity: 2 }], { account: office });
    const taken = await change("private", [{ item: paper, quantity: 3 }]);
    expect(await now(paper)).toEqual({ quantity: 4, value: 24 });
    expect(await booked([lost], "stock_differences")).toBe(6);
    expect(await booked([taken], "owner_out")).toBe(18);
    expect(
      await b.value(
        `select sum(l.base_debit_minor)::int from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
         where e.source_id = $1 and l.account_id = $2`,
        [used, office],
      ),
    ).toBe(1200);
    await b.call("accountant", "cancel_stock_change", [taken, "Paid after all"]);
    expect(await now(paper)).toEqual({ quantity: 7, value: 42 });
    expect(await booked([taken], "owner_out")).toBe(0);
  });

  it("stops counting an item only when nothing is left", async () => {
    const id = await item();
    await bill([{ item: id, quantity: 1, price: 6 }]);
    const off = { name: "Old thing", currency: "USD", price: 100, tracked: false };
    await expect(saveItem(id, off)).rejects.toThrow(/still something/);
    await countOf([[id, 0]]);
    await saveItem(id, off);
  });
});

describe("without internet", () => {
  it("takes a count from a device once, at the time it was made", async () => {
    const secret = "s".repeat(40);
    await b.rows(`update {s}.device_rules set most = 99 where id`);
    await b.rows(`insert into {s}.devices (name, series, secret_hash, asked_name, answered_at)
      values ('Shelf phone', {s}.free_series(), {s}.secret_hash('${secret}'), 'test', now())`);
    const beans = await item();
    await bill([{ item: beans, quantity: 10, price: 3 }]);
    const id = randomUUID();
    const send = (who: Person = "accountant") =>
      b.as(who, async (tx) => {
        const [row] = await tx.unsafe<{ v: Row }[]>(
          `select ${b.s}.receive_device_work($1, $2, 1, 'stock_count', $3::text::jsonb, $4, '0', $5, null) as v`,
          [
            secret,
            id,
            JSON.stringify({ date: "2027-01-15", lines: [{ item: beans, counted: 8 }] }),
            "2027-01-15 13:00+00",
            NOW,
          ],
        );
        return row?.v;
      });
    expect(await send()).toMatchObject({ state: "booked" });
    expect(await send()).toMatchObject({ state: "booked" });
    expect(await now(beans)).toEqual({ quantity: 8, value: 24 });
    expect(await b.value(`select count(*)::int from {s}.stock_counts where id = $1`, [id])).toBe(1);
  });
});

describe("who may", () => {
  it("lets staff with the right count and take in goods, and never shows them what goods cost", async () => {
    const wire = await item({ low: 5 });
    await bill([{ item: wire, quantity: 4, price: 10 }]);
    await expect(countOf([[wire, 4]], {}, "staff")).rejects.toThrow(/cannot do this/);
    await b.call("owner", "set_staff_right", [b.users.staff, "stock", true]);
    await countOf([[wire, 3]], {}, "staff");
    await json("staff", "change_stock", randomUUID(), {
      kind: "lost",
      date: "2027-01-11",
      lines: [{ item: wire, quantity: 1 }],
    });
    for (const kind of ["start", "used", "private"])
      await expect(
        json("staff", "change_stock", randomUUID(), { kind, lines: [{ item: wire, quantity: 1 }] }),
      ).rejects.toThrow(/permission|cannot|may/i);
    const seen = await b.as("staff", async (tx) => ({
      now: (await tx.unsafe(`select * from ${b.s}.stock_now`)).length,
      moves: (await tx.unsafe(`select * from ${b.s}.stock_moves`)).length,
      hand: (await tx.unsafe(`select quantity::float from ${b.s}.on_hand() where item_id = $1`, [
        wire,
      ])) as Row[],
      worth: (await tx.unsafe(`select value from ${b.s}.moves_of(
        (select id from ${b.s}.stock_counts order by created_at desc limit 1)) `)) as Row[],
    }));
    expect(seen).toMatchObject({
      now: 0,
      moves: 0,
      hand: [{ quantity: 2 }],
      worth: [{ value: null }],
    });
    expect(
      (await b.call<Record<string, number>>("accountant", "stock_waiting")).low,
    ).toBeGreaterThan(0);
    await b.call("owner", "set_staff_right", [b.users.staff, "stock", false]);
  });
});

describe("many people at the same moment", () => {
  it("sells, buys and counts the same goods without a standstill", async () => {
    const things = await Promise.all([item(), item(), item()]);
    await bill(things.map((id) => ({ item: id, quantity: 100, price: 10 })));
    const sales = await Promise.all(
      [0, 1, 2, 3].map((i) =>
        draftSale(
          (i % 2 ? things : [...things].reverse()).map((id) => ({ item: id, quantity: 2 })),
        ),
      ),
    );
    await Promise.all([
      ...sales.map((id) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.issue_sales_invoice($1, '2027-01-05')`, [id]),
        ),
      ),
      ...things.map((id, i) =>
        json(
          "accountant",
          "count_stock",
          randomUUID(),
          { date: "2027-01-04", lines: [{ item: id, counted: 90 + i }] },
          true,
        ),
      ),
      json(
        "accountant",
        "change_stock",
        randomUUID(),
        {
          kind: "lost",
          date: "2027-01-06",
          lines: things.map((id) => ({ item: id, quantity: 1 })),
        },
        true,
      ),
    ]);
    for (const [i, id] of things.entries())
      expect(await now(id)).toEqual({ quantity: 81 + i, value: (81 + i) * 10 });
  }, 30_000);
});

describe("a month of buying and selling in any order", () => {
  it("is worth the same whatever order it is written down in", async () => {
    // A small generator, the same every time.
    let seed = 20270115;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    type Move = { day: number; kind: "buy" | "sell" | "count"; n: number; price: number };
    const moves: Move[] = Array.from({ length: 24 }, (_, i) => ({
      day: 1 + Math.floor(i / 2),
      kind: (["buy", "sell", "sell", "count"] as const)[random(4)] ?? "buy",
      n: 1 + random(9),
      price: 5 + random(40),
    }));
    const things: string[] = [];
    // As written down: in order, backwards, and shuffled. One thing a day of each kind keeps the order clear.
    const orders = [
      moves,
      [...moves].reverse(),
      [...moves].sort((x, y) => ((x.n * 7 + x.price) % 11) - ((y.n * 7 + y.price) % 11)),
    ];
    for (const list of orders) {
      const thing = await item();
      things.push(thing);
      for (const m of list) {
        const time = `2027-01-${String(m.day).padStart(2, "0")} ${10 + (moves.indexOf(m) % 2)}:00+00`;
        const day = time.slice(0, 10);
        const id = randomUUID();
        if (m.kind === "count") {
          await b.as("accountant", async (tx) => {
            await tx.unsafe(`select set_config('corex.happened_at', $1, true)`, [time]);
            await tx.unsafe(`select ${b.s}.count_stock($1, $2::text::jsonb)`, [
              id,
              JSON.stringify({ date: day, lines: [{ item: thing, counted: m.n }] }),
            ]);
          });
        } else if (m.kind === "buy") {
          await b.call("accountant", "save_bill", [
            id,
            {
              contact: supplier,
              currency: "USD",
              date: day,
              lines: [{ description: "Thing", item: thing, quantity: m.n, price: usd(m.price) }],
            },
          ]);
          await b.as("accountant", async (tx) => {
            await tx.unsafe(`select set_config('corex.happened_at', $1, true)`, [time]);
            await tx.unsafe(`select ${b.s}.book_bill($1, true)`, [id]);
          });
        } else {
          const sale = await draftSale([{ item: thing, quantity: m.n }], day);
          await b.as("accountant", async (tx) => {
            await tx.unsafe(`select set_config('corex.happened_at', $1, true)`, [time]);
            await tx.unsafe(`select ${b.s}.issue_sales_invoice($1, $2)`, [sale, day]);
          });
        }
      }
    }
    // Worked out here by hand, in the order it happened.
    let [q, v, c] = [0, 0, 0];
    for (const m of moves) {
      const n = m.kind === "buy" ? m.n : m.kind === "sell" ? -m.n : m.n - q;
      const after = q + n;
      const round = (x: number) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9);
      if (m.kind === "buy") {
        if (q < 0) {
          c = usd(m.price);
          v = after === 0 ? 0 : after * c;
        } else v += m.n * usd(m.price);
      } else if (after === 0) v = 0;
      else if (n !== 0) v = q > 0 && n < 0 && after > 0 ? v + round((v * n) / q) : round(after * c);
      q = after;
      if (q > 0) c = v / q;
    }
    for (const thing of things) expect(await now(thing)).toEqual({ quantity: q, value: v / 100 });
    const costs = await b.rows(
      `select item_id, array_agg(value_minor::int order by moved_on, at) as list from {s}.stock_moves
       where item_id = any ($1::uuid[]) group by item_id`,
      [things],
    );
    expect(new Set(costs.map((x) => JSON.stringify(x.list))).size).toBe(1);
    // Working everything out again changes nothing.
    const entries = await b.value(`select count(*) from {s}.journal_entries`);
    await b.rows(`select {s}.work_out_stock($1::uuid[], '2026-01-01')`, [things]);
    expect(await b.value(`select count(*) from {s}.journal_entries`)).toBe(entries);
  }, 60_000);
});
