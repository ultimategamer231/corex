// Control in Corex Finance: large expenses that a second person agrees to, tax kept back when a supplier is paid,
// costs that belong to several months, and budgets. FIN-52, FIN-99, FIN-100, FIN-101. Worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let bank = "";
let lrd = "";
const SECRET = "c".repeat(40);
const usd = (n: number) => Math.round(n * 100);

const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
/** A new category, so that expenses of two tests never look like one expense in parts. */
const category = () =>
  b.call<string>("owner", "add_category", [`Cost ${randomUUID().slice(0, 8)}`, "cost"]);
const vendor = () =>
  b.value(`insert into {s}.counterparties (name, type) values ($1, 'vendor') returning id`, [
    `Supplier ${randomUUID().slice(0, 8)}`,
  ]);
const money = (account: string, amount: number, o: Row = {}) => ({
  what: "money",
  kind: "out",
  date: "2027-01-12",
  account: bank,
  amount: usd(amount),
  parts: [{ account, amount: usd(amount) }],
  memo: "Generator",
  ...o,
});
const spend = (who: Person, p: Row, id = randomUUID()) =>
  b.meanwhile(who, async (tx) => {
    const [row] = await tx.unsafe<{ v: string }[]>(
      `select ${b.s}.spend($1, $2::text::jsonb) as v`,
      [id, JSON.stringify(p)],
    );
    return { id, state: row?.v ?? "" };
  });
const posted = (id: string) =>
  one(
    `select status, amount_minor::int as amount, created_by, entry_date::text as day from {s}.money_entries where id = $1`,
    [id],
  );
const request = (id: string) => one(`select * from {s}.expense_requests where id = $1`, [id]);
async function bill(contact: string, account: string, price: number, o: Row = {}) {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    {
      contact,
      currency: "USD",
      date: "2027-01-05",
      lines: [{ description: "Work", quantity: 1, price: usd(price), account }],
      ...o,
    },
  ]);
  await b.call("accountant", "book_bill", [id, true, o.currency === "LRD" ? 200 : null, true]);
  return id;
}
const billState = (id: string) =>
  one(
    `select status, paid_minor::int as paid, total_minor::int as total from {s}.bills where id = $1`,
    [id],
  );
const balance = async (key: string) =>
  Number(
    await b.value(
      `select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) from {s}.journal_lines l
       join {s}.chart_accounts c on c.id = l.account_id where c.key = $1`,
      [key],
    ),
  );
const costs = async (account: string, from: string, to: string, basis = "billed") =>
  Number(
    (await b.value(
      `select amount from {s}.profit_and_loss($1::date, $2::date, $3) where account_id = $4`,
      [from, to, basis, account],
    )) ?? 0,
  ) / 100;
const limit = (minor: number | null) => b.call("owner", "set_expense_limit", [minor]);
/** Two people at the same moment. */
const together = async (list: Promise<unknown>[]) =>
  (await Promise.allSettled(list)).map((r) =>
    r.status === "fulfilled" ? r.value : (r.reason as Error).message,
  );

beforeAll(async () => {
  b = await openBusiness("t_fin_ctrl");
  [bank, lrd] = [randomUUID(), randomUUID()];
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.call("owner", "add_money_account", [
    bank,
    "Bank",
    "bank",
    "USD",
    usd(90_000),
    "2026-01-01",
  ]);
  await b.call("owner", "add_money_account", [
    lrd,
    "LRD bank",
    "bank",
    "LRD",
    usd(2_000_000),
    "2026-01-01",
    200,
    true,
  ]);
}, 60_000);
afterAll(() => b.close());

