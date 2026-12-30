// Statements of a bank or mobile money, matching them with the books, and counting cash (FIN-27, FIN-28,
// FIN-62, FIN-71). Today is 15 January 2027.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Business,
  EVERYBODY,
  openBusiness,
  type Person,
  type Row,
} from "./finance-helpers.ts";

let b: Business;
let sales = "";
let fees = "";
let customer = "";
let supplier = "";

type Line = { day: string; amount: number; text: string; ref?: string };
type Taken = { new: number; known: number; late: number; gap: number | null; repeated: boolean };
const FILE = "file:csv:aa11";

beforeAll(async () => {
  b = await openBusiness("fin_bank", { start: "2026-01-01" });
  sales = await b.account("sales");
  fees = await b.account("bank_fees");
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Duala Market Women Group', 'customer') returning id`,
  );
  supplier = await b.value(
    `insert into {s}.counterparties (name, type) values ('Kakata Rice Mill', 'vendor') returning id`,
  );
}, 120_000);
afterAll(() => b.close());

let made = 0;
const account = (type = "bank", currency = "USD", opening = 0) =>
  b.call<string>("accountant", "add_money_account", [
    randomUUID(),
    `${type} ${++made}`,
    type,
    currency,
    opening,
    "2026-11-01",
  ]);
const take = (
  acc: string,
  lines: Line[],
  o: {
    source?: string;
    opening?: number | null;
    closing?: number;
    id?: string;
    who?: Person;
    more?: Row;
  } = {},
) =>
  b.call<Taken>(o.who ?? "accountant", "take_statement", [
    o.id ?? randomUUID(),
    acc,
    {
      source: o.source ?? FILE,
      file_name: "december.csv",
      opening: o.opening === undefined ? 0 : o.opening,
      closing: o.closing ?? null,
      lines,
      ...o.more,
    },
  ]);
const money = async (acc: string, day: string, amount: number, memo = "", o: Row = {}) => {
  const id = randomUUID();
  await b.call("accountant", "record_money", [
    id,
    amount > 0 ? "in" : "out",
    day,
    acc,
    Math.abs(amount),
    [{ account: amount > 0 ? sales : fees, amount: Math.abs(amount) }],
    o.contact ?? null,
    memo,
    o.reference ?? null,
  ]);
  return id;
};
/** The line of the ledger that an entry has on an account. */
const booked = async (id: string, acc: string) =>
  (
    await b.rows<{ entry: string; line: number }>(
      `select l.entry_id as entry, l.line_no as line from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
       where e.source_id = $1 and e.purpose = 'booking' and l.account_id = $2 order by l.line_no`,
      [id, acc],
    )
  ).map((r) => ({ ...r }));
const linesOf = (acc: string) =>
  b.rows<{ id: string; day: string; amount: string; text: string }>(
    `select id, day::text, amount_minor as amount, text from {s}.statement_lines where account_id = $1 order by day, n`,
    [acc],
  );
const lineOf = async (acc: string, amount: number) =>
  (await linesOf(acc)).find((l) => Number(l.amount) === amount)?.id ?? "";
const match = (
  acc: string,
  lines: string[],
  entries: Row[],
  id = randomUUID(),
  who: Person = "accountant",
) => b.call<string>(who, "match_lines", [id, acc, lines, entries]);
const state = async (acc: string, day: string) => {
  const s = await b.value<Record<string, number>>(`select {s}.bank_state($1, $2)`, [acc, day]);
  return Object.fromEntries(
    Object.entries(s).map(([k, v]) => [k, k === "first_day" ? v : Number(v)]),
  );
};
/** The steps between the two balances always add up. */
const adds = (s: Record<string, number>) => {
  const v = (k: string) => s[k] as number;
  return (
    v("bank") + v("start_off") + v("entries") - v("open") - v("left_out") - v("later") - v("books")
  );
};
const finish = (
  acc: string,
  day: string,
  bank: number,
  reason: string | null = null,
  id = randomUUID(),
) => b.call<string>("accountant", "finish_matching", [id, acc, day, bank, reason]);

