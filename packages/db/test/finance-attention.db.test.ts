// What needs attention after work without internet, and two people who changed the same thing
// (docs/finance-plan.md, "Who wins"). FIN-41, OFF-03, and who may decide about it.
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

let b: Business;
let box = "";
let bank = "";
let rent = "";
let customer = "";
let supplier = "";
const SECRET = "a".repeat(40);
const phone = randomUUID();
const next = new Map<string, number>();

type Sent = { state: string; problem?: string | null };
const send = async (who: Person, kind: string, payload: Row, id = randomUUID()) => {
  const seq = (next.get(who) ?? 0) + 1;
  next.set(who, seq);
  const [row] = await b.meanwhile(who, (tx) =>
    tx.unsafe<{ v: Sent }[]>(
      `select ${b.s}.receive_device_work($1, $2, $3, $4, $5::text::jsonb, $6, '0', $6, null) as v`,
      [SECRET, id, seq, kind, JSON.stringify(payload), NOW],
    ),
  );
  return { id, ...row?.v };
};
const book = (who: Person, id: string, change: Row = {}) =>
  b.meanwhile(who, (tx) =>
    tx.unsafe(`select ${b.s}.book_waiting_work($1, $2::text::jsonb)`, [id, JSON.stringify(change)]),
  );
const one = async (id: string) =>
  (await b.rows(`select * from {s}.device_entries where id = $1`, [id]))[0] as Row;
const count = (who: Person = "owner") => b.call<number>(who, "attention_count");
const expense = (more: Row = {}) => ({
  kind: "out",
  date: "2027-01-12",
  account: box,
  amount: 1_500,
  parts: [{ account: rent, amount: 1_500 }],
  ...more,
});
const bill = (number: string, more: Row = {}) => ({
  contact: supplier,
  currency: "USD",
  number,
  date: "2027-01-12",
  due: "2027-02-12",
  lines: [{ description: "Rice", quantity: "10", price: 1_000, account: rent }],
  finish: true,
  total: 10_000,
  ...more,
});
const issued = async (price = 6_000, currency = "USD") => {
  const id = randomUUID();
  await b.as("accountant", (tx) =>
    tx.unsafe(
      `select ${b.s}.save_sales_invoice($1, $2, $3, null, null, $4::text::jsonb,
         '{"date": "2027-01-10"}'::jsonb)`,
      [id, customer, currency, JSON.stringify([{ description: "Rice", quantity: "1", price }])],
    ),
  );
  await b.call("accountant", "issue_sales_invoice", [id, "2027-01-10"]);
  return id;
};
const payment = (uses: { invoice: string; amount: number }[], amount: number) => ({
  contact: customer,
  amount,
  method: "cash",
  account: box,
  date: "2027-01-12",
  uses,
});
const credit = () =>
  b.value<string>(
    `select coalesce(sum(l.credit_minor - l.debit_minor), 0)::text from {s}.journal_lines l
     join {s}.chart_accounts c on c.id = l.account_id and c.key = 'customer_credit'`,
  );

beforeAll(async () => {
  b = await openBusiness("finatt");
  const account = (name: string, type: string) =>
    b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      name,
      type,
      "USD",
      100_000,
      "2026-01-01",
    ]);
  box = await account("Cash box", "cash");
  bank = await account("Bank", "bank");
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  [customer, supplier] = (
    await b.rows<{ id: string }>(
      `insert into {s}.counterparties (name, type) values ('Kollie', 'customer'), ('Rice depot', 'vendor') returning id`,
    )
  ).map((r) => r.id) as [string, string];
  await b.rows(`insert into {s}.staff_rights (user_id, sell, buy) values ($1, true, true)`, [
    b.users.staff,
  ]);
  await b.call("owner", "add_device", [phone, "Shop phone", SECRET]);
});
afterAll(() => b.close());

