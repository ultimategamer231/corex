// Everyday money (docs/finance-plan.md, block F4): FIN-12 corrected entries, FIN-13 starting
// balances, FIN-17 and FIN-63 exchange rates, FIN-72 money given to staff, FIN-83 statements.
// The figures were worked out by hand first; amounts are in the smallest unit.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let rent = "";
let sales = "";

const moneyAccount = (name: string, currency = "USD", type = "cash") =>
  b.call<string>("accountant", "add_money_account", [randomUUID(), name, type, currency]);

type Money = {
  id?: string;
  kind: "in" | "out";
  account: string;
  amount: number;
  date: string;
  rate?: number;
  category?: string;
  who?: Person;
};
async function money(e: Money): Promise<string> {
  const id = e.id ?? randomUUID();
  await b.meanwhile(e.who ?? "accountant", (tx) =>
    tx.unsafe(
      `select ${b.s}.record_money($1, $2, $3, $4, $5, $6::text::jsonb, null, null, null, $7, true)`,
      [
        id,
        e.kind,
        e.date,
        e.account,
        e.amount,
        JSON.stringify([
          { account: e.category ?? (e.kind === "in" ? sales : rent), amount: e.amount },
        ]),
        e.rate ?? null,
      ],
    ),
  );
  return id;
}

type Move = {
  id?: string;
  from: string;
  to: string;
  amount: number;
  arrives?: number | null;
  fee?: number | null;
  date?: string;
  rate?: number;
};
async function move(m: Move, who: Person = "accountant"): Promise<string> {
  const id = m.id ?? randomUUID();
  await b.call(who, "move_money", [
    id,
    m.date ?? "2026-12-01",
    m.from,
    m.to,
    m.amount,
    null,
    m.rate ?? null,
    true,
    m.arrives ?? null,
    m.fee ?? null,
  ]);
  return id;
}

/** What is in an account, in its own currency and in US dollars. */
async function inside(account: string, until = "2100-01-01") {
  const [row] = await b.rows<{ amount: string; base: string }>(
    `select coalesce(sum(debit_minor - credit_minor), 0)::text as amount,
       coalesce(sum(base_debit_minor - base_credit_minor), 0)::text as base
     from {s}.journal_lines where account_id = $1 and entry_date <= $2`,
    [account, until],
  );
  return [Number(row?.amount), Number(row?.base)];
}

const valueMonth = (month: string, rates: Row = {}) =>
  b.meanwhile("accountant", (tx) =>
    tx.unsafe(`select ${b.s}.value_month($1, $2::text::jsonb)`, [month, JSON.stringify(rates)]),
  );

async function invoice(contact: string, amount: number, currency: string, date: string, rate = 1) {
  const id = randomUUID();
  await b.as("accountant", async (tx) => {
    await tx.unsafe(`select ${b.s}.save_sales_invoice($1, $2, $3, null, null, $4::text::jsonb)`, [
      id,
      contact,
      currency,
      JSON.stringify([{ description: "Goods", quantity: "1", price: amount }]),
    ]);
    await tx.unsafe(`select ${b.s}.issue_sales_invoice($1, $2, $3, true)`, [id, date, rate]);
  });
  return id;
}
async function pay(
  invoiceId: string,
  amount: number,
  account: string,
  date: string,
  rate: number | null = null,
) {
  const id = randomUUID();
  await b.as("accountant", (tx) =>
    tx.unsafe(
      `select * from ${b.s}.record_sales_payment($1, $2, $3, 'cash', $4, $5, null, $6, true)`,
      [id, invoiceId, amount, account, date, rate],
    ),
  );
  return id;
}
const contact = (name: string) =>
  b.value(`insert into {s}.counterparties (name, type) values ($1, 'customer') returning id`, [
    name,
  ]);

beforeAll(async () => {
  b = await openBusiness("fin");
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  sales = await b.account("sales");
});
afterAll(() => b.close());

