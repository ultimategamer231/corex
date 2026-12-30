// Totals of a day from another Corex system, such as a point of sale (FIN-90): booked once, corrected
// visibly, and waiting when nobody has said where something belongs or the month is closed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let till = "";
let phone = "";
let tillLrd = "";
let gst = "";
let sales = "";
let delivery = "";

/** The example of the plan, 13% tax on 412.50. */
const message = (more: Row = {}): Row => ({
  version: 1,
  system: "pos",
  shop: "randall-street",
  shop_name: "Randall Street",
  day: "2026-12-08",
  revision: 1,
  currency: "USD",
  sales: [
    { group: "Groceries", net_minor: 41_250, tax_code: "GST", tax_minor: 5_363 },
    { group: "Rice", net_minor: 18_000, tax_code: null, tax_minor: 0 },
  ],
  received: [
    { way: "cash", name: "Till 1", amount_minor: 40_000 },
    { way: "mobile_money", name: "Mobile money", amount_minor: 20_610 },
    { way: "credit", name: "On credit", amount_minor: 4_000 },
  ],
  rounding_minor: -3,
  cash_difference_minor: -150,
  cost_of_goods_minor: 38_900,
  ...more,
});
type Answer = { id: string; status: string; repeated: boolean };
/** Sent by the server, on a connection of its own. */
const send = async (p: Row, on = 0): Promise<Answer> => {
  const [row] = await (b.others[on] as Business["sql"]).unsafe<{ v: Answer }[]>(
    `select ${b.s}.receive_day($1::text::jsonb) as v`,
    [JSON.stringify(p)],
  );
  return row?.v as Answer;
};
const places = () => [
  { kind: "group", code: "Groceries", account: sales },
  { kind: "group", code: "Rice", account: delivery },
  { kind: "tax", code: "GST", tax: gst },
  { kind: "way", code: "cash:Till 1", account: till },
  { kind: "way", code: "mobile_money:Mobile money", account: phone },
];
const place = async (list: Row[], goods = false, who: Person = "accountant", currency = "USD") =>
  b.call<number>(who, "place_day_names", [
    await b.value(`select id from {s}.day_shops where shop = 'randall-street' and currency = $1`, [
      currency,
    ]),
    list,
    goods,
  ]);
const booked = async (id: string) =>
  Object.fromEntries(
    (
      await b.rows<{ name: string; amount: number }>(
        `select c.name, sum(l.base_debit_minor - l.base_credit_minor)::int as amount
         from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
         join {s}.chart_accounts c on c.id = l.account_id
         where e.source_kind = 'day_total' and e.source_id in (select x.id from {s}.day_totals x
           join {s}.day_totals y on y.shop_id = x.shop_id and y.day = x.day where y.id = $1)
         group by 1 having sum(l.base_debit_minor - l.base_credit_minor) <> 0 order by 1`,
        [id],
      )
    ).map((r) => [r.name, r.amount]),
  );
const status = (id: string) =>
  b.value(`select status || coalesce(' ' || waits_for, '') from {s}.day_totals where id = $1`, [
    id,
  ]);

beforeAll(async () => {
  b = await openBusiness("t_fin_days");
  await b.call("owner", "use_currency", ["LRD", true]);
  const box = (name: string, type: string, currency: string) =>
    b.call<string>("owner", "add_money_account", [
      crypto.randomUUID(),
      name,
      type,
      currency,
      0,
      "2026-01-01",
    ]);
  till = await box("Till Randall Street", "cash", "USD");
  phone = await box("Lonestar", "mobile_money", "USD");
  tillLrd = await box("Till Randall Street LRD", "cash", "LRD");
  gst = crypto.randomUUID();
  await b.call("owner", "save_tax", [gst, "GST", 13, null]);
  sales = await b.account("sales");
  delivery = await b.value(`select id from {s}.chart_accounts where name = 'Delivery fees'`);
}, 60_000);
afterAll(() => b.close());

