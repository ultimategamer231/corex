// Demo data for the Finance demo (SPEC.md 11.4): three accounts in USD and LRD,
// eighteen months of income and expenses with seasonal variation and sales tax, 25 customers and
// suppliers, 50 invoices, the days of a second shop, 12 employees and 12 paid payroll months.
// Fully fictional, from a fixed random seed, dated relative to today.
import { DEMOS } from "@corex/core/demo";
import { randomUUID } from "node:crypto";
import { seedBank } from "./finance-bank.ts";
import { seedClosing } from "./finance-closing.ts";
import { seedKeptTax, seedPlans } from "./finance-control.ts";
import { seedGrants } from "./finance-grants.ts";
import { seedPaying } from "./finance-paying.ts";
import { seedPayroll } from "./finance-payroll.ts";
import { type Places, seedHours, seedPlaces, seedProjects } from "./finance-projects.ts";
import { seedBuying } from "./finance-buying.ts";
import { seedStock } from "./finance-stock.ts";
import { seedThings } from "./finance-things.ts";
import { person } from "./people.ts";
import { addDays, asUser, day, insert, type Row, type SeedContext, userId } from "./seed.ts";

const COUNTERPARTIES: [name: string, type: "customer" | "vendor" | "both"][] = [
  ["Kollie Family Supermarket", "customer"],
  ["Gbarnga Farmers Cooperative", "both"],
  ["Sinkor Corner Pharmacy", "customer"],
  ["Red Light Wholesale Traders", "both"],
  ["Duala Market Women Group", "customer"],
  ["Buchanan Fresh Fish", "customer"],
  ["Ganta Building Supplies", "vendor"],
  ["Harper Beach Guesthouse", "customer"],
  ["Kakata Rice Mill", "vendor"],
  ["Voinjama Coffee Growers", "vendor"],
  ["Congo Town Bakery", "customer"],
  ["ELWA Junction Electronics", "customer"],
  ["Logan Town Tailoring", "customer"],
  ["Johnsonville Poultry Farm", "vendor"],
  ["Brewerville Garden Produce", "customer"],
  ["Mamba Point Office Supplies", "vendor"],
  ["Tubman Boulevard Cafe", "customer"],
  ["Zwedru Timber Works", "vendor"],
  ["Gardnersville Auto Parts", "both"],
  ["New Kru Town Fishermen Group", "customer"],
  ["Bomi Transport Union", "vendor"],
  ["Robertsport Surf Lodge", "customer"],
  ["Lofa Palm Oil Producers", "customer"],
  ["Sanniquellie Grocers", "customer"],
  ["Paynesville Print Shop", "customer"],
];

const ITEMS = [
  ["Rice, 25 kg bag", 3_200],
  ["Cooking oil, 20 litre", 4_500],
  ["Cement, 50 kg bag", 1_150],
  ["Zinc roofing sheet", 950],
  ["Printing and binding", 2_500],
  ["Delivery service", 3_000],
  ["Stationery pack", 1_800],
  ["Generator servicing", 6_500],
] as const;

/** Sales are higher before Christmas and lower in the rainy season. */
function season(month: number): number {
  return (
    ({ 12: 1.4, 11: 1.15, 1: 0.9, 7: 0.8, 8: 0.8, 9: 0.85 } as Record<number, number>)[month] ?? 1
  );
}

/** First day of the month `back` months before the current one, as yyyy-mm-dd. */
function monthStart(back: number): string {
  const now = new Date(`${day()}T00:00:00Z`);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1))
    .toISOString()
    .slice(0, 10);
}