describe("FIN-63 cash in a foreign currency", () => {
  let box = "";
  it("books the difference when the box is empty and at the end of the month", async () => {
    box = await moneyAccount("Box LRD", "LRD");
    await money({ kind: "in", account: box, amount: 10_000_000, date: "2026-11-02", rate: 200 }); // 500.00
    await money({ kind: "in", account: box, amount: 5_000_000, date: "2026-11-09", rate: 190 }); // 263.16
    expect(await inside(box)).toEqual([15_000_000, 76_316]);
    // 833.33 leaves a box that was worth 763.16: a gain of 70.17, on that day.
    await money({ kind: "out", account: box, amount: 15_000_000, date: "2026-11-16", rate: 180 });
    expect(await inside(box)).toEqual([0, 0]);
    const [gain] = await b.rows(
      `select e.entry_date::text as day, e.kind, l.base_credit_minor::int as gain
       from {s}.journal_entries e join {s}.journal_lines l on l.entry_id = e.id
       where e.source_kind = 'value' and l.account_id = $1`,
      [await b.account("exchange")],
    );
    expect(gain).toEqual({ day: "2026-11-16", kind: "settled_rate", gain: 7_017 });

    await money({ kind: "in", account: box, amount: 4_000_000, date: "2026-11-23", rate: 185 }); // 216.22
    expect(await b.rows(`select * from {s}.months_to_value()`)).toMatchObject([
      { currencies: ["LRD"] },
      { currencies: ["LRD"] },
    ]);
    await valueMonth("2026-11-01", { LRD: { rate: 175, divides: true } });
    expect(await inside(box, "2026-11-30")).toEqual([4_000_000, 22_857]);
    expect(await b.rows(`select month::text from {s}.months_to_value()`)).toEqual([
      { month: "2026-12-01" },
    ]);
  });

  it("values the month again when an entry arrives late, and adds nothing when asked twice", async () => {
    await money({ kind: "in", account: box, amount: 1_000_000, date: "2026-11-10", rate: 190 }); // 52.63
    expect(await inside(box, "2026-11-30")).toEqual([5_000_000, 28_571]);
    const entries = () => b.value<number>(`select count(*)::int from {s}.journal_entries`);
    const before = await entries();
    await valueMonth("2026-11-01");
    expect(await entries()).toBe(before);

    // 294.12 leaves a box worth 285.71.
    await money({ kind: "out", account: box, amount: 5_000_000, date: "2026-12-10", rate: 170 });
    expect(await inside(box)).toEqual([0, 0]);
  });

  it("is right when entries and the end of the month come at the same moment", async () => {
    const other = await moneyAccount("Second box LRD", "LRD");
    await Promise.all([
      ...Array.from({ length: 8 }, (_x, i) =>
        money({
          kind: i % 3 === 2 ? "out" : "in",
          account: other,
          amount: 700_000 + i * 1_111,
          date: `2026-11-0${i + 1}`,
          rate: 180 + i,
        }),
      ),
      valueMonth("2026-11-01"),
      valueMonth("2026-11-01"),
    ]);
    const [amount = 0, base] = await inside(other, "2026-11-30");
    expect(amount).toBe(6 * 700_000 + (0 + 1 + 3 + 4 + 6 + 7) * 1_111 - 2 * 700_000 - 7 * 1_111);
    expect(base).toBe(Math.round(amount / 175));
  });

  it("waits for the end of the month, for a rate, and for the office", async () => {
    await expect(valueMonth("2027-01-01")).rejects.toThrow(/not over yet/);
    await expect(b.call("staff", "value_month", ["2026-12-01"])).rejects.toThrow(/role/);
    await expect(b.call("auditor", "value_month", ["2026-12-01"])).rejects.toThrow(/role/);
    await expect(valueMonth("2026-12-01", { LRD: { rate: 0 } })).rejects.toThrow(
      /greater than zero/,
    );
    const euros = await moneyAccount("Box EUR", "EUR");
    await money({ kind: "in", account: euros, amount: 10_000, date: "2026-12-05", rate: 0.9 });
    await expect(valueMonth("2026-12-01")).rejects.toThrow(/Enter the exchange rate from EUR/);
    await valueMonth("2026-12-01", { EUR: { rate: 1.2, divides: false } });
    expect(await inside(euros)).toEqual([10_000, 12_000]);
  });
});