/** The same numbers every time. */
function dice(seed: number) {
  let a = seed;
  return (n: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}
const day = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString().slice(0, 10);

describe("a line of a statement counts once (FIN-27)", () => {
  const december: Line[] = [
    { day: "2026-12-01", amount: 50_000, text: "DEPOSIT 118" },
    { day: "2026-12-02", amount: -2_500, text: "CHQ 0044" },
    // Two real payments of the same amount on one day.
    { day: "2026-12-02", amount: 10_000, text: "TRF KOLLIE" },
    { day: "2026-12-02", amount: 10_000, text: "TRF KOLLIE" },
    { day: "2026-12-03", amount: -150, text: "CHARGES" },
  ];

  it("uploaded twice, the second time changes nothing", async () => {
    const acc = await account();
    expect(await take(acc, december, { closing: 67_350 })).toMatchObject({ new: 5, known: 0 });
    const before = await b.value(`select count(*) from {s}.audit_events`);
    expect(await take(acc, december, { closing: 67_350 })).toMatchObject({ new: 0, known: 5 });
    expect(await linesOf(acc)).toHaveLength(5);
    expect(await b.value(`select count(*) from {s}.statements where account_id = $1`, [acc])).toBe(
      "1",
    );
    expect(await b.value(`select count(*) from {s}.audit_events`)).toBe(before);
  });

  it("uploaded by ten people at the same moment, it is there once", async () => {
    const acc = await account();
    const args = JSON.stringify({ source: FILE, opening: 0, lines: december });
    await Promise.all(
      Array.from({ length: 10 }, () =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.take_statement($1, $2, $3::text::jsonb)`, [
            randomUUID(),
            acc,
            args,
          ]),
        ),
      ),
    );
    expect(await linesOf(acc)).toHaveLength(5);
  });

  it("the same form sent twice answers the same", async () => {
    const acc = await account();
    const id = randomUUID();
    await take(acc, december, { id });
    expect(await take(acc, december, { id })).toMatchObject({ new: 5, repeated: true });
  });

  it("files that overlap, another kind of file, and a bank connected later give the same lines, in any order", async () => {
    const roll = dice(20_270_115);
    for (let round = 0; round < 25; round++) {
      // What really happened: some days with several payments of the same amount.
      const truth: Line[] = [];
      for (let d = 1; d <= 12; d++)
        for (let i = roll(5); i > 0; i--)
          truth.push({
            day: day(d),
            amount: (roll(3) + 1) * 500 * (roll(4) ? 1 : -1),
            text: `PAY ${roll(3)}`,
            ref: `T${truth.length}`,
          });
      if (truth.length === 0) continue;
      const acc = await account();
      const arrivals: (() => Promise<Taken>)[] = [];
      const files = (source: string, write: (l: Line) => Line) => {
        for (let i = 0; i < 3; i++) {
          const from = 1 + roll(12);
          const to = from + roll(12);
          const part = truth.filter((l) => l.day >= day(from) && l.day <= day(to)).map(write);
          if (part.length) arrivals.push(() => take(acc, part, { source }));
        }
        arrivals.push(() => take(acc, truth.map(write), { source }));
      };
      files(FILE, ({ ref: _ref, ...l }) => l);
      files("file:ofx", (l) => ({ ...l, text: `${l.text} USD MONROVIA` }));
      // A connected bank hands over a few at a time, in its own order and with its own numbers.
      const loose = [...truth].sort(() => roll(3) - 1);
      while (loose.length) {
        const some = loose.splice(0, 1 + roll(6)).map((l) => ({ ...l, text: `Transfer ${l.ref}` }));
        arrivals.push(() => take(acc, some, { source: "connection:pretend" }));
      }
      while (arrivals.length) await arrivals.splice(roll(arrivals.length), 1)[0]?.();
      const list = (all: { day: string; amount: string | number }[]) =>
        all.map((l) => `${l.day} ${l.amount}`).sort();
      expect(list(await linesOf(acc)), `round ${round}`).toEqual(list(truth));
    }
  }, 120_000);

  it("the same number on every line of a file says nothing", async () => {
    const acc = await account();
    const lines = december.map((l) => ({ ...l, ref: "0" }));
    expect(await take(acc, lines, { source: "file:ofx" })).toMatchObject({ new: 5 });
    expect(await take(acc, lines, { source: "file:ofx" })).toMatchObject({ new: 0, known: 5 });
  });

  it("the same reference next month is another payment", async () => {
    const acc = await account();
    const rent = (d: string) => [{ day: d, amount: -45_000, text: "RENT", ref: "RENT" }];
    expect(await take(acc, rent("2026-12-01"))).toMatchObject({ new: 1 });
    expect(await take(acc, rent("2027-01-01"))).toMatchObject({ new: 1 });
    // The bank moved the day of a payment it had announced.
    expect(await take(acc, rent("2027-01-02"))).toMatchObject({ new: 0, known: 1 });
  });

  it("refuses lines that do not make the balance, a day to come, and a first statement without a balance", async () => {
    const acc = await account();
    await expect(take(acc, december, { closing: 67_351 })).rejects.toThrow("do not add up");
    await expect(take(acc, [{ day: "2027-02-01", amount: 1, text: "" }])).rejects.toThrow(
      "not come yet",
    );
    await expect(take(acc, december, { opening: null })).rejects.toThrow(
      "balance before the first line",
    );
    await expect(take(acc, [])).rejects.toThrow("between 1 and 5,000");
    await expect(take(acc, [{ day: "2026-12-01", amount: 0, text: "" }])).rejects.toThrow(
      "an amount",
    );
    const box = await account("cash");
    await expect(take(box, december)).rejects.toThrow("Choose a bank or mobile money");
    expect(await linesOf(acc)).toEqual([]);
  });

  it("says when a statement in between is missing", async () => {
    const acc = await account();
    await take(acc, december, { closing: 67_350 });
    const later = [{ day: "2026-12-20", amount: 1_000, text: "A" }];
    expect(await take(acc, later, { opening: 70_000 })).toMatchObject({ new: 1, gap: 2_650 });
  });

  it("an upload on the wrong account is taken back, until something is done with it", async () => {
    const acc = await account();
    const [first, second] = [randomUUID(), randomUUID()];
    await take(acc, december.slice(0, 3), { id: first });
    await take(acc, december, { id: second });
    await b.call("accountant", "take_back_statement", [second]);
    // The lines the other file brought stay.
    expect(await linesOf(acc)).toHaveLength(3);
    const entry = await money(acc, "2026-12-01", 50_000);
    const m = await match(acc, [await lineOf(acc, 50_000)], await booked(entry, acc));
    await expect(b.call("accountant", "take_back_statement", [first])).rejects.toThrow(
      "matched already",
    );
    await b.call("accountant", "undo_match", [m]);
    await b.call("accountant", "take_back_statement", [first]);
    expect(await linesOf(acc)).toEqual([]);
    expect(await b.value(`select count(*) from {s}.bank_starts where account_id = $1`, [acc])).toBe(
      "0",
    );
  });

  it("remembers the columns of each account", async () => {
    const acc = await account();
    await take(acc, december, {
      more: { header: "date|details|amount", columns: { day: 0, text: [1], amount: 2 } },
    });
    expect(
      await b.value(`select columns from {s}.bank_columns where account_id = $1`, [acc]),
    ).toEqual({
      day: 0,
      text: [1],
      amount: 2,
    });
  });
});

describe("what belongs together", () => {
  it("one line with one entry, one with several, several with one, and nothing that differs", async () => {
    const acc = await account();
    await take(acc, [
      { day: "2026-12-01", amount: 5_000, text: "A" },
      { day: "2026-12-02", amount: 7_000, text: "B" },
      { day: "2026-12-03", amount: 400, text: "C" },
      { day: "2026-12-03", amount: 600, text: "D" },
    ]);
    const [one, two, three, four] = await Promise.all([
      money(acc, "2026-12-01", 5_000),
      money(acc, "2026-12-02", 3_000),
      money(acc, "2026-12-02", 4_000),
      money(acc, "2026-12-03", 1_000),
    ]);
    const line = (n: number) => lineOf(acc, n);
    await match(acc, [await line(5_000)], await booked(one, acc));
    await expect(match(acc, [await line(7_000)], await booked(two, acc))).rejects.toThrow(
      "not the same",
    );
    await expect(match(acc, [await line(7_000)], await booked(one, acc))).rejects.toThrow(
      "matched already",
    );
    await match(
      acc,
      [await line(7_000)],
      [...(await booked(two, acc)), ...(await booked(three, acc))],
    );
    await match(acc, [await line(400), await line(600)], await booked(four, acc));
    expect(await state(acc, "2026-12-31")).toMatchObject({
      bank: 13_000,
      books: 13_000,
      open: 0,
      entries: 0,
    });
    const other = await account();
    await expect(match(other, [], await booked(one, acc))).rejects.toThrow();
  });

  it("two people match the same line at the same moment: one of them does", async () => {
    const acc = await account();
    await take(acc, [{ day: "2026-12-01", amount: 5_000, text: "A" }]);
    const [x, y] = [await money(acc, "2026-12-01", 5_000), await money(acc, "2026-12-01", 5_000)];
    const line = await lineOf(acc, 5_000);
    const entries = await Promise.all([x, y].map((id) => booked(id, acc)));
    const tries = await Promise.allSettled(
      entries.map((e) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.match_lines($1, $2, array[$3::uuid], $4::text::jsonb)`, [
            randomUUID(),
            acc,
            line,
            JSON.stringify(e),
          ]),
        ),
      ),
    );
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(
      await b.value(`select count(*) from {s}.bank_match_lines where line_id = $1`, [line]),
    ).toBe("1");
  });

  it("an entry that is cancelled is not matched any more, and nothing hangs in the air", async () => {
    const acc = await account();
    await take(acc, [{ day: "2026-12-01", amount: 5_000, text: "A" }]);
    const id = await money(acc, "2026-12-01", 5_000);
    const entries = await booked(id, acc);
    await match(acc, [await lineOf(acc, 5_000)], entries);
    await b.call("accountant", "cancel_money", [id, "Written on the wrong account"]);
    expect(await state(acc, "2026-12-31")).toMatchObject({
      bank: 5_000,
      books: 0,
      open: 5_000,
      entries: 0,
    });
    await expect(match(acc, [await lineOf(acc, 5_000)], entries)).rejects.toThrow(
      "cancelled in the meantime",
    );
  });

  it("a mistake of the bank and its correction belong together without the books", async () => {
    const acc = await account();
    await take(acc, [
      { day: "2026-12-01", amount: -900, text: "WRONG" },
      { day: "2026-12-04", amount: 900, text: "SORRY" },
      { day: "2026-12-05", amount: -30, text: "?" },
    ]);
    await match(acc, [await lineOf(acc, -900), await lineOf(acc, 900)], []);
    await expect(match(acc, [await lineOf(acc, -30)], [])).rejects.toThrow();
    await expect(
      b.call("accountant", "leave_out_line", [await lineOf(acc, -30), " "]),
    ).rejects.toThrow("why");
    await b.call("accountant", "leave_out_line", [
      await lineOf(acc, -30),
      "The bank will give it back",
    ]);
    expect(await state(acc, "2026-12-31")).toMatchObject({
      bank: -30,
      books: 0,
      open: 0,
      left_out: -30,
    });
  });

  it.each([7, 8, 9])(
    "whatever is matched, the steps between the two balances add up on every day (%i)",
    async (seed) => {
      const roll = dice(seed);
      const acc = await account("bank", "USD", 12_000);
      await money(acc, "2026-11-20", 700);
      const lines: Line[] = [];
      const entries: string[] = [];
      for (let i = 0; i < 40; i++) {
        const amount = (roll(25) + 1) * 100 * (roll(3) ? 1 : -1);
        const d = 1 + roll(28);
        if (roll(5)) lines.push({ day: day(d), amount, text: `L${i}` });
        if (roll(5)) entries.push(await money(acc, day(Math.min(31, d + roll(4))), amount));
      }
      await take(acc, lines, { opening: 11_000, more: { from: day(1) } });
      const check = async () => {
        for (const d of [1, 9, 17, 25, 31]) expect(adds(await state(acc, day(d))), day(d)).toBe(0);
      };
      await check();
      expect(await b.call<number>("accountant", "match_sure", [acc])).toBeGreaterThan(0);
      await check();
      for (const id of entries.slice(0, 6))
        await b.call("accountant", "cancel_money", [id, "Wrong"]);
      await check();
      const open = await b.rows<{ id: string; kind: string; entry_id: string; line_nos: number[] }>(
        `select line_id as id, kind, entry_id, line_nos from {s}.bank_suggestions($1)`,
        [acc],
      );
      for (const s of open.filter((x) => x.kind === "entry"))
        await match(
          acc,
          [s.id],
          s.line_nos.map((line) => ({ entry: s.entry_id, line })),
        );
      await check();
    },
    60_000,
  );
});

