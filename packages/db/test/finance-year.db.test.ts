// The accountant's test of Corex Finance: one whole year of a small shop, worked out by hand before the
// first report was written. Two currencies, sales tax, part payments, a credit note, a loan, payroll, a
// corrected entry and two tax returns. Every report must give these figures to the cent. FIN-30, FIN-31,
// FIN-73 to FIN-84. At the end the bank and the cash box are compared with the books (FIN-28, FIN-71).
//
// By hand, in US dollars (LRD at the rate of the day: 200 in January and March, 250 on 31 March, 220 in
// April and August, 240 in October, 200 on 31 December):
//
//   Start: bank 5,000; cash L$400,000 = 2,000; Sinkor Bakery owes 1,000; equipment 3,000;
//          Waterside Wholesale gets 600; the rest, 10,400, is the owner's.
//   Bank:  5,000 + 1,000 - 600 + 2,000 - 1,320 - 500 + 440 + 220 - 500 - 5 + 1,500 - 530 - 400 - 350
//          - 100 (advance) - 439.44 (salary) - 126.56 (income tax) - 30 (social security) = 5,259
//   Cash:  L$400,000 + 110,000 + 110,000 - 40,458.33 - 5,000 = L$574,541.67, worth 2,872.71 on 31 December
//   Sales: 500 - 100 + 1,000 + 1,300 + 200 = 2,900
//   Payroll of October, at 240. Income tax by the year in Liberian dollars: nothing to 70,000; 5% to 200,000; 15% to
//          800,000; 25% above. Social security 4% of the pay and 6% on top. Pension 3% (the driver 4%) of the salary.
//          Office: 600 + 50 transport = 650, that is L$156,000, a year 1,872,000: 96,500 + 268,000 = 364,500, a month
//          L$30,375 = 126.56. Pension 18, social security 26 + 39, 40 of the advance of 100 of September. Net 439.44.
//          Driver: L$50,000, a year 600,000: 6,500 + 60,000, a month 5,541.67. Pension 2,000, social security 2,000 + 3,000.
//          Net L$40,458.33, worth 168.58; the tax 23.09, social security 20.83, pension 8.33.
//          Salaries 650 + 208.33 = 858.33; the employer's part 39 + 12.50 = 51.50.
//          Paid at 250: the driver on 2 November with 161.83, the L$5,000 on 20 November with 20.
//          Open at the end, at 200: tax L$5,541.67 = 27.71, pension 18 + 10, social security 35.
//   Costs: goods 800, rent 350, interest 30, salaries 858.33, employer's part 51.50, fee 5 = 2,094.83
//   Rates: cash 2,872.71 - (2,000 + 500 + 500 - 161.83 - 20) = 54.54; Buchanan paid 500 for what was worth 550 = -50;
//          salary 6.75 and social security 0.83 less than they were worth; tax 4.62 and pension 1.67 more at the end = 5.83
//   Tax:   January to June 50 + 100 - 10 collected, 120 + 80 paid = 60 left over;
//          July to December 20 + 130 collected, less the 60 = 90 to hand over
//   After closing (FIN-32, FIN-36): the profit is 2,900 - 2,094.83 + 5.83 = 811. The rent was 330 and not 350; the
//          correction is booked on 15 January, so 2026 keeps 811 and 2027 gets 20 less rent. The outside
//          accountant lets the equipment lose a fifth of 3,000 + 1,200 = 840: 2026 ends with a loss of 29.
//   Bank:  its statement has everything but the 530 of 1 December, a cheque the lender has not brought in:
//          5,259 + 530 = 5,789 on 31 December. The rent went out once, with 350.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, checkReports, openBusiness, type Person } from "./finance-helpers.ts";

let b: Business;
let bank = "";
let cash = "";
let gst = "";
let rice = "";
let sinkor = "";
let buchanan = "";
let waterside = "";
const account: Record<string, string> = {};
const documents: Record<string, string> = {};

const usd = (amount: number) => Math.round(amount * 100);

async function invoice(
  name: string,
  customer: string,
  date: string,
  due: string,
  line: { price: number; quantity?: number; item?: string },
  o: { currency?: string; rate?: number } = {},
) {
  const id = randomUUID();
  documents[name] = id;
  await b.call("accountant", "save_sales_invoice", [
    id,
    customer,
    o.currency ?? "USD",
    due,
    null,
    [{ description: "Rice", quantity: 1, account: account.sales, tax: gst, ...line }],
  ]);
  await b.call("accountant", "issue_sales_invoice", [id, date, o.rate ?? null, true]);
}
async function bill(name: string, date: string, due: string, price: number, on: string) {
  const id = randomUUID();
  documents[name] = id;
  await b.call("accountant", "save_bill", [
    id,
    {
      contact: waterside,
      currency: "USD",
      date,
      due,
      lines: [{ description: name, quantity: 1, price, account: on, tax: gst }],
    },
  ]);
  await b.call("accountant", "book_bill", [id, true]);
}
const receive = (id: string, amount: number, date: string, to = bank, rate: number | null = null) =>
  b.call("accountant", "record_sales_payment", [
    randomUUID(),
    id,
    amount,
    "bank",
    to,
    date,
    null,
    rate,
    true,
  ]);