describe("FIN-17 open invoices in a foreign currency", () => {
  it("books gains by hand's example, with payments at different rates and one that came late", async () => {
    const bank = await moneyAccount("Bank LRD", "LRD", "bank");
    const customer = await contact("Red Light Traders");
    const customers = await b.account("customers");
    const open = async (until?: string) => {
      const [row] = await b.rows<{ amount: number; base: number }>(
        `select sum(debit_minor - credit_minor)::int as amount,
           sum(base_debit_minor - base_credit_minor)::int as base
         from {s}.journal_lines where account_id = $1 and document_id = $2 and entry_date <= $3`,
        [customers, id, until ?? "2100-01-01"],
      );
      return [row?.amount, row?.base];
    };
    const id = await invoice(customer, 10_000_000, "LRD", "2026-11-05", 200); // 500.00
    await pay(id, 3_000_000, bank, "2026-11-12", 190); // 157.89 for 150.00
    // November was valued before (at 175), so this invoice follows at once: 70,000 are 400.00.
    expect(await open("2026-11-30")).toEqual([7_000_000, 40_000]);
    expect(await open("2026-12-01")).toEqual([7_000_000, 35_000]);
    await pay(id, 1_000_000, bank, "2026-11-20", 185); // late: 54.05 for 50.00
    expect(await open("2026-11-30")).toEqual([6_000_000, 34_286]);
    expect(await open("2026-12-01")).toEqual([6_000_000, 30_000]);
    await pay(id, 4_000_000, bank, "2027-01-03", 180); // 222.22 for 200.00
    await pay(id, 2_000_000, bank, "2027-01-10", 170); // 117.65 for 100.00
    expect(await open()).toEqual([0, 0]);
    const gain = await b.value<number>(
      `select sum(l.base_credit_minor - l.base_debit_minor)::int from {s}.journal_lines l
       where l.account_id = $1 and l.entry_id in
         (select entry_id from {s}.journal_lines where document_id = $2)`,
      [await b.account("exchange"), id],
    );
    // 551.81 came in for an invoice of 500.00.
    expect(gain).toBe(5_181);
  });
});

describe("transfers between two currencies", () => {
  it("keeps both amounts as they were counted, and the value of the dollar side", async () => {
    const usd = await moneyAccount("Till USD");
    const lrd = await moneyAccount("Till LRD", "LRD");
    await money({ kind: "in", account: usd, amount: 50_000, date: "2027-01-02" });
    await move({ from: usd, to: lrd, amount: 10_000, arrives: 1_890_000, date: "2027-01-03" });
    expect(await inside(usd)).toEqual([40_000, 40_000]);
    expect(await inside(lrd)).toEqual([1_890_000, 10_000]);
    // 9,500 are given for 50.00, a little more than they were worth.
    await move({ from: lrd, to: usd, amount: 950_000, arrives: 5_000, date: "2027-01-04" });
    expect(await inside(usd)).toEqual([45_000, 45_000]);
    expect(await inside(lrd)).toEqual([940_000, 5_000]);
  });

  it("follows the rate when neither side is the main currency, and takes the fee", async () => {
    const lrd = await b.value(`select id from {s}.accounts where name = 'Till LRD'`);
    const eur = await moneyAccount("Till EUR", "EUR");
    const fees = await b.account("bank_fees");
    // 8,000.00 LRD at 200 are 40.00; the fee of 100.00 LRD is 0.50.
    await move({
      from: lrd,
      to: eur,
      amount: 800_000,
      arrives: 3_500,
      fee: 10_000,
      rate: 200,
      date: "2027-01-05",
    });
    expect(await inside(eur)).toEqual([3_500, 4_000]);
    expect(await inside(lrd)).toEqual([130_000, 950]);
    expect(await inside(fees)).toEqual([10_000, 50]);
  });

  it("refuses what cannot be", async () => {
    const usd = await b.value(`select id from {s}.accounts where name = 'Till USD'`);
    const lrd = await b.value(`select id from {s}.accounts where name = 'Till LRD'`);
    const second = await moneyAccount("Safe USD");
    await expect(move({ from: usd, to: lrd, amount: 100 })).rejects.toThrow(/how much arrived/);
    await expect(move({ from: usd, to: second, amount: 100, arrives: 99 })).rejects.toThrow(/fee/);
    await expect(move({ from: usd, to: second, amount: 100, fee: -1 })).rejects.toThrow(/fee/);
    await expect(move({ from: usd, to: lrd, amount: 100, arrives: 0 })).rejects.toThrow(/zero/);
    const id = await move({ from: usd, to: second, amount: 100, fee: 5 });
    expect(await move({ id, from: usd, to: second, amount: 100, fee: 5 })).toBe(id);
    await expect(move({ id, from: usd, to: second, amount: 100, fee: 6 })).rejects.toThrow(
      /other details/,
    );
    const before = await inside(usd);
    await b.call("accountant", "cancel_money", [id, "Never sent"]);
    expect(await inside(usd)).toEqual(before.map((v) => v + 105));
    expect(await inside(second)).toEqual([0, 0]);
  });
});

