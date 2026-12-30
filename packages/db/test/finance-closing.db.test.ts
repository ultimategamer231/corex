// Closing a month and a year in Corex Finance (docs/finance-plan.md, block F10): the checklist, the figures
// that are kept, opening a month again with the password, entries by hand and those at the end of a year.
// FIN-32 to FIN-37 and FIN-85. Today is Friday 15 January 2027 until the last part.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Business,
  EVERYBODY,
  NOW,
  openBusiness,
  type Person,
  type Row,
} from "./finance-helpers.ts";

type Check = { what: string; id: string | null; name: string | null; state: string; about: Row };
type Figures = {
  earned: number;
  spent: number;
  assets: number;
  accounts: { name: string; moved: number; balance: number }[];
};

/** A small business whose books began in October 2026, with what most tests need. */
async function business(prefix: string) {
  const b = await openBusiness(prefix, { start: "2026-10-01" });
  const bank = randomUUID();
  const box = randomUUID();
  await b.call("owner", "add_money_account", [bank, "Bank", "bank", "USD", 100_000, "2026-10-01"]);
  await b.call("owner", "add_money_account", [box, "Box", "cash", "USD", 0, "2026-10-01"]);
  const sales = await b.account("sales");
  const rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  const phone = await b.value(
    `select id from {s}.chart_accounts where name = 'Phone and internet'`,
  );
  const money = async (
    account: string,
    day: string,
    amount: number,
    who: Person = "accountant",
    id = randomUUID(),
  ) => {
    await b.meanwhile(who, (tx) =>
      tx.unsafe(`select ${b.s}.record_money($1, $2, $3, $4, $5, $6::text::jsonb)`, [
        id,
        amount > 0 ? "in" : "out",
        day,
        account,
        Math.abs(amount),
        JSON.stringify([{ account: amount > 0 ? sales : rent, amount: Math.abs(amount) }]),
      ]),
    );
    return id;
  };
  const check = (month: string, who: Person = "accountant") =>
    b.as(who, (tx) =>
      tx.unsafe<Check[]>(`select * from ${b.s}.closing_check($1)`, [`${month}-01`]),
    );
  /** What is still open, short: "bank:Bank". */
  const open = async (month: string) =>
    (await check(month))
      .filter((c) => c.state === "open" || c.state === "must")
      .map((c) => (c.name ? `${c.what}:${c.name}` : c.what));
  const seen = async (month: string) =>
    Number((await b.call<{ seen: number }>("accountant", "month_now", [`${month}-01`])).seen);
  /** With a reason for everything that is open, unless other reasons are given. */
  const close = async (month: string, o: { who?: Person; reasons?: Row; seen?: number } = {}) => {
    const reasons =
      o.reasons ??
      Object.fromEntries(
        (await check(month))
          .filter((c) => c.state === "open")
          .map((c) => [c.id ? `${c.what}:${c.id}` : c.what, "Not needed for this test"]),
      );
    return b.call<string>(o.who ?? "accountant", "close_month", [
      `${month}-01`,
      o.seen ?? (await seen(month)),
      reasons,
    ]);
  };
  /** What the server of the app does after the right password. */
  const password = async (who: Person, action: string, what: string) => {
    const key = randomUUID() + randomUUID();
    const id = await b.value(`select {s}.ask_password($1, $2, $3)`, [b.users[who], action, what]);
    await b.rows(`select {s}.password_was_right($1, $2)`, [id, key]);
    return key;
  };
  const reopen = async (month: string, o: { who?: Person; key?: string; reason?: string } = {}) => {
    const who = o.who ?? "owner";
    return b.call(who, "open_month", [
      `${month}-01`,
      o.reason ?? "A bill was found",
      o.key ?? (await password(who, "open_month", `${month}-01`)),
    ]);
  };
  const reports = (month: string) =>
    b.rows<{ version: number; cause: string; figures: Figures; made_name: string }>(
      `select version, cause, figures, made_name from {s}.month_reports where month = $1 order by version`,
      [`${month}-01`],
    );
  const state = (month: string) =>
    b.value(`select state from {s}.months where month = $1`, [`${month}-01`]);
  const line = (account: string, amount: number) =>
    amount > 0 ? { account, debit: amount } : { account, credit: -amount };
  const byHand = (p: Row, who: Person = "accountant", id = randomUUID()) =>
    b.call<string>(who, "write_entry", [id, p]).then((result) => ({ id, result }));
  return {
    ...b,
    bank,
    box,
    sales,
    rent,
    phone,
    money,
    check,
    open,
    seen,
    closeMonth: close,
    password,
    reopen,
    reports,
    state,
    line,
    byHand,
  };
}
type Shop = Awaited<ReturnType<typeof business>>;