const pay = (id: string, amount: number, date: string) =>
  b.call("accountant", "pay_supplier", [
    randomUUID(),
    waterside,
    amount,
    "bank",
    bank,
    date,
    [{ bill: id, amount }],
  ]);
const money = async (kind: "in" | "out", date: string, parts: [string, number, object?][]) => {
  const id = randomUUID();
  await b.call("accountant", "record_money", [
    id,
    kind,
    date,
    bank,
    parts.reduce((sum, p) => sum + p[1], 0),
    parts.map(([on, amount, more]) => ({ account: on, amount, ...more })),
  ]);
  return id;
};

beforeAll(async () => {
  b = await openBusiness("t_fin_year");
  for (const key of [
    "sales",
    "customers",
    "suppliers",
    "equipment",
    "owner_in",
    "owner_out",
    "loans",
    "interest_paid",
    "goods_sold",
    "salaries",
  ])
    account[key] = await b.account(key);
  account.rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  await b.call("owner", "use_currency", ["LRD", true]);
  bank = randomUUID();
  cash = randomUUID();
  await b.call("owner", "add_money_account", [bank, "Bank", "bank", "USD", 0, "2026-01-01"]);
  await b.call("owner", "add_money_account", [cash, "Cash LRD", "cash", "LRD", 0, "2026-01-01"]);
  gst = randomUUID();
  await b.call("owner", "save_tax", [gst, "GST", 10, null]);
  await b.call("accountant", "save_tax_setup", [6, 1, "2026-01-01", "USD", 21, "carry"]);
  rice = randomUUID();
  await b.call("accountant", "save_item", [
    rice,
    "Bag of rice",
    null,
    null,
    "USD",
    5_000,
    gst,
    null,
  ]);

  await b.call("accountant", "book_starting_balances", [
    randomUUID(),
    [
      { account: bank, debit: usd(5_000) },
      { account: cash, currency: "LRD", debit: usd(400_000), base: usd(2_000) },
      { account: account.customers, debit: usd(1_000) },
      { account: account.equipment, debit: usd(3_000) },
      { account: account.suppliers, credit: usd(600) },
      { account: account.owner_in, credit: usd(10_400) },
    ],
    [
      {
        name: "Sinkor Bakery",
        number: "OLD-1",
        date: "2025-11-20",
        due: "2025-12-20",
        amount: usd(1_000),
      },
    ],
    [
      {
        name: "Waterside Wholesale",
        number: "S-9",
        date: "2025-12-10",
        due: "2026-01-09",
        amount: usd(600),
      },
    ],
  ]);
  const contact = (name: string) =>
    b.value(`select id from {s}.counterparties where name = $1`, [name]);
  sinkor = await contact("Sinkor Bakery");
  waterside = await contact("Waterside Wholesale");
  buchanan = await b.value(
    `insert into {s}.counterparties (name, type) values ('Buchanan Fishing', 'customer') returning id`,
  );
  const oldInvoice = await b.value(`select id from {s}.sales_invoices where old_number = 'OLD-1'`);
  const oldBill = await b.value(`select id from {s}.bills where number = 'S-9'`);

  await invoice("first", sinkor, "2026-01-10", "2026-02-09", {
    price: usd(50),
    quantity: 10,
    item: rice,
  });
  await receive(oldInvoice, usd(1_000), "2026-01-20");
  await pay(oldBill, usd(600), "2026-01-25");
  await money("in", "2026-02-05", [[account.owner_in ?? "", usd(2_000)]]);
  await bill("Generator", "2026-02-12", "2026-03-14", usd(1_200), account.equipment ?? "");
  await pay(documents.Generator ?? "", usd(1_320), "2026-03-01");
  await bill("Goods", "2026-03-03", "2026-04-02", usd(800), account.goods_sold ?? "");
  await invoice(
    "second",
    buchanan,
    "2026-03-15",
    "2026-04-14",
    { price: usd(200_000) },
    { currency: "LRD", rate: 200 },
  );
  await pay(documents.Goods ?? "", usd(500), "2026-03-20");
  await b.call("accountant", "value_month", ["2026-03-01", { LRD: { rate: 250, divides: true } }]);
  await receive(documents.second ?? "", usd(110_000), "2026-04-10", cash, 220);
  await b.call("accountant", "credit_invoice", [
    randomUUID(),
    documents.first,
    "2026-05-05",
    "Two bags were wet",
    [
      {
        line: await b.value(`select id from {s}.sales_lines where invoice_id = $1`, [
          documents.first,
        ]),
        quantity: 2,
        amount: usd(110),
      },
    ],
  ]);
  await receive(documents.first ?? "", usd(440), "2026-05-20");
  const rent = await money("out", "2026-06-30", [[account.rent ?? "", usd(300)]]);
  await b.call("accountant", "file_tax_return", [randomUUID(), { to: "2026-06-30" }]);
  await money("in", "2026-07-01", [[account.sales ?? "", usd(220), { tax: gst }]]);
  await b.call("accountant", "move_money", [
    randomUUID(),
    "2026-08-10",
    bank,
    cash,
    usd(500),
    null,
    null,
    false,
    usd(110_000),
    usd(5),
  ]);
  await money("in", "2026-09-01", [[account.loans ?? "", usd(1_500)]]);

  const employee = (number: string, salary: number, currency: string) =>
    b.value(
      `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
       values ('Musu', 'Test', $1, '2025-01-01', $2, $3) returning id`,
      [number, salary, currency],
    );
  const [inUsd, inLrd] = [
    await employee("E1", usd(600), "USD"),
    await employee("E2", usd(50_000), "LRD"),
  ];
  const component = (name: string, kind: string, calc: string, value: number) =>
    b.value(
      `insert into {s}.pay_components (name, kind, calc, default_value) values ($1, $2, $3, $4) returning id`,
      [name, kind, calc, value],
    );
  const transport = await component("Transport", "allowance", "fixed", usd(50));
  const pension = await component("Pension", "deduction", "percent_of_base", 3);
  await b.rows(
    `insert into {s}.employee_components (employee_id, pay_component_id, value)
     values ($1, $3, null), ($1, $4, null), ($2, $4, 4)`,
    [inUsd, inLrd, transport, pension],
  );
  const [incomeTax, social] = [randomUUID(), randomUUID()];
  await b.call("accountant", "save_pay_rule", [
    incomeTax,
    {
      name: "Income tax",
      kind: "steps",
      owed: "staff_tax_due",
      from: "2026-01-01",
      currency: "LRD",
      steps: [
        { from: 0, percent: 0 },
        { from: usd(70_000), percent: 5 },
        { from: usd(200_000), percent: 15 },
        { from: usd(800_000), percent: 25 },
      ],
    },
  ]);
  await b.call("accountant", "save_pay_rule", [
    social,
    {
      name: "Social security",
      kind: "share",
      owed: "social_security_due",
      from: "2026-01-01",
      currency: "LRD",
      employee: 4,
      employer: 6,
    },
  ]);
  await b.call("accountant", "give_staff_loan", [
    randomUUID(),
    {
      employee: inUsd,
      kind: "advance",
      amount: usd(100),
      monthly: usd(40),
      account: bank,
      day: "2026-09-10",
      first_month: "2026-10-01",
    },
  ]);
  const run = await b.call("accountant", "prepare_payroll_run", [
    "2026-10-01",
    { LRD: { rate: 240, divides: true } },
  ]);
  await b.call("owner", "approve_payroll_run", [run]);
  await b.call("owner", "pay_payroll_run", [
    run,
    "2026-11-02",
    null,
    { USD: bank, LRD: cash },
    { LRD: { rate: 250, divides: true } },
  ]);
  const handOver = async (rule: string, currency: string, amount: number, from: string) =>
    b.call("accountant", "pay_payroll_dues", [
      randomUUID(),
      [
        {
          due: await b.value(
            `select id from {s}.payroll_dues where rule_id = $1 and currency = $2`,
            [rule, currency],
          ),
          amount: usd(amount),
        },
      ],
      from,
      usd(amount),
      "2026-11-20",
      null,
      currency === "LRD" ? 250 : null,
      true,
    ]);
  await handOver(incomeTax, "USD", 126.56, bank);
  await handOver(social, "USD", 30, bank);
  await handOver(social, "LRD", 5_000, cash);

  await invoice("third", sinkor, "2026-11-15", "2026-12-15", {
    price: usd(65),
    quantity: 20,
    item: rice,
  });
  await money("out", "2026-11-20", [[account.owner_out ?? "", usd(400)]]);
  await money("out", "2026-12-01", [
    [account.loans ?? "", usd(500)],
    [account.interest_paid ?? "", usd(30)],
  ]);
  // The rent of June was 350, not 300.
  await b.call("accountant", "correct_money", [
    rent,
    "The rent was 350",
    {
      id: randomUUID(),
      kind: "out",
      date: "2026-06-30",
      account: bank,
      amount: usd(350),
      parts: [{ account: account.rent, amount: usd(350) }],
    },
  ]);
  await b.call("accountant", "value_month", ["2026-12-01", { LRD: { rate: 200, divides: true } }]);
  const second = randomUUID();
  await b.call("accountant", "file_tax_return", [second, { to: "2026-12-31" }]);
  await money("in", "2027-01-05", [[account.sales ?? "", usd(110), { tax: gst }]]);
  await b.call("accountant", "pay_tax", [randomUUID(), second, bank, usd(90), "2027-01-10"]);
}, 60_000);
afterAll(() => b.close());