describe("FIN-72 money given to staff", () => {
  let till = "";
  const give = (amount: number, o: { user?: string; name?: string; id?: string } = {}) =>
    b.meanwhile("accountant", (tx) =>
      tx.unsafe(`select ${b.s}.give_money($1, '2027-01-08', $2, $3, $4, $5, 'Tyres')`, [
        o.id ?? randomUUID(),
        till,
        amount,
        o.user ?? null,
        o.name ?? null,
      ]),
    );
  const heldBy = (user: string) =>
    b.value(`select id from {s}.accounts where type = 'staff' and holder_id = $1`, [user]);

  beforeAll(async () => {
    till = await moneyAccount("Front till");
    await money({ kind: "in", account: till, amount: 100_000, date: "2027-01-07" });
  });

  it("stays open until receipts and change make the full amount", async () => {
    await give(10_000, { user: b.users.staff });
    const held = await heldBy(b.users.staff);
    expect(await inside(held)).toEqual([10_000, 10_000]);
    const receipt: Money = {
      id: randomUUID(),
      kind: "out",
      account: held,
      amount: 6_025,
      date: "2027-01-09",
      who: "staff",
    };
    // The phone sends each receipt twice, and once more at the same moment.
    await Promise.all([money(receipt), money(receipt), money(receipt)]);
    await money({ kind: "out", account: held, amount: 3_000, date: "2027-01-09", who: "staff" });
    expect(await inside(held)).toEqual([975, 975]);
    await move({ from: held, to: till, amount: 975, date: "2027-01-10" });
    expect(await inside(held)).toEqual([0, 0]);
    expect(await inside(till)).toEqual([90_975, 90_975]);
  });

  it("shows what the business owes when a receipt is over the amount", async () => {
    const held = await heldBy(b.users.staff);
    await give(2_000, { user: b.users.staff });
    await money({ kind: "out", account: held, amount: 2_500, date: "2027-01-09", who: "staff" });
    expect(await inside(held)).toEqual([-500, -500]);
    await give(500, { user: b.users.staff });
    expect(await inside(held)).toEqual([0, 0]);
  });

  it("takes change in another currency, and works for people without an account", async () => {
    const lrd = await moneyAccount("Change LRD", "LRD");
    await Promise.all(
      Array.from({ length: 5 }, (_x, i) =>
        give(1_000, { name: i % 2 ? " emmanuel " : "Emmanuel" }),
      ),
    );
    const people = await b.rows<{ id: string }>(
      `select id from {s}.accounts where lower(holder_name) = 'emmanuel'`,
    );
    expect(people).toHaveLength(1);
    const held = people[0]?.id ?? "";
    await money({ kind: "out", account: held, amount: 4_000, date: "2027-01-09" });
    await move({ from: held, to: lrd, amount: 1_000, arrives: 190_000, date: "2027-01-10" });
    expect(await inside(held)).toEqual([0, 0]);
    expect(await inside(lrd)).toEqual([190_000, 1_000]);
  });

  it("belongs to one person: nobody else of the staff sees or spends it", async () => {
    await give(1_000, { user: b.users.staff });
    const held = await heldBy(b.users.staff);
    const spend = { kind: "out", account: held, amount: 100, date: "2027-01-09" } as const;
    await expect(money({ ...spend, who: "staff2" })).rejects.toThrow(/somebody else/);
    await expect(money({ ...spend, kind: "in", who: "staff" })).rejects.toThrow(
      /Choose a cash box/,
    );
    const seen = (who: Person) =>
      b.as(who, (tx) =>
        tx
          .unsafe<Row[]>(`select id from ${b.s}.accounts where type = 'staff'`)
          .then((r) => r.length),
      );
    expect(await seen("staff")).toBe(1);
    expect(await seen("staff2")).toBe(0);
    expect(await seen("auditor")).toBe(2);
    await expect(
      b.call("staff", "give_money", [randomUUID(), "2027-01-08", till, 1, b.users.staff]),
    ).rejects.toThrow(/role/);
    await expect(give(100, { user: b.users.outsider })).rejects.toThrow(/Choose who/);
    await expect(give(100)).rejects.toThrow(/Enter who/);
    const bill = await invoice(await contact("Pays in cash"), 500, "USD", "2027-01-08");
    await expect(pay(bill, 500, held, "2027-01-08")).rejects.toThrow(/Choose a cash box/);
    await expect(
      b.call("accountant", "save_chart_account", [held, "9", "Mine", "asset", "other"]),
    ).rejects.toThrow(/under Money/);
  });

  it("shows a person what they hold, and the office whom money can be given to", async () => {
    type Held = { person: string; holder: string | null; balance: string };
    const held = (who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe<Held[]>(`select person, holder, balance from ${b.s}.staff_money()`),
      );
    expect(await held("staff")).toMatchObject([{ holder: b.users.staff, balance: "1000" }]);
    expect(await held("staff2")).toHaveLength(0);
    expect(await held("outsider")).toHaveLength(0);
    for (const who of ["accountant", "auditor"] as const)
      expect((await held(who)).map((h) => h.person.toLowerCase())).toContain("emmanuel");

    const names = (who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe<{ user_id: string; name: string }[]>(`select * from ${b.s}.staff_list()`),
      );
    const all = await names("accountant");
    expect(all.map((n) => n.user_id)).toEqual(
      expect.arrayContaining([b.users.staff, b.users.owner]),
    );
    expect(all.every((n) => n.name.length > 0)).toBe(true);
    expect(all.map((n) => n.user_id)).not.toContain(b.users.outsider);
    await expect(names("staff")).rejects.toThrow(/role/);
  });

  it("counts as money out when it is given, less the change", async () => {
    type Home = { months: { month: string; in: number; out: number; have: number }[] };
    const january = async () => (await b.call<Home>("owner", "owner_home", [1])).months[0];
    const before = await january();
    const held = await heldBy(b.users.staff);
    await give(3_000, { user: b.users.staff });
    await money({ kind: "out", account: held, amount: 2_000, date: "2027-01-09", who: "staff" });
    await move({ from: held, to: till, amount: 1_000, date: "2027-01-10" });
    const after = await january();
    expect(after?.in).toBe(before?.in);
    expect(after?.out).toBe((before?.out ?? 0) + 2_000);
    expect(after?.have).toBe((before?.have ?? 0) - 2_000);
  });
});