describe("suggestions", () => {
  type Suggestion = {
    amount: string;
    kind: string;
    sure: boolean;
    source: string;
    document_id: string | null;
  };
  const suggest = (acc: string) =>
    b.rows<Suggestion>(
      `select l.amount_minor as amount, x.kind, x.sure, e.source_id as source, x.document_id, x.rule_id
       from {s}.bank_suggestions($1) x join {s}.statement_lines l on l.id = x.line_id
       left join {s}.journal_entries e on e.id = x.entry_id order by l.day, l.n`,
      [acc],
    );

  it("finds the entry of the same amount, and is only sure when nothing else fits", async () => {
    const acc = await account();
    const alone = await money(acc, "2026-12-03", 5_000);
    await money(acc, "2026-12-03", 800);
    await money(acc, "2026-12-04", 800);
    const named = await money(acc, "2026-12-09", 650, "Rice", { contact: customer });
    await money(acc, "2026-12-09", 650, "Oil");
    // An amount and its fee are one line at the bank.
    const box = await account("cash", "USD", 90_000);
    const moved = randomUUID();
    await b.call("accountant", "move_money", [
      moved,
      "2026-12-10",
      acc,
      box,
      2_000,
      null,
      null,
      false,
      null,
      25,
    ]);
    await take(acc, [
      { day: "2026-12-05", amount: 5_000, text: "CASH DEPOSIT" },
      { day: "2026-12-05", amount: 800, text: "TRF" },
      { day: "2026-12-10", amount: 650, text: "FROM DUALA MARKET WOMEN" },
      { day: "2026-12-10", amount: -2_025, text: "WITHDRAWAL" },
      { day: "2026-12-12", amount: -99, text: "NOBODY KNOWS" },
    ]);
    expect(await suggest(acc)).toEqual([
      expect.objectContaining({ amount: "5000", kind: "entry", sure: true, source: alone }),
      expect.objectContaining({ amount: "800", kind: "entry", sure: false }),
      expect.objectContaining({ amount: "650", kind: "entry", sure: true, source: named }),
      expect.objectContaining({ amount: "-2025", kind: "entry", sure: true, source: moved }),
    ]);
    expect(await b.call("accountant", "match_sure", [acc])).toBe(3);
  });

  it("an entry that was cancelled is never suggested", async () => {
    const acc = await account();
    const id = await money(acc, "2026-12-03", 5_000);
    await b.call("accountant", "cancel_money", [id, "Twice"]);
    await take(acc, [{ day: "2026-12-03", amount: 5_000, text: "" }]);
    expect(await suggest(acc)).toEqual([]);
  });

  it("uses the rules of the client, and what looks the same with another amount", async () => {
    const acc = await account();
    const rule = randomUUID();
    const give = (p: Row) =>
      b.call("accountant", "save_bank_rule", [
        rule,
        { contains: "MAINT FEE 100%", direction: "out", category: fees, ...p },
      ]);
    await give({});
    await money(acc, "2026-12-06", 50_000, "School fees", { contact: customer });
    await take(acc, [
      { day: "2026-12-05", amount: -500, text: "Monthly maint fee 100% dec" },
      { day: "2026-12-05", amount: 500, text: "Monthly maint fee 100% back" },
      { day: "2026-12-06", amount: 49_500, text: "DUALA MARKET WOMEN GROUP" },
    ]);
    expect(await suggest(acc)).toEqual([
      expect.objectContaining({ amount: "-500", kind: "rule", sure: true, rule_id: rule }),
      expect.objectContaining({ amount: "49500", kind: "different", sure: false }),
    ]);
    await expect(give({ contains: "x" })).rejects.toThrow("two letters");
    await expect(give({ direction: "in" })).rejects.toThrow("Choose a category");
    await b.call("accountant", "delete_bank_rule", [rule]);
  });

  it("shows an entry that was written down twice", async () => {
    const acc = await account();
    await money(acc, "2026-12-06", 3_300, "Rice for Kollie");
    const second = await money(acc, "2026-12-07", 3_300, "rice for kollie");
    await money(acc, "2026-12-07", 3_300, "Something else");
    await take(acc, [{ day: "2026-12-06", amount: 1, text: "" }]);
    const twice = () =>
      b.value(`select count(*) from {s}.bank_open_entries($1) where twice`, [acc]);
    expect(await twice()).toBe("2");
    await b.call("accountant", "cancel_money", [second, "Written twice"]);
    expect(await twice()).toBe("0");
  });
});