describe("FIN-52, a large expense needs a second person", () => {
  beforeAll(() => limit(usd(500)));
  afterAll(() => limit(null));

  it("at the limit one person is enough, and one cent above is not", async () => {
    const at = await spend("staff", money(await category(), 500));
    expect(at.state).toBe("booked");
    expect(await posted(at.id)).toMatchObject({ status: "posted", amount: 50_000 });
    const above = await spend("staff", money(await category(), 500.01));
    expect(above.state).toBe("waiting");
    expect(await posted(above.id)).toBeUndefined();
    expect(await request(above.id)).toMatchObject({
      state: "waiting",
      amount_minor: "50001",
      base_minor: "50001",
      limit_minor: "50000",
      asked_name: "staff",
      memo: "Generator",
    });
    // Nothing of it is in the books.
    expect(
      await b.value(`select count(*)::int from {s}.journal_entries where source_id = $1`, [
        above.id,
      ]),
    ).toBe(0);
  });

  it("nobody agrees to their own, whatever their role", async () => {
    for (const who of ["owner", "admin", "accountant", "staff"] as const) {
      const { id } = await spend(who, money(await category(), 900));
      await expect(b.call(who, "approve_expense", [id])).rejects.toThrow(
        who === "owner" || who === "admin" ? /Somebody else has to agree/ : /cannot agree/,
      );
      for (const other of ["staff2", "auditor", "outsider"] as const)
        await expect(b.call(other, "approve_expense", [id])).rejects.toThrow();
      const second = who === "owner" ? "admin" : "owner";
      await b.call(second, "approve_expense", [id]);
      // It is the expense of the person who asked, and the answer has its own name.
      expect(await posted(id)).toMatchObject({ status: "posted", created_by: b.users[who] });
      expect(await request(id)).toMatchObject({
        state: "approved",
        decided_name: second,
        decided_alone: false,
      });
      await expect(b.call(second, "approve_expense", [id])).rejects.toThrow(/answered already/);
    }
  });

  it("an accountant agrees only when the Owner allowed it", async () => {
    const { id } = await spend("staff", money(await category(), 800));
    await expect(b.call("accountant", "approve_expense", [id])).rejects.toThrow(/cannot agree/);
    await b.call("owner", "set_accountant_approves", [true]);
    await b.call("accountant", "approve_expense", [id]);
    await b.call("owner", "set_accountant_approves", [false]);
    expect(await posted(id)).toMatchObject({ status: "posted" });
  });

  it("splitting it does not get around that", async () => {
    const account = await category();
    // Three parts on one day.
    expect((await spend("staff", money(account, 200))).state).toBe("booked");
    expect((await spend("staff", money(account, 200))).state).toBe("booked");
    const third = await spend("staff", money(account, 200));
    expect(third.state).toBe("waiting");
    // Another date on it, written down on the same day.
    expect((await spend("staff", money(account, 200, { date: "2027-01-11" }))).state).toBe(
      "waiting",
    );
    // Once somebody agreed, what was agreed to is not counted again.
    await b.call("owner", "approve_expense", [third.id]);
    expect((await spend("staff", money(account, 100))).state).toBe("booked");
    // Somebody else, for something else.
    expect((await spend("staff2", money(account, 200))).state).toBe("booked");
    expect((await spend("staff", money(await category(), 200))).state).toBe("booked");
  });

  it("payments to two suppliers on one day are two expenses, two to one supplier are one", async () => {
    const account = await category();
    const [first, second] = [await vendor(), await vendor()];
    const pay = async (contact: string) => {
      const owed = await bill(contact, account, 300);
      const uses = [{ bill: owed, amount: usd(300) }];
      const p = { what: "supplier", contact, amount: usd(300), method: "bank", account: bank };
      return (await spend("accountant", { ...p, date: "2027-01-12", uses })).state;
    };
    expect([await pay(first), await pay(second)]).toEqual(["booked", "booked"]);
    expect(await pay(first)).toBe("waiting");
  });

  it("two people who share it for one supplier do not get around it either", async () => {
    const contact = await vendor();
    expect((await spend("staff", money(await category(), 300, { contact }))).state).toBe("booked");
    expect((await spend("staff2", money(await category(), 300, { contact }))).state).toBe(
      "waiting",
    );
    // Yesterday's is another purchase.
    await b.rows(`alter table {s}.money_entries disable trigger money_entries_fixed`);
    await b.rows(
      `update {s}.money_entries set created_at = created_at - interval '3 days', entry_date = '2027-01-09' where contact_id = $1`,
      [contact],
    );
    await b.rows(`alter table {s}.money_entries enable trigger money_entries_fixed`);
    expect((await spend("staff2", money(await category(), 300, { contact }))).state).toBe("booked");
  });

  it("two halves at the same moment: one is in the books, the other waits", async () => {
    const account = await category();
    const both = await Promise.all([
      spend("staff", money(account, 400)),
      spend("staff", money(account, 400)),
    ]);
    expect(both.map((x) => x.state).sort()).toEqual(["booked", "waiting"]);
  });

  it("the same one sent twice waits once, and nobody changes it on the way", async () => {
    const id = randomUUID();
    const p = money(await category(), 700);
    const both = await Promise.all([spend("staff", p, id), spend("staff", p, id)]);
    expect(both.map((x) => x.state)).toEqual(["waiting", "waiting"]);
    await expect(spend("staff", { ...p, memo: "Something else" }, id)).rejects.toThrow(
      /other details/,
    );
    await expect(spend("staff2", p, id)).rejects.toThrow(/other details/);
    // A second try uploads its photos again, so they have other numbers: it is still the same expense.
    expect(await spend("staff", { ...p, files: [] }, id)).toEqual({ id, state: "waiting" });
    // Two people who agree at the same moment: it is booked once.
    const answers = await together([
      b.meanwhile("owner", (tx) => tx.unsafe(`select ${b.s}.approve_expense('${id}')`)),
      b.meanwhile("admin", (tx) => tx.unsafe(`select ${b.s}.approve_expense('${id}')`)),
    ]);
    expect(answers.filter((a) => typeof a === "string")).toEqual(["This was answered already."]);
    expect(await spend("staff", p, id)).toEqual({ id, state: "booked" });
    expect(
      await b.value(`select count(*)::int from {s}.journal_entries where source_id = $1`, [id]),
    ).toBe(1);
    for (const who of ["owner", "staff"] as const)
      await expect(
        b.as(who, (tx) => tx.unsafe(`update ${b.s}.expense_requests set state = 'waiting'`)),
      ).rejects.toThrow(/permission denied/);
    await expect(
      b.rows(`update {s}.expense_requests set amount_minor = 1 where id = $1`, [id]),
    ).rejects.toThrow(/cannot be changed/);
  });

  it("no other way around: the functions behind the form refuse it too", async () => {
    const [account, contact] = [await category(), await vendor()];
    await expect(
      b.call("accountant", "record_money", [
        randomUUID(),
        "out",
        "2027-01-12",
        bank,
        usd(900),
        [{ account, amount: usd(900) }],
      ]),
    ).rejects.toThrow(/Somebody else has to agree/);
    await expect(
      b.call("accountant", "pay_supplier", [
        randomUUID(),
        contact,
        usd(900),
        "bank",
        bank,
        "2027-01-12",
      ]),
    ).rejects.toThrow(/Somebody else has to agree/);
    for (const fn of [
      "do_spend",
      "expense_worth",
      "hold_expenses",
      "keep_tax",
      "book_spread_steps",
    ])
      expect(
        await b.value(
          `select has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p
           where p.pronamespace = '{s}'::regnamespace and p.proname = $1`,
          [fn],
        ),
        fn,
      ).toBe(false);
  });

  it("counts what it is worth in the main currency", async () => {
    const p = (n: number, account: string) =>
      money(account, n, { account: lrd, rate: 200, divides: true });
    expect((await spend("staff", p(100_000, await category()))).state).toBe("booked");
    expect((await spend("staff", p(100_002, await category()))).state).toBe("waiting");
    // A false rate does not make it small: 100,002 at 2,000 would be 50.00.
    const saved = `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ($1, 'USD', 'LRD', $2)`;
    await b.rows(saved, ["2026-11-02", 200]);
    const hidden = async () =>
      (
        await spend(
          "staff",
          money(await category(), 100_002, { account: lrd, rate: 2000, divides: true }),
        )
      ).state;
    expect(await hidden()).toBe("waiting");
    // Not even when it was saved first: the rates of the last 30 days count too.
    await b.rows(saved, ["2027-01-05", 200]);
    await b.rows(saved, ["2027-01-12", 2000]);
    expect(await hidden()).toBe("waiting");
    await b.rows(`delete from {s}.exchange_rates where date >= '2026-11-02'`);
  });

  it("remembers a rate that somebody replaced or removed before they spent", async () => {
    const save = (date: string, rate: number, who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe(
          `insert into ${b.s}.exchange_rates (date, from_currency, to_currency, rate) values ('${date}', 'USD', 'LRD', ${rate})
           on conflict (date, from_currency, to_currency) do update set rate = excluded.rate`,
        ),
      );
    const small = async () =>
      (await spend("accountant", money(await category(), 100_002, { account: lrd }))).state;
    const clean = () => b.rows(`delete from {s}.exchange_rates where date >= '2026-11-02'`);
    // The last right rate is 70 days old. A false one of today, or of last month, comes after it.
    for (const date of ["2027-01-12", "2026-12-10"]) {
      await b.rows(
        `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-11-02', 'USD', 'LRD', 200)`,
      );
      await save(date, 2000, "accountant");
      expect(await small(), date).toBe("waiting");
      await clean();
    }
    // The right one of last week is overwritten, or taken away.
    await save("2027-01-08", 200, "accountant");
    await save("2027-01-08", 2000, "accountant");
    expect(await small()).toBe("waiting");
    await b.as("accountant", (tx) =>
      tx.unsafe(`delete from ${b.s}.exchange_rates where date = '2027-01-08'`),
    );
    await save("2027-01-10", 2000, "accountant");
    expect(await small()).toBe("waiting");
    await clean();
    // A typing mistake that the Owner puts right makes nothing large afterwards.
    await save("2027-01-08", 20, "accountant");
    await save("2027-01-08", 2000, "owner");
    expect(await small()).toBe("booked");
    await clean();
  });

  it("asks for a transfer that costs more than the limit: a fee, or money that never arrived", async () => {
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2027-01-02', 'USD', 'LRD', 200)`,
    );
    const other = randomUUID();
    await b.call("owner", "add_money_account", [other, "Savings", "bank", "USD", 0, "2026-01-01"]);
    const move = (o: Row, who: Person = "accountant") =>
      spend(who, {
        what: "transfer",
        kind: "transfer",
        date: "2027-01-12",
        account: bank,
        to_account: other,
        amount: usd(100),
        ...o,
      });
    // Straight to the older function, as somebody could who knows its name.
    await expect(
      b.call("accountant", "move_money", [
        randomUUID(),
        "2027-01-12",
        bank,
        other,
        usd(100),
        null,
        null,
        false,
        null,
        usd(5000),
      ]),
    ).rejects.toMatchObject({ detail: "needs_approval" });
    expect((await move({ amount: usd(20_000) })).state).toBe("booked");
    const fee = await move({ fee: usd(500.01) });
    expect(fee.state).toBe("waiting");
    expect(await posted(fee.id)).toBeUndefined();
    expect(await request(fee.id)).toMatchObject({ kind: "transfer", amount_minor: "10000" });
    // 5,000.00 is 1,000,000. Only 100,000 arrived: 4,500.00 are gone.
    const lost = { amount: usd(5000), to_account: lrd, to_amount: usd(100_000) };
    expect((await move(lost)).state).toBe("waiting");
    // 3% less than the rate is what a money changer takes.
    expect((await move({ ...lost, to_amount: usd(970_000) })).state).toBe("booked");
    // In parts on one day it is the same: 150.00 and 400.00.
    expect((await move({ fee: usd(400) })).state).toBe("waiting");
    await expect(move({ fee: usd(5000) }, "staff")).rejects.toThrow(/Only the Owner or Accountant/);

    await expect(b.call("accountant", "approve_expense", [fee.id])).rejects.toThrow();
    await b.call("owner", "approve_expense", [fee.id]);
    expect(await posted(fee.id)).toMatchObject({ status: "posted", amount: usd(100) });
    // A right transfer that becomes a dear one by correcting it.
    const good = await move({ date: "2027-01-08", amount: usd(50) });
    const wrong = await move({
      date: "2027-01-08",
      fee: usd(600),
      replaces: good.id,
      reason: "The fee was missing",
    });
    expect([good.state, wrong.state]).toEqual(["booked", "waiting"]);
    expect(await posted(good.id)).toMatchObject({ status: "posted" });
    await b.call("owner", "approve_expense", [wrong.id]);
    expect(await posted(good.id)).toMatchObject({ status: "void" });
    await b.rows(`delete from {s}.exchange_rates where date >= '2026-11-02'`);
  });

  it("asks for a payment to a supplier, a refund and a loan as well, but not for an approved run", async () => {
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 1200);
    const pay = await spend("accountant", {
      what: "supplier",
      contact,
      amount: usd(1200),
      method: "bank",
      account: bank,
      date: "2027-01-12",
      uses: [{ bill: owed, amount: usd(1200) }],
    });
    expect(pay.state).toBe("waiting");
    expect(await billState(owed)).toMatchObject({ status: "booked", paid: 0 });
    await b.call("admin", "approve_expense", [pay.id]);
    expect(await billState(owed)).toMatchObject({ status: "paid" });

    const employee = await b.value(
      `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
       values ('Sam', 'Doe', 'E-1', '2026-01-01', 90000, 'USD') returning id`,
    );
    const loan = await spend("accountant", {
      what: "loan",
      employee,
      kind: "loan",
      account: bank,
      amount: usd(600),
      monthly: usd(100),
      day: "2027-01-12",
      first_month: "2027-02-01",
    });
    expect(loan.state).toBe("waiting");
    // What one person of the staff gets is not for everybody who reads the books.
    const sees = (who: Person) =>
      b.as(
        who,
        async (tx) =>
          (await tx.unsafe(`select id from ${b.s}.expense_requests where id = '${loan.id}'`))
            .length,
      );
    expect([await sees("accountant"), await sees("auditor"), await sees("staff")]).toEqual([
      1, 0, 0,
    ]);
    expect(
      await b.as(
        "auditor",
        async (tx) =>
          (
            await tx.unsafe(
              `select 1 from ${b.s}.audit_events where table_name = 'expense_requests' and record_id::text = '${loan.id}'`,
            )
          ).length,
      ),
    ).toBe(0);
    await b.call("owner", "approve_expense", [loan.id]);
    expect(await b.value(`select status from {s}.staff_loans where id = $1`, [loan.id])).toBe(
      "open",
    );

    const box = randomUUID();
    await b.call("owner", "add_money_account", [box, `Box ${box}`, "cash", "USD", 0, "2026-01-01"]);
    const next = await bill(contact, account, 2000);
    const run = randomUUID();
    await b.call("accountant", "prepare_payment_run", [
      run,
      { account: box, day: "2027-01-15", uses: [{ bill: next, amount: usd(2000) }] },
    ]);
    const secret = randomUUID() + randomUUID();
    const asked = await b.value(`select {s}.ask_password($1, 'approve_run', $2)`, [
      b.users.owner,
      `${run}:1`,
    ]);
    await b.rows(`select {s}.password_was_right($1, $2)`, [asked, secret]);
    await b.call("owner", "approve_payment_run", [run, 1, secret]);
    const item = await b.value(`select id from {s}.payment_run_items where run_id = $1`, [run]);
    await b.call("accountant", "settle_payment_run", [
      run,
      [{ id: item, paid: true }],
      "2027-01-15",
    ]);
    expect(await billState(next)).toMatchObject({ status: "paid" });
  });

  it("a correction that makes it large waits too, and the old one stays until then", async () => {
    const account = await category();
    const { id: old } = await spend("accountant", money(account, 90));
    const wrong = money(account, 900, { replaces: old, reason: "A zero was missing" });
    const { id, state } = await spend("accountant", wrong);
    expect(state).toBe("waiting");
    expect(await posted(old)).toMatchObject({ status: "posted" });
    await b.call("owner", "approve_expense", [id]);
    expect(await posted(old)).toMatchObject({ status: "void" });
    expect(await posted(id)).toMatchObject({ status: "posted", amount: 90_000 });
  });

  it("is declined with a reason, or taken back by the person who asked", async () => {
    const { id } = await spend("staff", money(await category(), 700));
    await expect(b.call("owner", "decline_expense", [id, " "])).rejects.toThrow(/Write down why/);
    await expect(b.call("staff2", "decline_expense", [id, "Mine"])).rejects.toThrow(/not found/);
    await b.call("owner", "decline_expense", [id, "Too expensive"]);
    expect(await request(id)).toMatchObject({ state: "declined", answer: "Too expensive" });
    expect(await posted(id)).toBeUndefined();
    const mine = await spend("staff", money(await category(), 700));
    await b.call("staff", "decline_expense", [mine.id]);
    expect(await request(mine.id)).toMatchObject({ state: "withdrawn" });
    await expect(b.call("owner", "approve_expense", [mine.id])).rejects.toThrow(/answered already/);
    const others = await b.as(
      "staff2",
      async (tx) => (await tx.unsafe(`select id from ${b.s}.expense_requests`)).length,
    );
    expect(others).toBe(
      Number(
        await b.value(`select count(*) from {s}.expense_requests where asked_by = $1`, [
          b.users.staff2,
        ]),
      ),
    );
  });

  it("only what can be booked is asked for", async () => {
    await expect(
      spend(
        "staff",
        money(await category(), 700, { parts: [{ account: randomUUID(), amount: usd(700) }] }),
      ),
    ).rejects.toThrow(/Choose a cost category/);
    await expect(
      spend("staff", money(await category(), 700, { date: "2025-01-01" })),
    ).rejects.toThrow(/books start/);
    await expect(spend("outsider", money(await category(), 7))).rejects.toThrow();
    await expect(spend("auditor", money(await category(), 7))).rejects.toThrow();
  });

  it("work of a device waits, and somebody else puts it into the books", async () => {
    await b.call("owner", "add_device", [randomUUID(), "Phone", SECRET]);
    let seq = 0;
    const send = async (account: string) => {
      const id = randomUUID();
      seq += 1;
      const [row] = await b.meanwhile("admin", (tx) =>
        tx.unsafe<{ v: { state: string; problem: string } }[]>(
          `select ${b.s}.receive_device_work($1, $2, $3, 'money', $4::text::jsonb, $5, '0', $5, null) as v`,
          [SECRET, id, seq, JSON.stringify(money(account, 800)), NOW],
        ),
      );
      return { id, ...row?.v };
    };
    const sent = await send(await category());
    expect(sent).toMatchObject({
      state: "waiting",
      problem: expect.stringMatching(/Somebody else/) as string,
    });
    for (const who of ["admin", "accountant"] as const)
      await expect(b.call(who, "book_waiting_work", [sent.id])).rejects.toThrow(/Somebody else/);
    await b.call("owner", "book_waiting_work", [sent.id]);
    expect(await posted(sent.id)).toMatchObject({ status: "posted" });
    expect(await request(sent.id)).toMatchObject({
      state: "approved",
      asked_name: "admin",
      decided_name: "owner",
    });
  });

  it("a business of one person agrees alone, and that stays visible", async () => {
    const { id } = await spend("owner", money(await category(), 900));
    await b.rows(`update {s}.business set one_person = true`);
    await b.call("owner", "approve_expense", [id]);
    await b.rows(`update {s}.business set one_person = false`);
    expect(await request(id)).toMatchObject({ state: "approved", decided_alone: true });
  });

  it("only the Owner sets the limit, and without the part there is none", async () => {
    for (const who of ["admin", "accountant", "staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "set_expense_limit", [1])).rejects.toThrow();
    await expect(limit(0)).rejects.toThrow(/greater than zero/);
    await expect(b.call("owner", "set_feature", ["approvals", false])).rejects.toThrow(
      /still waits/,
    );
    await b.rows("select {s}.set_package('basic', null)");
    expect((await spend("staff", money(await category(), 5000))).state).toBe("booked");
    await b.rows("select {s}.set_package('business', null)");
  });
});