describe("FIN-12 a corrected entry", () => {
  const correct = (old: string, reason: string, entry: Row, who: Person = "accountant") =>
    b.meanwhile(who, (tx) =>
      tx.unsafe(`select ${b.s}.correct_money($1, $2, $3::text::jsonb)`, [
        old,
        reason,
        JSON.stringify(entry),
      ]),
    );
  const costOf = (month: string) =>
    b.value<number>(
      `select coalesce(sum(amount_minor), 0)::int from {s}.profit_by($1::date, ($1::date + interval '1 month')::date - 1, 'paid', '{account}')
       where account_id = $2`,
      [month, rent],
    );

  it("changes the report of an open month, and keeps both entries", async () => {
    const box = await moneyAccount("Correct me");
    const old = await money({ kind: "out", account: box, amount: 5_400, date: "2026-08-10" });
    expect(await costOf("2026-08-01")).toBe(5_400);
    const id = randomUUID();
    const entry = {
      id,
      kind: "out",
      date: "2026-08-10",
      account: box,
      amount: 4_500,
      parts: [{ account: rent, amount: 4_500 }],
    };
    // Pressed three times at the same moment.
    await Promise.all([1, 2, 3].map(() => correct(old, "Two digits changed", entry)));
    expect(await costOf("2026-08-01")).toBe(4_500);
    expect(await inside(box)).toEqual([-4_500, -4_500]);
    expect(
      await b.rows(
        `select id, status, void_reason, replaces_id from {s}.money_entries where account_id = $1 order by created_at, status desc`,
        [box],
      ),
    ).toEqual([
      { id: old, status: "void", void_reason: "Two digits changed", replaces_id: null },
      { id, status: "posted", void_reason: null, replaces_id: old },
    ]);
    // A later entry is not marked by accident.
    const next = await money({ kind: "out", account: box, amount: 1, date: "2026-08-11" });
    expect(
      await b.value(`select replaces_id from {s}.money_entries where id = $1`, [next]),
    ).toBeNull();
  });

  it("leaves a closed month as it was reported and goes into the open one", async () => {
    const box = await moneyAccount("Closed month");
    const old = await money({ kind: "out", account: box, amount: 900, date: "2026-07-10" });
    await b.rows(
      `update {s}.months set state = 'closed', closed_at = now() where month = '2026-07-01'`,
    );
    const before = await costOf("2027-01-01");
    const entry = {
      id: randomUUID(),
      kind: "out",
      account: box,
      amount: 700,
      parts: [{ account: rent, amount: 700 }],
    };
    await expect(correct(old, "Wrong", { ...entry, date: "2026-07-10" })).rejects.toThrow(/closed/);
    // Nothing of the failed try stays.
    expect(await b.value(`select status from {s}.money_entries where id = $1`, [old])).toBe(
      "posted",
    );
    await correct(old, "Wrong", { ...entry, date: "2027-01-15" });
    expect(await costOf("2026-07-01")).toBe(900);
    expect(await costOf("2027-01-01")).toBe(before - 200);
  });

  it("needs a reason and a manager, and leaves invoices alone", async () => {
    const box = await moneyAccount("Reasons");
    const old = await money({ kind: "out", account: box, amount: 900, date: "2026-12-10" });
    const entry = {
      id: randomUUID(),
      kind: "out",
      date: "2026-12-10",
      account: box,
      amount: 1,
      parts: [{ account: rent, amount: 1 }],
    };
    await expect(correct(old, " ", entry)).rejects.toThrow(/why/);
    await expect(correct(old, "x", entry, "staff")).rejects.toThrow(/Owner or Accountant/);
    await expect(correct(old, "x", { ...entry, id: old })).rejects.toThrow(/own id/);
    const paid = await pay(
      await invoice(await contact("Correct"), 100, "USD", "2026-12-10"),
      100,
      box,
      "2026-12-11",
    );
    await expect(correct(paid, "x", entry)).rejects.toThrow(/belongs to an invoice/);
  });
});

