// The accountant's test of the Business package: a hardware store for a whole year, worked out by hand before the
// first run. Goods with a delivery before its bill, freight, a return, a count, a van that is sold, a computer, a loan
// in another currency, tax kept back, a cost for a year, a payroll with hours for a project, a payment run, a large
// expense that a second person agreed to, and a correction after nine months were closed. FIN-47 to FIN-58, FIN-99,
// FIN-100, FIN-102 to FIN-110. On every day the reports agree with each other, and with the copy of a device.
//
// By hand, in US dollars (LRD at 200 until July, 250 from August, 200 on 31 December). GST is 10%:
//
//   Bank:  30,000 - 13,200 (van) - 900 (computer) - 300 (rent) - 40 (freight) + 220 - 200 + 186 - 500 (repairs)
//          - 50 (tax kept back) + 10,500 (van sold) - 1,200 (insurance) - 20 (rent, corrected) - 768 - 297 (payment run)
//          - 500 (repairs) + 1,650 = 24,581
//   Cash:  L$600,000 - 106,000 - 105,000 - 204,000 = L$185,000. Worth 3,000 - 530 - 420 - 816 = 1,234 on the way, 925 at the end
//   Loan:  L$600,000 = 3,000; paid back 100,000 + 100,000 + 200,000, so L$200,000 = 1,000 is open.
//          Interest 1% a month of what is open: 6,000 at 200 = 30; 5,000 at 250 = 20; 4,000 at 250 = 16; together 66
//   Rates: the loan was 200,000 + 100,000 at 250 instead of 200, that is 100 + 200 won; the cash lost 309; together -9
//   Goods: 60 came at 4.00 = 240, 20 were sold for 80. The bill says 4.50, the freight adds 40: 310 for 60. Sold 103.33.
//          60 more at 5.00: 100 pieces for 506.67. 30 sold for 152.00, 4 came back with 20.27: 74 for 374.94.
//          The owner took 2 for 10.13: 72 for 364.81. The count finds 71: 5.07 is missing, 359.74 is there.
//          Cost of goods sold 103.33 + 152.00 - 20.27 = 235.06
//   Sales: 200 + 300 - 40 + 1,500 = 1,960
//   Van:   12,000, worth 2,400 after 48 months: 200 a month. January to August 1,600, so 10,400; it brought 10,500: 100 won
//   Computer: 900 over 36 months: 25 a month, February to December 275
//   Costs: goods 235.06, missing 5.07, value lost 1,875, repairs 1,000, insurance 300 of 1,200, rent 320, salary 800,
//          social security 48, interest 66 = 4,649.13
//   Profit: 1,960 + 100 - 9 - 4,649.13 = -2,598.13
//   Roof (project): 260 + 1,500 - 131.73 (goods) - 1,000 (repairs) - 200 - 12 (40 of 160 hours) = 416.27
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Business,
  checkReports,
  NOW,
  openBusiness,
  type Person,
  type Row,
} from "./finance-helpers.ts";

let b: Business;
const usd = (amount: number) => Math.round(amount * 100);
const id: Record<string, string> = {};
const account: Record<string, string> = {};

const json = (who: Person, fn: string, key: string, p: Row) =>
  b.as(who, (tx) =>
    tx.unsafe(`select ${b.s}.${fn}($1, $2::text::jsonb) as v`, [key, JSON.stringify(p)]),
  );
const spend = async (p: Row, who: Person = "accountant") => {
  const key = randomUUID();
  const [row] = await json(who, "spend", key, p);
  return { id: key, state: (row as { v?: string } | undefined)?.v };
};
const list = async <T extends object>(query: string, who: Person = "accountant") =>
  (await b.as(who, (tx) => tx.unsafe(query.replaceAll("{s}", b.s)))) as unknown as T[];
async function bill(contact: string, date: string, lines: Row[], o: Row = {}) {
  const key = randomUUID();
  await json("accountant", "save_bill", key, {
    contact,
    currency: "USD",
    date,
    lines: lines.map((l) => ({ description: "Goods", quantity: 1, ...l })),
    ...o,
  });
  await b.call("accountant", "book_bill", [key, true]);
  return key;
}
async function sell(contact: string, date: string, line: Row) {
  const key = randomUUID();
  await b.call("accountant", "save_sales_invoice", [
    key,
    contact,
    "USD",
    null,
    null,
    [{ description: "Goods", quantity: 1, account: account.sales, tax: id.gst, ...line }],
    { date },
  ]);
  await b.call("accountant", "issue_sales_invoice", [key, date]);
  return key;
}
const receive = (invoice: string, amount: number, date: string) =>
  b.call("accountant", "record_sales_payment", [
    randomUUID(),
    invoice,
    usd(amount),
    "bank",
    id.bank,
    date,
    null,
  ]);