describe("FIN-90 totals from another system", () => {
  let first = "";

  it("wait until the accountant has said where every name belongs", async () => {
    const answer = await send(message());
    first = answer.id;
    expect(answer).toMatchObject({ status: "waiting", repeated: false });
    expect(await status(first)).toBe("waiting accounts");
    const open = await b.as("accountant", (tx) =>
      tx.unsafe(`select kind, code from ${b.s}.day_names_open order by 1, 2`),
    );
    expect([...open]).toEqual([
      { kind: "group", code: "Groceries" },
      { kind: "group", code: "Rice" },
      { kind: "tax", code: "GST" },
      { kind: "way", code: "cash:Till 1" },
      { kind: "way", code: "mobile_money:Mobile money" },
    ]);
    // One name is still missing: nothing is booked.
    expect(await place(places().slice(1))).toBe(0);
    expect(await booked(first)).toEqual({});
    expect(await place(places())).toBe(1);
    expect(await status(first)).toBe("booked");
    expect(await booked(first)).toEqual({
      "Till Randall Street": 40_000 - 150,
      Lonestar: 20_610,
      "Customers who owe us": 4_000,
      Sales: -41_250,
      "Delivery fees": -18_000,
      "Tax collected on sales": -5_363,
      Rounding: 3,
      "Cash missing or too much": 150,
    });
  });

  it("book the same message once, also ten times at the same moment", async () => {
    const again = await Promise.all(Array.from({ length: 10 }, (_x, i) => send(message(), i)));
    expect(again.every((a) => a.id === first && a.repeated && a.status === "booked")).toBe(true);
    const next = message({ day: "2026-12-09" });
    const answers = await Promise.all(Array.from({ length: 10 }, (_x, i) => send(next, i)));
    expect(new Set(answers.map((a) => a.id)).size).toBe(1);
    expect(answers.filter((a) => !a.repeated)).toHaveLength(1);
    expect(
      await b.value<number>(
        `select count(*)::int from {s}.journal_entries where source_kind = 'day_total'`,
      ),
    ).toBe(2);
  });

  it("refuse other figures without the next revision", async () => {
    const other = { cash_difference_minor: 0 };
    await expect(send(message(other))).rejects.toThrow(/needs the next revision/);
    await expect(send(message({ ...other, revision: 3 }))).rejects.toThrow(/next revision .* is 2/);
  });

  it("take the first booking back for a corrected day, and keep both", async () => {
    const corrected = message({
      revision: 2,
      sales: [{ group: "Rice", net_minor: 10_000, tax_code: null }],
      received: [{ way: "cash", name: "Till 1", amount_minor: 10_000 }],
      rounding_minor: 0,
      cash_difference_minor: 25,
      cost_of_goods_minor: null,
    });
    const answers = await Promise.all([send(corrected, 0), send(corrected, 1)]);
    expect(answers.filter((a) => !a.repeated)).toHaveLength(1);
    const second = answers[0]?.id ?? "";
    expect(await booked(second)).toEqual({
      "Till Randall Street": 10_025,
      "Delivery fees": -10_000,
      "Cash missing or too much": -25,
    });
    expect(await status(first)).toBe("replaced");
    const entries = await b.rows(
      `select e.kind, e.entry_date::text as day, e.reason is not null as why from {s}.journal_entries e
       join {s}.day_totals t on t.id = e.source_id where t.day = '2026-12-08' order by e.entry_no`,
    );
    expect(entries).toEqual([
      { kind: "normal", day: "2026-12-08", why: false },
      { kind: "correction", day: "2026-12-08", why: true },
      { kind: "normal", day: "2026-12-08", why: false },
    ]);
    // The first message arrives late once more: nothing changes.
    expect(await send(message())).toMatchObject({ id: first, status: "replaced", repeated: true });
  });

  it("wait in a closed month, until somebody books them into today", async () => {
    await b.rows(`select {s}.ensure_month('2026-11-01')`);
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-11-01'`);
    const { id } = await send(message({ day: "2026-11-20" }));
    expect(await status(id)).toBe("waiting month");
    await expect(b.call("accountant", "book_day", [id])).rejects.toThrow(/month .* is closed/);
    await expect(b.call("staff", "book_day", [id, true])).rejects.toThrow(/role/);
    expect(await b.call("accountant", "book_day", [id, true])).toBe("booked");
    expect(
      await b.rows(
        `select entry_date::text as day, memo from {s}.journal_entries where source_id = $1`,
        [id],
      ),
    ).toEqual([{ day: "2027-01-15", memo: "Randall Street, 20 November 2026" }]);
    // Its correction waits too, and nothing of the first is lost meanwhile.
    const later = await send(message({ day: "2026-11-20", revision: 2, cash_difference_minor: 0 }));
    expect(later.status).toBe("waiting");
    expect((await booked(id))["Till Randall Street"]).toBe(39_850);
    await b.call("accountant", "book_day", [later.id, true]);
    expect((await booked(id))["Till Randall Street"]).toBe(40_000);
    await b.rows(`update {s}.months set state = 'open' where month = '2026-11-01'`);
  });

  it("take goods returned, and a customer who pays later at the till", async () => {
    const { id } = await send(
      message({
        day: "2026-12-10",
        sales: [{ group: "Groceries", net_minor: -1_000, tax_code: "GST", tax_minor: -130 }],
        received: [
          { way: "cash", name: "Till 1", amount_minor: 2_870 },
          { way: "credit", name: "On credit", amount_minor: -4_000 },
        ],
        rounding_minor: 0,
        cash_difference_minor: 0,
        cost_of_goods_minor: -700,
      }),
    );
    expect(await booked(id)).toEqual({
      "Till Randall Street": 2_870,
      "Customers who owe us": -4_000,
      Sales: 1_000,
      "Tax collected on sales": 130,
    });
    const open = await b.rows(
      `select contact, open_minor::int as open from {s}.open_on('2026-12-10', 'customer')`,
    );
    // 4,000 of the 9th; the 8th was corrected to nothing, and the 10th paid 4,000 back.
    expect(open).toEqual([]);
    expect(
      await b.rows(
        `select contact, open_minor::int as open from {s}.open_on('2026-12-09', 'customer')`,
      ),
    ).toEqual([{ contact: "Randall Street", open: 4_000 }]);
  });

  it("book the cost of goods only for a business that keeps its stock in the books", async () => {
    await place([], true);
    const { id } = await send(message({ day: "2026-12-11" }));
    expect(await booked(id)).toMatchObject({ "Cost of goods sold": 38_900, Stock: -38_900 });
    await place([], false);
  });

  it("take a second currency as its own shop, at the rate of the day", async () => {
    const lrd = message({
      currency: "LRD",
      day: "2026-12-12",
      sales: [{ group: "Rice", net_minor: 1_000_001, tax_code: "GST", tax_minor: 130_000 }],
      received: [
        { way: "cash", name: "Till 1", amount_minor: 1_000_000 },
        { way: "credit", name: "On credit", amount_minor: 130_001 },
      ],
      rounding_minor: 0,
      cash_difference_minor: -77,
    });
    const { id } = await send(lrd);
    const list = places().slice(1, 4);
    await expect(place(list, false, "accountant", "LRD")).rejects.toThrow(/Choose where/);
    await place(
      list.map((p) => (p.kind === "way" ? { ...p, account: tillLrd } : p)),
      false,
      "accountant",
      "LRD",
    );
    expect(await status(id)).toBe("waiting rate");
    await expect(b.call("accountant", "book_day", [id])).rejects.toThrow(/exchange rate/);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-12-12', 'USD', 'LRD', 190)`,
    );
    expect(await b.call("accountant", "book_day", [id])).toBe("booked");
    // 11,300.01 at 190 is 59.47 on both sides.
    expect(
      await b.value(
        `select sum(base_credit_minor)::text from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
         join {s}.chart_accounts c on c.id = l.account_id
         where e.source_id = $1 and (c.type = 'income' or c.key = 'tax_collected')`,
        [id],
      ),
    ).toBe("5947");
  });

  it("count for the tax return", async () => {
    const rows = await b.rows(
      `select percent::float, net::int, tax::int from {s}.tax_summary('2026-12-08', '2026-12-11') order by percent desc nulls last`,
    );
    // Groceries on the 9th and 11th, less 10.00 returned; rice on the 8th, 9th and 11th.
    expect(rows).toEqual([
      { percent: 13, net: 2 * 41_250 - 1_000, tax: 2 * 5_363 - 130 },
      { percent: null, net: 10_000 + 2 * 18_000, tax: 0 },
    ]);
  });

  it("refuse what does not add up or is not complete", async () => {
    const day = "2026-12-14";
    const bad: [Row, RegExp][] = [
      [{ rounding_minor: 0 }, /do not add up: 64613 sold and 64610 received/],
      [{ received: [] }, /received is missing/],
      [{ version: 2 }, /version/],
      [{ day: "2026-02-30" }, /day is missing/],
      [{ day: "2027-01-16" }, /not over yet/],
      [{ day: "2025-12-31" }, /before the first day/],
      [{ currency: "XXX" }, /currency/],
      [{ shop: "../etc" }, /shop is missing/],
      [{ cost_of_goods_minor: "1.5" }, /not a whole number/],
      [{ received: [{ way: "gold", name: "x", amount_minor: 64_610 }] }, /received is not/],
      [{ received: [{ way: "bank", name: "x", amount_minor: 64_610 }] }, /cash difference but no/],
      [
        { sales: [{ group: "Rice", net_minor: 1, tax_code: null, tax_minor: 5 }] },
        /sales is not complete/,
      ],
    ];
    for (const [more, why] of bad)
      await expect(send(message({ day, ...more })), JSON.stringify(more)).rejects.toThrow(why);
    expect(await b.rows(`select 1 from {s}.day_totals where day = $1`, [day])).toEqual([]);
  });

  it("come from the server only, and only the office places names", async () => {
    for (const who of ["owner", "accountant", "staff", "outsider"] as const) {
      await expect(b.call(who, "receive_day", [message({ day: "2026-12-15" })])).rejects.toThrow(
        /permission denied|Only another system/,
      );
      await expect(b.call(who, "try_day", [first])).rejects.toThrow(/permission denied/);
    }
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(place(places(), false, who)).rejects.toThrow(/role|permission/);
    expect(await b.as("staff", (tx) => tx.unsafe(`select 1 from ${b.s}.day_totals`))).toHaveLength(
      0,
    );
  });
});