/** A report with the names of its accounts, amounts in whole money. */
async function figures(call: string, who: Person = "accountant") {
  const rows = await b.as(who, (tx) =>
    tx.unsafe<{ name: string; amount: number }[]>(
      `select c.name, (x.amount / 100.0)::float as amount from ${b.s}.${call} x (account_id, amount)
       join ${b.s}.chart_accounts c on c.id = x.account_id`,
    ),
  );
  return Object.fromEntries(rows.map((r) => [r.name, r.amount]));
}
const list = async <T extends object>(query: string, who: Person = "accountant") =>
  (await b.as(who, (tx) => tx.unsafe(query.replaceAll("{s}", b.s)))) as unknown as T[];

describe("FIN-73 profit and loss", () => {
  it("counts invoices and bills when they are sent", async () => {
    expect(await figures("profit_and_loss('2026-01-01', '2026-12-31', 'billed')")).toEqual({
      Sales: 2_900,
      "Exchange rate gains and losses": 5.83,
      "Cost of goods sold": 800,
      Rent: 350,
      Salaries: 858.33,
      "Social security, employer's part": 51.5,
      "Bank and mobile money fees": 5,
      "Interest paid": 30,
    });
  });
  it("gives the first three months, with the worth of the open invoice at that day", async () => {
    // Cash fell from 2,000 to 1,600 and the invoice of Buchanan from 1,100 to 880.
    expect(await figures("profit_and_loss('2026-01-01', '2026-03-31', 'billed')")).toEqual({
      Sales: 1_500,
      "Exchange rate gains and losses": -620,
      "Cost of goods sold": 800,
    });
  });
  it("counts money when it moves (FIN-31)", async () => {
    // Sales 1,000 + 400 + 500 / 1.1 + 200; goods 500 / 1.1; what was still owed to Waterside 600.
    // Salaries: the 40 of the advance, 439.44 + 161.83 paid out, 126.56 of tax, 12 + 8 of social security,
    // which is 18 + 12 for the employer.
    expect(await figures("profit_and_loss('2026-01-01', '2026-12-31', 'paid')")).toEqual({
      Sales: 2_054.55,
      "Exchange rate gains and losses": 54.54,
      "Cost of goods sold": 454.55,
      "Other costs": 600,
      Rent: 350,
      Salaries: 787.83,
      "Social security, employer's part": 30,
      "Bank and mobile money fees": 5,
      "Interest paid": 30,
    });
  });
  it("says why the two are not the same (FIN-31)", async () => {
    const [row] = await list(`select * from {s}.basis_difference('2026-01-01', '2026-12-31')`);
    expect(row).toEqual({
      billed: "81100",
      paid: "-14829",
      invoices_billed: "270000",
      invoices_paid: "185455",
      bills_billed: "80000",
      bills_paid: "105455",
      // Buchanan -50, what was paid 7.58, what is open -6.29.
      rates: "-4871",
      // 650 - 40 + 208.33 + 51.50, and what was paid of it.
      salaries_billed: "86983",
      salaries_paid: "77783",
      spread: "0",
      grants: "0",
    });
  });
});

