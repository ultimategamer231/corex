// The figures of the home pages (packages/db/finance/migrations/0005_home.sql), worked out by
// hand for a small business on Friday 15 January 2027.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness } from "./finance-helpers.ts";

type Home = {
  today: string;
  months: { month: string; in: number; out: number; have: number }[];
  owed: { total: number; parts: number[] };
  latest: { name: string; base: number; late: number; invoices: number; invoice: string }[];
  owe: { total: number; late: number };
  next: { name: string; base: number; due_date: string }[];
};
type Work = {
  late: { count: number; base: number };
  drafts: number;
  bills: { late: number; late_base: number; soon: number; soon_base: number };
  bill_drafts: number;
  reminders: number;
  failed: number;
  stuck: number;
  messages: number;
  payrolls: { month: string; status: string; people: number }[];
};

let b: Business;
let first = "";
let oldest = "";

beforeAll(async () => {
  b = await openBusiness("finhome");
  const account = (name: string, type: string, currency: string, opening: number) =>
    b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      name,
      type,
      currency,
      opening,
      "2026-01-01",
      currency === "USD" ? null : 200,
      currency !== "USD",
    ]);
  // 100.00 in cash, and L$20,000.00 at 200 for a dollar, which is another 100.00.
  const cash = await account("Cash box", "cash", "USD", 10_000);
  const mobile = await account("Mobile money", "mobile_money", "USD", 0);
  const bank = await account("Bank LRD", "bank", "LRD", 2_000_000);
  const sales = await b.account("sales");
  const rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);

  const money = async (
    kind: "in" | "out",
    date: string,
    on: string,
    amount: number,
    lrd = false,
  ) => {
    const id = randomUUID();
    await b.as("accountant", (tx) =>
      tx.unsafe(
        `select ${b.s}.record_money($1, $2, $3, $4, $5, $6::text::jsonb, null, null, null, $7, $8)`,
        [
          id,
          kind,
          date,
          on,
          amount,
          JSON.stringify([{ account: kind === "in" ? sales : rent, amount }]),
          lrd ? 200 : null,
          lrd,
        ],
      ),
    );
    return id;
  };
  await money("in", "2026-07-20", cash, 3_000); // before the six months
  await money("in", "2026-08-10", cash, 5_000);
  await money("out", "2026-09-05", cash, 2_000);
  const wrong = await money("out", "2026-10-03", cash, 1_500);
  await b.call("accountant", "cancel_money", [wrong, "Entered twice"]);
  await b.call("accountant", "move_money", [randomUUID(), "2026-11-02", cash, mobile, 4_000]);
  await money("out", "2026-12-10", bank, 200_000, true); // L$2,000.00 is 10.00

  const customer = (name: string) =>
    b.value(`insert into {s}.counterparties (name, type) values ($1, 'customer') returning id`, [
      name,
    ]);
  const kollie = await customer("Kollie Supermarket");
  const ganta = await customer("Ganta Clinic");
  const invoice = async (o: {
    to: string;
    price: number;
    date?: string;
    due: string | null;
    lrd?: boolean;
  }) => {
    const id = randomUUID();
    await b.as("accountant", (tx) =>
      tx.unsafe(`select ${b.s}.save_sales_invoice($1, $2, $3, $4, null, $5::text::jsonb)`, [
        id,
        o.to,
        o.lrd ? "LRD" : "USD",
        o.due,
        JSON.stringify([{ description: "Goods", quantity: "1", price: o.price }]),
      ]),
    );
    if (o.date)
      await b.call("accountant", "issue_sales_invoice", [
        id,
        o.date,
        o.lrd ? 200 : null,
        Boolean(o.lrd),
      ]);
    return id;
  };
  first = await invoice({ to: kollie, price: 10_000, date: "2026-12-20", due: "2027-01-05" });
  oldest = await invoice({ to: kollie, price: 6_000, date: "2026-10-01", due: "2026-10-10" });
  await invoice({ to: ganta, price: 800_000, date: "2026-11-01", due: "2026-12-01", lrd: true });
  await invoice({ to: ganta, price: 3_000, date: "2027-01-10", due: "2027-02-01" });
  await invoice({ to: ganta, price: 500, date: "2027-01-10", due: null });
  await invoice({ to: ganta, price: 9_900, due: null }); // not sent yet
  // A quarter of the first invoice is paid.
  await b.as("accountant", (tx) =>
    tx.unsafe(
      `select * from ${b.s}.record_sales_payment($1, $2, 2500, 'cash', $3, '2027-01-04', null, null, false)`,
      [randomUUID(), first, cash],
    ),
  );
});
afterAll(() => b.close());

