// What comes back regularly in Corex Finance: repeating invoices and bills, reminders, and the list of
// what was sent. FIN-22, FIN-23.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Business, EVERYBODY, NOW, openBusiness, type Row } from "./finance-helpers.ts";

let b: Business;
let customer: string;
let supplier: string;
let usd: string;
let rent: string;

const day = (date: string) => b.setClock(`${date} 09:00+00`);
const repeat = async (o: Row = {}) => {
  const { id = randomUUID(), ...more } = o as Row & { id?: string };
  const buying = more.kind === "bill";
  await b.call("accountant", "save_repeating", [
    id,
    {
      kind: "invoice",
      contact: buying ? supplier : customer,
      currency: "USD",
      every: "month",
      start: "2027-01-31",
      pay_days: 10,
      finish: true,
      lines: [
        {
          description: "Internet",
          quantity: 1,
          price: 5000,
          ...(buying ? { account: rent } : {}),
        },
      ],
      ...more,
    },
  ]);
  return id;
};
const run = () => b.call<number>("owner", "run_repeating");
const made = async (id: string) =>
  (
    await b.rows<{ d: string }>(
      `select period::text as d from {s}.repeating_made where repeating_id = $1 order by period`,
      [id],
    )
  ).map((r) => r.d);
const invoice = async (due: string, o: { contact?: string; date?: string } = {}) => {
  const id = randomUUID();
  await b.call("accountant", "save_sales_invoice", [
    id,
    o.contact ?? customer,
    "USD",
    due,
    null,
    [{ description: "Rice", quantity: 1, price: 10_000 }],
    {},
  ]);
  await b.call("accountant", "issue_sales_invoice", [id, o.date ?? "2027-01-05"]);
  return id;
};
const pay = (id: string, amount = 10_000) =>
  b.call("accountant", "record_sales_payment", [randomUUID(), id, amount, "cash", usd, null]);
const due = async () =>
  (await b.rows(`select invoice_id, days from {s}.due_reminders()`)).map((r) => [
    r.invoice_id,
    r.days,
  ]);
const take = (id: string | null = null) =>
  b.value<{ id: string; to: string; document: Row } | null>(`select {s}.take_message($1)`, [id]);
const messageState = (id: string) =>
  b.value(
    `select state from {s}.messages where document_id = $1 order by created_at desc limit 1`,
    [id],
  );

beforeAll(async () => {
  b = await openBusiness("fin_reg", { start: "2026-01-01" });
  usd = randomUUID();
  await b.call("owner", "add_money_account", [usd, "Cash", "cash", "USD"]);
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  customer = randomUUID();
  supplier = randomUUID();
  await b.rows(
    `insert into {s}.counterparties (id, name, type, email) values
      ($1, 'Harbour Kitchen', 'customer', 'pay@harbour.test'), ($2, 'Landlord', 'vendor', null)`,
    [customer, supplier],
  );
}, 120_000);
afterAll(async () => {
  await b.close();
});
beforeEach(async () => {
  await b.setClock(NOW);
  await b.rows(`update {s}.repeating set state = 'ended' where state <> 'ended'`);
});