describe("FIN-74 balance sheet", () => {
  const sheet = (day: string) => figures(`balances_on('${day}')`);
  it("gives the last day of the year", async () => {
    expect(await sheet("2026-12-31")).toEqual({
      Bank: 5_259,
      "Cash LRD": 2_872.71,
      "Customers who owe us": 1_980,
      "Equipment and furniture": 4_200,
      "Salary advances and loans to staff": 60,
      "Suppliers we owe": -380,
      "Tax to hand over": -90,
      "Income tax of staff to hand over": -27.71,
      "Social security to hand over": -35,
      "Other deductions to hand over": -28,
      Loans: -1_000,
      "Money put in by the owner": -12_400,
      "Taken out for private use": 400,
      Sales: -2_900,
      "Exchange rate gains and losses": -5.83,
      "Cost of goods sold": 800,
      Rent: 350,
      Salaries: 858.33,
      "Social security, employer's part": 51.5,
      "Bank and mobile money fees": 5,
      "Interest paid": 30,
    });
  });
  it("gives a day in the past, as it was worth then", async () => {
    expect(await sheet("2026-03-31")).toEqual({
      Bank: 5_580,
      "Cash LRD": 1_600,
      "Customers who owe us": 1_430,
      "Equipment and furniture": 4_200,
      "Tax paid on purchases": 200,
      "Tax collected on sales": -150,
      "Suppliers we owe": -380,
      "Money put in by the owner": -12_400,
      Sales: -1_500,
      "Exchange rate gains and losses": 620,
      "Cost of goods sold": 800,
    });
  });
  it("starts the new year with the profit of the last one kept", async () => {
    expect(await sheet("2027-01-15")).toEqual({
      Bank: 5_279,
      "Cash LRD": 2_872.71,
      "Customers who owe us": 1_980,
      "Equipment and furniture": 4_200,
      "Salary advances and loans to staff": 60,
      // The value of the last day goes back on the first one, until the next is known.
      "Income tax of staff to hand over": -23.09,
      "Social security to hand over": -35,
      "Other deductions to hand over": -26.33,
      "Exchange rate gains and losses": -6.29,
      "Suppliers we owe": -380,
      "Tax collected on sales": -10,
      Loans: -1_000,
      "Money put in by the owner": -12_400,
      "Taken out for private use": 400,
      "Profit kept from earlier years": -811,
      Sales: -100,
    });
  });
  it("is in balance on every day, and agrees with the other reports", async () => {
    await checkReports(b, "2026-01-01", "2027-01-15");
  });
});