const paySupplier = (contact: string, amount: number, date: string, use: Row, o: Row = {}) =>
  spend({
    what: "supplier",
    contact,
    amount: usd(amount),
    method: "bank",
    account: id.bank,
    date,
    uses: [use],
    ...o,
  });
const lineOf = (table: string, column: string, document: string) =>
  b.value(`select id from {s}.${table} where ${column} = $1 order by line_no limit 1`, [document]);
const money = (name: string, amount: number, date: string) =>
  spend({
    what: "money",
    kind: "out",
    date,
    account: id.bank,
    amount: usd(amount),
    parts: [{ account: account[name], amount: usd(amount) }],
    memo: name,
  });
beforeAll(async () => {
  b = await openBusiness("t_fin_year_b");
  for (const key of ["sales", "vehicles", "equipment", "items_in_stock", "owner_in"])
    account[key] = await b.account(key);
  account.rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  for (const [key, name] of [
    ["repairs", "Repairs"],
    ["insurance", "Insurance"],
  ] as const)
    account[key] =
      (await b.value(`select id from {s}.chart_accounts where name = $1`, [name])) ??
      (await b.call<string>("owner", "add_category", [name, "cost"]));
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.rows(`insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values
    ('2026-01-01', 'USD', 'LRD', 200), ('2026-08-01', 'USD', 'LRD', 250), ('2026-12-31', 'USD', 'LRD', 200)`);
  for (const key of ["bank", "cash", "gst", "padlock", "kept", "roof", "van", "computer", "loan"])
    id[key] = randomUUID();
  await b.call("owner", "add_money_account", [id.bank, "Bank", "bank", "USD", 0, "2026-01-01"]);
  await b.call("owner", "add_money_account", [id.cash, "Cash", "cash", "LRD", 0, "2026-01-01"]);
  await b.call("owner", "save_tax", [id.gst, "GST", 10, null]);
  await b.call("accountant", "save_tax_setup", [12, 1, "2026-01-01", "USD", 21, "carry"]);
  await b.call("accountant", "save_kept_tax", [
    id.kept,
    { name: "Services", authority: "Tax office", percent: 10, due_day: 10 },
  ]);
  await b.call("accountant", "book_starting_balances", [
    randomUUID(),
    [
      { account: id.bank, debit: usd(30_000) },
      { account: account.owner_in, credit: usd(30_000) },
    ],
    [],
    [],
  ]);
  const contact = (name: string, type = "vendor") =>
    b.value(`insert into {s}.counterparties (name, type) values ($1, $2) returning id`, [
      name,
      type,
    ]);
  id.garage = await contact("Garage");
  id.importer = await contact("Importer");
  id.repairer = await contact("Duala Repairs");
  id.lender = await contact("Savings group");
  id.sinkor = await contact("Sinkor Bakery", "customer");
  id.church = await contact("Church on the hill", "customer");
  await b.call("accountant", "save_item", [
    id.padlock,
    "Padlock",
    null,
    null,
    "USD",
    usd(10),
    id.gst,
    account.sales,
  ]);
  await b.call("accountant", "set_item_stock", [id.padlock, true, "pieces", 10]);
  await b.call("accountant", "save_project", [
    id.roof,
    { name: "Roof", contact: id.church, hour_currency: "USD", hour_price: usd(30) },
  ]);
  await b.call("owner", "set_expense_limit", [usd(5_000)]);

  // The van. Its bill is above the limit, so the accountant only asks and the owner agrees.
  const van = await bill(id.garage, "2026-01-05", [
    { price: usd(12_000), account: account.vehicles, tax: id.gst },
  ]);
  const asked = await paySupplier(id.garage, 13_200, "2026-01-10", {
    bill: van,
    amount: usd(13_200),
  });
  expect(asked.state).toBe("waiting");
  await b.call("owner", "approve_expense", [asked.id]);
  await json("accountant", "list_thing", id.van ?? "", {
    source_kind: "bill",
    source_id: van,
    account: account.vehicles,
    name: "Van",
    cost: usd(12_000),
    end: usd(2_400),
    months: 48,
    first_month: "2026-01-01",
  });
  const computer = await money("equipment", 900, "2026-02-03");
  await json("accountant", "list_thing", id.computer ?? "", {
    source_kind: "money",
    source_id: computer.id,
    account: account.equipment,
    name: "Computer",
    cost: usd(900),
    months: 36,
    first_month: "2026-02-01",
  });
  const rent = await money("rent", 300, "2026-03-01");

  // Goods: 60 of the 100 that were ordered come, are sold, and only then the bill and the freight arrive.
  const order = randomUUID();
  await json("accountant", "save_order", order, {
    contact: id.importer,
    currency: "USD",
    date: "2026-03-02",
    lines: [{ item: id.padlock, description: "Padlock", quantity: 100, price: usd(4) }],
  });
  await b.call("accountant", "send_order", [order]);
  const came = randomUUID();
  await b.call("owner", "set_staff_right", [b.users.staff, "stock", true]);
  await json("staff", "take_delivery", came, {
    order,
    date: "2026-03-06",
    lines: [{ order_line: await lineOf("order_lines", "order_id", order), quantity: 60 }],
  });
  const first = await sell(id.sinkor, "2026-03-08", {
    item: id.padlock,
    quantity: 20,
    price: usd(10),
  });
  const goods = await bill(id.importer, "2026-03-12", [
    {
      item: id.padlock,
      quantity: 60,
      price: usd(4.5),
      tax: id.gst,
      delivery: await lineOf("delivery_lines", "delivery_id", came),
    },
  ]);
  const freight = await bill(
    id.garage,
    "2026-03-15",
    [{ price: usd(40), account: account.items_in_stock }],
    { goods_bill: goods },
  );
  await paySupplier(id.garage, 40, "2026-03-20", { bill: freight, amount: usd(40) });
  await receive(first, 220, "2026-04-01");
  const more = await bill(id.importer, "2026-04-10", [
    { item: id.padlock, quantity: 60, price: usd(5), tax: id.gst },
  ]);
  const second = await sell(id.church, "2026-04-20", {
    item: id.padlock,
    quantity: 30,
    price: usd(10),
    project: id.roof,
  });
  await paySupplier(id.importer, 200, "2026-04-30", { bill: more, amount: usd(200) });
  await b.call("accountant", "credit_invoice", [
    randomUUID(),
    second,
    "2026-05-05",
    "Four were not needed",
    [
      {
        line: await lineOf("sales_lines", "invoice_id", second),
        quantity: 4,
        amount: usd(44),
        goods: 4,
      },
    ],
  ]);
  await receive(second, 186, "2026-05-20");

  // The loan came in cash, in Liberian dollars.
  await json("accountant", "add_loan", id.loan ?? "", {
    name: "Loan of the savings group",
    contact: id.lender,
    currency: "LRD",
    amount: usd(600_000),
    got: "money",
    account: id.cash,
    day: "2026-06-01",
    percent: 12,
    way: "parts",
    every: "month",
    payments: 6,
    first_on: "2026-07-01",
  });
  const payLoan = (amount: number, date: string) =>
    spend({ what: "loan_payment", loan: id.loan, account: id.cash, date, amount: usd(amount) });
  await json("accountant", "change_stock", randomUUID(), {
    kind: "private",
    date: "2026-06-10",
    lines: [{ item: id.padlock, quantity: 2 }],
  });
  await json("staff", "count_stock", randomUUID(), {
    date: "2026-06-30",
    lines: [{ item: id.padlock, counted: 71 }],
  });
  await payLoan(106_000, "2026-07-01");
  const repairs = await bill(id.repairer, "2026-07-10", [
    { price: usd(1_000), account: account.repairs, tax: id.gst, project: id.roof },
  ]);
  const half = { bill: repairs, amount: usd(550) };
  const service = await paySupplier(id.repairer, 500, "2026-07-20", half, { tax: id.kept });
  await payLoan(105_000, "2026-08-01");
  await b.call("accountant", "pay_kept_tax", [
    randomUUID(),
    [await b.value(`select id from {s}.supplier_taxes where payment_id = $1`, [service.id])],
    id.bank,
    usd(50),
    "2026-08-10",
  ]);
  await payLoan(204_000, "2026-09-01");
  await json("accountant", "end_thing", id.van ?? "", {
    what: "sold",
    day: "2026-09-20",
    money: { id: randomUUID(), account: id.bank, amount: usd(10_500) },
  });

  // Nine months are closed. The rent of March was 320.
  // What is valued on 30 September goes back the next day, so the year does not change by it.
  await b.call("accountant", "value_month", ["2026-09-01", { LRD: { rate: 250, divides: true } }]);
  const open = await list<{ what: string }>(
    `select what || coalesce(':' || id, '') as what from {s}.closing_check('2026-09-01') where state = 'open'`,
  );
  const { seen } = await b.call<{ seen: number }>("accountant", "month_now", ["2026-09-01"]);
  await b.call("accountant", "close_month", [
    "2026-09-01",
    seen,
    Object.fromEntries(open.map((c) => [c.what, "Looked at with the owner"])),
  ]);
  const right = {
    id: randomUUID(),
    kind: "out",
    account: id.bank,
    amount: usd(320),
    parts: [{ account: account.rent, amount: usd(320) }],
  };
  await expect(
    b.call("accountant", "correct_money", [
      rent.id,
      "The rent was 320",
      { ...right, date: "2026-03-01" },
    ]),
  ).rejects.toThrow(/is closed/);
  // Both the way back and the right amount count on the day it is corrected.
  await b.setClock("2026-10-05 10:00+00");
  await b.call("accountant", "correct_money", [
    rent.id,
    "The rent was 320",
    { ...right, date: "2026-10-05" },
  ]);
  await b.setClock(NOW);

  const insurance = await money("insurance", 1_200, "2026-10-01");
  await json("accountant", "spread_cost", randomUUID(), {
    source_kind: "money",
    source_id: insurance.id,
    account: account.insurance,
    amount: usd(1_200),
    months: 12,
    first_month: "2026-10-01",
    name: "Insurance",
  });

  // November: 40 of 160 hours were for the roof.
  await b.call("accountant", "save_pay_rule", [
    randomUUID(),
    {
      name: "Social security",
      kind: "share",
      owed: "social_security_due",
      from: "2026-01-01",
      currency: "USD",
      employee: 4,
      employer: 6,
    },
  ]);
  const mason = await b.value(
    `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency, pay_by, month_hours)
     values ('Musu', 'Test', 'E1', '2026-01-01', $1, 'USD', 'month', 160) returning id`,
    [usd(800)],
  );
  for (const day of ["02", "03", "04", "05"])
    await json("accountant", "save_hours", randomUUID(), {
      employee: mason,
      project: id.roof,
      minutes: 600,
      date: `2026-11-${day}`,
    });
  const payroll = await b.call<string>("accountant", "prepare_payroll_run", ["2026-11-01", {}]);
  await b.call("owner", "approve_payroll_run", [payroll]);
  // The salary and the first bill of the importer are paid in one run: one prepares, another approves.
  for (const [who, number] of [
    [{ contact: id.importer }, "1001"],
    [{ employee: mason }, "1002"],
  ] as const) {
    const detail = randomUUID();
    await b.call("accountant", "add_payee_detail", [
      detail,
      { kind: "bank", company: "Ecobank", holder: "Somebody", number, ...who },
    ]);
    await b.call("owner", "confirm_payee_detail", [detail]);
  }
  const run = await b.call<string>("accountant", "prepare_payment_run", [
    randomUUID(),
    {
      account: id.bank,
      day: "2026-11-28",
      category: await b.account("salaries"),
      uses: [
        { bill: goods, amount: usd(297) },
        {
          payslip: await b.value(`select id from {s}.payslips where payroll_run_id = $1`, [
            payroll,
          ]),
        },
      ],
    },
  ]);
  const secret = randomUUID() + randomUUID();
  await b.rows(`select {s}.password_was_right({s}.ask_password($1, 'approve_run', $2), $3)`, [
    b.users.owner,
    `${run}:1`,
    secret,
  ]);
  await b.call("owner", "approve_payment_run", [run, 1, secret]);
  await b.call("accountant", "settle_payment_run", [
    run,
    (
      await b.rows<{ id: string }>(`select id from {s}.payment_run_items where run_id = $1`, [run])
    ).map((i) => ({ id: i.id, paid: true, reference: "FT-1" })),
    "2026-11-28",
  ]);

  const work = await sell(id.church, "2026-12-01", {
    description: "Work on the roof",
    price: usd(1_500),
    project: id.roof,
  });
  await paySupplier(id.repairer, 500, "2026-12-10", half, { tax: id.kept });
  await receive(work, 1_650, "2026-12-15");
  await b.call("accountant", "value_month", ["2026-12-01", { LRD: { rate: 200, divides: true } }]);
}, 90_000);
afterAll(() => b.close());