describe("FIN-99, tax kept back when a supplier is paid", () => {
  const TEN = randomUUID();
  const ALL = randomUUID();
  beforeAll(async () => {
    await b.call("accountant", "save_kept_tax", [
      TEN,
      { name: "Services", authority: "Tax office", percent: 10, due_day: 10 },
    ]);
    await b.call("accountant", "save_kept_tax", [
      ALL,
      { name: "Rent of offices", percent: 5, counts_on: "all", due_day: 31 },
    ]);
  });
  const pay = (contact: string, amount: number, uses: Row[], o: Row = {}) =>
    spend("accountant", {
      what: "supplier",
      contact,
      amount: usd(amount),
      method: "bank",
      account: bank,
      date: "2027-01-12",
      tax: TEN,
      uses,
      ...o,
    });
  const kept = (payment: string) =>
    b.rows(
      `select id, on_minor::int as "on", amount_minor::int as tax, base_minor::int as base, due_on::text as due, status, paid_id
       from {s}.supplier_taxes where payment_id = $1 order by amount_minor`,
      [payment],
    );
  const handOver = (
    ids: string[],
    amount: number,
    o: { who?: Person; id?: string; account?: string; rate?: number } = {},
  ) =>
    b.meanwhile(o.who ?? "accountant", (tx) =>
      tx.unsafe(`select ${b.s}.pay_kept_tax($1, $2, $3, $4, '2027-01-14', null, $5, true)`, [
        o.id ?? randomUUID(),
        ids,
        o.account ?? bank,
        usd(amount),
        o.rate ?? null,
      ] as never[]),
    );

  it("is counted on the amount without sales tax, whole and in parts", async () => {
    const [contact, account] = [await vendor(), await category()];
    const sales = randomUUID();
    await b.call("accountant", "save_tax", [sales, "GST", 13, "2026-01-01"]);
    // 1,000 and 13% are 1,130. Half of it is 565: 500 and 65. 10% of 500 stays back.
    const owed = await bill(contact, account, 1000, {
      lines: [{ description: "Work", quantity: 1, price: usd(1000), account, tax: sales }],
    });
    expect(await billState(owed)).toMatchObject({ total: usd(1130) });
    const before = await balance("tax_kept_back");
    const first = await pay(contact, 515, [{ bill: owed, amount: usd(565) }]);
    expect(await kept(first.id)).toMatchObject([
      {
        on: usd(500),
        tax: usd(50),
        base: usd(50),
        due: "2027-02-10",
        status: "posted",
        paid_id: null,
      },
    ]);
    expect(await billState(owed)).toMatchObject({ status: "partially_paid", paid: usd(565) });
    expect(await balance("tax_kept_back")).toBe(before - usd(50));
    await pay(contact, 515, [{ bill: owed, amount: usd(565) }]);
    expect(await billState(owed)).toMatchObject({ status: "paid", paid: usd(1130) });
    expect(await balance("tax_kept_back")).toBe(before - usd(100));
    // The whole cost counts when it is paid, also what stayed back.
    expect(await costs(account, "2027-01-01", "2027-01-31", "paid")).toBe(1000);
  });

  it("is counted on everything when the rule says so, and February has 28 days", async () => {
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 300);
    const p = await pay(contact, 285, [{ bill: owed, amount: usd(300) }], { tax: ALL });
    expect(await kept(p.id)).toMatchObject([{ on: usd(300), tax: usd(15), due: "2027-02-28" }]);
  });

  it("goes back with the payment, unless it was handed over", async () => {
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 400);
    const p = await pay(contact, 360, [{ bill: owed, amount: usd(400) }]);
    const [line] = await kept(p.id);
    const id = randomUUID();
    const twice = await together([
      handOver([line?.id as string], 40, { id }),
      handOver([line?.id as string], 40, { id }),
      handOver([line?.id as string], 40),
    ]);
    // Whoever comes first: the same payment twice is one, and the other of the two is refused.
    const refused = twice.map((x) => typeof x === "string");
    expect([
      [false, false, true],
      [true, true, false],
    ]).toContainEqual(refused);
    await expect(b.call("accountant", "cancel_supplier_payment", [p.id, "Wrong"])).rejects.toThrow(
      /handed over already/,
    );
    const handed = (await kept(p.id))[0]?.paid_id as string;
    await b.call("accountant", "cancel_money", [handed, "Wrong bank"]);
    expect((await kept(p.id))[0]).toMatchObject({ paid_id: null, status: "posted" });
    await b.call("accountant", "cancel_supplier_payment", [p.id, "Wrong"]);
    expect((await kept(p.id))[0]).toMatchObject({ status: "void" });
    expect(await billState(owed)).toMatchObject({ status: "booked", paid: 0 });
    expect(await costs(account, "2027-01-01", "2027-01-31", "paid")).toBe(0);
  });

  it("is handed over as a whole month, and the list says what is left", async () => {
    const id = randomUUID();
    await b.call("accountant", "save_kept_tax", [
      id,
      { name: "Consulting", authority: "Tax office", percent: 10, due_day: 15 },
    ]);
    const [contact, account] = [await vendor(), await category()];
    const payments = [];
    for (const [price, date] of [
      [100, "2027-01-04"],
      [250, "2027-01-12"],
    ] as const) {
      const owed = await bill(contact, account, price, { date: "2027-01-03" });
      payments.push(
        await pay(contact, price * 0.9, [{ bill: owed, amount: usd(price) }], { tax: id, date }),
      );
    }
    const list = () =>
      one(
        `select month::text, lines, amount_minor::int as kept, open_minor::int as left, due_on::text as due
         from {s}.kept_tax_months where tax_id = $1`,
        [id],
      );
    expect(await list()).toEqual({
      month: "2027-01-01",
      lines: 2,
      kept: usd(35),
      left: usd(35),
      due: "2027-02-15",
    });
    const lines = (await Promise.all(payments.map((p) => kept(p.id)))).flat();
    // Without an amount it is what stands on the list. From another currency somebody has to say it.
    const all = (place: string) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(`select ${b.s}.pay_kept_tax($1, $2, $3, null, '2027-01-14')`, [
          randomUUID(),
          lines.map((l) => l.id),
          place,
        ] as never[]),
      );
    await expect(all(lrd)).rejects.toThrow();
    await all(bank);
    expect(await list()).toMatchObject({ kept: usd(35), left: 0, due: null });
    const handed = (await kept(payments[0]?.id ?? ""))[0]?.paid_id as string;
    expect((await posted(handed)).amount).toBe(usd(35));
  });

  it("keeps the value in a foreign currency, and hands it over from another one", async () => {
    const [contact, account] = [await vendor(), await category()];
    // 40,000 at 200 are 200.00. Paid at 250 they are 160.00: a gain of 40.00.
    const owed = await bill(contact, account, 40_000, { currency: "LRD" });
    const gain = await balance("exchange");
    const p = await pay(contact, 36_000, [{ bill: owed, amount: usd(40_000) }], {
      account: lrd,
      rate: 250,
      divides: true,
    });
    expect(await kept(p.id)).toMatchObject([{ tax: usd(4000), base: usd(16) }]);
    expect(await billState(owed)).toMatchObject({ status: "paid" });
    expect(await balance("exchange")).toBe(gain - usd(40));
    const [line] = await kept(p.id);
    // Paid with 20.00 US dollars, 4.00 more than it was worth.
    await handOver([line?.id as string], 20);
    expect(await balance("exchange")).toBe(gain - usd(36));
  });

  it("does not let a false rate send away more than what is owed", async () => {
    await limit(usd(500));
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2027-01-02', 'USD', 'LRD', 200)`,
    );
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 500, { date: "2027-01-03" });
    const p = await pay(contact, 450, [{ bill: owed, amount: usd(500) }], { date: "2027-01-05" });
    const [line] = await kept(p.id);
    // 50.00 are 10,000. At 2,400 it looks as if 120,000 were right: 550.00 too much.
    const from = { account: lrd, rate: 2400 };
    await expect(handOver([line?.id as string], 120_000, from)).rejects.toMatchObject({
      detail: "false_rate",
    });
    await handOver([line?.id as string], 10_100, { account: lrd, rate: 202 });
    expect((await kept(p.id))[0]?.paid_id).toBeTruthy();
    await b.rows(`delete from {s}.exchange_rates where date = '2027-01-02'`);
    await limit(null);
  });

  it("in a payment run: what was approved goes to the supplier, and the tax beside it", async () => {
    const [contact, account] = [await vendor(), await category()];
    const box = randomUUID();
    await b.call("owner", "add_money_account", [box, `Box ${box}`, "cash", "USD", 0, "2026-01-01"]);
    const [one1, two] = [await bill(contact, account, 100), await bill(contact, account, 300)];
    const run = randomUUID();
    await b.call("accountant", "prepare_payment_run", [
      run,
      {
        account: box,
        day: "2027-01-15",
        uses: [
          { bill: one1, amount: usd(100), tax: TEN },
          { bill: two, amount: usd(300), tax: TEN },
        ],
      },
    ]);
    expect(
      await one(`select total_minor::int as total from {s}.payment_runs where id = $1`, [run]),
    ).toEqual({
      total: usd(360),
    });
    const secret = randomUUID() + randomUUID();
    const asked = await b.value(`select {s}.ask_password($1, 'approve_run', $2)`, [
      b.users.owner,
      `${run}:1`,
    ]);
    await b.rows(`select {s}.password_was_right($1, $2)`, [asked, secret]);
    await b.call("owner", "approve_payment_run", [run, 1, secret]);
    const item = await b.value(`select id from {s}.payment_run_items where run_id = $1`, [run]);
    // Only 225 went out: the 90 of the first bill, and half of the 270 of the second.
    await b.call("accountant", "settle_payment_run", [
      run,
      [{ id: item, paid: true, amount: usd(225) }],
      "2027-01-15",
    ]);
    expect(await kept(item)).toMatchObject([{ tax: usd(10) }, { on: usd(150), tax: usd(15) }]);
    expect(await billState(one1)).toMatchObject({ status: "paid" });
    expect(await billState(two)).toMatchObject({ status: "partially_paid", paid: usd(150) });
  });

  it("never more than is open, never without a bill, and only for the office", async () => {
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 100);
    await expect(pay(contact, 99, [{ bill: owed, amount: usd(110) }])).rejects.toThrow(
      /more than what is still open/,
    );
    await expect(pay(contact, 100, [])).rejects.toThrow(/Choose the bill/);
    await expect(
      spend("staff", {
        what: "supplier",
        contact,
        amount: 1,
        method: "bank",
        account: bank,
        tax: TEN,
        uses: [],
      }),
    ).rejects.toThrow();
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(
        b.call(who, "save_kept_tax", [randomUUID(), { name: "X", percent: 1 }]),
      ).rejects.toThrow();
      await expect(b.call(who, "set_supplier_tax", [contact, TEN])).rejects.toThrow();
      await expect(handOver([randomUUID()], 1, { who })).rejects.toThrow();
    }
    await expect(
      b.call("accountant", "save_kept_tax", [randomUUID(), { name: "Too much", percent: 100 }]),
    ).rejects.toThrow(/between 0 and 100/);
    await expect(
      b.call("accountant", "save_kept_tax", [randomUUID(), { name: "services", percent: 1 }]),
    ).rejects.toThrow(/this name/);
  });
});