describe("FIN-75 cash flow", () => {
  it("ends at the change of all cash, bank and mobile money", async () => {
    const rows = await list<{ part: string; name: string; amount: number }>(
      `select x.part, c.name, (x.amount / 100.0)::float as amount from {s}.cash_flow('2026-01-01', '2026-12-31') x
       join {s}.chart_accounts c on c.id = x.account_id`,
    );
    const parts: Record<string, Record<string, number>> = {};
    for (const r of rows) (parts[r.part] ??= {})[r.name] = r.amount;
    expect(parts).toEqual({
      start: {
        "Customers who owe us": -1_000,
        "Equipment and furniture": -3_000,
        "Suppliers we owe": 600,
        "Money put in by the owner": 10_400,
      },
      daily: {
        // 1,000 + 440 + 500, what really came for the invoice of Buchanan
        "Customers who owe us": 1_940,
        // 600 + 500 and the tax of the generator
        "Suppliers we owe": -1_220,
        Sales: 200,
        "Tax collected on sales": 20,
        Rent: -350,
        "Salary advances and loans to staff": -100,
        "Salaries to pay": -601.27,
        "Income tax of staff to hand over": -126.56,
        "Social security to hand over": -50,
        "Bank and mobile money fees": -5,
        "Interest paid": -30,
      },
      keep: { "Equipment and furniture": -1_200 },
      finance: {
        "Money put in by the owner": 2_000,
        "Taken out for private use": -400,
        Loans: 1_000,
      },
      rates: { "Exchange rate gains and losses": 54.54 },
    });
    expect(rows.reduce((sum, r) => sum + r.amount, 0)).toBeCloseTo(5_259 + 2_872.71, 6);
  });
});

describe("FIN-76 and FIN-77 the ledger", () => {
  it("runs on from one period to the next without a gap", async () => {
    for (const day of ["2026-04-01", "2026-07-01", "2027-01-01"]) {
      const gaps = await list(
        `select x.account_id from {s}.ledger_accounts('2026-01-01', '${day}'::date - 1) x
         full join {s}.ledger_accounts('${day}', '2027-01-15') y on y.account_id = x.account_id
         where coalesce(x.after, 0) <> coalesce(y.before, 0)`,
      );
      expect(gaps).toEqual([]);
    }
  });
  it("starts what was earned at zero again on the first day of a year", async () => {
    const lines = await list<object>(
      `select line, entry_date::text as day, source_kind, (debit / 100.0)::float as debit, (credit / 100.0)::float as credit,
         (balance / 100.0)::float as balance
       from {s}.ledger_lines((select id from {s}.chart_accounts where key = 'sales'), '2026-11-01', '2027-01-31')`,
    );
    const none = { debit: 0, credit: 0 };
    expect(lines).toEqual([
      { line: 0, day: "2026-11-01", source_kind: null, ...none, balance: -1_600 },
      {
        line: 1,
        day: "2026-11-15",
        source_kind: "sales_invoice",
        ...none,
        credit: 1_300,
        balance: -2_900,
      },
      { line: 2, day: "2027-01-01", source_kind: "new_year", ...none, debit: 2_900, balance: 0 },
      { line: 3, day: "2027-01-05", source_kind: "money", ...none, credit: 100, balance: -100 },
    ]);
  });
});