describe("a line goes into the books and is matched in one step", () => {
  const enter = (id: string, line: string, p: Row, who: Person = "accountant") =>
    b.call<string>(who, "enter_line", [id, line, p]);
  let acc = "";
  beforeAll(async () => {
    acc = await account("mobile_money", "USD", 0);
  });
  const line = async (amount: number, text = "") => {
    await take(acc, [{ day: "2026-12-10", amount, text }]);
    return lineOf(acc, amount);
  };
  const matched = async (id: string) =>
    b.value(`select count(*) from {s}.bank_match_lines where match_id = $1`, [id]);

  it("as a cost, and sent twice only once", async () => {
    const id = randomUUID();
    const l = await line(-150, "CHARGES DEC");
    const p = { as: "money", parts: [{ account: fees, amount: 150 }] };
    await enter(id, l, p);
    await enter(id, l, p);
    expect(await matched(id)).toBe("1");
    expect(
      await b.rows(`select kind, memo, amount_minor from {s}.money_entries where id = $1`, [id]),
    ).toEqual([{ kind: "out", memo: "CHARGES DEC", amount_minor: "150" }]);
    await expect(enter(randomUUID(), l, p)).rejects.toThrow("matched already");
  });

  it("as money moved from a cash box, also in another currency", async () => {
    const box = await account("cash", "USD", 100_000);
    const id = await enter(randomUUID(), await line(20_001), { as: "move", account: box });
    expect(await matched(id)).toBe("1");
    expect(await b.value(`select {s}.balance_of($1)`, [box])).toBe("79999");
    await b.call("owner", "use_currency", ["LRD", true]);
    const lrd = await account("cash", "LRD");
    const out = await enter(randomUUID(), await line(-10_000), {
      as: "move",
      account: lrd,
      amount: 1_900_000,
    });
    expect(await matched(out)).toBe("1");
    expect(await b.value(`select {s}.balance_of($1)`, [lrd])).toBe("1900000");
  });

  it("as the payment of an invoice and of a bill, suggested by amount and name", async () => {
    const [invoice, bill] = [randomUUID(), randomUUID()];
    const item = { description: "Rice", quantity: 1, price: 77_700 };
    await b.call("accountant", "save_sales_invoice", [
      invoice,
      customer,
      "USD",
      null,
      null,
      [item],
    ]);
    await b.call("accountant", "issue_sales_invoice", [invoice, "2026-12-01"]);
    await b.call("accountant", "save_bill", [
      bill,
      {
        contact: supplier,
        number: "KR-478",
        date: "2026-12-01",
        due: "2026-12-31",
        currency: "USD",
        lines: [{ description: "Rice", quantity: 1, price: 33_300, account: fees }],
      },
    ]);
    await b.call("accountant", "book_bill", [bill]);
    const l = await line(77_700, "DUALA MARKET");
    const [s] = await b.rows(
      `select kind, sure, document_id from {s}.bank_suggestions($1) where line_id = $2`,
      [acc, l],
    );
    expect(s).toEqual({ kind: "invoice", sure: true, document_id: invoice });
    const id = await enter(randomUUID(), l, { as: "invoice", document: invoice });
    expect(await matched(id)).toBe("1");
    expect(await b.value(`select status from {s}.sales_invoices where id = $1`, [invoice])).toBe(
      "paid",
    );

    const m = await line(-33_300, "TO KAKATA RICE KR478");
    const [t] = await b.rows(
      `select kind, sure, document_id from {s}.bank_suggestions($1) where line_id = $2`,
      [acc, m],
    );
    expect(t).toEqual({ kind: "bill", sure: true, document_id: bill });
    expect(await matched(await enter(randomUUID(), m, { as: "bill", document: bill }))).toBe("1");
    expect(await b.value(`select status from {s}.bills where id = $1`, [bill])).toBe("paid");
  });

  it("with the difference as a charge", async () => {
    const entry = await money(acc, "2026-12-10", 50_000);
    const l = await line(49_400);
    const id = await enter(randomUUID(), l, {
      as: "difference",
      entries: await booked(entry, acc),
      account: fees,
    });
    expect(await matched(id)).toBe("1");
    expect(await b.value(`select amount_minor from {s}.money_entries where id = $1`, [id])).toBe(
      "600",
    );
  });

  it("not in a wrong way, and nothing is left behind", async () => {
    const l = await line(-4_321);
    const before = await b.value(`select count(*) from {s}.journal_entries`);
    await expect(enter(randomUUID(), l, { as: "invoice", document: randomUUID() })).rejects.toThrow(
      "came in",
    );
    await expect(enter(randomUUID(), l, { as: "other" })).rejects.toThrow("what this line is");
    await expect(
      enter(randomUUID(), l, { as: "money", parts: [{ account: fees, amount: 4_320 }] }),
    ).rejects.toThrow("whole amount");
    expect(await b.value(`select count(*) from {s}.journal_entries`)).toBe(before);
  });
});

