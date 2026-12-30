// Work without internet, the thin line of block F4 (docs/finance-plan.md): one expense and one
// invoice from an allowed device, with its own series of numbers. FIN-18, FIN-38, FIN-40.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let box = "";
let rent = "";
let customer = "";
const SECRET = "a".repeat(40);
const OTHER = "b".repeat(40);

type Sent = { state: string; problem?: string | null; expected?: number };
type Work = { id: string; seq: number; kind: "money" | "invoice"; payload: Row; at?: string };

const send = (w: Work, o: { secret?: string; who?: Person; sentAt?: string } = {}) =>
  b.meanwhile(o.who ?? "accountant", async (tx) => {
    const [row] = await tx.unsafe<{ v: Sent }[]>(
      `select ${b.s}.receive_device_work($1, $2, $3, $4, $5::text::jsonb, $6, $7) as v`,
      [
        o.secret ?? SECRET,
        w.id,
        w.seq,
        w.kind,
        JSON.stringify(w.payload),
        w.at ?? NOW,
        o.sentAt ?? NOW,
      ],
    );
    return row?.v;
  });
const expense = (seq: number, more: Row = {}, at?: string): Work => ({
  id: randomUUID(),
  seq,
  kind: "money",
  at,
  payload: {
    kind: "out",
    date: "2027-01-12",
    account: box,
    amount: 1_500,
    parts: [{ account: rent, amount: 1_500 }],
    ...more,
  },
});
const invoice = (seq: number, number: number): Work => ({
  id: randomUUID(),
  seq,
  kind: "invoice",
  payload: {
    contact: customer,
    currency: "USD",
    date: "2027-01-12",
    number,
    lines: [{ description: "Rice", quantity: "2", price: 2_250 }],
  },
});
const numbers = () =>
  b.rows(
    `select series, number::int from {s}.sales_invoices where number is not null order by 1, 2`,
  );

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
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Kollie', 'customer') returning id`,
  );
  await b.call("owner", "allow_device", [randomUUID(), "Shop phone", SECRET]);
  await b.call("owner", "allow_device", [randomUUID(), "Second phone", OTHER]);
});
afterAll(() => b.close());

describe("FIN-40 only allowed devices", () => {
  it("are allowed and blocked by the Owner alone, and nobody reads the secret", async () => {
    for (const who of ["admin", "accountant", "staff"] as const)
      await expect(
        b.call(who, "allow_device", [randomUUID(), "Mine", "c".repeat(40)]),
      ).rejects.toThrow(/role/);
    await expect(b.call("owner", "allow_device", [randomUUID(), "Mine", "short"])).rejects.toThrow(
      /too short/,
    );
    await expect(
      b.as("owner", (tx) => tx.unsafe(`select secret_hash from ${b.s}.devices`)),
    ).rejects.toThrow(/permission denied/);
    expect(await b.rows(`select name, series from {s}.devices order by series`)).toEqual([
      { name: "Shop phone", series: "A" },
      { name: "Second phone", series: "B" },
    ]);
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
    const work = expense(1, {}, "2027-01-14 12:20+00");
    const sent = await Promise.all(
      Array.from({ length: 5 }, () => send(work, { sentAt: "2027-01-15 12:20+00" })),
    );
    expect(sent.every((s) => s?.state === "booked")).toBe(true);
    const [row] = await b.rows(
      `select e.happened_at, d.name, (select count(*)::int from {s}.money_entries) as entries
       from {s}.journal_entries e join {s}.devices d on d.id = e.device_id where e.source_id = $1`,
      [work.id],
    );
    expect(row).toEqual({
      happened_at: new Date("2027-01-14T14:20:00Z"),
      name: "Shop phone",
      entries: 1,
    });
    await expect(
      send({ ...work, payload: { ...work.payload, amount: 1 } }, { sentAt: NOW }),
    ).rejects.toThrow(/other details/);
  });

  it("takes nothing before a missing piece", async () => {
    const [two, three] = [expense(2), expense(3)];
    expect(await send(three)).toEqual({ state: "gap", expected: 2 });
    expect((await send(two))?.state).toBe("booked");
    expect((await send(three))?.state).toBe("booked");
  });

  it("keeps what cannot be booked, with the reason, and goes on", async () => {
    const bad = expense(4, { date: "2025-06-01" });
    expect(await send(bad)).toEqual({
      state: "waiting",
      problem: "The books start on 1 January 2026. Choose a later date.",
    });
    expect(await send(bad)).toMatchObject({ state: "waiting" });
    expect(
      await b.value(`select payload ->> 'date' from {s}.device_entries where id = $1`, [bad.id]),
    ).toBe("2025-06-01");
    expect((await send(expense(5)))?.state).toBe("booked");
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
});

describe("FIN-18 a series of numbers for each device", () => {
  it("never gives a number twice, whoever sends first", async () => {
    const office = async () => {
      const id = randomUUID();
      await b.as("accountant", async (tx) => {
        await tx.unsafe(
          `select ${b.s}.save_sales_invoice($1, $2, 'USD', null, null, $3::text::jsonb)`,
          [id, customer, JSON.stringify([{ description: "Oil", quantity: "1", price: 900 }])],
        );
        await tx.unsafe(`select ${b.s}.issue_sales_invoice($1, '2027-01-12')`, [id]);
      });
    };
    const first = await Promise.all([
      send(invoice(6, 1)),
      send(invoice(1, 1), { secret: OTHER }),
      office(),
    ]);
    expect(first.slice(0, 2)).toMatchObject([{ state: "booked" }, { state: "booked" }]);
    await send(invoice(7, 2));
    // The same number again, for example from a backup of an old phone, waits for a person.
    expect(await send(invoice(8, 2))).toMatchObject({ state: "waiting" });
    // Number 3 is missing, and that can be seen.
    await send(invoice(9, 4));
    expect(await numbers()).toEqual([
      { series: "", number: 1 },
      { series: "A", number: 1 },
      { series: "A", number: 2 },
      { series: "A", number: 4 },
      { series: "B", number: 1 },
    ]);
    expect(await b.value(`select memo from {s}.journal_entries where memo like '%B-%'`)).toBe(
      "Invoice INV-B-000001",
    );
    expect(await b.value<string>(`select last_invoice from {s}.devices where series = 'A'`)).toBe(
      "4",
    );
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
    await send(expense(10));
    const more = await since(all.last);
    expect(more.entries).toHaveLength(1);
    expect(more.entries[0]?.[5].map((l) => [more.accounts[l[0]]?.[2], l[1]])).toEqual([
      ["Cash box", -1_500],
      ["Rent", 1_500],
    ]);
  });

  it("ends when the device is blocked", async () => {
    const id = await b.value(`select id from {s}.devices where series = 'A'`);
    await b.call("owner", "block_device", [id]);
    await expect(since(0)).rejects.toThrow(/may not keep/);
    await expect(send(expense(11))).rejects.toThrow(/may not keep/);
    // Its letter stays used.
    expect(await b.call("owner", "allow_device", [randomUUID(), "New phone", "e".repeat(40)])).toBe(
      "C",
    );
  });
});