describe("FIN-78 and FIN-79 who owes whom", () => {
  const open = (day: string, side: string) =>
    list(
      `select contact, due::text as due, late, currency, (open_minor / 100.0)::float as open, (open_base / 100.0)::float as base
       from {s}.open_on('${day}', '${side}') order by due`,
    );
  it("lists what is open and for how long", async () => {
    const buchananOpen = { contact: "Buchanan Fishing", due: "2026-04-14", currency: "LRD" };
    const sinkorOpen = { contact: "Sinkor Bakery", currency: "USD" };
    expect(await open("2026-12-31", "customer")).toEqual([
      { ...buchananOpen, late: 261, open: 110_000, base: 550 },
      { ...sinkorOpen, due: "2026-12-15", late: 16, open: 1_430, base: 1_430 },
    ]);
    // On a day in the past: the credit note counted, the payment had not come yet.
    expect(await open("2026-05-10", "customer")).toEqual([
      { ...sinkorOpen, due: "2026-02-09", late: 90, open: 440, base: 440 },
      { ...buchananOpen, late: 26, open: 110_000, base: 550 },
    ]);
    expect(await open("2026-12-31", "supplier")).toEqual([
      {
        contact: "Waterside Wholesale",
        due: "2026-04-02",
        late: 273,
        currency: "USD",
        open: 380,
        base: 380,
      },
    ]);
  });
});

describe("FIN-80 and FIN-81 sales", () => {
  const sales = async (basis: string, by: string) =>
    Object.fromEntries(
      (
        await list<{ name: string | null; quantity: number | null; amount: number }>(
          `select name, quantity::float as quantity, (amount / 100.0)::float as amount
           from {s}.sales_by('2026-01-01', '2026-12-31', '${basis}', '${by}')`,
        )
      ).map((r) => [r.name ?? "-", [r.quantity, r.amount]]),
    );
  it("are the sales of the profit and loss, by customer and by product", async () => {
    expect(await sales("billed", "item")).toEqual({ "Bag of rice": [28, 1_700], "-": [1, 1_200] });
    expect(await sales("billed", "contact")).toEqual({
      "Sinkor Bakery": [28, 1_700],
      "Buchanan Fishing": [1, 1_000],
      "-": [null, 200],
    });
    expect(await sales("paid", "contact")).toEqual({
      "Sinkor Bakery": [null, 1_400],
      "Buchanan Fishing": [null, 454.55],
      "-": [null, 200],
    });
  });
});

describe("FIN-82 tax summary", () => {
  it("is what the tax accounts say", async () => {
    expect(
      await list(
        `select side, name, percent::float, (net / 100.0)::float as net, (tax / 100.0)::float as tax
         from {s}.tax_summary('2026-01-01', '2026-12-31') order by side desc, tax desc`,
      ),
    ).toEqual([
      { side: "sold", name: "GST", percent: 10, net: 2_900, tax: 290 },
      { side: "bought", name: "GST", percent: 10, net: 2_000, tax: 200 },
      // Rent and interest. The loan and the money of the owner are not bought.
      { side: "bought", name: null, percent: null, net: 380, tax: 0 },
    ]);
  });
});

describe("FIN-30 every number opens", () => {
  it("lists the entries that make it", async () => {
    const behind = await list(
      `select entry_date::text as day, source_kind, contact, (amount / 100.0)::float as amount
       from {s}.entries_behind('profit', (select id from {s}.chart_accounts where key = 'sales'), '2026-01-01',
         '2026-06-30') order by entry_no`,
    );
    expect(behind).toEqual([
      { day: "2026-01-10", source_kind: "sales_invoice", contact: "Sinkor Bakery", amount: 500 },
      {
        day: "2026-03-15",
        source_kind: "sales_invoice",
        contact: "Buchanan Fishing",
        amount: 1_000,
      },
      { day: "2026-05-05", source_kind: "credit_note", contact: "Sinkor Bakery", amount: -100 },
    ]);
  });
  it("shows nothing to who may not see the books", async () => {
    for (const who of ["staff", "outsider"] as const)
      for (const call of [
        "profit_and_loss('2026-01-01', '2026-12-31', 'billed')",
        "balances_on('2026-12-31')",
        "open_on('2026-12-31', 'customer')",
        "cash_flow('2026-01-01', '2026-12-31')",
        "sales_by('2026-01-01', '2026-12-31', 'billed', 'item')",
        "tax_summary('2026-01-01', '2026-12-31')",
        "ledger_accounts('2026-01-01', '2026-12-31')",
      ]) {
        const seen = await list(`select * from {s}.${call}`, who).catch((e: unknown) => String(e));
        expect(
          Array.isArray(seen) ? seen : seen.match(/permission denied/) && [],
          `${who} ${call}`,
        ).toEqual([]);
      }
    expect(
      Object.keys(await figures("balances_on('2026-12-31')", "auditor")).length,
    ).toBeGreaterThan(10);
  });
});

