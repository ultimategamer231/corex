// Work without internet (docs/finance-plan.md, "What works without internet"): who may keep the
// books on which device, every kind of work that arrives from one, the numbers of invoices, clocks
// that are wrong, photos, and devices that are lost. FIN-18, FIN-38, FIN-40, FIN-42, FIN-43,
// FIN-86, OFF-03.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let box = "";
let rent = "";
let sales = "";
let customer = "";
let supplier = "";
const SECRET = "a".repeat(40);
const OTHER = "b".repeat(40);
const LOST = "l".repeat(40);
const phone = randomUUID();
const second = randomUUID();
const lost = randomUUID();

type Sent = { state: string; problem?: string | null; expected?: number };
type Kind = "money" | "count" | "contact" | "quote" | "invoice" | "payment" | "bill";
type Work = { id: string; seq: number; kind: Kind; payload: Row; at?: string };
type How = { secret?: string; who?: Person; sentAt?: string; off?: string; problem?: string };
type Contact = {
  state: string;
  key: string;
  seq: number;
  series: string;
  invoice: number;
  holds: boolean;
  wanted_back: boolean;
  keep_days: number;
  numbers: string;
};
type Listed = {
  id: string;
  state: string;
  missing: string[];
  missing_count: number;
  holds: boolean;
  waiting_here: number;
  closed_reason: string | null;
  people: { name: string; waiting: number; opens_with: string | null }[];
};

const send = (w: Work, o: How = {}) =>
  b.meanwhile(o.who ?? "accountant", async (tx) => {
    const [row] = await tx.unsafe<{ v: Sent }[]>(
      `select ${b.s}.receive_device_work($1, $2, $3, $4, $5::text::jsonb, $6, $7, $8, $9) as v`,
      [
        o.secret ?? SECRET,
        w.id,
        w.seq,
        w.kind,
        JSON.stringify(w.payload),
        w.at ?? NOW,
        o.off ?? "0",
        o.sentAt ?? NOW,
        o.problem ?? null,
      ],
    );
    return row?.v;
  });
/** What came from a backup file, or for somebody whose access ended. */
const sendKept = (who: Person | "server", device: string, person: Person, w: Work) => {
  const args = [device, b.users[person], w.id, w.seq, w.kind, JSON.stringify(w.payload), NOW, "0"];
  const query = `select ${b.s}.receive_kept_work($1, $2, $3, $4, $5, $6::text::jsonb, $7, $8) as v`;
  return who === "server"
    ? b.sql.unsafe<{ v: Sent }[]>(query, args as never[]).then(([r]) => r?.v)
    : b.as(who, (tx) => tx.unsafe<{ v: Sent }[]>(query, args as never[])).then(([r]) => r?.v);
};
const contact = (who: Person, secret = SECRET, p: Row = {}) =>
  b.as(who, async (tx) => {
    const [row] = await tx.unsafe<{ v: Contact }[]>(
      `select ${b.s}.device_contact($1, $2::text::jsonb) as v`,
      [secret, JSON.stringify(p)],
    );
    return row?.v as Contact;
  });
const list = async () =>
  new Map(
    (await b.as("owner", (tx) => tx.unsafe<Listed[]>(`select * from ${b.s}.device_list()`))).map(
      (d) => [d.id, d],
    ),
  );
const next = new Map<string, number>();
/** The next place in the line of this person on this device. */
const seq = (who: Person = "accountant", secret = SECRET) => {
  const n = (next.get(who + secret) ?? 0) + 1;
  next.set(who + secret, n);
  return n;
};
const work = (kind: Kind, payload: Row, n = seq(), at?: string): Work => ({
  id: randomUUID(),
  seq: n,
  kind,
  payload,
  at,
});
const expense = (n = seq(), more: Row = {}, at?: string): Work =>
  work(
    "money",
    {
      kind: "out",
      date: "2027-01-12",
      account: box,
      amount: 1_500,
      parts: [{ account: rent, amount: 1_500 }],
      ...more,
    },
    n,
    at,
  );