describe("FIN-83 the statement of a customer", () => {
  it("starts with what was open, runs on and ends at the open amount, for each currency", async () => {
    const box = await moneyAccount("Counter");
    const who = await contact("Sinkor Pharmacy");
    const first = await invoice(who, 10_000, "USD", "2026-12-20");
    await pay(first, 4_000, box, "2026-12-28");
    const second = await invoice(who, 2_500, "USD", "2027-01-05");
    const wrong = await invoice(who, 9_999, "USD", "2027-01-06");
    await b.call("accountant", "cancel_sales_invoice", [wrong, "Twice"]);
    await pay(first, 6_000, box, "2027-01-07");
    await pay(second, 500, box, "2027-01-08");
    await invoice(who, 100_000, "LRD", "2027-01-09", 190);
    const lines = (from: string, to: string, person: Person = "auditor") =>
      b.as(person, (tx) =>
        tx.unsafe<Row[]>(
          `select currency, line, charged::int, paid::int, open::int from ${b.s}.contact_statement($1, $2, $3)`,
          [who, from, to],
        ),
      );
    expect(await lines("2027-01-01", "2027-01-31")).toEqual([
      { currency: "LRD", line: 0, charged: 0, paid: 0, open: 0 },
      { currency: "LRD", line: 1, charged: 100_000, paid: 0, open: 100_000 },
      { currency: "USD", line: 0, charged: 0, paid: 0, open: 6_000 },
      { currency: "USD", line: 1, charged: 2_500, paid: 0, open: 8_500 },
      { currency: "USD", line: 2, charged: 0, paid: 6_000, open: 2_500 },
      { currency: "USD", line: 3, charged: 0, paid: 500, open: 2_000 },
    ]);
    const open = await b.rows(
      `select currency, sum(open_minor)::int as open from {s}.open_invoices where contact_id = $1 group by 1 order by 1`,
      [who],
    );
    expect(open).toEqual([
      { currency: "LRD", open: 100_000 },
      { currency: "USD", open: 2_000 },
    ]);
    expect(await lines("2027-01-01", "2027-01-31", "staff")).toEqual([]);
  });
});