describe("FIN-28 and FIN-71 the bank and the cash box", () => {
  it("agree with the books at the end of the year, but for the cheque on its way", async () => {
    const lines: [day: string, amount: number, text: string][] = [
      ["2026-01-21", 1_000, "TRF SINKOR BAKERY"],
      ["2026-01-26", -600, "TRF WATERSIDE WHOLESALE"],
      ["2026-02-05", 2_000, "CASH DEPOSIT"],
      ["2026-03-02", -1_320, "TRF WATERSIDE WHOLESALE"],
      ["2026-03-20", -500, "TRF WATERSIDE WHOLESALE"],
      ["2026-05-20", 440, "TRF SINKOR BAKERY"],
      ["2026-06-30", -350, "RENT"],
      ["2026-07-01", 220, "CASH DEPOSIT"],
      ["2026-08-10", -500, "WITHDRAWAL"],
      ["2026-08-10", -5, "FEE"],
      ["2026-09-01", 1_500, "LOAN"],
      ["2026-09-10", -100, "TRF STAFF"],
      ["2026-11-02", -439.44, "SALARIES"],
      ["2026-11-20", -126.56, "INCOME TAX"],
      ["2026-11-20", -30, "SOCIAL SECURITY"],
      ["2026-11-20", -400, "WITHDRAWAL"],
    ];
    await b.call("accountant", "take_statement", [
      randomUUID(),
      bank,
      {
        source: "file:list:year",
        file_name: "year.csv",
        from: "2026-01-01",
        to: "2026-12-31",
        opening: usd(5_000),
        closing: usd(5_789),
        lines: lines.map(([day, amount, text]) => ({ day, amount: usd(amount), text })),
      },
    ]);
    await b.call("accountant", "match_sure", [bank]);
    // The money taken out and its fee are two lines at the bank, and one entry in the books.
    const open = await list(
      `select day::text as day, (amount / 100.0)::float as amount
       from {s}.bank_open_lines('${bank}', '2026-12-31') order by n`,
    );
    expect(open).toEqual([]);
    const report = await b.call("accountant", "finish_matching", [
      randomUUID(),
      bank,
      "2026-12-31",
      usd(5_789),
    ]);
    expect(report).toBeTruthy();
    const [kept] = await list<{ bank: number; books: number; list: { amount: number }[] }>(
      `select (bank_minor / 100.0)::float as bank, (books_minor / 100.0)::float as books,
         figures->'entry_list' as list from {s}.bank_reports`,
    );
    expect(kept).toMatchObject({ bank: 5_789, books: 5_259 });
    expect(kept?.list.reduce((sum, e) => sum + e.amount, 0)).toBe(usd(-530));
  });
  it("finds the cash box right, in its own money", async () => {
    await b.call("accountant", "count_cash", [
      randomUUID(),
      cash,
      "2026-12-31",
      usd(574_541.67),
      usd(574_541.67),
      null,
    ]);
    expect(
      await list(`select difference_minor::int as off, entry_id from {s}.cash_counts`),
    ).toEqual([{ off: 0, entry_id: null }]);
    await checkReports(b, "2026-12-01", "2027-01-15");
  });
});