describe("a finished matching (FIN-28)", () => {
  it("is refused with one cent open, and finished when everything is explained", async () => {
    const acc = await account("bank", "USD", 10_000);
    const [paid, cheque] = [
      await money(acc, "2026-12-05", 5_000, "Shop"),
      await money(acc, "2026-12-30", -1_200, "Cheque 77"),
    ];
    await take(
      acc,
      [
        { day: "2026-12-05", amount: 5_000, text: "DEPOSIT" },
        { day: "2026-12-20", amount: -1, text: "CHARGE" },
      ],
      { opening: 10_000 },
    );
    await match(acc, [await lineOf(acc, 5_000)], await booked(paid, acc));
    await expect(finish(acc, "2026-12-31", 14_999)).rejects.toThrow(
      "1 line of the statement are not",
    );
    const charge = await b.call<string>("accountant", "enter_line", [
      randomUUID(),
      await lineOf(acc, -1),
      { as: "money", parts: [{ account: fees, amount: 1 }] },
    ]);
    await expect(finish(acc, "2026-12-31", 15_000)).rejects.toThrow(
      "do not add up to this balance",
    );
    await expect(finish(acc, "2027-01-31", 14_999)).rejects.toThrow("not come yet");
    const id = await finish(acc, "2026-12-31", 14_999);
    const report = () => b.rows(`select * from {s}.bank_reports where id = $1`, [id]);
    const [kept] = await report();
    expect(kept).toMatchObject({ bank_minor: "14999", books_minor: "13799" });
    // The cheque nobody cashed yet stands in it by name.
    expect((kept?.figures as { entry_list: Row[] }).entry_list).toEqual([
      expect.objectContaining({ day: "2026-12-30", memo: "Cheque 77", amount: -1_200 }),
    ]);

    // Nothing in it can be changed, and later work does not touch it.
    await expect(b.call("accountant", "undo_match", [charge])).rejects.toThrow("finished report");
    await expect(finish(acc, "2026-12-31", 14_999)).rejects.toThrow(
      "finished up to 31 December 2026",
    );
    for (const change of [
      "update {s}.bank_reports set bank_minor = 0",
      "delete from {s}.bank_reports",
    ])
      await expect(b.rows(`${change} where id = $1`, [id])).rejects.toThrow("never changes");
    expect(await take(acc, [{ day: "2026-12-30", amount: 5, text: "LATE" }])).toMatchObject({
      new: 0,
      late: 1,
    });
    await b.call("accountant", "cancel_money", [paid, "It was not ours"]);
    expect(await report()).toEqual([kept]);
    const now = await state(acc, "2027-01-15");
    expect(adds(now)).toBe(0);
    // The cancellation and the cheque are what the next one has to explain.
    expect(now.entries).toBe(-6_200);

    // Next month: the cheque arrives, and the bank takes the money back.
    await take(
      acc,
      [
        { day: "2027-01-04", amount: -1_200, text: "CHQ 77" },
        { day: "2027-01-05", amount: -5_000, text: "RETURNED" },
      ],
      { opening: 14_999 },
    );
    await match(acc, [await lineOf(acc, -1_200)], await booked(cheque, acc));
    const [undone] = await b.rows<{ entry: string; line: number }>(
      `select l.entry_id as entry, l.line_no as line from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
       where e.source_id = $1 and e.corrects_id is not null and l.account_id = $2`,
      [paid, acc],
    );
    await match(acc, [await lineOf(acc, -5_000)], [{ ...undone }]);
    await finish(acc, "2027-01-10", 8_799);
    expect(await state(acc, "2027-01-10")).toMatchObject({
      bank: 8_799,
      books: 8_799,
      entries: 0,
      start_off: 0,
    });
  });

  it("needs a reason for what was off before the first statement", async () => {
    const acc = await account("bank", "USD", 10_000);
    await take(acc, [{ day: "2026-12-05", amount: 1, text: "" }], { opening: 9_000 });
    await b.call("accountant", "leave_out_line", [await lineOf(acc, 1), "Interest of a cent"]);
    await expect(finish(acc, "2026-12-31", 9_001)).rejects.toThrow("Write down why");
    const id = await finish(
      acc,
      "2026-12-31",
      9_001,
      "An old charge of 10.00 that was never written down",
    );
    expect(
      await b.value(`select figures ->> 'start_off' from {s}.bank_reports where id = $1`, [id]),
    ).toBe("1000");
  });

  it("a cheque from before the first statement explains itself when it arrives", async () => {
    const acc = await account("bank", "USD", 10_000);
    const old = await money(acc, "2026-11-28", -2_500, "Cheque 12");
    await take(acc, [{ day: "2026-12-03", amount: -2_500, text: "CHQ 12" }], { opening: 10_000 });
    expect(await b.call("accountant", "match_sure", [acc])).toBe(1);
    expect(await booked(old, acc)).toHaveLength(1);
    await finish(acc, "2026-12-31", 7_500);
  });

  it("only the latest one is taken back, with a reason, and it is kept", async () => {
    const acc = await account();
    const entry = await money(acc, "2026-12-01", 100);
    await take(acc, [{ day: "2026-12-01", amount: 100, text: "" }]);
    const m = await match(acc, [await lineOf(acc, 100)], await booked(entry, acc));
    const first = await finish(acc, "2026-12-15", 100);
    const second = await finish(acc, "2026-12-31", 100);
    const back = (id: string, why = "Forgot a line") =>
      b.call("accountant", "take_back_matching", [id, why]);
    await expect(back(first)).rejects.toThrow("Only the latest");
    await expect(back(second, "")).rejects.toThrow("why");
    await back(second);
    await expect(back(second)).rejects.toThrow("already");
    await back(first);
    await b.call("accountant", "undo_match", [m]);
    expect(
      await b.value(
        `select count(*) from {s}.bank_reports where account_id = $1 and taken_back_at is not null`,
        [acc],
      ),
    ).toBe("2");
  });

  it("finished by two people at once, there is one report", async () => {
    const acc = await account();
    await take(acc, [{ day: "2026-12-01", amount: 100, text: "" }]);
    await b.call("accountant", "leave_out_line", [await lineOf(acc, 100), "Test"]);
    const tries = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.finish_matching($1, $2, '2026-12-31', 100)`, [
            randomUUID(),
            acc,
          ]),
        ),
      ),
    );
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
  });
});

describe("counting cash (FIN-71)", () => {
  const count = (
    acc: string,
    counted: number,
    seen: number,
    reason: string | null = null,
    o: { day?: string; id?: string; who?: Person } = {},
  ) =>
    b.call<string>(o.who ?? "accountant", "count_cash", [
      o.id ?? randomUUID(),
      acc,
      o.day ?? "2027-01-15",
      counted,
      seen,
      reason,
    ]);
  const balance = (acc: string) => b.value(`select {s}.balance_of($1)`, [acc]).then(Number);

  it("equal, too little and too much; a difference needs a reason and is booked", async () => {
    const box = await account("cash", "USD", 20_000);
    await count(box, 20_000, 20_000);
    await expect(count(box, 19_500, 20_000)).rejects.toThrow("why there is a difference");
    const id = randomUUID();
    await count(box, 19_500, 20_000, "Change given wrong", { id });
    await count(box, 19_500, 20_000, "Change given wrong", { id });
    expect(await balance(box)).toBe(19_500);
    await count(box, 19_800, 19_500, "Found behind the till");
    expect(await balance(box)).toBe(19_800);
    const missing = await b.value(
      `select sum(base_debit_minor - base_credit_minor) from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id
       where c.key = 'cash_difference' and l.entry_id in (select entry_id from {s}.cash_counts where account_id = $1)`,
      [box],
    );
    expect(missing).toBe("200");
    for (const change of [
      "update {s}.cash_counts set counted_minor = 1",
      "delete from {s}.cash_counts",
    ])
      await expect(b.rows(`${change} where id = $1`, [id])).rejects.toThrow("never changes");
  });

  it("two people counting at once: the difference is booked once", async () => {
    const box = await account("cash", "USD", 20_000);
    const tries = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.count_cash($1, $2, '2027-01-15', 19000, 20000, 'Missing')`, [
            randomUUID(),
            box,
          ]),
        ),
      ),
    );
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    expect(
      tries
        .filter((t) => t.status === "rejected")
        .map((t) => String((t as PromiseRejectedResult).reason)),
    ).toEqual(
      Array.from({ length: 5 }, () => expect.stringContaining("in the meantime") as string),
    );
    expect(await balance(box)).toBe(19_000);
  });

  it("an entry that arrives after the count changes nothing in it, and is shown beside it", async () => {
    const box = await account("cash", "USD", 20_000);
    const id = await count(box, 17_000, 20_000, "Nobody knows");
    const before = await b.rows(`select * from {s}.cash_counts where id = $1`, [id]);
    // Somebody bought fuel on Tuesday and only writes it down now.
    await money(box, "2027-01-12", -3_000, "Fuel");
    expect(await b.rows(`select * from {s}.cash_counts where id = $1`, [id])).toEqual(before);
    expect(await b.value(`select {s}.after_count($1)`, [id])).toEqual({
      entries: 1,
      amount: -3_000,
    });
    // The next count finds the money again.
    await count(box, 17_000, 14_000, "The fuel was written down later");
    expect(await balance(box)).toBe(17_000);
  });

  it("a box in another currency, a day before the last count, and what is not a box", async () => {
    await b.call("owner", "use_currency", ["LRD", true]);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-10-01', 'USD', 'LRD', 190)`,
    );
    const box = await account("cash", "LRD", 1_900_000);
    await count(box, 1_800_000, 1_900_000, "Missing", { day: "2026-12-31" });
    expect(await balance(box)).toBe(1_800_000);
    await expect(count(box, 0, 1_800_000, "x", { day: "2026-12-30" })).rejects.toThrow(
      "after that day already",
    );
    await expect(count(box, 0, 1_800_000, "x", { day: "2027-01-16" })).rejects.toThrow(
      "not come yet",
    );
    await expect(count(box, -1, 1_800_000)).rejects.toThrow("what you counted");
    await expect(count(await account(), 0, 0)).rejects.toThrow("Choose a cash box");
  });
});