/** A report with the names of its accounts, amounts in whole money. */
const figures = async (call: string, who: Person = "accountant") =>
  Object.fromEntries(
    (
      await list<{ name: string; amount: number }>(
        `select c.name, (x.amount / 100.0)::float as amount from {s}.${call} x (account_id, amount)
         join {s}.chart_accounts c on c.id = x.account_id`,
        who,
      )
    ).map((r) => [r.name, r.amount]),
  );

describe("the year of a business, to the cent", () => {
  it("has the profit and loss worked out by hand", async () => {
    expect(await figures("profit_and_loss('2026-01-01', '2026-12-31', 'billed')")).toEqual({
      Sales: 1_960,
      "Vehicles and equipment sold": 100,
      "Exchange rate gains and losses": -9,
      "Cost of goods sold": 235.06,
      "Goods lost or found when counting": 5.07,
      "Loss of value": 1_875,
      Repairs: 1_000,
      Insurance: 300,
      Rent: 320,
      Salaries: 800,
      "Social security, employer's part": 48,
      "Interest paid": 66,
    });
  });

  it("has the balance sheet worked out by hand", async () => {
    const sheet = await figures("balances_on('2026-12-31')");
    const profit = [
      "Sales",
      "Vehicles and equipment sold",
      "Exchange rate gains and losses",
      "Cost of goods sold",
      "Goods lost or found when counting",
      "Loss of value",
      "Repairs",
      "Insurance",
      "Rent",
      "Salaries",
      "Social security, employer's part",
      "Interest paid",
    ];
    const kept = Object.fromEntries(Object.entries(sheet).filter(([n]) => !profit.includes(n)));
    expect(kept).toEqual({
      Bank: 24_581,
      Cash: 925,
      "Customers who owe us": 100,
      "Goods in stock": 359.74,
      "Paid in advance": 900,
      "Tax paid on purchases": 1_357,
      "Equipment and furniture": 900,
      "Value lost so far": -275,
      "Suppliers we owe": -130,
      "Tax kept back from suppliers": -50,
      "Social security to hand over": -80,
      "Tax collected on sales": -196,
      Loans: -1_000,
      "Money put in by the owner": -30_000,
      "Taken out for private use": 10.13,
    });
    expect(profit.reduce((sum, n) => sum + (sheet[n] ?? 0), 0)).toBeCloseTo(2_598.13, 6);
  });

  it("has the cash flow worked out by hand", async () => {
    const parts: Record<string, number> = {};
    for (const r of await list<{ part: string; amount: number }>(
      `select part, (sum(amount) / 100.0)::float as amount from {s}.cash_flow('2026-01-01', '2026-12-31') group by part`,
    ))
      parts[r.part] = r.amount;
    expect(parts).toEqual({
      start: 30_000,
      // 2,056 from customers, less suppliers 1,537 and the tax of the van 1,200, tax kept back 50, rent 320,
      // insurance 1,200, salary 768 and interest 66.
      daily: -3_085,
      keep: -2_400,
      finance: 1_300,
      rates: -309,
    });
  });

  it("knows what the roof brought", async () => {
    const [roof] = await list<{ amount: number }>(
      `select (sum(case c.type when 'income' then x.amount else -x.amount end) / 100.0)::float as amount
       from {s}.profit_by_place('2026-01-01', '2026-12-31', 'billed', 'project') x
       join {s}.chart_accounts c on c.id = x.account_id where x.place_id = '${id.roof ?? ""}'`,
    );
    expect(roof?.amount).toBe(416.27);
  });

  it("has every list equal to the balance sheet", async () => {
    const [lists] = await list(
      `select (select sum(value)::int from {s}.stock_on('2026-12-31')) as stock,
        (select sum(worth)::int from {s}.things_on('2026-12-31')) as things,
        (select sum(left_base)::int from {s}.loans_on('2026-12-31')) as loans,
        (select sum(open_minor)::int from {s}.kept_tax_months) as kept`,
    );
    expect(lists).toEqual({
      stock: usd(359.74),
      things: usd(625),
      loans: usd(1_000),
      kept: usd(50),
    });
  });

  it("is in balance on every day, and an auditor sees the same", async () => {
    await checkReports(b, "2026-01-01", "2027-01-15");
    for (const report of [
      "profit_and_loss('2026-01-01', '2026-12-31', 'paid')",
      "balances_on('2026-12-31')",
      "things_on('2026-12-31')",
      "loans_on('2026-12-31')",
      "stock_on('2026-12-31')",
      "profit_by_place('2026-01-01', '2026-12-31', 'billed', 'project')",
    ]) {
      const [owner, auditor] = await Promise.all(
        (["owner", "auditor"] as const).map((who) => list(`select * from {s}.${report}`, who)),
      );
      expect(owner?.length, report).toBeGreaterThan(0);
      expect(auditor, report).toEqual(owner);
    }
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
  });
});