describe("FIN-32 to FIN-36 the year is closed", () => {
  const profitOf = async (from: string, to: string) => {
    const f = await figures(`profit_and_loss('${from}', '${to}', 'billed')`);
    const income = ["Sales", "Exchange rate gains and losses"];
    return (
      Math.round(
        Object.entries(f).reduce((sum, [n, v]) => sum + (income.includes(n) ? v : -v), 0) * 100,
      ) / 100
    );
  };
  const close = async (month: string, reasons: object = {}) => {
    const { seen } = await b.call<{ seen: number }>("accountant", "month_now", [month]);
    return b.call("accountant", "close_month", [month, seen, reasons]);
  };

  it("has everything done on the checklist but the rates of the months between", async () => {
    const checks = await list<{ what: string; state: string }>(
      `select what, state from {s}.closing_check('2026-12-01')`,
    );
    expect(checks.map((c) => [c.what, c.state])).toEqual([
      ["bank", "done"],
      ["cash", "done"],
      ["invoices", "done"],
      ["bills", "done"],
      ["payroll", "done"],
      // Only March and December got the value of their last day.
      ["values", "open"],
      ["tax", "done"],
    ]);
    await expect(close("2026-12-01")).rejects.toThrow("Finish what is open");
    await close("2026-12-01", { values: "Valued in March and December" });
    const [report] = await list<{ figures: Record<string, number>; months: number }>(
      `select r.figures, (select count(*)::int from {s}.months where state = 'closed') as months
       from {s}.month_reports r where r.month = '2026-12-01'`,
    );
    expect(report?.months).toBe(12);
    // Bank 5,259, cash 2,872.71, equipment 4,200, the advance 60 and what Sinkor (1,430) and Buchanan (550) owe.
    expect(report?.figures).toMatchObject({
      assets: usd(5_259 + 2_872.71 + 4_200 + 60 + 1_430 + 550),
      customers: usd(1_980),
      suppliers: usd(380),
      currency: "USD",
    });
  });

  it("takes a correction of June in January, and 2026 stays as it was", async () => {
    const [rent] = await list<{ id: string }>(
      `select id from {s}.money_entries where entry_date = '2026-06-30' and status = 'posted'`,
    );
    const correct = (date: string) =>
      b.call("accountant", "correct_money", [
        rent?.id,
        "The rent was 330",
        {
          id: randomUUID(),
          kind: "out",
          date,
          account: bank,
          amount: usd(330),
          parts: [{ account: account.rent, amount: usd(330) }],
        },
      ]);
    await expect(correct("2026-06-30")).rejects.toThrow("June 2026 is closed.");
    await correct("2027-01-15");
    expect(await profitOf("2026-01-01", "2026-12-31")).toBe(811);
    expect(await figures("profit_and_loss('2027-01-01', '2027-01-31', 'billed')")).toMatchObject({
      Rent: -20,
    });
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
  });

  it("takes the entry of the outside accountant when the Owner approves it", async () => {
    const [lost, soFar] = [await b.account("value_lost"), await b.account("value_lost_so_far")];
    const id = randomUUID();
    await b.call("accountant", "write_entry", [
      id,
      {
        kind: "year_end",
        date: "2026-12-31",
        memo: "Equipment, a fifth of its price",
        lines: [
          { account: lost, debit: usd(840) },
          { account: soFar, credit: usd(840) },
        ],
      },
    ]);
    expect(await profitOf("2026-01-01", "2026-12-31")).toBe(811);
    await b.call("owner", "approve_entry", [id]);
    expect(await profitOf("2026-01-01", "2026-12-31")).toBe(-29);
    const reports = await list<{ cause: string; assets: number }>(
      `select cause, (figures ->> 'assets')::bigint::int as assets from {s}.month_reports
       where month = '2026-12-01' order by version`,
    );
    expect(reports.map((r) => r.cause)).toEqual(["closed", "year_end"]);
    expect((reports[0]?.assets ?? 0) - (reports[1]?.assets ?? 0)).toBe(usd(840));
    // What was kept from 2026 is what 2027 begins with.
    const january = await figures("balances_on('2027-01-01')").catch(() => null);
    expect(january?.["Profit kept from earlier years"]).toBe(29);
    await checkReports(b, "2026-01-01", "2027-01-15");
  });

  it("keeps an old receipt from a phone for a person, and 2026 stays as it was", async () => {
    const [device, secret, sent] = [randomUUID(), "y".repeat(40), "2027-01-15 14:20+00"];
    await b.call("owner", "add_device", [device, "Phone", secret]);
    const send = (seq: number, date: string) =>
      b.call<{ state: string; problem: string | null }>("accountant", "receive_device_work", [
        secret,
        randomUUID(),
        seq,
        "money",
        {
          kind: "out",
          date,
          account: bank,
          amount: usd(30),
          parts: [{ account: account.rent, amount: usd(30) }],
        },
        sent,
        "0",
        sent,
        null,
      ]);
    const late = await send(1, "2026-12-20");
    expect(late.state).toBe("waiting");
    expect(late.problem).toContain("December 2026 is closed");
    expect(await profitOf("2026-01-01", "2026-12-31")).toBe(-29);
    expect(await send(2, "2027-01-15")).toMatchObject({ state: "booked" });
    // 20 back from the correction of June, 30 from the phone.
    expect(await figures("profit_and_loss('2027-01-01', '2027-01-31', 'billed')")).toMatchObject({
      Rent: 10,
    });
    await checkReports(b, "2026-01-01", "2027-01-15");
  });

  it("shows an outside accountant the same figures as the Owner, and takes nothing from them", async () => {
    await b.call("owner", "set_reader", [b.users.auditor, "2027-01-31", false]);
    for (const report of [
      "profit_and_loss('2026-01-01', '2026-12-31', 'billed')",
      "profit_and_loss('2026-01-01', '2026-12-31', 'paid')",
      "balances_on('2026-12-31')",
      "cash_flow('2026-01-01', '2026-12-31')",
      "payroll_totals('2026-01-01', '2026-12-31')",
    ]) {
      const [owner, auditor] = await Promise.all(
        (["owner", "auditor"] as const).map((who) =>
          b.as(who, (tx) => tx.unsafe(`select * from ${b.s}.${report}`)),
        ),
      );
      expect(owner?.length, report).toBeGreaterThan(0);
      expect([...(auditor ?? [])], report).toEqual([...(owner ?? [])]);
    }
    const bankLine = { account: account.rent, amount: 100 };
    await expect(
      b.call("auditor", "record_money", [randomUUID(), "out", "2027-01-15", bank, 100, [bankLine]]),
    ).rejects.toThrow(/role/);
  });
});