describe("FIN-22, repeating", () => {
  it("makes one for each month, also from the 31st over February", async () => {
    const id = await repeat();
    expect(await run()).toBe(0);
    await day("2027-01-31");
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    await day("2027-02-27");
    expect(await run()).toBe(0);
    await day("2027-02-28");
    expect(await run()).toBe(1);
    await day("2027-03-31");
    await run();
    expect(await made(id)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    const list = await b.rows(
      `select i.issue_date::text as d, i.due_date::text as due, i.status, i.number is not null as numbered, i.created_by
       from {s}.sales_invoices i join {s}.repeating_made m on m.document_id = i.id where m.repeating_id = $1 order by 1`,
      [id],
    );
    expect(list).toHaveLength(3);
    expect(list[1]).toEqual({
      d: "2027-02-28",
      due: "2027-03-10",
      status: "issued",
      numbered: true,
      // Nobody made it: it came by itself.
      created_by: null,
    });
  });

  it("makes it once when ten people open the page at the same moment", async () => {
    const id = await repeat({ start: "2027-01-15" });
    const all = await Promise.all(
      Array.from({ length: 10 }, () =>
        b.meanwhile("accountant", (tx) => tx.unsafe(`select ${b.s}.run_repeating() as n`)),
      ),
    );
    expect(all.reduce((n, [r]) => n + Number(r?.n), 0)).toBe(1);
    expect(await made(id)).toEqual(["2027-01-15"]);
  });

  it("catches up after a long break; what is more than a month late waits as a draft", async () => {
    const id = await repeat({ start: "2027-01-20", email: true });
    await day("2027-05-02");
    while ((await run()) > 0);
    const list = await b.rows(
      `select m.period::text as d, i.status,
         (select count(*)::int from {s}.messages x where x.document_id = i.id) as mails
       from {s}.repeating_made m join {s}.sales_invoices i on i.id = m.document_id where repeating_id = $1 order by 1`,
      [id],
    );
    expect(list).toEqual([
      { d: "2027-01-20", status: "draft", mails: 0 },
      { d: "2027-02-20", status: "draft", mails: 0 },
      { d: "2027-03-20", status: "draft", mails: 0 },
      { d: "2027-04-20", status: "issued", mails: 1 },
    ]);
  });

  it("counts from today when the month of its day was closed", async () => {
    const id = await repeat({ start: "2027-01-31" });
    await b.rows(`select {s}.ensure_month('2027-01-01')`);
    await b.rows(`update {s}.months set state = 'closed' where month = '2027-01-01'`);
    await day("2027-02-02");
    await run();
    await b.rows(`update {s}.months set state = 'open' where month = '2027-01-01'`);
    expect(
      await b.value(
        `select issue_date::text from {s}.sales_invoices where id = (select document_id from {s}.repeating_made where repeating_id = $1)`,
        [id],
      ),
    ).toBe("2027-02-02");
  });

  it("every two weeks, every year, and until its last day", async () => {
    const weeks = await repeat({
      every: "week",
      count: 2,
      start: "2027-01-15",
      ends: "2027-02-20",
    });
    const years = await repeat({ every: "year", start: "2027-01-15" });
    await day("2027-03-15");
    while ((await run()) > 0);
    expect(await made(weeks)).toEqual(["2027-01-15", "2027-01-29", "2027-02-12"]);
    expect(await b.value(`select state from {s}.repeating where id = $1`, [weeks])).toBe("ended");
    expect(await b.value(`select next_on::text from {s}.repeating where id = $1`, [years])).toBe(
      "2028-01-15",
    );
    await expect(b.call("owner", "set_repeating", [weeks, "running"])).rejects.toThrow(/has ended/);
  });

  it("skips what was missed during a pause", async () => {
    const id = await repeat({ start: "2027-01-15" });
    await run();
    await b.call("accountant", "set_repeating", [id, "paused"]);
    await day("2027-04-01");
    expect(await run()).toBe(0);
    await b.call("accountant", "set_repeating", [id, "running"]);
    expect(await run()).toBe(0);
    await day("2027-04-15");
    await run();
    expect(await made(id)).toEqual(["2027-01-15", "2027-04-15"]);
  });

  it("makes bills too, booked by itself or as a draft, and does not ask about a similar one", async () => {
    const id = await repeat({ kind: "bill", start: "2027-01-15", every: "week" });
    const drafts = await repeat({ kind: "bill", start: "2027-01-15", finish: false });
    await day("2027-01-22");
    while ((await run()) > 0);
    const states = (of: string) =>
      b.rows(
        `select x.status, x.total_minor::int as total from {s}.repeating_made m join {s}.bills x on x.id = m.document_id
         where m.repeating_id = $1 order by m.period`,
        [of],
      );
    expect(await states(id)).toEqual([
      { status: "booked", total: 5000 },
      { status: "booked", total: 5000 },
    ]);
    expect(await states(drafts)).toEqual([{ status: "draft", total: 5000 }]);
  });

  it("says why one cannot be made, keeps its turn, and goes on with the others", async () => {
    const tax = randomUUID();
    await b.call("owner", "save_tax", [tax, "Levy", 5, null]);
    const line = { description: "Hosting", quantity: 1, price: 100 };
    const category = await b.call<string>("owner", "add_category", ["Hosting", "income"]);
    const broken = await repeat({ start: "2027-01-15", lines: [{ ...line, account: category }] });
    const fine = await repeat({ start: "2027-01-15" });
    await b.rows(`update {s}.chart_accounts set active = false where id = $1`, [category]);
    expect(await run()).toBe(1);
    expect(await made(fine)).toHaveLength(1);
    expect(await made(broken)).toEqual([]);
    expect(await b.value(`select problem from {s}.repeating where id = $1`, [broken])).toMatch(
      /category/,
    );
    await b.rows(`update {s}.chart_accounts set active = true where id = $1`, [category]);
    expect(await run()).toBe(0);
    await b.call("accountant", "retry_repeating", [broken]);
    expect(await run()).toBe(1);
    expect(await made(broken)).toEqual(["2027-01-15"]);
  });

  it("is changed for the next time, never for what was made", async () => {
    const id = await repeat({ start: "2027-01-15" });
    await run();
    await expect(repeat({ id, start: "2027-01-15", revision: 1, notes: "New" })).rejects.toThrow(
      /already made/,
    );
    await repeat({ id, start: "2027-02-10", revision: 1 });
    await expect(repeat({ id, start: "2027-02-11", revision: 1 })).rejects.toThrow(
      /Somebody else changed/,
    );
    await day("2027-03-10");
    while ((await run()) > 0);
    expect(await made(id)).toEqual(["2027-01-15", "2027-02-10", "2027-03-10"]);
  });

  it("refuses what makes no sense, and belongs to the office", async () => {
    for (const [o, say] of [
      [{ start: null }, /date/],
      [{ start: "2026-11-01" }, /more than a month ago/],
      [{ lines: [] }, /at least one line/],
      [{ lines: [{ description: "x", quantity: 1, price: 0 }] }, /greater than zero/],
      [{ kind: "bill", lines: [{ description: "x", quantity: 1, price: 1 }] }, /category/],
      [{ contact: randomUUID() }, /customer/],
      [{ finish: false, email: true }, /check/],
    ] as const)
      await expect(repeat(o), JSON.stringify(o)).rejects.toThrow(say);
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(b.call(who, "run_repeating"), who).rejects.toThrow(/role/);
      await expect(b.call(who, "save_repeating", [randomUUID(), {}]), who).rejects.toThrow(/role/);
    }
  });
});

