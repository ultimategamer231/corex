// Paying suppliers and salaries in Corex Finance: details a second person confirms, payment runs that
// somebody else approves, and what is booked after the bank paid. FIN-47, FIN-48, FIN-49, FIN-50.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let bank: string;
let cash: string;
let lrd: string;
let rent: string;
let salaries: string;
const people: Record<"mary" | "john" | "sam", string> = { mary: "", john: "", sam: "" };

const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
const supplier = async (name = `Supplier ${randomUUID().slice(0, 8)}`) =>
  b.value(`insert into {s}.counterparties (name, type) values ($1, 'vendor') returning id`, [name]);
const details = (o: Row = {}) => ({
  kind: "bank",
  company: "Ecobank",
  holder: "Doe Trading",
  number: `10${String(Math.random()).slice(2, 12)}`,
  ...o,
});
/** Details that somebody added and another person confirmed. */
const payTo = async (o: Row, by: [Person, Person] = ["accountant", "admin"]) => {
  const id = randomUUID();
  await b.call(by[0], "add_payee_detail", [id, details(o)]);
  await b.call(by[1], "confirm_payee_detail", [id]);
  return id;
};
const ready = async (name?: string) => {
  const id = await supplier(name);
  await payTo({ contact: id });
  return id;
};
async function bill(contact: string, price: number, o: Row = {}) {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    {
      contact,
      currency: "USD",
      date: "2027-01-05",
      lines: [{ description: "Rice", quantity: 1, price, account: rent }],
      ...o,
    },
  ]);
  await b.call("accountant", "book_bill", [id, true, o.currency === "LRD" ? 200 : null, false]);
  return id;
}
type Use = { bill: string; amount: number } | { payslip: string };
const content = (uses: Use[], o: Row = {}) => ({
  account: bank,
  day: "2027-01-15",
  category: salaries,
  uses,
  ...o,
});
const prepare = async (uses: Use[], o: Row & { who?: Person } = {}) => {
  const { who = "accountant", ...more } = o;
  return b.call<string>(who, "prepare_payment_run", [randomUUID(), content(uses, more)]);
};
const key = async (who: Person, what: string, action = "approve_run") => {
  const secret = randomUUID() + randomUUID();
  const id = await b.value(`select {s}.ask_password($1, $2, $3)`, [b.users[who], action, what]);
  await b.rows(`select {s}.password_was_right($1, $2)`, [id, secret]);
  return secret;
};
const approve = async (run: string, who: Person = "admin", revision = 1) =>
  b.call(who, "approve_payment_run", [run, revision, await key(who, `${run}:${revision}`)]);
const run = (id: string) =>
  one(
    `select state, revision, total_minor::int as total, people, approved_revision as approved, approved_alone as alone
     from {s}.payment_runs where id = $1`,
    [id],
  );
const items = (id: string) =>
  b.rows<{ id: string; state: string; amount: number; paid: number | null; who: string }>(
    `select id, state, amount_minor::int as amount, paid_minor::int as paid, coalesce(contact_id, employee_id) as who
     from {s}.payment_run_items where run_id = $1 and state <> 'dropped' order by line_no`,
    [id],
  );
const settle = (id: string, list: Row[], o: { who?: Person; date?: string } = {}) =>
  b.call(o.who ?? "accountant", "settle_payment_run", [id, list, o.date ?? "2027-01-15"]);
/** Everything in the run is paid, or what `fn` says. */
const allPaid = async (id: string, fn: (i: { id: string }) => Row = () => ({})) =>
  settle(
    id,
    (await items(id)).map((i) => ({ id: i.id, paid: true, reference: "FT-1", ...fn(i) })),
  );
const state = (id: string) =>
  one(`select status, paid_minor::int as paid from {s}.bills where id = $1`, [id]);
const payByHand = (contact: string, amount: number, id: string) =>
  [
    "pay_supplier",
    [randomUUID(), contact, amount, "bank", bank, "2027-01-15", [{ bill: id, amount }], null],
  ] as const;
const together = (calls: [Person, string, readonly unknown[]][]) =>
  Promise.allSettled(
    calls.map(([who, fn, args]) =>
      b.meanwhile(who, (tx) =>
        tx.unsafe(
          `select ${b.s}.${fn}(${args.map((_a, i) => `$${i + 1}`).join(", ")})`,
          args as never[],
        ),
      ),
    ),
  );
const won = (r: PromiseSettledResult<unknown>[]) =>
  r.filter((x) => x.status === "fulfilled").length;
const payroll = async (month: string) => {
  const id = await b.call<string>("accountant", "prepare_payroll_run", [`${month}-01`]);
  await b.call("owner", "approve_payroll_run", [id]);
  const slips = await b.rows<{ id: string; employee_id: string; net: number }>(
    `select id, employee_id, net_minor::int as net from {s}.payslips where payroll_run_id = $1 order by net_minor`,
    [id],
  );
  return { id, slips, uses: slips.map((p) => ({ payslip: p.id })) };
};
const payrollState = (id: string) =>
  b.value("select status from {s}.payroll_runs where id = $1", [id]);

