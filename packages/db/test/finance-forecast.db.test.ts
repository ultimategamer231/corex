// The money of the next 90 days in Corex Finance (docs/finance-plan.md, FIN-58). Every number here was worked out by
// hand first: each open amount counts once, and the first day the money runs low is found.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Row } from "./finance-helpers.ts";

let b: Business;
let bank = "";
let rent = "";
let customer = "";
let vendor = "";
const usd = (n: number) => Math.round(n * 100);

type Forecast = {
  start: number;
  end: number;
  days: { day: string; in: number; out: number; after: number }[];
  low: { day: string; after: number } | null;
  lowest: { day: string; after: number };
  late: { count: number; amount: number };
  kinds: { kind: string; count: number; amount: number }[];
};
const forecast = (days: number) => b.call<Forecast>("accountant", "cash_forecast", [days]);
const line = (f: Forecast) => f.days.map((d) => [d.day, d.after / 100]);

const invoice = async (price: number, due: string, currency = "USD") => {
  const id = randomUUID();
  await b.call("accountant", "save_sales_invoice", [
    id,
    customer,
    currency,
    due,
    null,
    [{ description: "Rice", quantity: "1", price: usd(price) }],
    { date: "2026-12-10" },
  ]);
  await b.call("accountant", "issue_sales_invoice", [
    id,
    "2026-12-10",
    currency === "LRD" ? 200 : null,
    true,
  ]);
  return id;
};
const bill = async (price: number, due: string) => {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    {
      contact: vendor,
      currency: "USD",
      date: "2026-12-10",
      due,
      lines: [{ description: "Rice", quantity: 1, price: usd(price), account: rent }],
    },
  ]);
  await b.call("accountant", "book_bill", [id, true]);
  return id;
};
const repeating = (kind: string, price: number, first: string, pay_days: number) =>
  b.call("accountant", "save_repeating", [
    randomUUID(),
    {
      kind,
      contact: kind === "bill" ? vendor : customer,
      currency: "USD",
      every: "month",
      count: 1,
      start: first,
      pay_days,
      lines: [
        {
          description: "Monthly",
          quantity: 1,
          price: usd(price),
          account: kind === "bill" ? rent : null,
        },
      ],
    },
  ]);
const expected = (kind: "in" | "out", name: string, day: string, amount: number) =>
  b.call("accountant", "save_expected", [randomUUID(), { kind, name, day, amount: usd(amount) }]);

beforeAll(async () => {
  b = await openBusiness("t_fin_fore");
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  [customer, vendor] = (
    await b.rows<{ id: string }>(
      `insert into {s}.counterparties (name, type) values ('Kollie', 'customer'), ('Depot', 'vendor') returning id`,
    )
  ).map((r) => r.id) as [string, string];
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.rows(
    `insert into {s}.exchange_rates (from_currency, to_currency, rate, date) values ('USD', 'LRD', 200, '2027-01-01')`,
  );
  bank = randomUUID();
  await b.call("owner", "add_money_account", [
    bank,
    "Bank",
    "bank",
    "USD",
    usd(1000),
    "2026-01-01",
  ]);
  // 40,000 Liberian dollars are 200 US dollars.
  await b.call("owner", "add_money_account", [
    randomUUID(),
    "LRD box",
    "cash",
    "LRD",
    usd(40_000),
    "2026-01-01",
    200,
    true,
  ]);
  // Money that somebody of the staff holds is not money to pay with.
  await b.call("accountant", "give_money", [
    randomUUID(),
    "2027-01-10",
    bank,
    usd(50),
    b.users.staff,
  ]);

  const partly = await invoice(400, "2027-01-25");
  await b.call("accountant", "receive_customer_money", [
    randomUUID(),
    customer,
    usd(100),
    "bank",
    bank,
    "2027-01-12",
    [{ invoice: partly, amount: usd(100) }],
  ]);
  await invoice(500, "2026-12-20");
  await invoice(20_000, "2027-02-10", "LRD");
  await bill(700, "2027-01-20");
  await bill(80, "2027-01-10");
  await repeating("bill", 600, "2027-02-01", 0);
  await repeating("invoice", 250, "2027-02-05", 10);

  // 10% of a bill of 200 stays back and goes to the tax office by the 10th of the next month.
  const tax = randomUUID();
  await b.call("accountant", "save_kept_tax", [
    tax,
    { name: "Services", percent: 10, due_day: 10 },
  ]);
  const services = await bill(200, "2027-01-14");
  await b.call("accountant", "spend", [
    randomUUID(),
    {
      what: "supplier",
      contact: vendor,
      amount: usd(180),
      method: "bank",
      account: bank,
      date: "2027-01-14",
      tax,
      uses: [{ bill: services, amount: usd(200) }],
    },
  ]);

  // One salary of 400: 4% kept back, 6% of the employer, to hand over by the 15th.
  await b.call("accountant", "save_pay_rule", [
    randomUUID(),
    {
      name: "Social security",
      authority: "Social security",
      kind: "share",
      owed: "social_security_due",
      from: "2026-01-01",
      currency: "USD",
      employee: 4,
      employer: 6,
      due_day: 15,
    },
  ]);
  await b.rows(
    `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
     values ('Mary', 'Doe', 'E-1', '2026-01-01', 40000, 'USD')`,
  );
  const run = await b.call<string>("accountant", "prepare_payroll_run", ["2026-12-01"]);
  await b.call("owner", "approve_payroll_run", [run]);

  await expected("out", "Generator", "2027-03-10", 1000);
  await expected("in", "Loan of the owner", "2027-03-20", 300);
  await expected("out", "Gone by", "2027-01-05", 9999);
}, 60_000);
afterAll(() => b.close());