describe("FIN-23, reminders", () => {
  beforeEach(async () => {
    // The late invoices of the test before stay out of this one.
    await b.rows(`update {s}.counterparties set remind = false`);
    await b.rows(`update {s}.business set reminders = 'email'`);
    await b.rows(
      `update {s}.messages set state = 'not_needed' where state in ('waiting', 'sending')`,
    );
  });
  const person = async (email: string | null = "x@customer.test") => {
    const id = randomUUID();
    await b.rows(
      `insert into {s}.counterparties (id, name, type, email) values ($1, $2, 'customer', $3)`,
      [id, `Customer ${id.slice(0, 5)}`, email],
    );
    return id;
  };
  const mine = async (id: string) => (await due()).filter((d) => d[0] === id).map((d) => d[1]);

  it("reminds three days before, three after and two weeks after, once each", async () => {
    const id = await invoice("2027-02-01", { contact: await person() });
    const seen: unknown[] = [];
    for (let d = Date.UTC(2027, 0, 20); d <= Date.UTC(2027, 2, 10); d += 86_400_000) {
      const date = new Date(d).toISOString().slice(0, 10);
      await day(date);
      await b.rows(`select {s}.plan_reminders()`);
      const m = await take();
      if (m) {
        expect(m).toMatchObject({ to: "x@customer.test", document: { id } });
        await b.rows(`select {s}.finish_message($1, true)`, [m.id]);
        seen.push(date);
      }
    }
    expect(seen).toEqual(["2027-01-29", "2027-02-04", "2027-02-15"]);
  });

  it("never writes to everybody who is late since long ago", async () => {
    const id = await invoice("2027-01-06", { contact: await person() });
    await day("2027-04-01");
    expect(await mine(id)).toEqual([]);
    // Only the latest rule counts, and only in its week.
    await day("2027-01-22");
    expect(await mine(id)).toEqual([14]);
    await day("2027-01-27");
    expect(await mine(id)).toEqual([]);
  });

  it("does not send when it was paid between planning and sending", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    await b.rows(`select {s}.plan_reminders()`);
    expect(await messageState(id)).toBe("waiting");
    await pay(id);
    expect(await take()).toBeNull();
    expect(await messageState(id)).toBe("not_needed");
  });

  it("still reminds about the rest of a part payment, and not about a cancelled invoice", async () => {
    const [part, gone] = [
      await invoice("2027-01-12", { contact: await person() }),
      await invoice("2027-01-12", { contact: await person() }),
    ];
    await b.rows(`select {s}.plan_reminders()`);
    await pay(part, 4000);
    await b.call("accountant", "cancel_sales_invoice", [gone, "Wrong"]);
    const m = await take();
    expect(m?.document).toMatchObject({ id: part, open: 6000 });
    expect(await take()).toBeNull();
  });

  it("is planned once and taken by one, however many servers ask", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    await Promise.all(b.others.map((c) => c.unsafe(`select ${b.s}.plan_reminders()`)));
    const taken = await Promise.all(
      b.others.map(async (c) => {
        const [row] = await c.unsafe<{ m: unknown }[]>(`select ${b.s}.take_message() as m`);
        return row?.m;
      }),
    );
    expect(taken.filter(Boolean)).toHaveLength(1);
    expect(
      await b.value(`select count(*)::int from {s}.messages where document_id = $1`, [id]),
    ).toBe(1);
  });

  it("takes a message again when the server stopped in the middle, at most three times", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    await b.rows(`select {s}.plan_reminders()`);
    const first = await take();
    expect(first).not.toBeNull();
    expect(await take()).toBeNull();
    for (const at of ["15:00", "15:30"]) {
      await b.setClock(`2027-01-15 ${at}+00`);
      // The same id: the email service knows it and does not send it twice.
      expect((await take())?.id).toBe(first?.id);
    }
    await b.setClock("2027-01-15 16:00+00");
    expect(await take()).toBeNull();
    expect(await messageState(id)).toBe("sending");
  });

  it("says that an email failed, and tries again when somebody asks", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    await b.rows(`select {s}.plan_reminders()`);
    const m = await take();
    await b.rows(`select {s}.finish_message($1, false, 'No such address')`, [m?.id]);
    expect(await messageState(id)).toBe("failed");
    expect(await take()).toBeNull();
    await b.call("accountant", "retry_message", [m?.id]);
    expect((await take())?.id).toBe(m?.id);
    // Tried again at a better address, by somebody who may write to customers.
    await b.rows(`select {s}.finish_message($1, false, 'No such address')`, [m?.id]);
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "retry_message", [m?.id, "a@b.test"]), who).rejects.toThrow();
    await b.call("accountant", "retry_message", [m?.id, " new@customer.test "]);
    expect(await take()).toMatchObject({ id: m?.id, to: "new@customer.test" });
    await b.rows(`select {s}.finish_message($1, true)`, [m?.id]);
    // What arrived is not sent once more.
    await b.call("accountant", "retry_message", [m?.id, "third@customer.test"]).catch(() => null);
    expect(await take()).toBeNull();
    expect(await messageState(id)).toBe("sent");
  });

  it("lets the office give up on an email that cannot arrive", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    await b.rows(`select {s}.plan_reminders()`);
    const m = await take();
    await b.rows(`select {s}.finish_message($1, false, 'No such address')`, [m?.id]);
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "forget_message", [m?.id]), who).rejects.toThrow();
    await b.call("accountant", "forget_message", [m?.id]);
    await b.call("accountant", "forget_message", [m?.id]).catch(() => null);
    expect(await messageState(id)).toBe("not_needed");
    expect(await take()).toBeNull();
  });

  it("leaves people alone who are not to be reminded, have no address, or were just written to", async () => {
    const quiet = await person();
    await b.rows(`update {s}.counterparties set remind = false where id = $1`, [quiet]);
    const none = await person(null);
    const [a, c, d] = [
      await invoice("2027-01-12", { contact: quiet }),
      await invoice("2027-01-12", { contact: none }),
      await invoice("2027-01-12", { contact: await person() }),
    ];
    expect(await mine(a)).toEqual([]);
    // Somebody has to call them: they are on the list, and no email is planned.
    expect(await mine(c)).toEqual([3]);
    await b.call("accountant", "write_message", [
      randomUUID(),
      {
        kind: "invoice",
        document: d,
        channel: "whatsapp",
        to: "+231770000001",
        words: "Hello",
        reminder: true,
      },
    ]);
    expect(await mine(d)).toEqual([]);
    await b.rows(`select {s}.plan_reminders()`);
    expect(await take()).toBeNull();
  });

  it("does nothing when reminders are off, and only shows the list when the client wants that", async () => {
    const id = await invoice("2027-01-12", { contact: await person() });
    const steps = await b.rows<Row>(
      `select id, days, subject, words from {s}.reminder_steps where active order by days`,
    );
    await b.call("admin", "save_reminders", ["off", steps]);
    expect(await due()).toEqual([]);
    await b.call("admin", "save_reminders", ["list", steps]);
    expect(await mine(id)).toEqual([3]);
    expect(await b.value(`select {s}.plan_reminders()`)).toBe(0);
    // A rule that is taken off the list stops; another day is a new rule.
    await b.call("owner", "save_reminders", ["email", [{ days: 2, subject: "S", words: "W" }]]);
    expect(await mine(id)).toEqual([2]);
    await expect(
      b.call("owner", "save_reminders", [
        "email",
        [
          { days: 2, subject: "S", words: "W" },
          { days: 2, subject: "S", words: "W" },
        ],
      ]),
    ).rejects.toThrow(/same day/);
    await b.call("owner", "save_reminders", ["email", steps]);
    for (const who of ["accountant", "staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "save_reminders", ["off", []]), who).rejects.toThrow(/role/);
  });
});