describe("money of the owner, loans and things the business keeps", () => {
  const put = async (kind: "in" | "out", key: string, who: Person = "accountant") => {
    const box = await b.value<string>(
      `select id from {s}.accounts where currency = 'USD' and type <> 'staff' order by created_at, id limit 1`,
    );
    return money({
      kind,
      account: box,
      amount: 1_000,
      date: "2026-12-03",
      category: await b.account(key),
      who,
    });
  };
  it("are neither earned nor spent, and never sold or bought", async () => {
    const profit = () =>
      b.value(
        `select coalesce(sum(amount), 0)::text from {s}.profit_lines('2026-12-03', '2026-12-03', 'billed')`,
      );
    const before = await profit();
    const ids = [
      await put("in", "owner_in"),
      await put("out", "owner_out"),
      await put("in", "loans"),
      await put("out", "loans"),
    ];
    const kept = await put("out", "equipment");
    expect(await profit()).toBe(before);
    expect(
      await b.rows(
        `select document_id, side from {s}.tax_lines where source = 'money' and document_id = any ($1)`,
        [[...ids, kept]],
      ),
    ).toEqual([{ document_id: kept, side: "bought" }]);
  });
  it("are for the office only, and what the system books itself is for nobody", async () => {
    await expect(put("in", "owner_in", "staff")).rejects.toThrow(/Choose an income category/);
    for (const key of ["kept_profit", "opening", "value_lost_so_far", "customers", "tax_due"])
      await expect(put("out", key)).rejects.toThrow(/Choose a cost category/);
  });
});