describe("work that could not be booked", () => {
  it("is corrected and booked once, with the time and the device it came from", async () => {
    const early = await send("staff", "money", expense({ date: "2025-06-01" }));
    expect(early.state).toBe("waiting");
    expect(await count()).toBe(1);
    // It is as wrong as before: the reason comes back, and it goes on waiting.
    await expect(book("accountant", early.id)).rejects.toThrow(/books start on/);
    expect((await one(early.id)).state).toBe("waiting");
    const twice = await Promise.allSettled(
      (["accountant", "owner", "admin"] as const).map((who) =>
        book(who, early.id, { date: "2027-01-05", account: bank }),
      ),
    );
    expect(twice.map((t) => t.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
    expect(
      await b.rows(
        `select m.entry_date::text as day, m.account_id, m.device_id, e.happened_at, count(*) over ()::int as n
         from {s}.money_entries m join {s}.journal_entries e on e.source_id = m.id where m.id = $1`,
        [early.id],
      ),
    ).toEqual([
      { day: "2027-01-05", account_id: bank, device_id: phone, happened_at: new Date(NOW), n: 1 },
    ]);
    const now = await one(early.id);
    expect(now).toMatchObject({ state: "booked", settled_name: expect.stringMatching(/\w/) });
    // What was sent stays as it was, beside what was booked.
    expect((now.payload as Row).date).toBe("2025-06-01");
    expect(now.booked_as).toMatchObject({ date: "2027-01-05", account: bank, amount: 1_500 });
    expect(await count()).toBe(0);
  });

  it("the second bill with the same number waits, and is another bill or put aside", async () => {
    expect((await send("staff", "bill", bill("R-77"))).state).toBe("booked");
    const same = await send("accountant", "bill", bill("R-77"));
    const other = await send("accountant", "bill", bill("R-77"));
    expect([same.state, other.state]).toEqual(["waiting", "waiting"]);
    await expect(book("accountant", other.id)).rejects.toThrow();
    // Another number, but the same amount on the same day: somebody has to be sure.
    await expect(book("accountant", other.id, { number: "R-78" })).rejects.toThrow(/another bill/);
    await book("accountant", other.id, { number: "R-78", sure: true });
    expect(await b.value(`select number from {s}.bills where id = $1`, [other.id])).toBe("R-78");
    await expect(b.call("accountant", "put_work_aside", [same.id, " "])).rejects.toThrow(/why/);
    await b.call("accountant", "put_work_aside", [same.id, "Written down twice"]);
    await b.call("accountant", "put_work_aside", [same.id, "Another reason"]);
    expect(await one(same.id)).toMatchObject({ state: "aside", reason: "Written down twice" });
    expect(await b.value(`select count(*)::int from {s}.bills where number = 'R-77'`)).toBe(1);
    // A device that asks again hears what it heard before.
    const again = await b.meanwhile("accountant", (tx) =>
      tx.unsafe<{ v: Sent }[]>(
        `select ${b.s}.receive_device_work($1, $2, 1, 'bill', $3::text::jsonb, $4, '0', $4, null) as v`,
        [SECRET, same.id, JSON.stringify(bill("R-77")), NOW],
      ),
    );
    expect(again[0]?.v.state).toBe("waiting");
    // Somebody may still change their mind.
    await book("owner", same.id, { number: "R-79", sure: true });
    expect((await one(same.id)).state).toBe("booked");
    await expect(b.call("owner", "put_work_aside", [same.id, "Too late"])).rejects.toThrow(
      /booked already/,
    );
  });

  it("another total is only accepted on purpose", async () => {
    const wrong = await send("accountant", "bill", bill("T-1", { total: 9_999, sure: true }));
    expect(wrong.state).toBe("waiting");
    await expect(book("accountant", wrong.id, { sure: true })).rejects.toThrow(/total/);
    await book("accountant", wrong.id, { total: true, sure: true });
    expect(await b.value(`select total_minor::int from {s}.bills where id = $1`, [wrong.id])).toBe(
      10_000,
    );
  });

  it("an invoice whose number cannot be used gets the next one of the books", async () => {
    const paper = {
      contact: customer,
      currency: "USD",
      date: "2027-01-12",
      lines: [{ description: "Rice", quantity: "1", price: 700 }],
      finish: true,
      total: 700,
      series: "",
      number: 1,
    };
    const odd = await send("accountant", "invoice", paper);
    expect(odd.problem).toMatch(/does not hold/);
    await expect(book("accountant", odd.id)).rejects.toThrow(/does not hold/);
    const last = await b.value<number>(
      `select coalesce(max(number), 0)::int from {s}.sales_invoices where series = ''`,
    );
    await book("accountant", odd.id, { renumber: true });
    expect(
      await b.rows(`select number::int, series, status from {s}.sales_invoices where id = $1`, [
        odd.id,
      ]),
    ).toEqual([{ number: last + 1, series: "", status: "issued" }]);
  });

  it("its photo follows, whether it arrived before or after", async () => {
    const work = await send("staff", "money", expense({ date: "2025-06-02" }));
    const file = await b.value(
      `insert into {s}.files (bucket_path, mime_type, size_bytes, owner_table, owner_id)
       values ('${b.s}/x.jpg', 'image/jpeg', 12, 'money_entries', gen_random_uuid()) returning id`,
    );
    await b.rows(
      `insert into {s}.device_photos (id, work_id, device_id, type, parts, file_id)
       values (gen_random_uuid(), $1, $2, 'image/jpeg', 1, $3)`,
      [work.id, phone, file],
    );
    await book("accountant", work.id, { date: "2027-01-06" });
    expect(
      await b.value(`select file_id from {s}.money_files where entry_id = $1`, [work.id]),
    ).toBe(file);
  });

  it("only the office decides, and only the Owner about somebody who left (OFF-03)", async () => {
    const work = await send("staff", "money", expense({ date: "2025-06-03" }));
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(book(who, work.id, { date: "2027-01-06" })).rejects.toThrow(/role/);
      await expect(b.call(who, "put_work_aside", [work.id, "No"])).rejects.toThrow(/role/);
      await expect(b.call(who, "answer_work_question", [work.id])).rejects.toThrow(/role/);
    }
    // Staff see their own work and not that of others; the count is for people who read the books.
    const seen = (who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe<Row[]>(`select made_by from ${b.s}.device_entries`).then((r) => r.length),
      );
    expect(await seen("staff2")).toBe(0);
    expect(await seen("staff")).toBeGreaterThan(0);
    // So with the photos of the work, and the office reads the name of the device but no secret.
    const read = (who: Person, from: string) =>
      b.as(who, (tx) => tx.unsafe<Row[]>(`select ${from}`).then((r) => r.length));
    expect(await read("accountant", `file_id from ${b.s}.device_photos`)).toBeGreaterThan(0);
    expect(await read("staff2", `file_id from ${b.s}.device_photos`)).toBe(0);
    expect(await read("accountant", `name from ${b.s}.devices`)).toBeGreaterThan(0);
    expect(await read("staff", `name from ${b.s}.devices`)).toBe(0);
    await expect(read("accountant", `secret_hash from ${b.s}.devices`)).rejects.toThrow(/denied/);
    expect(await count("staff")).toBe(0);
    expect(await count("auditor")).toBe(1);

    await b.rows(`update {s}.device_entries set way = 'no_access' where id = $1`, [work.id]);
    for (const who of ["admin", "accountant"] as const) {
      await expect(book(who, work.id, { date: "2027-01-06" })).rejects.toThrow(/Owner/);
      await expect(b.call(who, "put_work_aside", [work.id, "Not known"])).rejects.toThrow(/Owner/);
    }
    await book("owner", work.id, { date: "2027-01-06" });
    expect(await count()).toBe(0);
  });
});

describe("two payments for one invoice", () => {
  it("both stay at the same moment, the rest is credit, and the office is asked", async () => {
    const id = await issued();
    const pay = payment([{ invoice: id, amount: 6_000 }], 6_000);
    const both = await Promise.all([
      send("staff", "payment", pay),
      send("accountant", "payment", pay),
    ]);
    expect(both.map((p) => p.state)).toEqual(["booked", "booked"]);
    expect(
      await b.rows(`select status, paid_minor::int from {s}.sales_invoices where id = $1`, [id]),
    ).toEqual([{ status: "paid", paid_minor: 6_000 }]);
    expect(await credit()).toBe("6000");
    const asked = await b.rows<{ id: string }>(
      `select id from {s}.device_entries where question = 'paid_twice'`,
    );
    expect(asked).toHaveLength(1);
    expect(await count()).toBe(1);
    await b.call("accountant", "answer_work_question", [asked[0]?.id]);
    expect(await count()).toBe(0);
  });

  it("only what is too much becomes credit", async () => {
    const id = await issued(5_000);
    await send("staff", "payment", payment([{ invoice: id, amount: 3_000 }], 3_000));
    await send("accountant", "payment", payment([{ invoice: id, amount: 5_000 }], 5_000));
    expect(await credit()).toBe("9000");
    expect(await b.value(`select status from {s}.sales_invoices where id = $1`, [id])).toBe("paid");
    // It was the same payment: the second one is taken back with its credit, also when the button is
    // pressed twice, and the first one stays.
    const [asked] = await b.rows<{ id: string }>(
      `select id from {s}.device_entries where question is not null`,
    );
    const same = () => b.call("accountant", "answer_work_question", [asked?.id, true]);
    await Promise.all([same(), same()]);
    expect(await credit()).toBe("6000");
    expect(await b.value(`select status from {s}.sales_payments where id = $1`, [asked?.id])).toBe(
      "void",
    );
    expect(
      await b.value(`select paid_minor::int from {s}.sales_invoices where id = $1`, [id]),
    ).toBe(3_000);
    expect(await count()).toBe(0);
  });
});

describe("a customer, supplier or item changed by two people", () => {
  const change = (who: Person, record: string, id: string, was: Row, now: Row) =>
    b.meanwhile(who, async (tx) => {
      const [row] = await tx.unsafe<{ v: string[] }[]>(
        `select ${b.s}.change_record($1, $2, $3::text::jsonb, $4::text::jsonb) as v`,
        [record, id, JSON.stringify(was), JSON.stringify(now)],
      );
      return row?.v;
    });
  const form = async (id: string) =>
    (
      await b.rows(
        `select name, type, phone, email, address, tax_number, note, remind from {s}.counterparties where id = $1`,
        [id],
      )
    )[0] as Row;

  it("different fields are both kept, of the same field the first stays and the other is shown", async () => {
    const was = await form(customer);
    expect(
      await change("accountant", "contact", customer, was, {
        ...was,
        phone: "0770 1",
        note: "Pays late",
      }),
    ).toEqual([]);
    const second = { ...was, phone: "0880 2", email: "kollie@example.com" };
    expect(await change("owner", "contact", customer, was, second)).toEqual(["phone"]);
    // The same form once more asks nothing new.
    expect(await change("owner", "contact", customer, was, second)).toEqual(["phone"]);
    expect(await form(customer)).toMatchObject({
      phone: "0770 1",
      note: "Pays late",
      email: "kollie@example.com",
    });
    const open = await b.rows<{ id: string }>(
      `select id, field, kept, kept_name, offered, offered_name from {s}.field_conflicts where settled_at is null`,
    );
    expect(open).toMatchObject([
      {
        field: "phone",
        kept: "0770 1",
        kept_name: "accountant",
        offered: "0880 2",
        offered_name: "owner",
      },
    ]);
    expect(await count()).toBe(1);
    const [first] = open;
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(b.call(who, "settle_conflict", [first?.id, true])).rejects.toThrow(/role/);
    await b.call("accountant", "settle_conflict", [first?.id, true]);
    await b.call("accountant", "settle_conflict", [first?.id, false]);
    expect((await form(customer)).phone).toBe("0880 2");
    expect(await count()).toBe(0);
  });

  it("at the same moment nothing is lost in silence", async () => {
    const was = await form(supplier);
    const kept = await Promise.all(
      (["owner", "admin", "accountant"] as const).map((who) =>
        change(who, "contact", supplier, was, { ...was, address: `Street of ${who}` }),
      ),
    );
    expect(kept.filter((k) => k?.length === 0)).toHaveLength(1);
    const addresses = [
      (await form(supplier)).address,
      ...(
        await b.rows(
          `select offered #>> '{}' as address from {s}.field_conflicts where record_id = $1 and settled_at is null`,
          [supplier],
        )
      ).map((r) => r.address),
    ];
    expect(addresses.sort()).toEqual([
      "Street of accountant",
      "Street of admin",
      "Street of owner",
    ]);
    await b.rows(
      `update {s}.field_conflicts set settled_at = now(), used = false where settled_at is null`,
    );
  });

  it("the price of an item and its currency belong together", async () => {
    const id = randomUUID();
    await b.call("accountant", "save_item", [id, "Rice", "R1", null, "USD", 2_250, null, null]);
    const price = (currency: string, minor: number) => ({ price: { currency, minor } });
    const was = { name: "Rice", code: "R1", ...price("USD", 2_250) };
    expect(await change("owner", "item", id, was, { ...was, ...price("LRD", 400_000) })).toEqual(
      [],
    );
    expect(
      await change("admin", "item", id, was, {
        ...was,
        name: "Rice 25 kg",
        ...price("USD", 2_300),
      }),
    ).toEqual(["price"]);
    expect(
      await b.rows(
        `select name, currency, price_minor::int as price from {s}.items where id = $1`,
        [id],
      ),
    ).toEqual([{ name: "Rice 25 kg", currency: "LRD", price: 400_000 }]);
    const open = await b.value(`select id from {s}.field_conflicts where record_id = $1`, [id]);
    await b.call("owner", "settle_conflict", [open, true]);
    expect(
      await b.rows(`select currency, price_minor::int as price from {s}.items where id = $1`, [id]),
    ).toEqual([{ currency: "USD", price: 2_300 }]);
  });

  it("only the office changes them, and nobody writes the list itself", async () => {
    const was = await form(customer);
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(change(who, "contact", customer, was, { ...was, phone: "1" })).rejects.toThrow(
        /role/,
      );
    await expect(change("owner", "contact", randomUUID(), was, was)).rejects.toThrow(/not found/);
    for (const query of [
      `insert into ${b.s}.field_conflicts (record, record_id, field, kept, offered) values ('contact', '${customer}', 'phone', '1', '2')`,
      `update ${b.s}.field_conflicts set offered = '"9"' where true`,
      `select ${b.s}.merge_change('contact', '${customer}', '{}', '{}', '{}')`,
    ])
      await expect(b.as("owner", (tx) => tx.unsafe(query))).rejects.toThrow(/permission denied/);
  });
});

describe("a draft changed by two people", () => {
  it("both versions stay until somebody looked at them", async () => {
    const id = randomUUID();
    const lines = JSON.stringify([{ description: "Rice", quantity: "1", price: 100 }]);
    const save = (who: Person, revision: number | null, notes: string) =>
      b.as(who, (tx) =>
        tx.unsafe(
          `select ${b.s}.save_sales_invoice($1, $2, 'USD', null, $3, $4::text::jsonb, $5::text::jsonb)`,
          [id, customer, notes, lines, JSON.stringify(revision === null ? {} : { revision })],
        ),
      );
    await save("staff", null, "First");
    const revision = await b.value<number>(
      `select revision from {s}.sales_invoices where id = $1`,
      [id],
    );
    await save("accountant", revision, "Of the accountant");
    await expect(save("staff", revision, "Of staff")).rejects.toThrow();
    const kept = randomUUID();
    const keep = (who: Person, kind = "invoice", draft = id) =>
      b.call(who, "keep_draft_version", [kept, kind, draft, { notes: "Of staff" }]);
    await keep("staff");
    await keep("staff");
    const versions = (who: Person) =>
      b.as(who, (tx) =>
        tx.unsafe<Row[]>(
          `select typed, made_name from ${b.s}.draft_versions where settled_at is null`,
        ),
      );
    expect(await versions("accountant")).toMatchObject([
      { typed: { notes: "Of staff" }, made_name: "staff" },
    ]);
    // Somebody who may not sell neither sees nor keeps one.
    for (const who of ["staff2", "auditor", "outsider"] as const) {
      expect(await versions(who).catch(() => [])).toEqual([]);
      await expect(keep(who)).rejects.toThrow(/role/);
      await expect(b.call(who, "settle_draft_version", [kept])).rejects.toThrow(/not found/);
    }
    await expect(keep("staff", "bill")).rejects.toThrow(/not a draft/);
    await expect(keep("staff", "invoice", randomUUID())).rejects.toThrow(/not a draft/);
    await b.call("accountant", "settle_draft_version", [kept]);
    expect(await versions("staff")).toEqual([]);
  });

  it("every role is known to these rules", () => {
    expect(EVERYBODY).toHaveLength(7);
  });
});