describe("FIN-58, the money of the next 90 days", () => {
  const ALL = [
    ["2027-01-15", 566],
    ["2027-01-20", -134],
    ["2027-01-25", 166],
    ["2027-01-31", -218],
    ["2027-02-01", -818],
    ["2027-02-10", -738],
    ["2027-02-15", -528],
    ["2027-02-28", -912],
    ["2027-03-01", -1512],
    ["2027-03-10", -2512],
    ["2027-03-15", -2302],
    ["2027-03-20", -2002],
    ["2027-03-31", -2386],
    ["2027-04-01", -2986],
    ["2027-04-15", -2776],
  ];

  it("is what was worked out by hand, for 30, 60 and 90 days", async () => {
    const f = await forecast(90);
    expect(f.start).toBe(usd(1070));
    expect(line(f)).toEqual(ALL);
    expect(f.low).toEqual({ day: "2027-01-20", after: usd(-134) });
    expect(f.lowest).toEqual({ day: "2027-04-01", after: usd(-2986) });
    expect(f.end).toBe(usd(-2776));
    // Late, shown, and not counted.
    expect(f.late).toEqual({ count: 1, amount: usd(500) });
    expect(line(await forecast(30))).toEqual(ALL.slice(0, 6));
    expect(line(await forecast(60))).toEqual(ALL.slice(0, 11));
  });

  it("adds up from what is behind it, a page at a time", async () => {
    const all: Row[] = [];
    for (let skip = 0; ; skip += 10) {
      const page = await b.as("auditor", (tx) =>
        tx.unsafe<Row[]>(`select * from ${b.s}.forecast_items(90, ${skip}, 10)`),
      );
      all.push(...page);
      if (page.length < 10) break;
      expect(Number(page[0]?.total)).toBeGreaterThan(all.length - 1);
    }
    expect(all.length).toBe(Number(all[0]?.total));
    const sum = all.reduce((n, r) => n + Number(r.amount), usd(1070));
    expect(sum).toBe(usd(-2776));
    expect(new Set(all.map((r) => `${r.kind}${r.source_id}${r.due}${r.name}`)).size).toBe(
      all.length,
    );
  });

  it("counts late invoices only when somebody says when they are expected", async () => {
    await b.call("owner", "save_forecast_settings", [usd(600), 14]);
    const f = await forecast(30);
    expect(f.late.count).toBe(0);
    expect(line(f)).toContainEqual(["2027-01-29", 666]);
    // Below 600 from today on.
    expect(f.low).toEqual({ day: "2027-01-15", after: usd(566) });
    await b.call("owner", "save_forecast_settings", [0, null]);
  });

  it("counts a bill once, also while it waits in a payment run", async () => {
    const before = await forecast(90);
    const open = await b.rows<{ id: string; open_minor: string }>(
      `select id, open_minor from {s}.open_bills order by due_date limit 1`,
    );
    const box = randomUUID();
    await b.call("owner", "add_money_account", [box, "Box", "cash", "USD", 0, "2026-01-01"]);
    const run = randomUUID();
    await b.call("accountant", "prepare_payment_run", [
      run,
      {
        account: box,
        day: "2027-01-15",
        uses: [{ bill: open[0]?.id, amount: Number(open[0]?.open_minor) }],
      },
    ]);
    expect(await forecast(90)).toEqual(before);
    await b.call("accountant", "stop_payment_run", [run, "Only a test"]);
  });

  it("does not fall over when something repeating cannot be made any more", async () => {
    const id = await b.value(`select id from {s}.repeating where kind = 'bill'`);
    await b.rows(`update {s}.repeating set lines = '[{"quantity": 0}]' where id = $1`, [id]);
    const f = await forecast(90);
    expect(f.end).toBe(usd(-2776 + 1800));
    await b.rows(`update {s}.repeating set state = 'paused' where id = $1`, [id]);
  });

  it("is not for staff, and not without its part", async () => {
    for (const who of ["staff", "outsider"] as const)
      await expect(b.call(who, "cash_forecast", [30])).rejects.toThrow(/cannot see/);
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(b.call(who, "save_forecast_settings", [1, 1])).rejects.toThrow();
      await expect(b.call(who, "save_expected", [randomUUID(), {}])).rejects.toThrow();
    }
    await expect(b.call("owner", "expected_money", ["2027-02-01"])).rejects.toThrow(
      /permission denied/,
    );
    await b.rows("select {s}.set_package('basic', null)");
    await expect(forecast(30)).rejects.toThrow(/not in your package/);
    await b.rows("select {s}.set_package('business', null)");
  });
});