const rice = [{ description: "Rice", quantity: "2", price: 2_250 }];
const invoice = (number: number | null, n = seq(), more: Row = {}): Work =>
  work(
    "invoice",
    {
      contact: customer,
      currency: "USD",
      date: "2027-01-12",
      due: "2027-02-12",
      lines: rice,
      ...more,
      number,
    },
    n,
  );
const numbers = () =>
  b.rows(
    `select series, number::int from {s}.sales_invoices where number is not null order by 1, 2`,
  );
const official = async () => {
  const id = randomUUID();
  await b.as("accountant", (tx) =>
    tx.unsafe(`select ${b.s}.save_sales_invoice($1, $2, 'USD', null, null, $3::text::jsonb)`, [
      id,
      customer,
      JSON.stringify(rice),
    ]),
  );
  return { id, number: await b.call("accountant", "issue_sales_invoice", [id, "2027-01-12"]) };
};

beforeAll(async () => {
  b = await openBusiness("fin");
  box = await b.call<string>("accountant", "add_money_account", [
    randomUUID(),
    "Cash box",
    "cash",
    "USD",
    100_000,
    "2026-01-01",
  ]);
  rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  sales = await b.value(`select id from {s}.chart_accounts where key = 'sales'`);
  [customer, supplier] = (
    await b.rows<{ id: string }>(
      `insert into {s}.counterparties (name, type) values ('Kollie', 'customer'), ('Rice depot', 'vendor') returning id`,
    )
  ).map((r) => r.id) as [string, string];
});
afterAll(() => b.close());