describe("the checklist and closing", () => {
  let b: Shop;
  beforeAll(async () => {
    b = await business("fin_close");
    await b.money(b.bank, "2026-10-10", 50_000);
    await b.money(b.bank, "2026-10-20", -20_000);
    await b.money(b.box, "2026-10-21", 5_000);
    await b.money(b.bank, "2026-11-05", 30_000);
  });
  afterAll(() => b.close());

  it("asks for each condition alone (FIN-33)", async () => {
    expect(await b.open("2026-10")).toEqual(["bank:Bank", "cash:Box"]);

    // The bank, matched to one day too early and then to the last day.
    const lines = [
      { day: "2026-10-10", amount: 50_000, text: "Deposit", ref: "1" },
      { day: "2026-10-20", amount: -20_000, text: "Rent", ref: "2" },
    ];
    await b.call("accountant", "take_statement", [
      randomUUID(),
      b.bank,
      {
        source: "file:list:test",
        file_name: "october.csv",
        opening: 100_000,
        closing: null,
        lines,
      },
    ]);
    expect((await b.check("2026-10")).find((c) => c.what === "bank")?.about).toEqual({
      up_to: null,
      lines: 2,
    });
    await b.call("accountant", "match_sure", [b.bank]);
    await b.call("accountant", "finish_matching", [
      randomUUID(),
      b.bank,
      "2026-10-30",
      130_000,
      null,
    ]);
    expect(await b.open("2026-10")).toEqual(["bank:Bank", "cash:Box"]);
    await b.call("accountant", "finish_matching", [
      randomUUID(),
      b.bank,
      "2026-10-31",
      130_000,
      null,
    ]);
    expect(await b.open("2026-10")).toEqual(["cash:Box"]);

    // The cash box: counted, and then something is entered for a day before.
    const count = (day: string, amount: number) =>
      b.call("accountant", "count_cash", [randomUUID(), b.box, day, amount, amount]);
    await count("2026-10-25", 5_000);
    expect(await b.open("2026-10")).toEqual([]);
    await b.money(b.box, "2026-10-28", 1_000);
    expect(await b.open("2026-10")).toEqual(["cash:Box"]);
    await count("2026-10-31", 6_000);
    expect(await b.open("2026-10")).toEqual([]);
    await b.money(b.box, "2026-10-12", 500);
    expect(await b.open("2026-10")).toEqual(["cash:Box"]);
    await count("2026-11-02", 6_500);
    expect(await b.open("2026-10")).toEqual([]);
    // Something of November does not matter for October.
    await b.money(b.box, "2026-11-01", 700);
    expect(await b.open("2026-10")).toEqual([]);

    // Drafts: an invoice made in October, and a bill of October.
    const customer = await b.value(
      `insert into {s}.counterparties (name, type) values ('Kai', 'both') returning id`,
    );
    const invoice = randomUUID();
    const line = [{ description: "Rice", quantity: 1, price: 1_000, account: b.sales }];
    await b.setClock("2026-10-15 09:00+00");
    await b.call("accountant", "save_sales_invoice", [invoice, customer, "USD", null, null, line]);
    await b.setClock(NOW);
    // The row says when it was made by the clock of the database.
    await b.rows(`update {s}.sales_invoices set created_at = '2026-10-15 09:00+00' where id = $1`, [
      invoice,
    ]);
    expect(await b.open("2026-10")).toEqual(["invoices"]);
    await b.call("accountant", "issue_sales_invoice", [invoice, "2026-11-20"]);
    const bill = randomUUID();
    const save = (date: string) =>
      b.call("accountant", "save_bill", [
        bill,
        {
          contact: customer,
          number: "B1",
          date,
          currency: "USD",
          lines: [{ description: "Rent", quantity: 1, price: 900, account: b.rent }],
        },
      ]);
    await save("2026-10-31");
    expect(await b.open("2026-10")).toEqual(["bills"]);
    await save("2026-11-02");
    expect(await b.open("2026-10")).toEqual([]);
    await b.call("accountant", "book_bill", [bill]);

    // A device last seen on the last day of the month, and one second after it.
    await b.setClock("2026-10-02 09:00+00");
    const device = await b.call<string>("owner", "allow_device", [
      randomUUID(),
      "Tablet",
      "a".repeat(40),
    ]);
    expect(device).toBeTruthy();
    await b.rows(
      `update {s}.devices set created_at = '2026-10-02', seen_at = '2026-10-31 23:59:59+00'`,
    );
    await b.setClock(NOW);
    expect(await b.open("2026-10")).toEqual(["device:Tablet"]);
    await b.rows(`update {s}.devices set seen_at = '2026-11-01 00:00:00+00'`);
    expect(await b.open("2026-10")).toEqual([]);
    await b.rows(`update {s}.devices set seen_at = '2026-10-20'`);
  });

  it("refuses a month that is not over, one before the books, and an exception without a reason", async () => {
    await expect(b.closeMonth("2027-01")).rejects.toThrow("The month is not over yet.");
    await expect(b.closeMonth("2026-09")).rejects.toThrow("The books start later");
    await expect(b.closeMonth("2026-10", { reasons: {} })).rejects.toThrow("Finish what is open");
    await expect(
      b.closeMonth("2026-10", { reasons: { [`device:${randomUUID()}`]: "Lost" } }),
    ).rejects.toThrow("Finish what is open");
    expect(await b.state("2026-10")).toBe("open");
  });

  it("refuses when something was entered after the figures were shown", async () => {
    const seen = await b.seen("2026-10");
    await b.money(b.bank, "2026-11-06", 100);
    expect(await b.seen("2026-10")).toBe(seen);
    await b.money(b.bank, "2026-10-30", 100);
    await expect(b.closeMonth("2026-10", { seen })).rejects.toThrow("entered in the meantime");
  });

  it("lets only Owner, Admin and Accountant close", async () => {
    for (const who of ["staff", "staff2", "auditor", "outsider"] as Person[])
      await expect(b.call(who, "close_month", ["2026-10-01", 0, {}]), who).rejects.toMatchObject({
        code: "42501",
      });
    for (const who of ["staff", "outsider"] as Person[])
      await expect(b.check("2026-10", who), who).rejects.toMatchObject({ code: "42501" });
    expect((await b.check("2026-10", "auditor")).length).toBeGreaterThan(0);
  });

  it("keeps the figures as they were, with the exceptions, once (FIN-33)", async () => {
    const tablet = (await b.check("2026-10")).find((c) => c.what === "device")?.id ?? "";
    const reasons = {
      [`device:${tablet}`]: "The tablet is broken",
      // A reason for something that is in order is not written down.
      invoices: "None",
    };
    const seen = await b.seen("2026-10");
    // Two people press at the same moment.
    const results = await Promise.allSettled(
      ["accountant", "admin"].map((who) =>
        b.meanwhile(who as Person, (tx) =>
          tx.unsafe(`select ${b.s}.close_month($1, $2, $3::text::jsonb)`, [
            "2026-10-01",
            seen,
            JSON.stringify(reasons),
          ]),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [report, ...more] = await b.reports("2026-10");
    expect(more).toEqual([]);
    expect(report?.figures).toMatchObject({
      earned: 56_600,
      spent: 20_000,
      assets: 136_600,
      currency: "USD",
    });
    const find = (name: string) => report?.figures.accounts.find((a) => a.name === name);
    expect(find("Bank")).toMatchObject({ moved: 130_100, balance: 130_100 });
    expect(find("Box")).toMatchObject({ moved: 6_500, balance: 6_500 });
    const exceptions = await b.value<Row[]>(`select exceptions from {s}.month_reports`);
    expect(exceptions).toMatchObject([
      { what: "device", name: "Tablet", reason: "The tablet is broken" },
    ]);
    await expect(b.closeMonth("2026-10")).rejects.toThrow("October 2026 is closed already.");
  });

  it("keeps the report from everybody's hands", async () => {
    for (const sql of [
      `update {s}.month_reports set figures = '{}'`,
      `delete from {s}.month_reports`,
      `truncate {s}.month_reports cascade`,
    ])
      await expect(b.rows(sql), sql).rejects.toThrow("never changes");
    for (const who of EVERYBODY)
      for (const table of ["month_reports", "months", "business_years", "hand_entries"])
        await expect(
          b.as(who, (tx) => tx.unsafe(`delete from ${b.s}.${table} where true`)),
          `${who} ${table}`,
        ).rejects.toMatchObject({ code: "42501" });
  });

  it("lets nothing into a closed month, whoever asks (FIN-32)", async () => {
    for (const who of ["owner", "admin", "accountant", "staff"] as Person[])
      await expect(b.money(b.box, "2026-10-15", 100, who), who).rejects.toThrow(
        "October 2026 is closed.",
      );
    // The server itself, and somebody with full rights who writes the row.
    await expect(
      b.book(
        [
          { account: b.rent, debit: 100 },
          { account: b.sales, credit: 100 },
        ],
        { date: "2026-10-31" },
      ),
    ).rejects.toThrow("October 2026 is closed.");
    await expect(
      b.rows(
        `insert into {s}.journal_entries (entry_no, entry_date, source_kind, source_id) values (9999, '2026-10-31', 'test', gen_random_uuid())`,
      ),
    ).rejects.toThrow("October 2026 is closed.");
    await expect(
      b.byHand({
        kind: "normal",
        date: "2026-10-31",
        memo: "Late",
        lines: [b.line(b.rent, 5), b.line(b.sales, -5)],
      }),
    ).rejects.toThrow("October 2026 is closed.");
    await expect(
      b.call("accountant", "count_cash", [randomUUID(), b.box, "2026-10-31", 6_500, 6_500]),
    ).rejects.toThrow("October 2026 is closed.");
    // Nobody can pretend that the Owner approved a year-end entry.
    await expect(
      b.rows(
        `select set_config('corex.year_end', gen_random_uuid()::text, true), {s}.hold_month('2026-10-31')`,
      ),
    ).rejects.toThrow("October 2026 is closed.");
  });

  it("books a correction of a closed month today, and the month stays as it was (FIN-05, FIN-12)", async () => {
    const before = await b.value(`select {s}.month_print('2026-10-01')`);
    const [entry] = await b.rows<{ id: string }>(
      `select id from {s}.money_entries where entry_date = '2026-10-20'`,
    );
    await b.call("accountant", "cancel_money", [entry?.id, "Paid by the landlord's friend"]);
    const [back] = await b.rows(
      `select e.entry_date::text as day, e.kind, e.reason from {s}.journal_entries e where e.source_id = $1 and e.purpose = 'reversal'`,
      [entry?.id],
    );
    expect(back).toEqual({
      day: "2027-01-15",
      kind: "correction",
      reason: "Paid by the landlord's friend",
    });
    expect(await b.value(`select {s}.month_print('2026-10-01')`)).toBe(before);
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
  });

  it("waits for entries that are being saved, and stops the ones that come later (FIN-32)", async () => {
    const seen = await b.seen("2026-11");
    const reasons = Object.fromEntries(
      (await b.check("2026-11"))
        .filter((c) => c.state === "open")
        .map((c) => [c.id ? `${c.what}:${c.id}` : c.what, "Test"]),
    );
    const entries = Array.from({ length: 50 }, (_v, i) =>
      new Promise((r) => setTimeout(r, i * 3)).then(() => b.money(b.bank, "2026-11-30", 100 + i)),
    );
    const closing = (async () => {
      let look = seen;
      for (let i = 0; i < 200; i++) {
        try {
          return await b.meanwhile("accountant", (tx) =>
            tx.unsafe(`select ${b.s}.close_month($1, $2, $3::text::jsonb)`, [
              "2026-11-01",
              look,
              JSON.stringify(reasons),
            ]),
          );
        } catch (e) {
          // Somebody was faster; look at the figures again, as a person would.
          if (!(e instanceof Error) || !e.message.includes("in the meantime")) throw e;
          look = await b.seen("2026-11");
        }
      }
      throw new Error("never closed");
    })();
    const saved = await Promise.allSettled(entries);
    await closing;
    const good = saved.filter((r) => r.status === "fulfilled").length;
    for (const r of saved)
      if (r.status === "rejected") expect(String(r.reason)).toContain("November 2026 is closed.");
    const [now] = await b.rows(
      `select count(*)::int as n from {s}.money_entries where entry_date = '2026-11-30'`,
    );
    expect(now?.n).toBe(good);
    // The kept figures have exactly the entries that were saved.
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
    const [report] = await b.reports("2026-11");
    const sum = await b.value(
      `select sum(base_credit_minor - base_debit_minor)::bigint from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id
       where c.type = 'income' and l.entry_date between '2026-11-01' and '2026-11-30'`,
    );
    expect(report?.figures.earned).toBe(Number(sum));
  }, 60_000);

  it("closes the earlier months with it", async () => {
    await b.closeMonth("2026-12");
    expect(
      await b.rows(
        `select month::text, state from {s}.months where month < '2027-01-01' order by 1`,
      ),
    ).toEqual([
      { month: "2026-10-01", state: "closed" },
      { month: "2026-11-01", state: "closed" },
      { month: "2026-12-01", state: "closed" },
    ]);
    expect(await b.call("accountant", "closing_work")).toMatchObject({
      closed_to: "2026-12-01",
      next: null,
      can_open: "2026-12-01",
    });
  });
});

describe("months that close together, and foreign money", () => {
  let b: Shop;
  beforeAll(async () => {
    b = await business("fin_close");
    await b.money(b.bank, "2026-10-10", 50_000);
    await b.money(b.bank, "2026-12-10", 10_000);
  });
  afterAll(() => b.close());

  it("proposes the last month that is over, and keeps a report for each one", async () => {
    expect(await b.call("accountant", "closing_work")).toMatchObject({
      closed_to: null,
      next: "2026-12-01",
      opened: null,
      can_open: null,
      requests: [],
      entries: 0,
    });
    // November has no entry and no row of its own; it gets both.
    await b.closeMonth("2026-11");
    expect((await b.reports("2026-10"))[0]?.figures.earned).toBe(50_000);
    expect((await b.reports("2026-11"))[0]?.figures).toMatchObject({ earned: 0, assets: 150_000 });
    expect((await b.call<Row>("accountant", "closing_work")).next).toBe("2026-12-01");
  });

  it("needs the value of foreign money first, without exception", async () => {
    await b.call("owner", "use_currency", ["LRD", true]);
    const lrd = randomUUID();
    await b.call("owner", "add_money_account", [lrd, "Cash LRD", "cash", "LRD", 0, "2026-12-01"]);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-12-01', 'USD', 'LRD', 200)`,
    );
    await b.money(lrd, "2026-12-05", 2_000_000);
    expect(await b.open("2026-12")).toContain("values");
    const reasons = Object.fromEntries(
      (await b.check("2026-12")).map((c) => [c.id ? `${c.what}:${c.id}` : c.what, "Because"]),
    );
    await expect(b.closeMonth("2026-12", { reasons })).rejects.toThrow("Enter the exchange rates");
    // An earlier month that closes with a later one can go without it, with a reason.
    expect((await b.check("2027-01")).find((c) => c.what === "values")?.state).toBe("open");
    await b.call("accountant", "value_month", [
      "2026-12-01",
      { LRD: { rate: 250, divides: true } },
    ]);
    expect(await b.open("2026-12")).not.toContain("values");
    await b.closeMonth("2026-12");
    const [report] = await b.reports("2026-12");
    expect(report?.figures.accounts.find((a) => a.name === "Cash LRD")?.balance).toBe(8_000);
    await expect(b.call("accountant", "value_month", ["2026-12-01", {}])).rejects.toThrow(
      "is closed",
    );
  });
});

describe("opening a month again (FIN-34, FIN-35)", () => {
  let b: Shop;
  beforeAll(async () => {
    b = await business("fin_close");
    await b.money(b.bank, "2026-10-10", 50_000);
    await b.money(b.bank, "2026-11-10", 10_000);
    await b.closeMonth("2026-11");
  });
  afterAll(() => b.close());

  it("is only for the Owner, with the password", async () => {
    for (const who of ["admin", "accountant", "staff", "auditor", "outsider"] as Person[])
      await expect(b.reopen("2026-11", { who }), who).rejects.toMatchObject({ code: "42501" });
    // The server without a person cannot either.
    await expect(
      b.rows(`select {s}.open_month('2026-11-01', 'x', $1)`, ["k".repeat(40)]),
    ).rejects.toThrow("Only the Owner can do this.");
    for (const key of ["", "k".repeat(40)])
      await expect(b.reopen("2026-11", { key })).rejects.toThrow("Enter your password again");
    // The key of another person, another month, another action, or an old one.
    const wrong = [
      await b.password("admin", "open_month", "2026-11-01"),
      await b.password("owner", "open_month", "2026-10-01"),
      await b.password("owner", "close_year", "2026-11-01"),
    ];
    for (const key of wrong)
      await expect(b.reopen("2026-11", { key })).rejects.toThrow("Enter your password again");
    const old = await b.password("owner", "open_month", "2026-11-01");
    await b.rows(
      `update {s}.password_checks set right_at = clock_timestamp() - interval '121 seconds'`,
    );
    await expect(b.reopen("2026-11", { key: old })).rejects.toThrow("Enter your password again");
    await expect(b.reopen("2026-11", { reason: "  " })).rejects.toThrow("Write down why");
    // Nobody but the server can say that a password was right.
    for (const who of EVERYBODY) {
      await expect(
        b.call(who, "ask_password", [b.users.owner, "open_month", "2026-11-01"]),
        who,
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        b.call(who, "password_was_right", [randomUUID(), "k".repeat(40)]),
        who,
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        b.as(who, (tx) => tx.unsafe(`select * from ${b.s}.password_checks`)),
        who,
      ).rejects.toMatchObject({ code: "42501" });
    }
    expect(await b.state("2026-11")).toBe("closed");
  });

  it("stops guessing after five wrong passwords", async () => {
    const ask = () =>
      b.value(`select {s}.ask_password($1, 'open_month', '2026-11-01')`, [b.users.admin]);
    // Two at a time: the count is taken one after the other.
    const tries = await Promise.allSettled(Array.from({ length: 9 }, ask));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(5);
    await expect(ask()).rejects.toThrow("Too many wrong passwords");
    await b.rows(
      `update {s}.password_checks set asked_at = asked_at - interval '16 minutes', right_at = right_at - interval '16 minutes'`,
    );
    await expect(ask()).resolves.toBeTruthy();
  });

  it("opens only the latest one", async () => {
    await expect(b.reopen("2026-10")).rejects.toThrow("Only the latest closed month");
    await expect(b.reopen("2026-12")).rejects.toThrow("Only the latest closed month");
  });

  it("carries the question of the accountant to the Owner", async () => {
    const id = randomUUID();
    await expect(
      b.call("staff", "ask_to_open", [id, "2026-11-01", "Please"]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(b.call("accountant", "ask_to_open", [id, "2026-10-01", "Please"])).rejects.toThrow(
      "Only the latest closed month",
    );
    await b.call("accountant", "ask_to_open", [id, "2026-11-01", "A repair bill was found"]);
    await b.call("accountant", "ask_to_open", [id, "2026-11-01", "A repair bill was found"]);
    await expect(
      b.call("admin", "ask_to_open", [randomUUID(), "2026-11-01", "Me too"]),
    ).rejects.toThrow("asked already");
    expect((await b.call<{ requests: Row[] }>("owner", "closing_work")).requests).toMatchObject([
      { id, name: "accountant", reason: "A repair bill was found" },
    ]);
    await expect(b.call("admin", "decline_to_open", [id, "No"])).rejects.toMatchObject({
      code: "42501",
    });
    await b.call("owner", "decline_to_open", [id, "Book it in January"]);
    await expect(b.call("owner", "decline_to_open", [id, "No"])).rejects.toThrow(
      "answered already",
    );
    await b.call("accountant", "ask_to_open", [randomUUID(), "2026-11-01", "It is a large one"]);
  });

  it("keeps the report before and after, and answers the question", async () => {
    const key = await b.password("owner", "open_month", "2026-11-01");
    await b.reopen("2026-11", { key });
    await expect(b.reopen("2026-11", { key })).rejects.toThrow();
    expect(
      await b.rows(
        `select state, answered_name from {s}.month_requests order by asked_at desc limit 1`,
      ),
    ).toEqual([{ state: "opened", answered_name: "owner" }]);
    // Three whole days, to midnight in Monrovia.
    const [until] = await b.rows(
      `select open_until = date_trunc('day', clock_timestamp() at time zone 'UTC') at time zone 'UTC' + interval '4 days' as right
       from {s}.months where month = '2026-11-01'`,
    );
    expect(until?.right).toBe(true);
    // The month before stays shut as long as this one is open.
    await expect(b.reopen("2026-10")).rejects.toThrow("Only the latest closed month");
    await b.money(b.bank, "2026-11-28", -2_000);
    await b.closeMonth("2026-11");
    const [before, after] = await b.reports("2026-11");
    expect(before).toMatchObject({ cause: "closed", figures: { earned: 10_000, spent: 0 } });
    expect(after).toMatchObject({ cause: "closed", figures: { earned: 10_000, spent: 2_000 } });
    expect(await b.value(`select count(*) from {s}.month_openings`)).toBe("1");
  });

  it("closes by itself, to the second", async () => {
    await b.reopen("2026-11");
    const until = (seconds: number) =>
      b.rows(
        `update {s}.months set open_until = clock_timestamp() + $1::int * interval '1 second' where month = '2026-11-01'`,
        [seconds],
      );
    await until(1);
    await b.money(b.bank, "2026-11-29", 700);
    await until(-1);
    await expect(b.money(b.bank, "2026-11-29", 800)).rejects.toThrow("November 2026 is closed.");
    // Nobody looked yet; the first look gives it its report.
    expect(await b.state("2026-11")).toBe("open");
    expect((await b.call<Row>("accountant", "closing_work")).closed_to).toBe("2026-11-01");
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
    expect(await b.state("2026-11")).toBe("closed");
    expect((await b.reports("2026-11")).at(-1)).toMatchObject({
      version: 3,
      cause: "by_itself",
      made_name: "",
      figures: { earned: 10_700 },
    });
  });

  it("books a correction inside a month that is open again", async () => {
    await b.reopen("2026-11");
    const [entry] = await b.rows<{ id: string }>(
      `select id from {s}.money_entries where entry_date = '2026-11-28'`,
    );
    await b.call("accountant", "cancel_money", [entry?.id, "Twice"]);
    expect(
      await b.value(
        `select entry_date::text from {s}.journal_entries where source_id = $1 and purpose = 'reversal'`,
        [entry?.id],
      ),
    ).toBe("2026-11-28");
  });
});

describe("entries by hand, and the end of the year (FIN-36, FIN-85)", () => {
  let b: Shop;
  let vehicles = "";
  let lost = "";
  let costs = "";
  beforeAll(async () => {
    b = await business("fin_close");
    vehicles = await b.account("value_lost_so_far");
    lost = await b.account("value_lost");
    costs = await b.account("estimated_costs");
    await b.money(b.bank, "2026-10-10", 50_000);
    await b.money(b.bank, "2026-12-10", 10_000);
  });
  afterAll(() => b.close());
  const phoneBill = (more: Row = {}) => ({
    kind: "normal",
    date: "2026-12-31",
    memo: "Phone of December",
    lines: [b.line(b.phone, 4_000), b.line(costs, -4_000)],
    ...more,
  });

  it("needs two equal sides and an account that no list stands behind", async () => {
    const lines = (...l: Row[]) => b.byHand(phoneBill({ lines: l }));
    await expect(lines(b.line(b.phone, 4_000))).rejects.toThrow("at least two lines");
    await expect(lines(b.line(b.phone, 4_000), b.line(costs, -3_999))).rejects.toThrow("not equal");
    await expect(
      lines({ account: b.phone, debit: 4_000, credit: 4_000 }, b.line(costs, 0)),
    ).rejects.toThrow("one amount");
    await expect(lines(b.line(b.phone, -4_000), { account: costs, debit: -4_000 })).rejects.toThrow(
      "one amount",
    );
    for (const key of ["customers", "suppliers", "customer_credit", "tax_due", "staff_money"])
      await expect(
        lines(b.line(b.phone, 100), b.line(await b.account(key), -100)),
        key,
      ).rejects.toThrow("cannot be used");
    await expect(lines(b.line(b.phone, 100), b.line(b.bank, -100))).rejects.toThrow(
      "cannot be used",
    );
    await expect(lines(b.line(b.phone, 100), b.line(randomUUID(), -100))).rejects.toThrow(
      "Choose an account",
    );
    await expect(b.byHand(phoneBill({ memo: " " }))).rejects.toThrow("what it is for");
    for (const who of ["staff", "auditor", "outsider"] as Person[])
      await expect(b.byHand(phoneBill(), who), who).rejects.toMatchObject({ code: "42501" });
    const offered = await b.as("accountant", (tx) =>
      tx.unsafe<{ id: string }[]>(`select id from ${b.s}.hand_accounts()`),
    );
    expect(offered.map((a) => a.id)).toContain(costs);
    expect(offered.map((a) => a.id)).not.toContain(b.bank);
  });

  it("is saved once, books itself back on the first of the month, and can be taken back", async () => {
    const id = randomUUID();
    const p = phoneBill({ back: true });
    await Promise.all([1, 2, 3].map(() => b.byHand(p, "accountant", id).catch(() => null)));
    expect((await b.byHand(p, "accountant", id)).result).toBe("booked");
    await expect(b.byHand(phoneBill(), "accountant", id)).rejects.toThrow("other details");
    const entries = () =>
      b.rows(
        `select entry_date::text as day, purpose, kind from {s}.journal_entries where source_id = $1 order by entry_no`,
        [id],
      );
    expect(await entries()).toEqual([
      { day: "2026-12-31", purpose: "booking", kind: "normal" },
      { day: "2027-01-01", purpose: "back", kind: "correction" },
    ]);
    await expect(b.call("accountant", "take_back_entry", [id, ""])).rejects.toThrow(
      "Write down why",
    );
    await b.call("accountant", "take_back_entry", [id, "The bill came"]);
    await expect(b.call("accountant", "take_back_entry", [id, "Again"])).rejects.toThrow("already");
    expect((await entries()).slice(2)).toEqual([
      { day: "2026-12-31", purpose: "reversal", kind: "correction" },
      { day: "2027-01-01", purpose: "reversal_back", kind: "correction" },
    ]);
    const [sum] = await b.rows(
      `select coalesce(sum(balance), 0)::int as n from {s}.balances_on('2027-01-15') where account_id = $1`,
      [costs],
    );
    expect(sum?.n).toBe(0);
    await expect(b.rows(`update {s}.hand_entries set memo = 'Other'`)).rejects.toThrow("stays");
    await expect(b.rows(`delete from {s}.hand_entries`)).rejects.toThrow("stays");
  });

  it("changes a closed year only with the Owner, and shows each closed month before and after", async () => {
    // April 2027: January to March are closed, December too.
    await b.setClock("2027-04-10 10:00+00");
    await b.money(b.bank, "2027-02-10", 7_000);
    await b.closeMonth("2027-03");
    const yearEnd = {
      kind: "year_end",
      // Any day of the year; it is booked on the last one.
      date: "2026-12-05",
      memo: "The truck lost value",
      lines: [b.line(lost, 9_000), b.line(vehicles, -9_000)],
    };
    await expect(b.byHand({ ...yearEnd, date: "2027-02-01" })).rejects.toThrow("not over yet");
    const { id, result } = await b.byHand(yearEnd);
    expect(result).toBe("waiting");
    expect(
      await b.value(`select count(*) from {s}.journal_entries where source_id = $1`, [id]),
    ).toBe("0");
    expect((await b.call<Row>("owner", "closing_work")).entries).toBe(1);
    for (const who of ["admin", "accountant", "staff", "auditor", "outsider"] as Person[]) {
      await expect(b.call(who, "approve_entry", [id]), who).rejects.toMatchObject({
        code: "42501",
      });
      await expect(b.call(who, "decline_entry", [id, "No"]), who).rejects.toMatchObject({
        code: "42501",
      });
    }
    await expect(b.rows(`select {s}.approve_entry($1)`, [id])).rejects.toThrow("Only the Owner");

    const other = await b.byHand({ ...yearEnd, memo: "A guess" });
    await b.call("owner", "decline_entry", [other.id, "Not this one"]);
    await expect(b.call("owner", "approve_entry", [other.id])).rejects.toThrow("answered already");

    // Two at the same moment book it once.
    const both = await Promise.allSettled(
      [1, 2].map(() =>
        b.meanwhile("owner", (tx) => tx.unsafe(`select ${b.s}.approve_entry($1)`, [id])),
      ),
    );
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await b.rows(
        `select entry_date::text as day, kind from {s}.journal_entries where source_id = $1`,
        [id],
      ),
    ).toEqual([{ day: "2026-12-31", kind: "year_end" }]);

    // December and the three months after it keep both reports. October and November did not change.
    for (const month of ["2026-10", "2026-11"]) expect(await b.reports(month)).toHaveLength(1);
    for (const month of ["2026-12", "2027-01", "2027-02", "2027-03"]) {
      const [before, after, ...more] = await b.reports(month);
      expect(more).toEqual([]);
      expect(after?.cause).toBe("year_end");
      const value = (r: typeof before, name: string) =>
        r?.figures.accounts.find((a) => a.name === name)?.balance ?? 0;
      expect(value(after, "Value lost so far") - value(before, "Value lost so far")).toBe(-9_000);
      const kept = "Profit kept from earlier years";
      // The profit of the old year stands in what was kept, from the first day of the new one.
      expect(value(after, kept) - value(before, kept)).toBe(month === "2026-12" ? 0 : 9_000);
      expect(after?.figures.earned).toBe(before?.figures.earned);
    }
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
    expect(await b.state("2026-12")).toBe("closed");
    await expect(b.money(b.bank, "2026-12-31", 5)).rejects.toThrow("December 2026 is closed.");
    await expect(b.call("accountant", "take_back_entry", [id, "No"])).rejects.toThrow(
      "corrected with another one",
    );
  });

  it("gives the reports with and without the year-end entries", async () => {
    const amounts = await b.as("accountant", (tx) =>
      tx.unsafe<{ account_id: string; amount: string }[]>(
        `select * from ${b.s}.year_end_amounts('2026-01-01', '2026-12-31')`,
      ),
    );
    expect(Object.fromEntries(amounts.map((a) => [a.account_id, Number(a.amount)]))).toEqual({
      [lost]: 9_000,
      [vehicles]: -9_000,
    });
    // The list behind a figure leaves out the same entries as the figure does.
    const behind = async (report: string, part: string | null, from: string, to: string) =>
      (
        await b.as("accountant", (tx) =>
          tx.unsafe<{ memo: string }[]>(
            `select memo from ${b.s}.entries_behind($1, $2, $3, $4, 'billed', $5)`,
            [report, report === "profit" ? lost : vehicles, from, to, part],
          ),
        )
      ).map((e) => e.memo);
    const [truck, year] = ["The truck lost value", ["2026-01-01", "2026-12-31"] as const];
    expect(await behind("profit", null, ...year)).toEqual([truck]);
    expect(await behind("profit", "without_year_end", ...year)).toEqual([]);
    expect(await behind("balance", null, ...year)).toEqual([truck]);
    expect(await behind("balance", "without_year_end", ...year)).toEqual([]);
    // In the year after it, the entry is a part of what the business starts with.
    expect(await behind("balance", "without_year_end", "2026-01-01", "2027-03-31")).toEqual([
      truck,
    ]);
  });

  it("closes the year for good", async () => {
    const [year] = await b.rows<{ id: string }>(
      `select id from {s}.business_years where name = '2026'`,
    );
    const [next] = await b.rows<{ id: string }>(
      `select id from {s}.business_years where name = '2027'`,
    );
    const close = async (id = year?.id ?? "", who: Person = "owner") =>
      b.call(who, "close_year", [id, await b.password(who, "close_year", id)]);
    for (const who of ["admin", "accountant", "staff", "auditor"] as Person[])
      await expect(close(year?.id, who), who).rejects.toMatchObject({ code: "42501" });
    await expect(close(next?.id)).rejects.toThrow("not over yet");
    const waiting = await b.byHand({
      kind: "year_end",
      date: "2026-12-31",
      memo: "Rent of December",
      lines: [b.line(b.rent, 100), b.line(costs, -100)],
    });
    await expect(close()).rejects.toThrow("waits for an answer");
    await expect(b.call("owner", "close_year", [year?.id, "k".repeat(40)])).rejects.toThrow();
    await b.call("accountant", "take_back_entry", [waiting.id, "Not needed"]);
    await expect(b.call("owner", "close_year", [year?.id, "k".repeat(40)])).rejects.toThrow(
      "Enter your password again",
    );
    await close();
    await expect(close()).rejects.toThrow("closed already");
    for (const sql of [
      `update {s}.business_years set state = 'open', closed_at = null where name = '2026'`,
      `update {s}.months set state = 'open' where month = '2026-12-01'`,
    ])
      await expect(b.rows(sql)).rejects.toThrow("A closed year is never opened again.");

    // A last entry of the outside accountant still comes in, with the Owner, until 2027 is closed.
    const late = await b.byHand({
      kind: "year_end",
      date: "2026-12-31",
      memo: "Rent of December",
      lines: [b.line(b.rent, 100), b.line(costs, -100)],
    });
    await b.call("owner", "approve_entry", [late.id]);
    expect(await b.reports("2026-12")).toHaveLength(3);
    await b.setClock("2028-02-10 10:00+00");
    await b.closeMonth("2027-12");
    await close(next?.id);
    await expect(
      b.byHand({
        kind: "year_end",
        date: "2026-12-31",
        memo: "Too late",
        lines: [b.line(b.rent, 1), b.line(costs, -1)],
      }),
    ).rejects.toThrow("The year after it is closed.");
    await expect(b.reopen("2027-12")).rejects.toThrow("A closed year is never opened again.");
  });

  it("notices when somebody got around the rules", async () => {
    await b.rows(`alter table {s}.journal_lines disable trigger user`);
    await b.rows(
      `update {s}.journal_lines set memo = memo, base_debit_minor = base_debit_minor + 1, debit_minor = debit_minor + 1
       where base_debit_minor > 0 and entry_date = '2026-10-10'`,
    );
    expect(await b.call("accountant", "check_closed_months")).toEqual(["2026-10-01"]);
    expect((await b.call<Row>("owner", "closing_work")).changed).toEqual(["2026-10-01"]);
    await b.rows(
      `update {s}.journal_lines set base_debit_minor = base_debit_minor - 1, debit_minor = debit_minor - 1
       where base_debit_minor > 0 and entry_date = '2026-10-10'`,
    );
    await b.rows(`alter table {s}.journal_lines enable trigger user`);
    expect(await b.call("accountant", "check_closed_months")).toEqual([]);
  });
});

describe("work from a device for a month that was closed (FIN-37)", () => {
  let b: Shop;
  const secret = "c".repeat(40);
  beforeAll(async () => {
    b = await business("fin_close");
    await b.call("owner", "allow_device", [randomUUID(), "Phone", secret]);
  });
  afterAll(() => b.close());

  it("waits with its own day before, during and after closing", async () => {
    const send = (seq: number, id = randomUUID()) =>
      b
        .meanwhile("accountant", (tx) =>
          tx.unsafe<{ v: { state: string; problem: string | null } }[]>(
            `select ${b.s}.receive_device_work($1, $2, $3, 'money', $4::text::jsonb, $5, $5) as v`,
            [
              secret,
              id,
              seq,
              JSON.stringify({
                kind: "out",
                date: "2026-10-12",
                account: b.box,
                amount: 100 * seq,
                parts: [{ account: b.rent, amount: 100 * seq }],
              }),
              NOW,
            ],
          ),
        )
        .then(([row]) => row?.v);
    expect((await send(1))?.state).toBe("booked");
    // At the same moment as the closing, either it is in the month or it waits.
    const results = await Promise.all([
      send(2),
      b.closeMonth("2026-10").catch(() => b.closeMonth("2026-10")),
    ]);
    if ((await b.state("2026-10")) !== "closed") await b.closeMonth("2026-10");
    const third = randomUUID();
    expect(await send(3, third)).toEqual({ state: "waiting", problem: "October 2026 is closed." });
    expect(await send(3, third)).toEqual({ state: "waiting", problem: "October 2026 is closed." });
    const rows = await b.rows<{ seq: string; state: string; date: string; booked: boolean }>(
      `select d.seq, d.state, d.payload ->> 'date' as date,
         exists (select 1 from {s}.money_entries m where m.id = d.id) as booked
       from {s}.device_entries d order by d.seq`,
    );
    expect(rows.map((r) => r.date)).toEqual(["2026-10-12", "2026-10-12", "2026-10-12"]);
    for (const r of rows) expect(r.booked).toBe(r.state === "booked");
    expect(rows[1]?.state).toBe(results[0]?.state);
    expect(await b.call("owner", "check_closed_months")).toEqual([]);
    // It counts as open when the next month closes.
    expect(await b.open("2026-11")).toContain("device_work");
  });
});