describe("FIN-100, a cost that belongs to several months", () => {
  const spread = (
    source_id: string,
    account: string,
    amount: number,
    months: number,
    o: Row = {},
    id = randomUUID(),
  ) =>
    b.meanwhile("accountant", async (tx) => {
      await tx.unsafe(`select ${b.s}.spread_cost($1, $2::text::jsonb)`, [
        id,
        JSON.stringify({
          source_kind: "money",
          source_id,
          account,
          amount: usd(amount),
          months,
          first_month: "2026-11-01",
          name: "Rent",
          ...o,
        }),
      ]);
      return id;
    });
  const paid = async (account: string, amount: number, date = "2026-11-05") =>
    (await spend("accountant", money(account, amount, { date }))).id;

  it("gives each month its part, to the cent, and not before the month begins", async () => {
    const account = await category();
    const source = await paid(account, 1000);
    const before = await balance("prepaid");
    await spread(source, account, 1000, 6);
    // 1,000 in six parts: four of 166.67 and two of 166.66. November, December and January have begun.
    expect(await costs(account, "2026-11-01", "2026-11-30")).toBe(166.67);
    expect(await costs(account, "2026-12-01", "2026-12-31")).toBe(166.67);
    expect(await costs(account, "2027-01-01", "2027-12-31")).toBe(166.67);
    expect(await balance("prepaid")).toBe(before + usd(499.99));
    // On paid basis it counts when it was paid.
    expect(await costs(account, "2026-11-01", "2026-11-30", "paid")).toBe(1000);
    // Two people open the books on the first of the month at the same moment.
    await b.setClock("2027-02-01 08:00+00");
    const made = await Promise.all(
      (["owner", "accountant"] as const).map((who) =>
        b.meanwhile(who, (tx) => tx.unsafe<{ n: number }[]>(`select ${b.s}.run_spreads() as n`)),
      ),
    );
    expect(made.map((r) => r[0]?.n).sort()).toEqual([0, 1]);
    expect(await costs(account, "2027-02-01", "2027-02-28")).toBe(166.67);
    await b.setClock("2027-04-02 08:00+00");
    await b.call("owner", "run_spreads");
    expect(await costs(account, "2027-03-01", "2027-04-30")).toBe(333.32);
    expect(await balance("prepaid")).toBe(before);
    expect(await one(`select state from {s}.cost_spreads where source_id = $1`, [source])).toEqual({
      state: "done",
    });
    await b.setClock(NOW);
  });

  it("the part of a bill that is spread is never more than its cost", async () => {
    const [contact, account] = [await vendor(), await category()];
    const owed = await bill(contact, account, 600);
    const id = randomUUID();
    const p = { source_kind: "bill", first_month: "2027-01-01" };
    await Promise.all([spread(owed, account, 400, 4, p, id), spread(owed, account, 400, 4, p, id)]);
    await expect(spread(owed, account, 300, 4, p)).rejects.toThrow(/more than what is left/);
    await expect(spread(owed, await category(), 1, 4, p)).rejects.toThrow(/more than what is left/);
    await expect(spread(owed, account, 200, 1, p)).rejects.toThrow(/between 2 and 120/);
    expect(await costs(account, "2027-01-01", "2027-01-31")).toBe(300);
    await expect(b.call("accountant", "cancel_bill", [owed, "Wrong"])).rejects.toThrow(
      /End that first/,
    );
  });

  it("ends early with the rest as a cost, or goes back as if it never was", async () => {
    const account = await category();
    const source = await paid(account, 1200, "2027-01-04");
    const id = await spread(source, account, 1200, 12, { first_month: "2027-01-01" });
    expect(await costs(account, "2027-01-01", "2027-01-31")).toBe(100);
    await expect(b.call("accountant", "cancel_money", [source, "Wrong"])).rejects.toThrow(
      /End that first/,
    );
    await expect(b.call("accountant", "end_spread", [id, ""])).rejects.toThrow(/Write down why/);
    await b.call("accountant", "end_spread", [id, "We moved out"]);
    expect(await costs(account, "2027-01-01", "2027-01-31")).toBe(1200);
    await expect(b.call("accountant", "end_spread", [id, "Again"])).rejects.toThrow(
      /ended already/,
    );

    const other = await category();
    const next = await paid(other, 900, "2027-01-04");
    const undone = await spread(next, other, 900, 3, { first_month: "2027-01-01" });
    await b.call("accountant", "end_spread", [undone, "Wrong bill", true]);
    expect(await costs(other, "2027-01-01", "2027-01-31")).toBe(900);
    await spread(next, other, 900, 9, { first_month: "2027-01-01" });
    expect(await costs(other, "2027-01-01", "2027-01-31")).toBe(100);
  });

  it("is only for the office", async () => {
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(b.call(who, "spread_cost", [randomUUID(), {}])).rejects.toThrow();
      await expect(b.call(who, "end_spread", [randomUUID(), "x"])).rejects.toThrow();
      await expect(b.call(who, "run_spreads")).rejects.toThrow();
    }
  });
});