describe("messages", () => {
  const write = (id: string, o: Row = {}, who: (typeof EVERYBODY)[number] = "accountant") =>
    b.call(who, "write_message", [
      randomUUID(),
      { kind: "invoice", document: id, channel: "email", to: "a@b.test", words: "Hello", ...o },
    ]);

  it("goes to a real address, about a finished document", async () => {
    const id = await invoice("2027-02-20");
    for (const to of ["", "nobody", "a@b", "a b@c.de", "a@b.de, c@d.ef", "A <a@b.de>"])
      await expect(write(id, { to }), to).rejects.toThrow(/email address/);
    await write(id);
    const m = await take();
    expect(m).toMatchObject({ to: "a@b.test", document: { id } });
    const draft = randomUUID();
    await b.call("accountant", "save_sales_invoice", [
      draft,
      customer,
      "USD",
      null,
      null,
      [{ description: "x", quantity: 1, price: 1 }],
      {},
    ]);
    await expect(write(draft)).rejects.toThrow(/Finish the document/);
  });

  it("stops after 300 emails on one day", async () => {
    const id = await invoice("2027-02-21");
    await b.rows(
      `insert into {s}.messages (id, document_kind, document_id, contact_id, channel, to_address, words, state, claimed_at)
       select gen_random_uuid(), 'invoice', $1, $2, 'email', 'a@b.test', 'x', 'sent', $3::timestamptz from generate_series(1, 300)`,
      [id, customer, NOW],
    );
    await write(id);
    expect(await take()).toBeNull();
    await b.setClock("2027-01-16 15:00+00");
    expect(await take()).not.toBeNull();
  });

  it("is sent by the server alone, and written only by those who may sell", async () => {
    const id = await invoice("2027-02-22");
    for (const who of EVERYBODY)
      for (const [fn, args] of [
        ["take_message", [null]],
        ["plan_reminders", []],
        ["finish_message", [randomUUID(), true]],
      ] as const)
        await expect(b.call(who, fn, [...args]), `${who} ${fn}`).rejects.toThrow(
          /permission denied/,
        );
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(write(id, {}, who), who).rejects.toThrow(/cannot do this/);
  });

  // The last one: it turns this schema into a demo.
  it("FIN-23: nothing is ever sent from a demo, whoever asks", async () => {
    const id = await invoice("2027-01-12");
    await b.rows(`update {s}.counterparties set remind = true where id = $1`, [customer]);
    await write(id);
    await b.rows(`update {s}.business set reminders = 'email'`);
    await b.rows(`create function {s}.demo_prepare() returns void language sql as $$ select $$`);
    for (const who of EVERYBODY) await expect(write(id, {}, who), who).rejects.toThrow();
    await expect(write(id, {}, "owner")).rejects.toThrow(/Nothing is sent from the demo/);
    await expect(write(id, { channel: "whatsapp" }, "owner")).rejects.toThrow(/from the demo/);
    expect(await take()).toBeNull();
    expect(await b.value(`select {s}.plan_reminders()`)).toBe(0);
    // The list still shows whom one would remind, and repeating invoices send nothing.
    expect((await due()).some((d) => d[0] === id)).toBe(true);
    const again = await repeat({ start: "2027-01-15", email: true });
    await run();
    expect(await made(again)).toHaveLength(1);
    expect(
      await b.value(
        `select count(*)::int from {s}.messages where document_id = (select document_id from {s}.repeating_made where repeating_id = $1)`,
        [again],
      ),
    ).toBe(0);
  });
});