beforeAll(async () => {
  b = await openBusiness("t_fin_paying");
  salaries = await b.account("salaries");
  rent = await b.value(
    `select id from {s}.chart_accounts where type = 'cost' and key is distinct from 'salaries' and active limit 1`,
  );
  [bank, cash, lrd] = [randomUUID(), randomUUID(), randomUUID()];
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.call("owner", "add_money_account", [
    bank,
    "Main bank",
    "bank",
    "USD",
    5_000_000,
    "2026-01-01",
  ]);
  await b.call("owner", "add_money_account", [
    cash,
    "Cash box",
    "cash",
    "USD",
    100_000,
    "2026-01-01",
  ]);
  await b.call("owner", "add_money_account", [lrd, "LRD bank", "bank", "LRD", 0, "2026-01-01"]);
  for (const [i, name] of (["mary", "john", "sam"] as const).entries()) {
    people[name] = await b.value(
      `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
       values ($1, 'Doe', $2, '2026-01-01', $3, 'USD') returning id`,
      [name, `E-${i}`, 50_000 + i * 10_000],
    );
    await payTo({ employee: people[name], holder: `${name} Doe` });
  }
}, 60_000);
afterAll(() => b.close());

describe("FIN-49, where the money goes", () => {
  it("new details wait for a second person, who is not the one who wrote them", async () => {
    const who = await supplier();
    const id = randomUUID();
    await b.call("accountant", "add_payee_detail", [id, details({ contact: who })]);
    // Saved twice, it is there once.
    await b.call("accountant", "add_payee_detail", [id, details({ contact: who })]);
    const open = await bill(who, 1000);
    await expect(prepare([{ bill: open, amount: 1000 }])).rejects.toThrow(
      /no confirmed payment details/,
    );
    await expect(b.call("accountant", "confirm_payee_detail", [id])).rejects.toThrow(
      /second person/,
    );
    await b.call("admin", "confirm_payee_detail", [id]);
    await b.call("admin", "confirm_payee_detail", [id]);
    expect(
      await one(`select state, confirmed_alone from {s}.payee_details where id = $1`, [id]),
    ).toEqual({
      state: "confirmed",
      confirmed_alone: false,
    });
    await prepare([{ bill: open, amount: 1000 }]);
  });

  it("nobody else can write them, and nobody around the functions", async () => {
    const who = await supplier();
    for (const person of ["staff", "auditor", "outsider"] as const)
      await expect(
        b.call(person, "add_payee_detail", [randomUUID(), details({ contact: who })]),
      ).rejects.toThrow();
    const id = await payTo({ contact: who });
    for (const person of ["staff", "auditor", "outsider"] as const) {
      await expect(b.call(person, "confirm_payee_detail", [id])).rejects.toThrow();
      await expect(b.call(person, "remove_payee_detail", [id])).rejects.toThrow();
    }
    await expect(
      b.as("owner", (tx) =>
        tx.unsafe(`update ${b.s}.payee_details set number = '666' where id = '${id}'`),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      b.rows(`update {s}.payee_details set number = '666' where id = $1`, [id]),
    ).rejects.toThrow(/never change/);
    await expect(b.rows(`delete from {s}.payee_details where id = $1`, [id])).rejects.toThrow();
  });

  it("the old details stay in use and in the history until the new ones are confirmed", async () => {
    const who = await supplier();
    const old = await payTo({ contact: who, number: "111-222" });
    const changed = randomUUID();
    await b.call("accountant", "add_payee_detail", [
      changed,
      details({ contact: who, number: "999-888" }),
    ]);
    const inUse = () =>
      b.value(
        `select number from {s}.payee_details where contact_id = $1 and state = 'confirmed'`,
        [who],
      );
    expect(await inUse()).toBe("111-222");
    await b.call("owner", "confirm_payee_detail", [changed]);
    expect(await inUse()).toBe("999-888");
    expect(await one(`select state, number from {s}.payee_details where id = $1`, [old])).toEqual({
      state: "replaced",
      number: "111-222",
    });
    expect(
      await b.value(`select replaces_id from {s}.payee_details where id = $1`, [changed]),
    ).toBe(old);
    await expect(b.call("admin", "confirm_payee_detail", [old])).rejects.toThrow(/not in use/);
  });

  it("changed before, during and after the approval: the new account gets nothing by itself", async () => {
    const who = await ready();
    const open = await bill(who, 3000);
    const id = await prepare([{ bill: open, amount: 3000 }]);
    // During: waiting details change nothing, confirmed ones stop the approval.
    const second = randomUUID();
    await b.call("accountant", "add_payee_detail", [second, details({ contact: who })]);
    await b.call("owner", "confirm_payee_detail", [second]);
    await expect(approve(id)).rejects.toThrow(/changed after this run was made/);
    await b.call("accountant", "prepare_payment_run", [
      id,
      content([{ bill: open, amount: 3000 }]),
      1,
    ]);
    await approve(id, "admin", 2);
    expect(await b.call("accountant", "payment_file", [id])).toBeTruthy();
    // After: no file for the old account any more, and none for the new one without another approval.
    await payTo({ contact: who });
    await expect(b.call("accountant", "payment_file", [id])).rejects.toThrow(
      /changed after this run was made/,
    );
    await b.call("accountant", "prepare_payment_run", [
      id,
      content([{ bill: open, amount: 3000 }]),
      2,
    ]);
    expect(await run(id)).toMatchObject({ state: "waiting", revision: 3, approved: null });
    await expect(b.call("accountant", "payment_file", [id])).rejects.toThrow(
      /when the run is approved/,
    );
  });

  it("details and their approval at the same moment: one of them waits and sees the other", async () => {
    const who = await ready();
    const id = await prepare([{ bill: await bill(who, 1000), amount: 1000 }]);
    const next = randomUUID();
    await b.call("accountant", "add_payee_detail", [next, details({ contact: who })]);
    const secret = await key("admin", `${id}:1`);
    const both = await together([
      ["admin", "approve_payment_run", [id, 1, secret]],
      ["owner", "confirm_payee_detail", [next]],
    ]);
    expect(both[1]?.status).toBe("fulfilled");
    // Approved a moment before or not at all: the file is refused in both cases.
    await expect(b.call("accountant", "payment_file", [id])).rejects.toThrow();
  });

  it("a formula, an empty number and the same details again are refused", async () => {
    const who = await supplier();
    const add = (o: Row) =>
      b.call("accountant", "add_payee_detail", [randomUUID(), details({ contact: who, ...o })]);
    for (const wrong of [
      { number: "=1+1" },
      { number: "" },
      { number: "12\n34567" },
      { holder: "=HYPERLINK(1)" },
      { company: "@bank" },
      { branch: "+cmd" },
      { kind: "cash" },
      { contact: undefined },
      { contact: who, employee: people.mary },
    ])
      await expect(add(wrong), JSON.stringify(wrong)).rejects.toThrow();
    await payTo({ contact: who, number: "+231 77 000 0000", kind: "mobile_money" });
    await expect(add({ number: "+231 77 000 0000", kind: "mobile_money" })).rejects.toThrow(
      /in use already/,
    );
  });

  it("the number on the page of an employee cannot be written past the second person", async () => {
    const write = (sql: string) =>
      b.as("accountant", (tx) => tx.unsafe(sql.replaceAll("{s}", b.s)));
    await expect(
      write(`update {s}.employees set bank_or_wallet_ref = '666' where id = '${people.mary}'`),
    ).rejects.toThrow(/second person/);
    await expect(
      write(`insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency, bank_or_wallet_ref)
             values ('A', 'B', 'E-9', '2026-01-01', 1, 'USD', '666')`),
    ).rejects.toThrow(/second person/);
    await write(`update {s}.employees set position = 'Cook' where id = '${people.mary}'`);
    const id = await payTo({
      employee: people.mary,
      kind: "mobile_money",
      company: "Orange Money",
      number: "0777 123 456",
    });
    expect(
      await one(`select payment_method, bank_or_wallet_ref from {s}.employees where id = $1`, [
        people.mary,
      ]),
    ).toEqual({
      payment_method: "mobile_money",
      bank_or_wallet_ref: "0777 123 456",
    });
    await b.call("accountant", "remove_payee_detail", [id]);
    expect(
      await b.value(`select bank_or_wallet_ref from {s}.employees where id = $1`, [people.mary]),
    ).toBeNull();
    await payTo({ employee: people.mary, holder: "Mary Doe" });
  });

  it("the approver hears about new details and a number that two people share", async () => {
    const [first, second] = [await supplier("Alpha Stores"), await supplier("Beta Stores")];
    await payTo({ contact: first, number: "55-66-77" });
    await payTo({ contact: second, number: "55 6677" });
    const id = await prepare([{ bill: await bill(first, 500), amount: 500 }]);
    const warnings = await b.as("admin", (tx) =>
      tx.unsafe<Row[]>(`select warning, other from ${b.s}.run_warnings('${id}')`),
    );
    expect(warnings.map((w) => ({ ...w }))).toEqual([
      { warning: "first", other: null },
      { warning: "shared", other: "Beta Stores" },
    ]);
    expect(
      await b.as("staff", (tx) => tx.unsafe(`select * from ${b.s}.run_warnings('${id}')`)),
    ).toHaveLength(0);
  });
});

describe("FIN-47, two people, and exactly what was seen", () => {
  it("whoever prepared any version cannot approve it, with whatever role", async () => {
    const who = await ready();
    const uses = [{ bill: await bill(who, 2000), amount: 2000 }];
    const id = await prepare(uses, { who: "owner" });
    await expect(approve(id, "owner")).rejects.toThrow(/You prepared/);
    await b.call("admin", "prepare_payment_run", [id, content(uses, { note: "x" }), 1]);
    await expect(approve(id, "owner", 2)).rejects.toThrow(/You prepared/);
    await expect(approve(id, "admin", 2)).rejects.toThrow(/You prepared/);
    // One person with two roles is still one person.
    await b.rows(
      `insert into {s}.memberships (user_id, role, display_name) values ($1, 'accountant', 'admin')`,
      [b.users.admin],
    );
    await expect(approve(id, "admin", 2)).rejects.toThrow(/You prepared/);
    await b.rows(`delete from {s}.memberships where user_id = $1 and role = 'accountant'`, [
      b.users.admin,
    ]);
  });

  it("the accountant approves only when the Owner allows it, and never their own", async () => {
    const uses = async () => [{ bill: await bill(await ready(), 700), amount: 700 }];
    const theirs = await prepare(await uses(), { who: "owner" });
    const own = await prepare(await uses());
    await expect(approve(theirs, "accountant")).rejects.toThrow(/cannot approve/);
    for (const person of ["admin", "accountant", "staff"] as const)
      await expect(b.call(person, "set_accountant_approves", [true])).rejects.toThrow(
        /Only the Owner/,
      );
    await b.call("owner", "set_accountant_approves", [true]);
    await approve(theirs, "accountant");
    await expect(approve(own, "accountant")).rejects.toThrow(/You prepared/);
    await b.call("owner", "set_accountant_approves", [false]);
    for (const person of ["staff", "auditor", "outsider"] as const)
      await expect(approve(own, person)).rejects.toThrow();
  });

  it("a change between looking and approving asks for a new approval", async () => {
    const who = await ready();
    const [first, second] = [await bill(who, 1000), await bill(who, 9000)];
    const id = await prepare([{ bill: first, amount: 1000 }]);
    const secret = await key("admin", `${id}:1`);
    await b.call("accountant", "prepare_payment_run", [
      id,
      content([
        { bill: first, amount: 1000 },
        { bill: second, amount: 9000 },
      ]),
      1,
    ]);
    await expect(b.call("admin", "approve_payment_run", [id, 1, secret])).rejects.toThrow(
      /Somebody changed/,
    );
    // The password was entered for the version that was seen, not for the next one.
    await expect(b.call("admin", "approve_payment_run", [id, 2, secret])).rejects.toThrow(
      /password/,
    );
    await approve(id, "admin", 2);
    expect(await run(id)).toMatchObject({
      state: "approved",
      total: 10_000,
      people: 1,
      approved: 2,
    });
    // Changed after the approval: it waits again.
    await b.call("accountant", "prepare_payment_run", [
      id,
      content([{ bill: second, amount: 9000 }]),
      2,
    ]);
    expect(await run(id)).toMatchObject({ state: "waiting", total: 9000, approved: null });
    await expect(allPaid(id)).rejects.toThrow(/Only an approved/);
  });

  it("approving and changing at the same moment: never an approval of something unseen", async () => {
    const who = await ready();
    const [first, second] = [await bill(who, 1000), await bill(who, 9000)];
    const id = await prepare([{ bill: first, amount: 1000 }]);
    const secret = await key("admin", `${id}:1`);
    await together([
      ["admin", "approve_payment_run", [id, 1, secret]],
      ["accountant", "prepare_payment_run", [id, content([{ bill: second, amount: 9000 }]), 1]],
    ]);
    const after = await run(id);
    expect([
      ["approved", 1000],
      ["waiting", 9000],
    ]).toContainEqual([after.state, after.total]);
  });

  it("needs the password a moment ago, of this person and for this run", async () => {
    const id = await prepare([{ bill: await bill(await ready(), 800), amount: 800 }]);
    for (const secret of [
      "",
      "k".repeat(50),
      await key("owner", `${id}:1`),
      await key("admin", `${id}:2`),
      await key("admin", `${id}:1`, "close_year"),
    ])
      await expect(b.call("admin", "approve_payment_run", [id, 1, secret])).rejects.toThrow(
        /password/,
      );
    await approve(id);
    await expect(approve(id)).rejects.toThrow(/approved already/);
  });

  it("nobody changes a run in the tables, the server neither", async () => {
    const id = await prepare([{ bill: await bill(await ready(), 800), amount: 800 }]);
    for (const table of [
      "payment_runs",
      "payment_run_items",
      "payment_run_lines",
      "payment_run_steps",
      "payment_formats",
    ])
      await expect(
        b.as("owner", (tx) => tx.unsafe(`delete from ${b.s}.${table}`)),
        table,
      ).rejects.toThrow(/permission denied/);
    await expect(
      b.rows(`update {s}.payment_run_items set amount_minor = 1 where run_id = $1`, [id]),
    ).rejects.toThrow(/new version/);
    await expect(
      b.rows(`update {s}.payment_run_lines set amount_minor = 1 where run_id = $1`, [id]),
    ).rejects.toThrow(/new version/);
  });

  it("sent back with a reason, changed, and approved", async () => {
    const uses = [{ bill: await bill(await ready(), 800), amount: 800 }];
    const id = await prepare(uses);
    await expect(b.call("admin", "return_payment_run", [id, " "])).rejects.toThrow(
      /Write down why/,
    );
    await expect(b.call("accountant", "return_payment_run", [id, "No"])).rejects.toThrow(
      /cannot approve/,
    );
    await b.call("admin", "return_payment_run", [id, "Pay half"]);
    await expect(approve(id)).rejects.toThrow(/does not wait/);
    await b.call("accountant", "prepare_payment_run", [
      id,
      content([{ bill: uses[0]?.bill ?? "", amount: 400 }]),
      1,
    ]);
    await approve(id, "admin", 2);
    expect(
      await b.rows(`select step, note from {s}.payment_run_steps where run_id = $1 order by id`, [
        id,
      ]),
    ).toMatchObject([
      { step: "prepared", note: null },
      { step: "returned", note: "Pay half" },
      { step: "changed", note: null },
      { step: "approved", note: null },
    ]);
  });

  it("a business with one person switches it off, and the run says so", async () => {
    await b.call("owner", "set_one_person", [true]);
    const who = await supplier();
    await payTo({ contact: who }, ["owner", "owner"]);
    const id = await prepare([{ bill: await bill(who, 800), amount: 800 }], { who: "owner" });
    await approve(id, "owner");
    expect(await run(id)).toMatchObject({ state: "approved", alone: true });
    expect(
      await b.value(`select confirmed_alone from {s}.payee_details where contact_id = $1`, [who]),
    ).toBe(true);
    await b.call("owner", "set_one_person", [false]);
  });
});

describe("FIN-48, nothing is paid twice", () => {
  it("two people put the same bill into two runs at once: one wins", async () => {
    const who = await ready();
    const open = await bill(who, 5000);
    const two = await together([
      [
        "accountant",
        "prepare_payment_run",
        [randomUUID(), content([{ bill: open, amount: 5000 }])],
      ],
      ["admin", "prepare_payment_run", [randomUUID(), content([{ bill: open, amount: 5000 }])]],
    ]);
    expect(won(two)).toBe(1);
    expect(
      String((two.find((r) => r.status === "rejected") as PromiseRejectedResult).reason),
    ).toMatch(/is in payment run \d+ already/);
  });

  it("paid by hand and put into a run at the same moment: one wins", async () => {
    for (let n = 0; n < 4; n++) {
      const who = await ready();
      const open = await bill(who, 5000);
      const two = await together([
        [
          "accountant",
          "prepare_payment_run",
          [randomUUID(), content([{ bill: open, amount: 5000 }])],
        ],
        ["admin", ...payByHand(who, 5000, open)],
      ]);
      expect(won(two)).toBe(1);
      expect(
        await b.value(
          `select count(*)::int from {s}.payment_run_lines where bill_id = $1 and state = 'held'`,
          [open],
        ),
      ).toBe(two[0]?.status === "fulfilled" ? 1 : 0);
    }
  });

  it("a bill in a run is not paid, credited or cancelled anywhere else", async () => {
    const who = await ready();
    const open = await bill(who, 5000);
    const id = await prepare([{ bill: open, amount: 5000 }]);
    await expect(
      b.call("admin", ...(payByHand(who, 5000, open) as unknown as [string, unknown[]])),
    ).rejects.toThrow(/is in payment run/);
    await expect(b.call("admin", "cancel_bill", [open, "Wrong"])).rejects.toThrow(
      /is in payment run/,
    );
    await approve(id);
    const [item] = await items(id);
    const list = [{ id: item?.id, paid: true, reference: "FT-9" }];
    // Two people mark it, one of them twice.
    const marks = await together([
      ["accountant", "settle_payment_run", [id, list, "2027-01-15"]],
      ["admin", "settle_payment_run", [id, list, "2027-01-15"]],
      ["admin", "settle_payment_run", [id, list, "2027-01-15"]],
    ]);
    expect(won(marks)).toBe(3);
    expect(
      await b.value(`select count(*)::int from {s}.money_entries where contact_id = $1`, [who]),
    ).toBe(1);
    expect(await state(open)).toEqual({ status: "paid", paid: 5000 });
    await expect(prepare([{ bill: open, amount: 5000 }])).rejects.toThrow(/already paid/);
    await expect(settle(id, [{ id: item?.id, paid: true, reference: "OTHER" }])).rejects.toThrow(
      /marked already/,
    );
  });

  it("the same run saved twice is there once, and twice the same bill in it is refused", async () => {
    const open = await bill(await ready(), 5000);
    const id = randomUUID();
    const p = content([{ bill: open, amount: 5000 }]);
    expect(
      won(
        await together([
          ["accountant", "prepare_payment_run", [id, p]],
          ["accountant", "prepare_payment_run", [id, p]],
        ]),
      ),
    ).toBe(2);
    expect(
      await b.value(`select count(*)::int from {s}.payment_run_steps where run_id = $1`, [id]),
    ).toBe(1);
    await expect(
      b.call("accountant", "prepare_payment_run", [id, { ...p, note: "other" }]),
    ).rejects.toThrow(/already saved/);
    const other = await bill(await ready(), 5000);
    await expect(
      prepare([
        { bill: other, amount: 2000 },
        { bill: other, amount: 3000 },
      ]),
    ).rejects.toThrow(/twice/);
    for (const amount of [0, -5, 5001])
      await expect(prepare([{ bill: other, amount }])).rejects.toThrow();
  });

  it("a salary is paid once: in two runs, and by hand", async () => {
    const p = await payroll("2026-08");
    const id = await prepare(p.uses.slice(0, 1));
    await expect(prepare(p.uses)).rejects.toThrow(/salary of \w+ Doe is in payment run/);
    await expect(
      b.call("owner", "pay_payroll_run", [p.id, "2027-01-14", salaries, { USD: bank }, {}]),
    ).rejects.toThrow(/in a payment run/);
    const two = await together([
      ["accountant", "prepare_payment_run", [randomUUID(), content(p.uses.slice(1))]],
      ["admin", "prepare_payment_run", [randomUUID(), content(p.uses.slice(1))]],
    ]);
    expect(won(two)).toBe(1);
    // Out of every run, the whole payroll can be paid by hand again.
    for (const { id: open } of await b.rows(
      `select distinct r.id from {s}.payment_runs r join {s}.payment_run_items i on i.run_id = r.id
       where r.state = 'waiting' and i.employee_id is not null`,
    ))
      await b.call("accountant", "stop_payment_run", [open, "By hand"]);
    expect((await run(id)).state).toBe("stopped");
    await b.call("owner", "pay_payroll_run", [p.id, "2027-01-14", salaries, { USD: bank }, {}]);
    await expect(prepare(p.uses)).rejects.toThrow(/approved payroll/);
  });
});

describe("FIN-50, only what was paid is booked", () => {
  it("paid, failed and partly paid in one run", async () => {
    const [one1, two2, three3] = [await ready(), await ready(), await ready()];
    const a1 = await bill(one1, 1000);
    const a2 = await bill(one1, 500);
    const c1 = await bill(two2, 2000);
    const d1 = await bill(three3, 3000);
    const id = await prepare([
      { bill: a1, amount: 1000 },
      { bill: c1, amount: 2000 },
      { bill: a2, amount: 500 },
      { bill: d1, amount: 3000 },
    ]);
    // One transfer for each supplier.
    expect((await items(id)).map((i) => [i.who, i.amount])).toEqual([
      [one1, 1500],
      [two2, 2000],
      [three3, 3000],
    ]);
    const entries = () => b.value(`select count(*)::int from {s}.money_entries`);
    const before = await entries();
    await approve(id);
    expect(await entries()).toBe(before);

    const [x, y, z] = await items(id);
    await expect(settle(id, [{ id: x?.id, paid: true }])).rejects.toThrow(/reference/);
    await expect(settle(id, [{ id: y?.id, paid: false }])).rejects.toThrow(/why it failed/);
    await expect(
      settle(id, [{ id: x?.id, paid: true, reference: "A", amount: 1501 }]),
    ).rejects.toThrow(/more than the run/);
    await expect(
      settle(id, [{ id: x?.id, paid: true, reference: "A" }], { date: "2027-01-16" }),
    ).rejects.toThrow(/future/);
    expect(await entries()).toBe(before);

    await settle(id, [
      { id: x?.id, paid: true, reference: "FT-10", amount: 1200 },
      { id: y?.id, paid: false, reason: "Wrong number" },
    ]);
    expect(await entries()).toBe((before as unknown as number) + 1);
    expect(await state(a1)).toEqual({ status: "paid", paid: 1000 });
    expect(await state(a2)).toEqual({ status: "partially_paid", paid: 200 });
    expect(await state(c1)).toEqual({ status: "booked", paid: 0 });
    expect((await run(id)).state).toBe("approved");
    // What failed can be paid again at once, also by hand.
    const again = await prepare([{ bill: c1, amount: 2000 }]);
    expect((await items(again)).map((i) => i.amount)).toEqual([2000]);

    await settle(id, [{ id: z?.id, paid: true, reference: "FT-11" }]);
    expect((await run(id)).state).toBe("done");
    expect((await items(id)).map((i) => [i.state, i.paid])).toEqual([
      ["paid", 1200],
      ["failed", null],
      ["paid", 3000],
    ]);
    expect(
      await one(
        `select reference, amount_minor::int as amount, for_kind from {s}.money_entries where id = $1`,
        [x?.id],
      ),
    ).toEqual({ reference: "FT-10", amount: 1200, for_kind: "supplier_payment" });
  });

  it("salaries: one line in the books, and the payroll is paid when the last one is", async () => {
    const p = await payroll("2026-09");
    const id = await prepare(p.uses);
    await approve(id);
    const list = await items(id);
    await settle(id, [
      { id: list[0]?.id, paid: true, reference: "S-1" },
      { id: list[1]?.id, paid: true, reference: "S-2" },
      { id: list[2]?.id, paid: false, reason: "Account closed" },
    ]);
    const money = () =>
      b.rows(
        `select amount_minor::int as amount, memo from {s}.money_entries where payroll_run_id = $1 and status = 'posted' order by amount_minor desc`,
        [p.id],
      );
    const [low, middle, high] = p.slips.map((s) => s.net) as [number, number, number];
    expect(await money()).toMatchObject([
      { amount: low + middle, memo: expect.stringMatching(/2 payslips, payment run/) as string },
    ]);
    expect(JSON.stringify(await money())).not.toMatch(/mary|john|sam/i);
    expect(await payrollState(p.id)).toBe("approved");
    const rest = await prepare(p.uses.slice(2));
    await approve(rest);
    const [last] = await items(rest);
    await expect(
      settle(rest, [{ id: last?.id, paid: true, reference: "S", amount: 5 }]),
    ).rejects.toThrow(/as a whole/);
    await allPaid(rest);
    expect(await payrollState(p.id)).toBe("paid");
    expect((await money()).map((m) => m.amount)).toEqual([low + middle, high]);

    // The bank gave the first two back: the entry is cancelled, and the salaries are open again.
    const entry = await b.value(`select entry_id from {s}.payment_run_items where id = $1`, [
      list[0]?.id,
    ]);
    await b.call("accountant", "cancel_money", [entry, "Sent back by the bank"]);
    expect(await payrollState(p.id)).toBe("approved");
    const next = await prepare(p.uses.slice(0, 2));
    await approve(next);
    await allPaid(next);
    expect(await payrollState(p.id)).toBe("paid");
  });

  it("a payment that is cancelled later opens its bills again", async () => {
    const open = await bill(await ready(), 900);
    const id = await prepare([{ bill: open, amount: 900 }]);
    await approve(id);
    await allPaid(id);
    const [item] = await items(id);
    await b.call("accountant", "cancel_supplier_payment", [item?.id, "Sent back"]);
    expect((await items(id))[0]?.state).toBe("cancelled");
    expect(await state(open)).toEqual({ status: "booked", paid: 0 });
    await prepare([{ bill: open, amount: 900 }]);
  });

  it("stopping lets go of what was not paid", async () => {
    const [first, second] = [await bill(await ready(), 900), await bill(await ready(), 800)];
    const id = await prepare([
      { bill: first, amount: 900 },
      { bill: second, amount: 800 },
    ]);
    await approve(id);
    const [x] = await items(id);
    await settle(id, [{ id: x?.id, paid: true, reference: "K" }]);
    await expect(
      b.call("accountant", "prepare_payment_run", [
        id,
        content([{ bill: second, amount: 800 }]),
        1,
      ]),
    ).rejects.toThrow(/on its way/);
    await b.call("accountant", "stop_payment_run", [id, "Not enough money"]);
    expect((await run(id)).state).toBe("done");
    await prepare([{ bill: second, amount: 800 }]);
    await expect(b.call("accountant", "stop_payment_run", [id, "Again"])).rejects.toThrow(
      /finished/,
    );
  });

  it("cash needs no details and no reference, and a run pays in one currency", async () => {
    const who = await supplier();
    const open = await bill(who, 900);
    const id = await prepare([{ bill: open, amount: 900 }], { account: cash });
    await approve(id);
    await allPaid(id, () => ({ reference: null }));
    expect(await state(open)).toEqual({ status: "paid", paid: 900 });
    const other = await bill(await ready(), 5000, { currency: "LRD" });
    await expect(prepare([{ bill: other, amount: 5000 }])).rejects.toThrow(
      /is in LRD, and this account is in USD/,
    );
    const far = await prepare([{ bill: other, amount: 5000 }], { account: lrd });
    await approve(far);
    const [item] = await items(far);
    await b.call("accountant", "settle_payment_run", [
      far,
      [{ id: item?.id, paid: true, reference: "L" }],
      "2027-01-15",
      200,
      true,
    ]);
    expect(
      await b.value(`select base_minor::int from {s}.money_entries where id = $1`, [item?.id]),
    ).toBe(25);
  });

  it("a closed month stays closed", async () => {
    const id = await prepare([
      { bill: await bill(await ready(), 900, { date: "2026-12-05" }), amount: 900 },
    ]);
    await approve(id);
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-12-01'`);
    const [item] = await items(id);
    await expect(
      settle(id, [{ id: item?.id, paid: true, reference: "C" }], { date: "2026-12-31" }),
    ).rejects.toThrow(/closed/);
    await b.rows(`update {s}.months set state = 'open' where month = '2026-12-01'`);
  });
});

describe("the file, and the place for a payment company", () => {
  const cut = async (who: Person, fn: string, id: string) =>
    (await b.as(who, (tx) => tx.unsafe<Row[]>(`select * from ${b.s}.${fn}('${id}')`))).map((r) => ({
      ...r,
    }));

  it("the file names the confirmed account of each, and who made it is written down", async () => {
    const who = await supplier("Rice House");
    await payTo({
      contact: who,
      company: "LBDI",
      branch: "Sinkor",
      holder: "Rice House Inc",
      number: "00-123",
    });
    const id = await prepare([{ bill: await bill(who, 900), amount: 900 }]);
    await expect(cut("accountant", "payment_file", id)).rejects.toThrow(/approved/);
    await approve(id);
    for (const person of ["staff", "auditor", "outsider"] as const)
      await expect(cut(person, "payment_file", id)).rejects.toThrow();
    const [line] = await cut("accountant", "payment_file", id);
    expect(line).toMatchObject({
      name: "Rice House",
      kind: "bank",
      company: "LBDI",
      branch: "Sinkor",
      holder: "Rice House Inc",
      number: "00-123",
      amount_minor: "900",
      currency: "USD",
    });
    expect(
      await b.value(
        `select person_id from {s}.payment_run_steps where run_id = $1 and step = 'file'`,
        [id],
      ),
    ).toBe(b.users.accountant);
  });

  it("its columns are the client's, without formulas", async () => {
    const save = (who: Person, columns: Row[]) =>
      b.call(who, "save_payment_format", [
        bank,
        { kind: "csv", separator: ";", with_titles: true, columns },
      ]);
    const good = [
      { field: "number", title: "Account" },
      { field: "amount", title: "Amount" },
      { field: "text", text: "SAL" },
    ];
    await save("accountant", good);
    await save("accountant", good);
    for (const wrong of [
      [{ field: "amount" }],
      [...good, { field: "password" }],
      [...good, { field: "text", text: "=1" }],
      [{ field: "number", title: "@x" }, { field: "amount" }],
    ])
      await expect(save("accountant", wrong)).rejects.toThrow();
    for (const person of ["staff", "auditor", "outsider"] as const)
      await expect(save(person, good)).rejects.toThrow();
  });

  it("a company is asked once, and only its answer says what was paid", async () => {
    const uses = async () => [{ bill: await bill(await ready(), 900), amount: 900 }];
    const id = await prepare(await uses());
    await approve(id);
    await expect(cut("accountant", "send_payment_run", id)).rejects.toThrow(/No payment company/);
    await expect(
      b.call("owner", "save_payment_connection", [bank, "pretend", "sealed", b.users.owner]),
    ).rejects.toThrow(/permission denied/);
    await b.rows(`select {s}.save_payment_connection($1, 'pretend', 'sealed', $2)`, [
      bank,
      b.users.owner,
    ]);
    const first = await cut("accountant", "send_payment_run", id);
    expect(await cut("accountant", "send_payment_run", id)).toEqual(first);
    expect(
      await b.value(
        `select count(*)::int from {s}.payment_run_steps where run_id = $1 and step = 'sent'`,
        [id],
      ),
    ).toBe(1);
    for (const [fn, args] of [
      ["stop_payment_run", [id, "Stop"]],
      ["payment_file", [id]],
      ["prepare_payment_run", [id, content(await uses()), 1]],
    ] as const)
      await expect(b.call("accountant", fn, [...args]), fn).rejects.toThrow(/way/);
    // Nobody can call it paid or failed while the company sends it, or it would be paid twice.
    const [item] = await items(id);
    for (const person of ["owner", "accountant"] as const)
      for (const mark of [
        { id: item?.id, paid: false, reason: "Did not arrive" },
        { id: item?.id, paid: true, reference: "X" },
      ])
        await expect(settle(id, [mark], { who: person })).rejects.toThrow(/Wait for the answer/);
    const said = [{ id: item?.id, paid: true, reference: "PC-77" }];
    await expect(b.call("owner", "company_answered", [id, said])).rejects.toThrow(
      /permission denied/,
    );
    await b.rows(`select {s}.company_answered($1, $2)`, [id, said as never]);
    await expect(settle(id, [{ id: item?.id, paid: false, reason: "No" }])).rejects.toThrow(
      /Wait for the answer/,
    );
    await allPaid(id);
    expect((await run(id)).state).toBe("done");
    expect(
      await b.value(`select reference from {s}.payment_run_items where id = $1`, [item?.id]),
    ).toBe("PC-77");

    // After a file was made it is paid with the file.
    const other = await prepare(await uses());
    await approve(other);
    await cut("accountant", "payment_file", other);
    await expect(cut("accountant", "send_payment_run", other)).rejects.toThrow(/A file was made/);

    for (const person of ["owner", "admin", "accountant"] as const) {
      await expect(
        b.as(person, (tx) => tx.unsafe(`select * from ${b.s}.payment_connection_keys`)),
      ).rejects.toThrow(/permission denied/);
      await expect(cut(person, "payment_connection_of", id)).rejects.toThrow(/permission denied/);
    }
    // The company is gone for good: an Owner or Admin looks at the bank and marks it by hand.
    const lost = await prepare(await uses());
    await approve(lost);
    await cut("accountant", "send_payment_run", lost);
    await b.call("admin", "end_payment_connection", [bank]);
    await expect(allPaid(lost)).rejects.toThrow();
    const [open] = await items(lost);
    await settle(lost, [{ id: open?.id, paid: false, reason: "Not at the bank" }], {
      who: "admin",
    });
    expect(await b.value(`select count(*)::int from {s}.payment_connection_keys`)).toBe(0);
  });
});

describe("who sees it, and who has it", () => {
  it("Staff see nothing, and an outside accountant no single salary", async () => {
    const p = await payroll("2026-10");
    const id = await prepare([...p.uses, { bill: await bill(await ready(), 900), amount: 900 }]);
    const count = (who: Person, table: string, where = "true") =>
      b.as(
        who,
        async (tx) => (await tx.unsafe(`select 1 from ${b.s}.${table} where ${where}`)).length,
      );
    for (const table of [
      "payment_runs",
      "payment_run_items",
      "payment_run_lines",
      "payment_run_steps",
      "payee_details",
      "payable_bills",
      "payable_salaries",
    ]) {
      expect(await count("staff", table), table).toBe(0);
      expect(await count("outsider", table).catch(() => 0), table).toBe(0);
    }
    expect(await count("auditor", "payment_run_items", `run_id = '${id}'`)).toBe(1);
    expect(await count("auditor", "payment_run_lines", `run_id = '${id}'`)).toBe(1);
    expect(await count("auditor", "payee_details", "employee_id is not null")).toBe(0);
    expect(await count("auditor", "payee_details")).toBeGreaterThan(0);
    expect(
      await count(
        "auditor",
        "history",
        "table_name = 'payee_details' and coalesce(after, before) ->> 'employee_id' is not null",
      ),
    ).toBe(0);
    expect(
      await count(
        "admin",
        "history",
        "table_name = 'payee_details' and coalesce(after, before) ->> 'employee_id' is not null",
      ),
    ).toBeGreaterThan(0);
    const figures = await b.as("auditor", (tx) =>
      tx.unsafe<Row[]>(`select kind, people from ${b.s}.run_figures(array['${id}'::uuid])`),
    );
    expect(figures.map((f) => ({ ...f }))).toEqual([
      { kind: "bills", people: 1 },
      { kind: "salaries", people: 3 },
    ]);
    await b.call("accountant", "stop_payment_run", [id, "Only a look"]);
  });

  it("what waits is counted for the menu", async () => {
    const work = await b.call<{ runs: Row; pay_details: number }>("owner", "waiting_work");
    expect(work.runs).toEqual({
      waiting: Number(
        await b.value(`select count(*) from {s}.payment_runs where state = 'waiting'`),
      ),
      returned: 0,
      approved: Number(
        await b.value(`select count(*) from {s}.payment_runs where state = 'approved'`),
      ),
    });
    expect(work.runs.waiting).toBeGreaterThan(0);
  });

  it("belongs to Business: Basic reads it and finishes what was approved", async () => {
    const who = await ready();
    const [first, second] = [await bill(who, 900), await bill(who, 800)];
    const approved = await prepare([{ bill: first, amount: 900 }]);
    await approve(approved);
    const waits = await prepare([{ bill: second, amount: 800 }]);
    await expect(b.call("admin", "set_feature", ["paying", false])).rejects.toThrow(/not finished/);
    await b.rows("select {s}.set_package('basic')");
    await expect(prepare([{ bill: second, amount: 800 }])).rejects.toThrow(/not in your package/);
    await expect(approve(waits)).rejects.toThrow(/not in your package/);
    await expect(
      b.call("accountant", "add_payee_detail", [randomUUID(), details({ contact: who })]),
    ).rejects.toThrow(/not in your package/);
    await b.call("accountant", "stop_payment_run", [waits, "Basic"]);
    await allPaid(approved);
    expect(await state(first)).toEqual({ status: "paid", paid: 900 });
    await b.rows("select {s}.set_package('business')");
  });
});