describe("the owner's home", () => {
  it("adds up what came in, went out and was there at the end of each month", async () => {
    const home = await b.call<Home>("owner", "owner_home", []);
    expect(home.today).toBe("2027-01-15");
    // The 15.00 that was entered twice is taken back in its own month, which is still open, and
    // money that moved between two own accounts is neither in nor out.
    expect(home.months).toEqual([
      { month: "2026-08-01", in: 5_000, out: 0, have: 28_000 },
      { month: "2026-09-01", in: 0, out: 2_000, have: 26_000 },
      { month: "2026-10-01", in: 0, out: 0, have: 26_000 },
      { month: "2026-11-01", in: 0, out: 0, have: 26_000 },
      { month: "2026-12-01", in: 0, out: 1_000, have: 25_000 },
      { month: "2027-01-01", in: 2_500, out: 0, have: 27_500 },
    ]);
    const have = await b.value(`select sum(base_minor)::text from {s}.account_balances`);
    expect(home.months.at(-1)?.have).toBe(Number(have));
  });

  it("splits what customers owe by how late it is, in the main currency", async () => {
    const home = await b.call<Home>("owner", "owner_home", []);
    expect(home.owed).toEqual({ total: 21_000, parts: [3_500, 7_500, 4_000, 6_000] });
    const booked = await b.value(
      `select sum(base_debit_minor - base_credit_minor)::text from {s}.journal_lines where account_id = $1`,
      [await b.account("customers")],
    );
    expect(Number(booked)).toBe(21_000);
    expect(home.latest).toMatchObject([
      { name: "Kollie Supermarket", base: 13_500, late: 97, invoices: 2, invoice: oldest },
      { name: "Ganta Clinic", base: 4_000, late: 45, invoices: 1 },
    ]);
  });

  it("asks for as many months as wanted, never none or hundreds", async () => {
    const months = async (n: number) =>
      (await b.call<Home>("owner", "owner_home", [n])).months.length;
    expect(await months(1)).toBe(1);
    expect(await months(0)).toBe(1);
    expect(await months(12)).toBe(12);
    expect(await months(999)).toBe(24);
  });
});

describe("what waits", () => {
  it("counts late invoices, drafts and payrolls that are not paid", async () => {
    await b.rows(`insert into {s}.payroll_runs (period_month) values ('2026-12-01')`);
    expect(await b.call<Work>("accountant", "waiting_work", [])).toMatchObject({
      late: { count: 3, base: 17_500 },
      drafts: 1,
      payrolls: [{ month: "2026-12-01", status: "draft", people: 0 }],
    });
  });

  it("tells Staff and strangers nothing", async () => {
    for (const who of ["staff", "outsider"] as const) {
      const home = await b.call<Home>(who, "owner_home", []);
      expect(
        home.months.every((m) => m.in === 0 && m.out === 0 && m.have === 0),
        who,
      ).toBe(true);
      expect(home.owed.total, who).toBe(0);
      expect(home.latest, who).toEqual([]);
      expect(home.owe, who).toEqual({ total: 0, late: 0 });
      expect(home.next, who).toEqual([]);
      expect(await b.call<Work>(who, "waiting_work", []), who).toEqual({
        late: { count: 0, base: 0 },
        drafts: 0,
        bills: { late: 0, late_base: 0, soon: 0, soon_base: 0 },
        bill_drafts: 0,
        reminders: 0,
        failed: 0,
        stuck: 0,
        messages: 0,
        pay_details: 0,
        payees: 0,
        payroll_dues: { late: 0, late_base: 0, soon: 0, soon_base: 0 },
        kept_tax: { late: 0, late_base: 0, soon: 0, soon_base: 0 },
        loans: { late: 0, late_base: 0, soon: 0, soon_base: 0 },
        expenses: { others: 0, mine: 0 },
        hours: 0,
        grants: { report: 0, late: 0, ending: 0, short: 0 },
        // Not even how many: the shelf is for those who keep it.
        stock: null,
        runs: { waiting: 0, returned: 0, approved: 0 },
        payrolls: [],
        values: [],
        staff: { people: 0, base: 0, since: null },
      });
    }
    await expect(
      b.as("staff", (tx) =>
        tx.unsafe(`insert into ${b.s}.open_invoices (id) values (gen_random_uuid())`),
      ),
    ).rejects.toThrow();
  });
});