describe("FIN-13 starting balances", () => {
  let c: Business;
  let cash = "";
  let loans = "";
  let owner = "";
  let customers = "";
  const start = (
    lines: Row[],
    open: Row[] = [],
    id: string = randomUUID(),
    who: Person = "accountant",
  ) =>
    c.meanwhile(who, async (tx) => {
      const [row] = await tx.unsafe<{ id: string }[]>(
        `select ${c.s}.book_starting_balances($1, $2::text::jsonb, $3::text::jsonb) as id`,
        [id, JSON.stringify(lines), JSON.stringify(open)],
      );
      return row?.id;
    });
  const balances = () =>
    c.rows(
      `select a.name, l.currency, sum(l.debit_minor - l.credit_minor)::int as amount,
         sum(l.base_debit_minor - l.base_credit_minor)::int as base
       from {s}.journal_lines l join {s}.chart_accounts a on a.id = l.account_id
       group by 1, 2 having sum(l.debit_minor - l.credit_minor) <> 0 order by 1, 2`,
    );
  const open = [
    {
      name: "Paynesville Bakery",
      number: "77",
      date: "2025-11-30",
      due: "2025-12-30",
      amount: 20_000,
    },
    { name: "paynesville bakery", number: "81", date: "2025-12-15", amount: 10_000 },
    {
      name: "Buchanan Fishing",
      number: "A/9",
      date: "2025-12-20",
      currency: "LRD",
      amount: 1_000_000,
    },
  ];
  // 1,000.00 cash, 300.00 and 10,000.00 LRD (55.55) from customers; 400.00 loan, the rest own money.
  const lines = () => [
    { account: cash, debit: 100_000 },
    { account: customers, debit: 30_000 },
    { account: customers, currency: "LRD", debit: 1_000_000, base: 5_555 },
    { account: loans, credit: 40_000 },
    { account: owner, credit: 95_555 },
  ];

  beforeAll(async () => {
    c = await openBusiness("fin");
    cash = await c.call<string>("accountant", "add_money_account", [
      randomUUID(),
      "Cash box",
      "cash",
      "USD",
      100_000,
      "2026-01-01",
    ]);
    loans = await c.account("loans");
    owner = await c.account("owner_in");
    customers = await c.account("customers");
  });
  afterAll(() => c.close());

  it("refuses one cent off, a missing row, and invoices that do not make the total", async () => {
    const all = lines();
    await expect(
      start([...all.slice(0, 4), { account: owner, credit: 95_554 }], open),
    ).rejects.toThrow(/not equal/);
    await expect(start([...all.slice(0, 3), all[4] ?? {}], open)).rejects.toThrow(/not equal/);
    await expect(start(all, open.slice(1))).rejects.toThrow(/do not make what customers owe/);
    await expect(start(all, [])).rejects.toThrow(/do not make what customers owe/);
    await expect(
      start(all, [...open.slice(0, 2), { ...open[2], amount: 999_999 }]),
    ).rejects.toThrow(/do not make/);
    await expect(
      start([
        { account: loans, credit: 100 },
        { account: owner, debit: 100 },
      ]),
    ).rejects.toThrow(/Cash box already has a starting balance/);
    await expect(start([{ account: cash, debit: 1, credit: 1 }])).rejects.toThrow(/Row 1/);
    await expect(start([{ account: customers, currency: "LRD", debit: 5 }])).rejects.toThrow(
      /Row 1/,
    );
    await expect(start(all, open, undefined, "staff")).rejects.toThrow(/role/);
    expect(await c.value<number>(`select count(*)::int from {s}.sales_invoices`)).toBe(0);
    expect(await c.value<number>(`select count(*)::int from {s}.counterparties`)).toBe(0);
  });

  it("is saved once, however often the same file arrives", async () => {
    const id = randomUUID();
    const saved = await Promise.all([
      start(lines(), open, id),
      start(lines(), open, id),
      start(lines(), open),
    ]);
    expect(new Set(saved).size).toBe(1);
    expect(await balances()).toEqual([
      { name: "Cash box", currency: "USD", amount: 100_000, base: 100_000 },
      { name: "Customers who owe us", currency: "LRD", amount: 1_000_000, base: 5_555 },
      { name: "Customers who owe us", currency: "USD", amount: 30_000, base: 30_000 },
      { name: "Loans", currency: "USD", amount: -40_000, base: -40_000 },
      { name: "Money put in by the owner", currency: "USD", amount: -95_555, base: -95_555 },
    ]);
    await expect(
      start([...lines().slice(0, 4), { account: loans, credit: 95_555 }], open),
    ).rejects.toThrow(/already starting balances/);
    expect(
      await c.rows(
        `select x.name, i.old_number, i.number, i.status, i.base_minor::int as base from {s}.sales_invoices i
         join {s}.counterparties x on x.id = i.contact_id order by i.issue_date`,
      ),
    ).toEqual([
      {
        name: "Paynesville Bakery",
        old_number: "77",
        number: null,
        status: "issued",
        base: 20_000,
      },
      {
        name: "Paynesville Bakery",
        old_number: "81",
        number: null,
        status: "issued",
        base: 10_000,
      },
      { name: "Buchanan Fishing", old_number: "A/9", number: null, status: "issued", base: 5_555 },
    ]);
  });

  it("can be taken back, but not while an old invoice is paid", async () => {
    const [balance] = await c.rows<{ id: string }>(`select id from {s}.starting_balances`);
    const [old] = await c.rows<{ id: string }>(
      `select id from {s}.sales_invoices where old_number = '81'`,
    );
    const payment = randomUUID();
    const takeBack = () =>
      c.call("accountant", "take_back_starting_balances", [balance?.id, "Wrong file"]);
    await expect(c.call("accountant", "cancel_sales_invoice", [old?.id, "No"])).rejects.toThrow(
      /belongs to the starting balances/,
    );
    await c.as("accountant", (tx) =>
      tx.unsafe(`select ${c.s}.record_sales_payment($1, $2, 10000, 'cash', $3, '2026-02-01')`, [
        payment,
        old?.id ?? "",
        cash,
      ]),
    );
    // On paid basis the old invoice counts as sales now.
    expect(
      await c.value<number>(
        `select sum(amount_minor)::int from {s}.profit_by('2026-01-01', '2026-12-31', 'paid', '{}')`,
      ),
    ).toBe(10_000);
    await expect(takeBack()).rejects.toThrow(/was paid/);
    await c.call("accountant", "cancel_sales_payment", [payment, "Test"]);
    await takeBack();
    await expect(takeBack()).rejects.toThrow(/already taken back/);
    expect(await balances()).toEqual([
      { name: "Cash box", currency: "USD", amount: 100_000, base: 100_000 },
      { name: "Starting balances", currency: "USD", amount: -100_000, base: -100_000 },
    ]);
    await start(lines(), open);
    expect(await balances()).toHaveLength(5);
  });
});