describe("FIN-40 only allowed devices", () => {
  it("the Owner allows a device at once, anybody else asks for it", async () => {
    const add = (who: Person, id: string, name: string, secret: string) =>
      b.call<{ state: string; series: string }>(who, "add_device", [id, name, secret]);
    await expect(add("outsider", randomUUID(), "Mine", "c".repeat(40))).rejects.toThrow(/role/);
    await expect(add("owner", randomUUID(), "Mine", "short")).rejects.toThrow(/too short/);
    await expect(add("owner", randomUUID(), " ", SECRET)).rejects.toThrow(/name/);
    expect(await add("owner", phone, "Shop phone", SECRET)).toMatchObject({
      state: "allowed",
      series: "A",
    });
    // The answer was lost: the same device again is the same row.
    expect(await add("owner", phone, "Shop phone", SECRET)).toMatchObject({ series: "A" });
    await expect(add("owner", phone, "Shop phone", OTHER)).rejects.toThrow(/known already/);

    expect(await add("staff", second, "Second phone", OTHER)).toMatchObject({ state: "asked" });
    expect(await contact("staff", OTHER)).toEqual({
      state: "asked",
      id: second,
      name: "Second phone",
    });
    await expect(send(expense(1), { secret: OTHER })).rejects.toThrow(/may not keep/);
    await expect(b.call("accountant", "books_since", [OTHER, 0, 5])).rejects.toThrow(/may not/);
    for (const who of ["admin", "accountant", "staff"] as const)
      await expect(b.call(who, "answer_device", [second, true])).rejects.toThrow(/role/);
    await b.call("owner", "answer_device", [second, true]);
    expect(await contact("staff", OTHER)).toMatchObject({ state: "allowed", series: "B" });
  });

  it("there are never more than the client has, also at the same moment", async () => {
    const more = await Promise.allSettled(
      ["x", "y", "z"].map((l, i) =>
        b.meanwhile("owner", (tx) =>
          tx.unsafe(`select ${b.s}.add_device($1, $2, $3)`, [
            i === 0 ? lost : randomUUID(),
            `Phone ${l}`,
            i === 0 ? LOST : l.repeat(40),
          ]),
        ),
      ),
    );
    expect(more.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = more.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(String(refused.reason)).toMatch(/You have 3 devices/);
    await b.rows(`delete from {s}.devices where id not in ($1, $2)`, [phone, second]);
    await b.call("owner", "add_device", [lost, "Lost phone", LOST]);
    // Nobody but Corex changes how many.
    await expect(
      b.as("owner", (tx) => tx.unsafe(`update ${b.s}.device_rules set most = 9`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("nobody reads the secrets and the keys of the copies", async () => {
    for (const query of [
      `select secret_hash from ${b.s}.devices`,
      `select copy_key from ${b.s}.device_people`,
      `select data from ${b.s}.device_photo_parts`,
      `select ${b.s}.device_copy_key('${phone}', '${b.users.owner}')`,
      `select ${b.s}.device_of_secret('${SECRET}')`,
    ])
      await expect(b.as("owner", (tx) => tx.unsafe(query))).rejects.toThrow(/permission denied/);
  });

  it("each person gets the key of their own copy, and only with the secret of the device", async () => {
    const [mine, again, theirs, elsewhere] = [
      await contact("accountant"),
      await contact("accountant"),
      await contact("staff"),
      await contact("accountant", OTHER),
    ];
    expect(mine.key).toMatch(/^[0-9a-f]{64}$/);
    expect(again.key).toBe(mine.key);
    expect(new Set([mine.key, theirs.key, elsewhere.key]).size).toBe(3);
    await expect(contact("accountant", "d".repeat(40))).rejects.toThrow(/may not keep/);
    await expect(contact("outsider")).rejects.toThrow(/role/);
  });

  it("gives the books to nobody else", async () => {
    const get = (who: Person, secret: string) => b.call(who, "books_since", [secret, 0, 10]);
    await expect(get("accountant", "d".repeat(40))).rejects.toThrow(/may not keep/);
    await expect(get("staff", SECRET)).rejects.toThrow(/role/);
    await expect(get("outsider", SECRET)).rejects.toThrow(/role/);
    await expect(send(expense(1), { who: "auditor" })).rejects.toThrow(/role/);
    await expect(send(expense(1), { secret: "d".repeat(40) })).rejects.toThrow(/may not keep/);
  });
});

describe("FIN-38 work arrives once and in order", () => {
  it("books an expense with the time it really happened, also when it is sent five times at once", async () => {
    // The clock of the phone is two hours behind; it was made a day before it was sent.
    const first = expense(seq(), {}, "2027-01-14 12:20+00");
    const sent = await Promise.all(
      Array.from({ length: 5 }, () =>
        send(first, { sentAt: "2027-01-15 12:20+00", off: "2 hours" }),
      ),
    );
    expect(sent.every((s) => s?.state === "booked")).toBe(true);
    const [row] = await b.rows(
      `select e.happened_at, d.name, (select count(*)::int from {s}.money_entries) as entries
       from {s}.journal_entries e join {s}.devices d on d.id = e.device_id where e.source_id = $1`,
      [first.id],
    );
    expect(row).toEqual({
      happened_at: new Date("2027-01-14T14:20:00Z"),
      name: "Shop phone",
      entries: 1,
    });
    await expect(
      send({ ...first, payload: { ...first.payload, amount: 1 } }, { off: "2 hours" }),
    ).rejects.toThrow(/other details/);
  });

  it("takes nothing before a missing piece", async () => {
    const [two, three] = [expense(), expense()];
    expect(await send(three)).toEqual({ state: "gap", expected: 2 });
    expect((await send(two))?.state).toBe("booked");
    expect((await send(three))?.state).toBe("booked");
  });

  it("each person has a line of their own, so nobody waits for the work of another", async () => {
    // The accountant has sent three; the staff member begins with one.
    expect((await send(expense(seq("staff")), { who: "staff" }))?.state).toBe("booked");
    expect((await contact("accountant")).seq).toBe(3);
    expect((await contact("staff")).seq).toBe(1);
  });

  it("keeps what cannot be booked, with the reason, and goes on", async () => {
    const bad = expense(seq(), { date: "2025-06-01" });
    const answer = {
      state: "waiting",
      problem: "The books start on 1 January 2026. Choose a later date.",
    };
    expect(await send(bad)).toEqual(answer);
    expect(await send(bad)).toMatchObject({ state: "waiting" });
    expect(
      await b.value(`select payload ->> 'date' from {s}.device_entries where id = $1`, [bad.id]),
    ).toBe("2025-06-01");
    expect(await send(expense(seq(), { date: "2027-01-16" }))).toMatchObject({
      problem: "This day has not come yet",
    });
    // What the server cannot even read is kept too, and the words of the database never show.
    const odd = work("money", { nothing: true });
    expect(await send(odd, { problem: "This entry could not be read." })).toEqual({
      state: "waiting",
      problem: "This entry could not be read.",
    });
    const broken = expense(seq(), { account: "not an id" });
    expect(await send(broken)).toEqual({
      state: "waiting",
      problem: "This could not be saved as it is. Look at it and correct it.",
    });
    expect((await send(expense()))?.state).toBe("booked");
    // Entries of the office after that carry no device.
    const id = randomUUID();
    await b.as("accountant", (tx) =>
      tx.unsafe(`select ${b.s}.record_money($1, 'out', '2027-01-12', $2, 5, $3::text::jsonb)`, [
        id,
        box,
        JSON.stringify([{ account: rent, amount: 5 }]),
      ]),
    );
    expect(await b.value(`select device_id from {s}.money_entries where id = $1`, [id])).toBeNull();
  });

  it("takes every kind of work, each building on the one before it", async () => {
    const buyer = work("contact", { name: "New buyer", type: "customer", phone: "0770 000 000" });
    const sold = invoice(1, seq(), { contact: buyer.id, series: "A", total: 4_500 });
    const all = [
      buyer,
      sold,
      work("payment", {
        contact: buyer.id,
        amount: 2_000,
        method: "cash",
        account: box,
        date: "2027-01-13",
        uses: [{ invoice: sold.id, amount: 2_000 }],
      }),
      work("quote", {
        contact: buyer.id,
        currency: "USD",
        date: "2027-01-12",
        until: "2027-02-12",
        lines: rice,
        finish: true,
        total: 4_500,
      }),
      invoice(null, seq(), { contact: buyer.id }),
      invoice(null, seq(), { contact: buyer.id, finish: true }),
    ];
    const bill = work("bill", {
      contact: supplier,
      currency: "USD",
      number: "RD-77",
      date: "2027-01-10",
      due: "2027-01-31",
      finish: true,
      total: 4_000,
      lines: [{ description: "Rice", quantity: "1", price: 4_000, account: rent }],
    });
    all.push(bill);
    for (const w of all) {
      const answer = await send(w);
      const cause = await b.value(`select cause from {s}.device_entries where id = $1`, [w.id]);
      expect({ ...answer, cause }, `${w.kind} ${w.seq}`).toEqual({
        state: "booked",
        problem: null,
        cause: null,
      });
    }
    expect(
      await b.rows(
        `select i.status, i.series, i.number::int, i.paid_minor::int as paid from {s}.sales_invoices i
         where i.contact_id = $1 order by i.number nulls first, i.series`,
        [buyer.id],
      ),
    ).toEqual([
      { status: "draft", series: "", number: null, paid: 0 },
      { status: "issued", series: "", number: 1, paid: 0 },
      { status: "partially_paid", series: "A", number: 1, paid: 2_000 },
    ]);
    expect(await b.value(`select status from {s}.bills where id = $1`, [bill.id])).toBe("booked");
    const seen = await b.call<Row>("accountant", "device_contact", [SECRET]);
    expect(seen.invoice).toBe(1);

    // The same bill again is a thing to look at, not a second debt.
    const twice = work("bill", { ...bill.payload });
    expect((await send(twice))?.state).toBe("waiting");
  });

  it("a cash count without internet books the difference once", async () => {
    const [books] = await b.rows<{ n: string }>(
      `select sum(debit_minor - credit_minor)::bigint as n from {s}.journal_lines where account_id = $1`,
      [box],
    );
    const count = work("count", {
      account: box,
      date: "2027-01-15",
      counted: Number(books?.n) - 300,
      seen: Number(books?.n),
      reason: "Change given wrong",
    });
    expect(await send(count)).toEqual({ state: "booked", problem: null });
    expect(await send(count)).toEqual({ state: "booked", problem: null });
    expect(
      await b.value(`select count(*)::int from {s}.cash_counts where account_id = $1`, [box]),
    ).toBe(1);
    // Staff may not count, also not through a device.
    expect(await send(work("count", count.payload, seq("staff")), { who: "staff" })).toMatchObject({
      state: "waiting",
    });
  });

  it("asks again when a tax changed after the customer got the paper", async () => {
    const changed = invoice(2, seq(), { series: "A", total: 4_950 });
    expect(await send(changed)).toEqual({
      state: "waiting",
      problem: "The total on the device was another one. A tax changed in the meantime.",
    });
    expect(
      await b.value(`select count(*)::int from {s}.sales_invoices where id = $1`, [changed.id]),
    ).toBe(0);
  });
});

describe("FIN-43 clocks", () => {
  it("what a wrong clock says waits for a person and is never booked by itself", async () => {
    const fails = async (w: Work, o: How, words: RegExp) => {
      const answer = await send(w, o);
      expect(answer?.state).toBe("waiting");
      expect(answer?.problem).toMatch(words);
      expect(
        await b.value(`select count(*)::int from {s}.money_entries where id = $1`, [w.id]),
      ).toBe(0);
      return b.value<boolean>(`select clock_wrong from {s}.device_entries where id = $1`, [w.id]);
    };
    // Changed after the last contact: it said two hours off, and now it is right.
    expect(await fails(expense(), { off: "2 hours", sentAt: NOW }, /clock/)).toBe(true);
    // A year ahead, and never corrected by the last contact.
    expect(
      await fails(
        expense(seq(), {}, "2028-01-15 10:00+00"),
        { sentAt: "2028-01-15 14:20+00" },
        /clock/,
      ),
    ).toBe(true);
    // Before what was written down before it: the clock was put back.
    expect(await fails(expense(seq(), {}, "2027-01-14 09:00+00"), {}, /clock/)).toBe(true);
    // A phone that lay in a drawer.
    expect(await fails(expense(seq(), {}, "2026-09-01 09:00+00"), {}, /90 days/)).toBe(true);
    // The next one with a right clock is booked as always.
    expect((await send(expense()))?.state).toBe("booked");
  });

  it("a clock that is off by the same time all along does no harm", async () => {
    const w = expense(seq(), {}, "2026-12-01 14:20+00");
    expect(await send(w, { off: "45 days", sentAt: "2026-12-01 14:20+00" })).toEqual({
      state: "booked",
      problem: null,
    });
  });
});

describe("FIN-18 a series of numbers for each device", () => {
  it("never gives a number twice, whoever sends first", async () => {
    const [mine, theirs, office] = await Promise.all([
      send(invoice(3, seq(), { series: "A" })),
      send(invoice(1, seq("accountant", OTHER), { series: "B" }), { secret: OTHER }),
      official(),
    ]);
    expect([mine, theirs]).toMatchObject([{ state: "booked" }, { state: "booked" }]);
    expect(Number(office.number)).toBe(2);
    // The same number again, for example from a backup of an old phone, waits for a person.
    expect(await send(invoice(3, seq(), { series: "A" }))).toEqual({
      state: "waiting",
      problem: "Another invoice has this number already.",
    });
    expect(await send(invoice(9, seq(), { series: "B" }))).toMatchObject({
      problem: "The number of this invoice is not one of this device.",
    });
    expect(await send(invoice(9, seq(), { series: "" }))).toMatchObject({
      problem: "This device does not hold the invoice numbers any more.",
    });
    // Numbers 2 and 4 are not in the books, and the Owner sees it.
    await send(invoice(5, seq(), { series: "A" }));
    expect(await numbers()).toEqual([
      { series: "", number: 1 },
      { series: "", number: 2 },
      { series: "A", number: 1 },
      { series: "A", number: 3 },
      { series: "A", number: 5 },
      { series: "B", number: 1 },
    ]);
    const mineNow = (await list()).get(phone);
    expect(mineNow?.missing.map(Number)).toEqual([2, 4]);
    expect(mineNow?.missing_count).toBe(2);
    expect(mineNow?.waiting_here).toBeGreaterThan(5);
    await expect(
      b.as("accountant", (tx) => tx.unsafe(`select * from ${b.s}.device_list()`)),
    ).resolves.toHaveLength(0);
  });
});

describe("one series without gaps, held by one device", () => {
  type Taken = { mine: boolean; last: number | null };
  const take = (secret: string, last: number, who: Person = "staff") =>
    b.call<Taken>(who, "take_numbers", [secret, last]);
  const rules = (numbers: string, holder: string | null) =>
    b.call("owner", "set_device_rules", [14, numbers, holder]);

  it("only the Owner chooses, and what is finished elsewhere waits for its number", async () => {
    await expect(b.call("admin", "set_device_rules", [14, "one", phone])).rejects.toThrow(/role/);
    await expect(rules("one", randomUUID())).rejects.toThrow(/Choose a device/);
    await rules("one", phone);
    expect((await contact("accountant")).holds).toBe(true);
    expect((await contact("accountant", OTHER)).holds).toBe(false);
    const waiting = await official();
    expect(waiting.number).toBeNull();
    // Finished twice, it waits once.
    expect(
      await b.call("accountant", "issue_sales_invoice", [waiting.id, "2027-01-13"]),
    ).toBeNull();
    await expect(b.call("owner", "set_next_number", ["invoice", 50])).rejects.toThrow(/holds/);

    // The device gave 3 and 4 without internet; nothing is given until they are here.
    expect(await take(SECRET, 4)).toEqual({ mine: true, last: null });
    expect(await take(OTHER, 4)).toEqual({ mine: false });
    expect(await send(invoice(3, seq(), { series: "" }))).toEqual({
      state: "booked",
      problem: null,
    });
    expect(await take(SECRET, 4)).toEqual({ mine: true, last: null });
    expect(await send(invoice(4, seq(), { series: "" }))).toEqual({
      state: "booked",
      problem: null,
    });
    expect(await take(SECRET, 4)).toEqual({ mine: true, last: 5 });
    const [row] = await b.rows(
      `select number::int, issue_date::text, (select a.actor_id from {s}.audit_events a where a.record_id = i.id::text and a.after ->> 'status' = 'issued') as by from {s}.sales_invoices i where id = $1`,
      [waiting.id],
    );
    expect(row).toEqual({ number: 5, issue_date: "2027-01-13", by: b.users.accountant });
    expect(await b.value(`select count(*)::int from {s}.waiting_numbers`)).toBe(0);
  });

  it("two offices and the device at the same moment never share a number", async () => {
    const made = await Promise.all([official(), official(), official()]);
    const taken = await Promise.all([take(SECRET, 5), take(SECRET, 5), take(SECRET, 5)]);
    expect(taken.every((t) => t.mine)).toBe(true);
    await take(SECRET, 5);
    const got = await b.rows<{ number: number }>(
      `select number::int from {s}.sales_invoices where id = any($1) order by 1`,
      [made.map((m) => m.id)],
    );
    expect(got.map((r) => r.number)).toEqual([6, 7, 8]);
  });

  it("the series goes to another device only after everything is here", async () => {
    await rules("one", second);
    expect(await contact("accountant")).toMatchObject({ holds: true, wanted_back: true });
    expect(await take(OTHER, 8)).toEqual({ mine: false });
    // The old holder still has number 9 on it.
    expect(await take(SECRET, 9)).toEqual({ mine: true, last: null });
    await send(invoice(9, seq(), { series: "" }));
    expect(await take(SECRET, 9)).toEqual({ mine: false });
    expect(await take(OTHER, 0)).toEqual({ mine: true, last: 9 });
    // Without a gap, whoever gave them.
    expect(
      await b.value(
        `select count(*)::int = max(number)::int from {s}.sales_invoices where series = '' and number is not null`,
      ),
    ).toBe(true);
    await rules("device", null);
    expect(await take(OTHER, 9)).toEqual({ mine: false });
    expect(Number((await official()).number)).toBe(10);
  });
});

describe("FIN-86 photos follow their entry", () => {
  const part = (who: Person, id: string, entry: string, n?: number, data?: string) =>
    b.call<{ done: boolean; missing: number[] }>(who, "keep_photo_part", [
      id,
      entry,
      "image/jpeg",
      2,
      n ?? null,
      data ?? null,
    ]);

  it("arrive in pieces, go on where they were cut, and are attached once", async () => {
    const w = expense();
    const photo = randomUUID();
    await expect(part("accountant", photo, w.id)).rejects.toThrow(/not arrived/);
    await send(w);
    expect(await part("accountant", photo, w.id)).toEqual({ done: false, missing: [1, 2] });
    const [one, two] = [Buffer.from("first "), Buffer.from("second")].map((x) =>
      x.toString("base64"),
    );
    expect(await part("accountant", photo, w.id, 2, two)).toEqual({ done: false, missing: [1] });
    expect(await part("accountant", photo, w.id, 2, two)).toEqual({ done: false, missing: [1] });
    expect(await part("accountant", photo, w.id, 1, one)).toEqual({ done: false, missing: [] });
    // Nobody else adds to it or reads it.
    await expect(part("staff", photo, w.id, 1, one)).rejects.toThrow(/not arrived/);
    await expect(b.call("accountant", "photo_content", [photo])).rejects.toThrow(/permission/);
    expect(
      Buffer.from(await b.value(`select {s}.photo_content($1)`, [photo]), "base64").toString(),
    ).toBe("first second");
    const [file] = await b.rows<{ id: string }>(
      `insert into {s}.files (bucket_path, mime_type, size_bytes, owner_table, owner_id) values ('${b.s}/x.jpg', 'image/jpeg', 12, 'money_entries', gen_random_uuid()) returning id`,
    );
    await b.rows(`select {s}.finish_photo($1, $2)`, [photo, file?.id]);
    await b.rows(`select {s}.finish_photo($1, $2)`, [photo, file?.id]);
    expect(await part("accountant", photo, w.id, 1, one)).toEqual({ done: true, missing: [] });
    expect(await b.rows(`select file_id from {s}.money_files where entry_id = $1`, [w.id])).toEqual(
      [{ file_id: file?.id }],
    );
    expect(await b.value(`select count(*)::int from {s}.device_photo_parts`)).toBe(0);
  });
});

describe("what is still on a device", () => {
  it("counts as heard from only when nothing waits on it", async () => {
    await contact("accountant");
    const seen = () => b.value<Date>(`select seen_at from {s}.devices where id = $1`, [phone]);
    const before = await seen();
    await b.setClock("2027-01-15 15:00+00");
    const waiting = { [b.users.staff]: { count: 2, oldest: "2027-01-15T14:30:00Z" } };
    await contact("accountant", SECRET, { waiting, opens_with: "password" });
    expect(await seen()).toEqual(before);
    const shown = (await list()).get(phone)?.people.find((p) => p.waiting > 0);
    expect(shown).toMatchObject({ name: "staff", waiting: 2 });
    await contact("accountant", SECRET, { waiting: {} });
    expect(await seen()).toEqual(new Date("2027-01-15T15:00:00Z"));
    await b.setClock(NOW);
  });
});

describe("a lost device and a person who left", () => {
  it("closing it stops everything, and its file still brings what was never sent", async () => {
    await contact("staff", LOST);
    const sold = invoice(1, 1, { series: "C" });
    expect((await send(sold, { secret: LOST, who: "accountant" }))?.state).toBe("booked");
    await expect(b.call("admin", "close_device", [lost, "Lost"])).rejects.toThrow(/role/);
    await expect(b.call("owner", "close_device", [lost, " "])).rejects.toThrow(/why/);
    await b.call("owner", "close_device", [lost, "Left in a taxi"]);
    await expect(send(expense(2), { secret: LOST })).rejects.toThrow(/may not keep/);
    await expect(contact("accountant", LOST)).rejects.toThrow(/may not keep/);
    await expect(b.call("auditor", "books_since", [LOST, 0, 5])).rejects.toThrow(/may not keep/);

    // Its file: only the Owner, and what was sent before is not booked twice.
    const late = invoice(2, 2, { series: "C" });
    for (const who of ["admin", "accountant"] as const)
      await expect(sendKept(who, lost, "accountant", late)).rejects.toThrow(/role/);
    expect(await sendKept("owner", lost, "accountant", sold)).toMatchObject({ state: "booked" });
    expect(await sendKept("owner", lost, "accountant", late)).toMatchObject({ state: "booked" });
    expect(
      await b.rows(
        `select seq::int, way, made_name, after_closing from {s}.device_entries where device_id = $1 order by seq`,
        [lost],
      ),
    ).toEqual([
      { seq: 1, way: "device", made_name: "accountant", after_closing: false },
      // A number after the last one that was known when it was closed: somebody else may have it.
      { seq: 2, way: "file", made_name: "accountant", after_closing: true },
    ]);
    await expect(sendKept("owner", lost, "admin", expense(1))).rejects.toThrow(/not from a device/);
    expect((await list()).get(lost)).toMatchObject({ closed_reason: "Left in a taxi" });
    // Its letter stays used, and there is room for a new one.
    expect(
      await b.call("owner", "add_device", [randomUUID(), "New phone", "e".repeat(40)]),
    ).toMatchObject({ series: "D" });
  });

  it("OFF-03: work of somebody without access is kept and booked by nobody", async () => {
    await b.rows(`update {s}.memberships set status = 'suspended' where user_id = $1`, [
      b.users.staff,
    ]);
    const w = expense(seq("staff"));
    await expect(send(w, { who: "staff" })).rejects.toThrow(/role/);
    expect(await sendKept("server", phone, "staff", w)).toEqual({
      state: "waiting",
      problem: "The person who wrote this may not work in these books any more.",
    });
    expect(await b.value(`select count(*)::int from {s}.money_entries where id = $1`, [w.id])).toBe(
      0,
    );
    expect(await b.value(`select way from {s}.device_entries where id = $1`, [w.id])).toBe(
      "no_access",
    );
  });

  it("a browser that threw its storage away goes on with another series", async () => {
    const before = await contact("accountant", OTHER);
    const now = await contact("accountant", OTHER, { lost: true });
    expect(now).toMatchObject({ state: "allowed", series: "E", seq: 0, invoice: 0 });
    expect(now.key).not.toBe(before.key);
    expect(await contact("accountant", OTHER)).toMatchObject({ series: "E" });
    const old = (await list()).get(second);
    expect(old?.closed_reason).toMatch(/storage/);
  });

  it("the history says who allowed, renamed and closed a device, and not every contact", async () => {
    await b.call("owner", "rename_device", [phone, "Phone of the shop"]);
    const rows = await b.rows<{ record_id: string; action: string }>(
      `select record_id, action from {s}.audit_events where table_name = 'devices' and actor_id = $1`,
      [b.users.owner],
    );
    expect(rows.filter((r) => r.record_id === phone).map((r) => r.action)).toEqual([
      "create",
      "update",
    ]);
  });
});

describe("the copy of the books", () => {
  type Copy = {
    last: number;
    accounts: [string, string, string, string, string][];
    entries: [
      number,
      string,
      string,
      string,
      string | null,
      [number, number, number][],
      [number, number][]?,
    ][];
  };
  const since = (after: number, limit = 5000) =>
    b.call<Copy>("auditor", "books_since", [SECRET, after, limit]);

  it("holds every entry once, in pieces, and then only what is new", async () => {
    const all = await since(0);
    expect(all.entries.map((e) => e[0])).toEqual(
      Array.from({ length: all.last }, (_x, i) => i + 1),
    );
    const parts = [...(await since(0, 4)).entries, ...(await since(4)).entries];
    expect(parts).toEqual(all.entries);
    for (const [, , , , , lines] of all.entries)
      expect(lines.reduce((sum, l) => sum + l[1], 0)).toBe(0);
    await send(expense());
    const more = await since(all.last);
    expect(more.entries).toHaveLength(1);
    expect(more.entries[0]?.[5].map((l) => [more.accounts[l[0]]?.[2], l[1]])).toEqual([
      ["Cash box", -1_500],
      ["Rent", 1_500],
    ]);
    expect(sales).toBeTruthy();
  });
});