describe("who may do it, and the key of a bank (FIN-62)", () => {
  it("only the office works with statements; staff and strangers see nothing", async () => {
    const acc = await account();
    await take(acc, [{ day: "2026-12-01", amount: 100, text: "SECRET SALARY" }]);
    const line = await lineOf(acc, 100);
    for (const who of ["staff", "auditor", "outsider"] as Person[]) {
      await expect(
        take(acc, [{ day: "2026-12-02", amount: 1, text: "" }], { who }),
        who,
      ).rejects.toThrow("role");
      await expect(match(acc, [line], [], randomUUID(), who), who).rejects.toThrow("role");
      await expect(b.call(who, "leave_out_line", [line, "x"]), who).rejects.toThrow("role");
      await expect(
        b.call(who, "count_cash", [randomUUID(), acc, "2027-01-15", 0, 0]),
        who,
      ).rejects.toThrow("role");
      await expect(
        b.call(who, "enter_line", [randomUUID(), line, { as: "money" }]),
        who,
      ).rejects.toThrow("role");
      await expect(b.call(who, "match_sure", [acc]), who).rejects.toThrow("role");
      await expect(
        b.call(who, "finish_matching", [randomUUID(), acc, "2026-12-31", 0]),
        who,
      ).rejects.toThrow("role");
    }
    const tables = [
      "statement_lines",
      "statements",
      "bank_starts",
      "bank_matches",
      "bank_reports",
      "cash_counts",
      "connections",
    ];
    for (const who of EVERYBODY) {
      const reads = ["owner", "admin", "accountant", "auditor"].includes(who);
      for (const t of tables) {
        const n = await b.as(who, (tx) => tx.unsafe(`select count(*)::int as n from ${b.s}.${t}`));
        if (!reads) expect(n[0]?.n, `${who} ${t}`).toBe(0);
        await expect(
          b.as(who, (tx) => tx.unsafe(`delete from ${b.s}.${t}`)),
          `${who} ${t}`,
        ).rejects.toThrow("permission");
      }
      const work = await b.as(who, (tx) => tx.unsafe(`select * from ${b.s}.bank_work()`));
      expect(work.length > 0, who).toBe(reads);
      const found = await b.as(who, (tx) =>
        tx.unsafe(`select * from ${b.s}.bank_suggestions($1)`, [acc]),
      );
      if (!reads) expect(found, who).toHaveLength(0);
    }
  });

  it("nobody reads the key of a connected bank, and the activity log does not have it", async () => {
    const acc = await account();
    const cipher = "v1.aaaa.S4mpleKeyOfABank.bbbb";
    await b.rows(`select {s}.save_connection($1, 'pretend', $2, $3)`, [acc, cipher, b.users.owner]);
    for (const who of EVERYBODY) {
      await expect(
        b.as(who, (tx) => tx.unsafe(`select * from ${b.s}.connection_keys`)),
        who,
      ).rejects.toThrow("permission");
      for (const f of [
        "connections_to_ask()",
        `save_connection('${acc}', 'pretend', '${cipher}', null)`,
      ])
        await expect(
          b.as(who, (tx) => tx.unsafe(`select * from ${b.s}.${f}`)),
          `${who} ${f}`,
        ).rejects.toThrow("permission");
    }
    expect(
      await b.value(`select count(*) from {s}.audit_events where after::text like '%S4mple%'`),
    ).toBe("0");
    expect(
      await b.value(`select count(*) from {s}.audit_events where table_name = 'connections'`),
    ).not.toBe("0");
    expect(await b.rows(`select company, cipher from {s}.connections_to_ask($1)`, [acc])).toEqual([
      { company: "pretend", cipher },
    ]);
    await expect(b.call("accountant", "end_connection", [acc])).rejects.toThrow("role");
    await b.call("owner", "end_connection", [acc]);
    // The key is gone at once.
    expect(await b.value(`select count(*) from {s}.connection_keys`)).toBe("0");
  });

  it("knows what waits", async () => {
    const acc = await account();
    await take(acc, [{ day: "2026-12-01", amount: 100, text: "" }]);
    const [row] = await b.as("accountant", (tx) =>
      tx.unsafe(
        `select open_lines, first_open::text, up_to, last_line::text, moves from ${b.s}.bank_work() where account_id = $1`,
        [acc],
      ),
    );
    expect({ ...row }).toEqual({
      open_lines: 1,
      first_open: "2026-12-01",
      up_to: null,
      last_line: "2026-12-01",
      moves: false,
    });
  });
});