function monthEnd(start: string): string {
  const d = new Date(`${start}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
}

export async function seedFinance(ctx: SeedContext): Promise<void> {
  const { random, tx, schema: s } = ctx;
  const today = day();
  const owner = userId(ctx, "owner");
  const accountant = userId(ctx, "accountant");
  const staff = userId(ctx, "staff");

  await insert(ctx, "settings", [
    {
      org_name: DEMOS.finance.orgName,
      address: "Randall Street, Monrovia",
      phone: "+231 770 000 300",
      email: "accounts@finance.demo.corex.test",
      letterhead_text: "General merchandise and delivery",
      base_currency: "USD",
    },
  ]);

  const opened = monthStart(17);
  // The nightly rebuild empties every table, so the currencies and the chart come back first.
  await tx.unsafe(`select ${s}.fill_currencies()`);
  // Every visitor may try it on their own phone, so the demo has room for many devices.
  await tx.unsafe(`insert into ${s}.device_rules (id) values (true) on conflict (id) do nothing`);
  await tx.unsafe(`select ${s}.set_package('ngo', 500)`);
  await tx.unsafe(`update ${s}.readers set until = ${s}.business_today() + 365`);
  await tx.unsafe(`select ${s}.start_books('shop', 'LR', 'USD', 'Africa/Monrovia', 1, $1)`, [
    opened,
  ]);
  const accounts = {
    cash: randomUUID(),
    bank: randomUUID(),
    mobile: randomUUID(),
  };
  const chart = new Map(
    (
      await tx.unsafe<{ id: string; name: string }[]>(
        `select id, name from ${s}.chart_accounts where everyday`,
      )
    ).map((c) => [c.name, c.id]),
  );
  const cat = (name: string) => {
    const id = chart.get(name);
    if (!id) throw new Error(`The demo needs the category "${name}".`);
    return id;
  };

  const priceList = await seedPriceList(ctx, owner, cat("Sales"));
  /** Bought and sold with the tax inside, as on a receipt. */
  const taxed = new Set(["Sales", "Delivery fees", "Cost of goods sold", "Office supplies"]);

  const parties = COUNTERPARTIES.map(([name, type]) => ({ id: randomUUID(), name, type }));
  await insert(
    ctx,
    "counterparties",
    parties.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
      phone: `+231 77${random.int(0, 9)} ${random.int(100, 999)} ${random.int(100, 999)}`,
      email: null,
    })),
  );
  const customers = parties.filter((p) => p.type !== "vendor");
  const vendors = parties.filter((p) => p.type !== "customer");
  const places = await seedPlaces(ctx, { accountant, customers, from: monthStart(2) });

  // Monthly reference rate, LRD per USD, drifting from about 186 to 194.
  const months = Array.from({ length: 18 }, (_v, i) => monthStart(17 - i));
  const lrdPerUsd = new Map(
    months.map((m, i) => [m, 186 + Math.round(i * 0.45 * 100) / 100 + random.int(0, 10) / 10]),
  );
  await insert(
    ctx,
    "exchange_rates",
    months.map((m) => ({
      date: m,
      from_currency: "USD",
      to_currency: "LRD",
      rate: lrdPerUsd.get(m) ?? 190,
    })),
  );

  for (const [key, name, type, currency, opening] of [
    ["cash", "Cash box", "cash", "USD", 200_000],
    ["bank", "Bank account (USD)", "bank", "USD", 1_500_000],
    ["mobile", "Mobile money (LRD)", "mobile_money", "LRD", 35_000_000],
  ] as const)
    await tx.unsafe(`select ${s}.add_money_account($1, $2, $3, $4, $5, $6)`, [
      accounts[key],
      name,
      type,
      currency,
      opening,
      opened,
    ]);

  // Money in, money out and transfers, each entered by one of the three people.
  type Entry = { id: string; kind: "in" | "out" | "transfer"; by: string; values: unknown[] };
  const entries: Entry[] = [];
  const entry = (
    kind: Entry["kind"],
    date: string,
    account: keyof typeof accounts,
    amountMinor: number,
    extra: {
      category?: string;
      to?: keyof typeof accounts;
      counterparty?: string;
      memo?: string;
      by?: string;
    } = {},
  ) => {
    if (date > today) return;
    const id = randomUUID();
    const by =
      extra.by ??
      random.weighted([
        [accountant, 5],
        [staff, 3],
        [owner, 1],
      ] as const);
    entries.push({
      id,
      kind,
      by,
      values: extra.to
        ? [id, date, accounts[account], accounts[extra.to], amountMinor, extra.memo ?? null]
        : [
            id,
            kind,
            date,
            accounts[account],
            amountMinor,
            JSON.stringify([
              {
                account: cat(extra.category ?? ""),
                amount: amountMinor,
                branch: branchOf(places, extra.category ?? "", account),
                ...(taxed.has(extra.category ?? "") ? { tax: priceList.tax } : {}),
              },
            ]),
            extra.counterparty ?? null,
            extra.memo ?? null,
          ],
    });
  };
  for (const start of months) {
    const end = monthEnd(start);
    const days = Number(end.slice(8, 10));
    const factor = season(Number(start.slice(5, 7)));
    const dateIn = () => addDays(start, random.int(0, days - 1));
    const sales = Math.round(random.int(26, 36) * factor);
    for (let i = 0; i < sales; i++) {
      const lrd = random.chance(0.3);
      entry(
        "in",
        dateIn(),
        lrd ? "mobile" : random.chance(0.6) ? "cash" : "bank",
        lrd ? random.int(60, 700) * 10_000 : random.int(8, 90) * 1_000,
        {
          category: "Sales",
          counterparty: random.chance(0.4) ? random.pick(customers).id : undefined,
          memo: random.pick([
            "Shop sales",
            "Wholesale order",
            "Market day sales",
            "Delivery and sale",
          ]),
        },
      );
    }
    for (let i = 0; i < random.int(1, 3); i++) {
      entry("in", dateIn(), "bank", random.int(15, 60) * 1_000, {
        category: "Delivery fees",
        counterparty: random.pick(customers).id,
        memo: "Delivery service",
      });
    }
    entry("out", addDays(start, random.int(0, 2)), "bank", 120_000, {
      category: "Rent",
      memo: "Shop and store rent",
      by: accountant,
    });
    entry("out", addDays(start, random.int(8, 14)), "mobile", random.int(25, 45) * 100_000, {
      category: "Electricity and water",
      memo: "Electricity and water",
    });
    for (let i = 0; i < random.int(5, 9); i++) {
      const lrd = random.chance(0.5);
      entry(
        "out",
        dateIn(),
        lrd ? "mobile" : "cash",
        lrd ? random.int(10, 60) * 10_000 : random.int(10, 60) * 100,
        {
          category: "Transport and travel",
          memo: random.pick(["Fuel", "Taxi to market", "Truck hire", "Motorbike delivery"]),
        },
      );
    }
    for (let i = 0; i < random.int(2, 4); i++) {
      entry("out", dateIn(), "cash", random.int(20, 150) * 100, {
        category: "Office supplies",
        counterparty: random.chance(0.5) ? random.pick(vendors).id : undefined,
        memo: random.pick(["Packaging", "Cleaning materials", "Stationery"]),
      });
    }
    for (let i = 0; i < random.int(2, 4); i++) {
      entry("out", dateIn(), "bank", Math.round(random.int(40, 150) * 1_000 * factor), {
        category: "Cost of goods sold",
        counterparty: random.pick(vendors).id,
        memo: "Stock for resale",
        by: accountant,
      });
    }
    if (random.chance(0.4)) {
      entry("out", dateIn(), "mobile", random.int(5, 25) * 100_000, {
        category: "Marketing",
        memo: random.pick(["Radio advert", "Flyers", "Banner printing"]),
      });
    }
    entry("out", end, "bank", random.int(5, 15) * 100, {
      category: "Bank and mobile money fees",
      memo: "Monthly charges",
      by: accountant,
    });
    // Most of the cash of each week goes to the bank.
    let from = start;
    for (const week of [7, 14, 21, 28]) {
      const to = addDays(start, Math.min(week, days - 1));
      const cash = entries
        .filter((e) => e.kind === "in" && e.values[3] === accounts.cash)
        .filter((e) => String(e.values[2]) >= from && String(e.values[2]) < to)
        .reduce((sum, e) => sum + Number(e.values[4]), 0);
      from = to;
      const deposit = Math.floor((cash * 0.85) / 10_000) * 10_000;
      if (deposit > 0)
        entry("transfer", to, "cash", deposit, {
          to: "bank",
          memo: "Cash deposited at the bank",
          by: accountant,
        });
    }
  }
  // In the order of the days, a hundred at a time.
  const dayOf = (e: Entry) => String(e.kind === "transfer" ? e.values[1] : e.values[2]);
  entries.sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || (a.id < b.id ? -1 : 1));
  for (let i = 0; i < entries.length; i += 100)
    await Promise.all(
      entries
        .slice(i, i + 100)
        .map((e) =>
          tx.unsafe(
            `select set_config('request.jwt.claims', $1, true), ${
              e.kind === "transfer"
                ? `${s}.move_money($2, $3, $4, $5, $6, $7)`
                : `${s}.record_money($2, $3, $4, $5, $6, $7::text::jsonb, $8, $9)`
            }`,
            [JSON.stringify({ sub: e.by, role: "authenticated" }), ...e.values] as never[],
          ),
        ),
    );
  await tx`select set_config('request.jwt.claims', '', true)`;

  // Two mistakes cancelled, so visitors see how that looks.
  for (const e of entries.filter((x) => x.kind === "out" && x.by === staff).slice(-2))
    await tx.unsafe(`select ${s}.cancel_money($1, 'Entered twice')`, [e.id]);

  // Employees and pay components.
  const employees: Row[] = [];
  for (let i = 0; i < 12; i++) {
    const p = person(random);
    const lrd = i >= 8;
    employees.push({
      id: randomUUID(),
      first_name: p.firstName,
      last_name: p.lastName,
      employee_number: `EMP-${String(i + 1).padStart(3, "0")}`,
      position: random.pick(
        lrd
          ? ["Driver", "Store keeper", "Cleaner"]
          : ["Sales assistant", "Cashier", "Store supervisor", "Delivery lead"],
      ),
      department: lrd ? "Deliveries" : i % 3 === 2 ? "Duala" : "Randall Street",
      branch_id: lrd ? places.deliveries : i % 3 === 2 ? places.duala : places.main,
      start_date: addDays(monthStart(24), random.int(0, 180)),
      base_salary_minor: lrd ? random.int(45, 75) * 100_000 : random.int(30, 70) * 1_000,
      currency: lrd ? "LRD" : "USD",
      payment_method: lrd ? "mobile_money" : random.pick(["bank", "mobile_money"]),
      bank_or_wallet_ref: lrd
        ? `0886 ${random.int(100, 999)} ${random.int(100, 999)}`
        : `ACC-${random.int(100000, 999999)}`,
      tax_number: String(500_012_340 + i * 137),
      // One is still missing, as in a real business.
      social_number: i === 11 ? null : `NS-${20_418 + i * 53}`,
      user_id: null,
    });
  }
  // The supervisor's name is fixed so the demo reads naturally.
  Object.assign(employees[0] ?? {}, {
    first_name: "Korpo",
    last_name: "Wleh",
    position: "Store supervisor",
  });
  // Who signs in to the demo as Staff, and somebody who is paid for each hour.
  Object.assign(employees[1] ?? {}, {
    first_name: "Fatu",
    last_name: "Kamara",
    position: "Sales assistant",
    user_id: staff,
  });
  const technician = randomUUID();
  await insert(ctx, "employees", employees);
  await insert(ctx, "employees", [
    {
      id: technician,
      first_name: "Moses",
      last_name: "Dahn",
      employee_number: "EMP-013",
      position: "Technician",
      department: "Repairs",
      branch_id: places.repairs,
      start_date: monthStart(2),
      base_salary_minor: 450,
      currency: "USD",
      pay_by: "hour",
      hourly_from: monthStart(2),
      payment_method: "mobile_money",
      bank_or_wallet_ref: "0770 418 226",
      tax_number: "500014121",
      social_number: "NS-21054",
    },
  ]);
  await seedHours(ctx, {
    accountant,
    places,
    technician,
    staff,
    from: monthStart(2),
  });
  const components = { transport: randomUUID(), housing: randomUUID(), pension: randomUUID() };
  await insert(ctx, "pay_components", [
    {
      id: components.transport,
      name: "Transport allowance",
      kind: "allowance",
      calc: "fixed",
      default_value: 5_000,
    },
    {
      id: components.housing,
      name: "Housing allowance",
      kind: "allowance",
      calc: "percent_of_base",
      default_value: 10,
    },
    {
      id: components.pension,
      name: "Pension (staff scheme)",
      kind: "deduction",
      calc: "percent_of_base",
      default_value: 3,
    },
  ]);
  await insert(
    ctx,
    "employee_components",
    employees.flatMap((e, i) => [
      // LRD salaries get the transport allowance in LRD.
      {
        employee_id: String(e.id),
        pay_component_id: components.transport,
        value: e.currency === "LRD" ? 500_000 : null,
      },
      { employee_id: String(e.id), pay_component_id: components.pension, value: null },
      ...(i < 2
        ? [{ employee_id: String(e.id), pay_component_id: components.housing, value: null }]
        : []),
    ]),
  );

  // Twelve monthly runs, approved and paid by the Owner at the end of each month.
  await seedPayroll(ctx, {
    owner,
    employees: employees.map((e) => ({ id: String(e.id), currency: String(e.currency) })),
    accounts: { USD: accounts.bank, LRD: accounts.mobile },
    months: Array.from({ length: 12 }, (_v, n) => monthStart(12 - n)).map((from) => ({
      from,
      to: monthEnd(from),
    })),
  });

  // Fifty invoices over a year. The older ones are paid; one customer always pays late.
  const slow = customers.find((c) => c.name === "Duala Market Women Group");
  const issueDays = Array.from({ length: 50 }, () => addDays(today, -random.int(3, 360))).sort();
  for (const [i, issued] of issueDays.entries()) {
    const id = randomUUID();
    const customer = i % 8 === 3 && slow ? slow : random.pick(customers);
    const old = issued < addDays(today, -75);
    const state = old
      ? i % 17 === 5
        ? "void"
        : "paid"
      : random.weighted([
          ["paid", 4],
          ["partial", 3],
          ["unpaid", 4],
        ] as const);
    const lines = random
      .shuffle(priceList.items)
      .slice(0, random.int(1, 3))
      .map((item) => ({
        item: item.id,
        description: item.name,
        price: item.price,
        quantity: random.int(1, 12),
        tax: priceList.tax,
        branch: i % 4 === 3 ? places.duala : places.main,
      }));
    await tx.unsafe(
      `select ${s}.save_sales_invoice($1, $2, 'USD', $3, 'Payment by bank transfer or mobile money.', $4::text::jsonb)`,
      [id, customer.id, addDays(issued, 30), JSON.stringify(lines)],
    );
    await tx.unsafe(`select ${s}.issue_sales_invoice($1, $2)`, [id, issued]);
    if (state === "void") {
      await tx.unsafe(`select ${s}.cancel_sales_invoice($1, 'Issued to the wrong customer')`, [id]);
      continue;
    }
    if (state === "unpaid") continue;
    const [made] = await tx.unsafe<{ total: number }[]>(
      `select total_minor::float8 as total from ${s}.sales_invoices where id = $1`,
      [id],
    );
    const total = made?.total ?? 0;
    const paidOn = addDays(issued, customer === slow ? random.int(50, 70) : random.int(2, 25));
    const amount =
      state === "paid" ? total : Math.round((total * random.int(30, 70)) / 100 / 100) * 100;
    await tx.unsafe(`select * from ${s}.record_sales_payment($1, $2, $3, $4, $5, $6, $7)`, [
      randomUUID(),
      id,
      amount,
      random.pick(["bank", "mobile_money", "cash"]),
      accounts.bank,
      paidOn > today ? today : paidOn,
      random.chance(0.5) ? `TRX${random.int(100_000, 999_999)}` : null,
    ]);
  }
  await seedSelling(ctx, {
    owner,
    accountant,
    customers,
    bank: accounts.bank,
    ...priceList,
  });

  await seedProjects(ctx, {
    accountant,
    places,
    vendors,
    customers,
    bank: accounts.bank,
    cash: accounts.cash,
    tax: priceList.tax,
    sales: cat("Sales"),
    cat,
  });
  await seedStock(ctx, {
    owner,
    accountant,
    staff,
    vendors,
    customers,
    bank: accounts.bank,
    tax: priceList.tax,
    sales: cat("Sales"),
    branch: places.main,
  });
  await seedBuying(ctx, { accountant, vendors, customers, bank: accounts.bank, cat });
  await seedShopDays(ctx, {
    accountant,
    sales: cat("Sales"),
    cash: accounts.cash,
    bank: accounts.bank,
    tax: priceList.tax,
    branch: places.duala,
  });
  await seedThings(ctx, { accountant, ...accounts });
  await seedGrants(ctx, {
    accountant,
    bank: accounts.bank,
    mobile: accounts.mobile,
    cat,
    month: monthStart,
  });

  // The accountant valued the foreign money of every month but the last one, which still waits.
  await asUser(ctx, accountant, async () => {
    const waiting = await tx.unsafe<{ month: string }[]>(
      `select month::text from ${s}.months_to_value()`,
    );
    for (const { month } of waiting.slice(0, -1))
      await tx.unsafe(`select ${s}.value_month($1)`, [month]);
  });
  await seedPaying(ctx, {
    owner,
    accountant,
    vendors,
    employees: employees.map((e) => ({
      id: String(e.id),
      name: `${String(e.first_name)} ${String(e.last_name)}`,
      kind: String(e.payment_method),
      number: String(e.bank_or_wallet_ref),
    })),
    bank: accounts.bank,
    cat,
  });
  const month = (back: number) => ({ from: monthStart(back), to: monthEnd(monthStart(back)) });
  await seedKeptTax(ctx, { accountant, vendors, bank: accounts.bank, cat, insured: month(5) });
  // After every entry of an older month, so that no return changes after it was handed in.
  await seedReturns(ctx, { accountant, bank: accounts.bank });
  await seedBank(ctx, {
    accountant,
    bank: accounts.bank,
    mobile: accounts.mobile,
    cash: accounts.cash,
    cat,
    months: [month(3), month(2), month(1)],
  });
  await seedClosing(ctx, { accountant, cat, months: [month(3), month(2)] });
  await seedPlans(ctx, {
    owner,
    accountant,
    bank: accounts.bank,
    cat,
    year: { from: month(12).from, to: month(1).to },
  });

  // Both sides of every entry are checked now, so the rebuild can go on changing tables.
  await tx.unsafe("set constraints all immediate");
  await tx.unsafe("set constraints all deferred");
}

/** Which part of the business an everyday entry is for; costs of all of it have none. */
function branchOf(p: Places, category: string, account: string): string | null {
  if (category === "Delivery fees" || category === "Transport and travel") return p.deliveries;
  if (category === "Electricity and water") return p.duala;
  if (category === "Marketing" || category === "Bank and mobile money fees") return null;
  return category === "Sales" && account === "mobile" ? p.duala : p.main;
}

type PriceList = {
  tax: string;
  items: { id: string; name: string; price: number; code: string }[];
};

/** What the business sells and its tax: everything it sold in these months has them. */
async function seedPriceList(ctx: SeedContext, owner: string, sales: string): Promise<PriceList> {
  const { tx, schema: s } = ctx;
  const tax = randomUUID();
  const items = ITEMS.map(([name, price], i) => ({
    id: randomUUID(),
    name,
    price,
    code: `A${i + 1}`,
  }));
  await asUser(ctx, owner, async () => {
    await tx.unsafe(`select ${s}.save_tax($1, 'Sales tax', 10, null)`, [tax]);
    for (const i of items)
      await tx.unsafe(`select ${s}.save_item($1, $2, $3, null, 'USD', $4, $5, $6, true)`, [
        i.id,
        i.name,
        i.code,
        i.price,
        tax,
        sales,
      ]);
  });
  return { tax, items };
}

/**
 * The point of sale of a second shop. It sends its totals every day; yesterday sold something new,
 * so that day waits until the accountant says where it belongs.
 */
async function seedShopDays(
  ctx: SeedContext,
  use: {
    accountant: string;
    sales: string;
    cash: string;
    bank: string;
    tax: string;
    branch: string;
  },
): Promise<void> {
  const { random, tx, schema: s } = ctx;
  const today = day();
  const days = Array.from({ length: 24 }, (_v, i) => addDays(today, i - 24)).filter(
    // Closed on Sundays.
    (d, i, all) => i === all.length - 1 || new Date(`${d}T00:00:00Z`).getUTCDay() !== 0,
  );
  for (const [i, d] of days.entries()) {
    const sales = [
      ["Groceries", random.int(120, 260)],
      ["Drinks", random.int(40, 90)],
      ["Household", random.int(30, 80)],
      ...(i === days.length - 1 ? [["Phone cards", random.int(20, 40)] as const] : []),
    ].map(([group, dollars]) => {
      const net = Number(dollars) * 100;
      return { group, net_minor: net, tax_code: "ST", tax_minor: net / 10 };
    });
    const total = sales.reduce((sum, l) => sum + l.net_minor + l.tax_minor, 0);
    const card = Math.round(total * 0.35);
    const message = {
      version: 1,
      system: "pos",
      shop: "duala",
      shop_name: "Duala branch",
      day: d,
      revision: 1,
      currency: "USD",
      sales,
      received: [
        { way: "cash", name: "Till 1", amount_minor: total - card },
        { way: "card", name: "Card reader", amount_minor: card },
      ],
      cash_difference_minor: random.chance(0.2) ? -random.int(1, 6) * 25 : 0,
    };
    await tx.unsafe(`select ${s}.receive_day($1::text::jsonb)`, [JSON.stringify(message)]);
    if (i > 0) continue;
    const [shop] = await tx.unsafe<{ id: string }[]>(`select id from ${s}.day_shops`);
    const places = [
      ...sales.map((l) => ({ kind: "group", code: l.group, account: use.sales })),
      { kind: "way", code: "cash:Till 1", account: use.cash },
      { kind: "way", code: "card:Card reader", account: use.bank },
      { kind: "tax", code: "ST", tax: use.tax },
    ];
    await asUser(ctx, use.accountant, () =>
      tx.unsafe(`select ${s}.set_shop_branch($1, $2)`, [shop?.id ?? "", use.branch]),
    );
    await asUser(ctx, use.accountant, () =>
      tx.unsafe(`select ${s}.place_day_names($1, $2::text::jsonb)`, [
        shop?.id ?? "",
        JSON.stringify(places),
      ]),
    );
  }
}

/**
 * What shows the rest of selling: a price list with a tax, quotes in every state, a draft, a
 * credit note, a deposit, and how customers pay.
 */
async function seedSelling(
  ctx: SeedContext,
  use: {
    owner: string;
    accountant: string;
    customers: { id: string }[];
    bank: string;
  } & PriceList,
): Promise<void> {
  const { random, tx, schema: s } = ctx;
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const call = (fn: string, args: unknown[]) =>
    tx.unsafe(
      `select ${s}.${fn}(${args.map((a, i) => `$${i + 1}${Array.isArray(a) ? "::text::jsonb" : ""}`).join(", ")})`,
      args.map((a) => (Array.isArray(a) ? JSON.stringify(a) : a)) as never[],
    );
  const { tax, items } = use;
  await asUser(ctx, use.owner, async () => {
    await tx.unsafe(`select ${s}.save_document_look($1::text::jsonb)`, [
      JSON.stringify({
        layout: "band",
        color: "#0f5257",
        invoice_words: "Thank you for buying from us.",
        receipt_words: "Thank you.",
      }),
    ]);
  });
  // Two ways to pay that a second person confirmed, and one that still waits for the accountant.
  const ways = [
    ["bank", "Sample Bank Liberia", "00-000-000300", "Randall Street branch"],
    ["mobile_money", "Mobile money", "0770 000 300", null],
    ["mobile_money", "Second mobile money", "0880 000 300", null],
  ] as const;
  for (const [i, [kind, company, number, note]] of ways.entries()) {
    const id = randomUUID();
    await insert(ctx, "pay_details", [
      {
        id,
        kind,
        company,
        number,
        note,
        holder: DEMOS.finance.orgName,
        created_by: use.owner,
      },
    ]);
    if (i < 2) await asUser(ctx, use.accountant, () => call("confirm_pay_detail", [id]));
  }

  const line = (n: number, quantity: number, more: Row = {}): Row => {
    const item = items[n % items.length];
    if (!item) throw new Error("The demo needs its price list.");
    return { item: item.id, description: item.name, price: item.price, quantity, tax, ...more };
  };
  const customer = (n: number) => use.customers[n % use.customers.length]?.id ?? "";

  // Quotes: one nobody answered in time, one that waits, one of each answer, one not finished.
  const quotes = [
    { sent: 45, until: 15 },
    { sent: 3, until: -14 },
    { sent: 12, until: -10, answer: true },
    { sent: 20, until: -5, answer: false },
    { sent: null, until: -30 },
  ];
  for (const [i, q] of quotes.entries()) {
    const id = randomUUID();
    await call("save_quote", [
      id,
      customer(i + 3),
      "USD",
      ago(q.until),
      null,
      [line(i, random.int(2, 10)), line(i + 3, random.int(1, 5), { discount: i === 1 ? 5 : 0 })],
    ]);
    if (q.sent === null) continue;
    await call("send_quote", [id, ago(q.sent)]);
    if (q.answer !== undefined) await call("answer_quote", [id, q.answer]);
  }

  const sell = async (n: number, back: number | null, lines: Row[]) => {
    const id = randomUUID();
    const from = ago(back ?? 0);
    await call("save_sales_invoice", [id, customer(n), "USD", addDays(from, 30), null, lines]);
    if (back !== null) await call("issue_sales_invoice", [id, from]);
    return id;
  };
  // Late since almost two months, one that is not finished, one that is due soon.
  await sell(0, 85, [line(2, 40), line(5, 1)]);
  await sell(1, null, [line(6, 12)]);
  await sell(2, 28, [line(0, 6), line(1, 2)]);
  // Paid, and then two bags came back: the customer has credit.
  const back = await sell(5, 40, [line(0, 10), line(5, 1)]);
  const [paid] = await tx.unsafe<{ total: number; first: string }[]>(
    `select i.total_minor::float8 as total, l.id as first from ${s}.sales_invoices i
     join ${s}.sales_lines l on l.invoice_id = i.id and l.line_no = 1 where i.id = $1`,
    [back],
  );
  if (!paid) throw new Error("The demo needs its invoice with a credit note.");
  const use1 = [{ invoice: back, amount: paid.total }];
  const receive = (n: number, amount: number, date: string, uses: Row[], reference: string) =>
    call("receive_customer_money", [
      randomUUID(),
      customer(n),
      amount,
      "bank",
      use.bank,
      date,
      uses,
      reference,
    ]);
  await receive(5, paid.total, ago(30), use1, "TRX100200");
  await asUser(ctx, use.accountant, () =>
    call("credit_invoice", [
      randomUUID(),
      back,
      ago(22),
      "Two bags were wet",
      [{ line: paid.first, quantity: 2 }],
    ]),
  );
  // A deposit for an order that is not delivered yet.
  await receive(7, 25_000, ago(6), [], "TRX100300");
}

/**
 * A tax return every month: the older ones are handed in and paid, and the one of last month waits
 * for the accountant. It is never late: it may be handed in until the end of this month.
 */
async function seedReturns(
  ctx: SeedContext,
  use: { accountant: string; bank: string },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  await asUser(ctx, use.accountant, async () => {
    await tx.unsafe(
      `select ${s}.save_tax_setup(1, 1, min(entry_date), 'USD', 31, 'carry') from ${s}.tax_lines where tax_minor <> 0`,
    );
    for (;;) {
      const [next] = await tx.unsafe<{ to: string }[]>(
        `select to_date::text as to from ${s}.next_tax_period()`,
      );
      if (!next || next.to >= monthStart(1)) return;
      const id = randomUUID();
      const filed = addDays(next.to, 12);
      await tx.unsafe(`select ${s}.file_tax_return($1, $2::text::jsonb)`, [
        id,
        JSON.stringify({ to: next.to, filed_on: filed, reference: `TR-${next.to.slice(0, 7)}` }),
      ]);
      const [made] = await tx.unsafe<{ due: number }[]>(
        `select due_minor::float8 as due from ${s}.tax_returns where id = $1`,
        [id],
      );
      if (made?.due)
        await tx.unsafe(`select ${s}.pay_tax($1, $2, $3, $4, $5, $6)`, [
          randomUUID(),
          id,
          use.bank,
          made.due,
          filed > today ? today : filed,
          "TRX100400",
        ]);
    }
  });
}