describe("FIN-101, budgets", () => {
  it("stand beside what really happened, by month and category", async () => {
    const [a, c] = [await category(), await category()];
    await spend("accountant", money(a, 120, { date: "2026-02-10" }));
    await spend("accountant", money(a, 80.55, { date: "2026-03-10" }));
    await spend("accountant", money(a, 90, { date: "2027-02-10" })).catch(() => undefined);
    await b.call("accountant", "save_budget", [
      [
        { account: c, month: "2027-01-01", amount: usd(50) },
        { account: c, month: "2027-02-01", amount: usd(60) },
      ],
    ]);
    // Last year and a tenth more; what has a plan already stays.
    expect(await b.call<number>("accountant", "fill_budget", ["2027-01-01", 10])).toBeGreaterThan(
      0,
    );
    const plan = (id: string) =>
      b.rows(
        `select month::text, amount_minor::int as amount from {s}.budget_amounts where account_id = $1 and amount_minor > 0 order by month`,
        [id],
      );
    expect(await plan(a)).toEqual([
      { month: "2027-02-01", amount: usd(132) },
      { month: "2027-03-01", amount: 8861 },
    ]);
    expect(await plan(c)).toEqual([
      { month: "2027-01-01", amount: usd(50) },
      { month: "2027-02-01", amount: usd(60) },
    ]);
    await spend("accountant", money(c, 70, { date: "2027-01-12" }));
    const compare = async (from: string, to: string) =>
      b.as(
        "auditor",
        async (tx) =>
          (
            await tx.unsafe<Row[]>(
              `select planned::int as planned, actual::int as actual from ${b.s}.budget_compare($1::date, $2::date, 'billed') where account_id = $3`,
              [from, to, c],
            )
          )[0],
      );
    expect(await compare("2027-01-01", "2027-01-31")).toEqual({
      planned: usd(50),
      actual: usd(70),
    });
    expect(await compare("2027-01-01", "2027-12-31")).toEqual({
      planned: usd(110),
      actual: usd(70),
    });
    // Two people at the same moment: the last one counts, and there is one plan.
    await Promise.all(
      [1, 2].map((n) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.save_budget($1::text::jsonb)`, [
            JSON.stringify([{ account: c, month: "2027-05-01", amount: n }]),
          ]),
        ),
      ),
    );
    expect(
      await b.value(
        `select count(*)::int from {s}.budget_amounts where account_id = $1 and month = '2027-05-01'`,
        [c],
      ),
    ).toBe(1);
    const months = await b.as("accountant", (tx) =>
      tx.unsafe<Row[]>(
        `select month::text, planned::int as planned, actual::int as actual from ${b.s}.budget_months($1, '2027-01-01', 'billed')`,
        [c],
      ),
    );
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2027-01-01", planned: usd(50), actual: usd(70) });
  });

  it("are for the office, and only for income and costs", async () => {
    const a = await category();
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(
        b.call(who, "save_budget", [[{ account: a, month: "2027-01-01", amount: 1 }]]),
      ).rejects.toThrow();
    await expect(
      b.call("accountant", "save_budget", [[{ account: bank, month: "2027-01-01", amount: 1 }]]),
    ).rejects.toThrow(/Choose a category/);
    await expect(
      b.call("accountant", "save_budget", [[{ account: a, month: "2027-01-01", amount: -1 }]]),
    ).rejects.toThrow(/zero or more/);
  });
});
