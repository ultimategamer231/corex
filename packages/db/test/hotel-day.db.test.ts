// Corex Hotel, the cash box, closing the day (HOT-09) and expenses (HOT-07, HOT-16).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, openHotel, type Person, race } from "./hotel-helpers.ts";

let h: Hotel;
let bill: string;
let day = 0;
/** Every test has a day of its own: a closed day stays closed. */
let today = "";
const plus = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
beforeAll(async () => {
  h = await openHotel("hot_day");
  await h.as("owner", `select $s.set_rate(190)`);
  const guest = await h.one("desk", `$s.save_guest(null, 'Daniel Weah', null, null, null, true)`);
  await h.one(
    "desk",
    `$s.add_booking($1, $2, '2028-01-01', '2028-01-05', false, $3::jsonb, 1, 0, 'phone', null, null, null)`,
    [crypto.randomUUID(), guest, [{ type: null, room: await h.roomId("101") }]],
  );
  bill = await only(`select id as v from $s.bills`);
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  today = plus("2027-03-01", 3 * day++);
  await h.clock(`${today} 12:00`);
});

const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;
const pay = (
  amount: number,
  o: { who?: Person; currency?: string; ref?: string; seen?: boolean } = {},
) =>
  h.one<string>(o.who ?? "desk", `$s.take_payment($1, $2, $3, $4, $5, $6, $7)`, [
    crypto.randomUUID(),
    bill,
    o.ref ? "mobile_money" : "cash",
    o.currency ?? "USD",
    amount,
    o.ref ?? null,
    o.seen ?? false,
  ]);
type Notes = Record<string, Record<string, number>>;
const count = (notes: Notes, who: Person = "desk", of = today, id: string = crypto.randomUUID()) =>
  h.one<string>(who, `$s.count_cash($1, $2, $3::jsonb)`, [id, of, notes]);
type Count = { usd_minor: number; usd_expected: number; lrd_minor: number; lrd_expected: number };
const sheet = async (id: string) =>
  (
    await h.as<Count>(
      "desk",
      `select usd_minor::int, usd_expected::int, lrd_minor::int, lrd_expected::int from $s.cash_counts where id = $1`,
      [id],
    )
  )[0];
const closeDay = (
  id: string,
  who: Person = "manager",
  o: { usd?: number; lrd?: number; note?: string } = {},
) => h.as(who, `select $s.close_day($1, $2, $3, $4)`, [id, o.usd ?? 0, o.lrd ?? 0, o.note ?? null]);
/** Closes everything until now with an empty box, so a test starts from nothing. */
async function cleanStart() {
  const id = await count({}, "desk", plus(today, -1));
  await closeDay(id, "manager", { note: "Start of a test" });
}
const expense = async (
  amount: number,
  who: Person = "desk",
  o: { currency?: string; method?: string } = {},
) => {
  const id = crypto.randomUUID();
  await h.as(who, `select $s.ask_expense($1, 'fuel', 'Diesel', null, $2, $3, $4)`, [
    id,
    amount,
    o.currency ?? "USD",
    o.method ?? "cash",
  ]);
  return id;
};
const decide = (id: string, who: Person, yes = true, note: string | null = null) =>
  h.as(who, `select $s.decide_expense($1, $2, $3)`, [id, yes, note]);
const payOut = (id: string, who: Person = "desk") => h.as(who, `select $s.pay_expense($1)`, [id]);

describe("HOT-09: count first, then see, and somebody else closes", () => {
  it("says what it expects only after the count", async () => {
    await cleanStart();
    await pay(5000);
    await pay(380000, { currency: "LRD" });
    for (const who of EVERYBODY) {
      expect(await h.as(who, `select * from $s.box_moves where count_id is null`), who).toEqual([]);
      await expect(h.as(who, `select $s.last_closed()`)).rejects.toThrow("permission denied");
    }
    const id = await count({ USD: { 20: 2, 5: 1, coins: 25 }, LRD: { 1000: 3, 500: 1, 100: 3 } });
    expect(await sheet(id)).toEqual({
      usd_minor: 4525,
      usd_expected: 5000,
      lrd_minor: 380000,
      lrd_expected: 380000,
    });
  });

  it("is refused without a reason for a difference, and to the person who counted", async () => {
    await cleanStart();
    await pay(5000);
    const id = await count({ USD: { 20: 2 } }, "manager");
    await expect(closeDay(id, "desk")).rejects.toThrow("your role");
    await expect(closeDay(id, "manager", { note: "Fine" })).rejects.toThrow(
      "You counted the cash yourself",
    );
    await expect(closeDay(id, "owner")).rejects.toThrow("Write down why first");
    await expect(h.as("desk", `select $s.explain_count($1, 'x')`, [id])).rejects.toThrow(
      "no longer waiting",
    );
    await h.as("manager", `select $s.explain_count($1, 'Wrong change')`, [id]);
    await expect(closeDay(id, "owner", { usd: 4001 })).rejects.toThrow(
      "more than what was counted",
    );
    const { won, why } = await race([
      closeDay(id, "owner", { usd: 3000 }),
      closeDay(id, "owner2", { usd: 3000 }),
      closeDay(id, "manager2", { usd: 3000 }),
    ]);
    expect(won).toBe(1);
    expect(why[0]).toContain("no longer waiting");
    // What was left starts the next day.
    await h.clock(`${plus(today, 1)} 12:00`);
    const next = await count({ USD: { 10: 1 } }, "desk", plus(today, 1));
    expect((await sheet(next))?.usd_expected).toBe(1000);
  });

  it("keeps every count, and counts all money once, whoever counts again", async () => {
    await cleanStart();
    await pay(5000);
    const first = await count({ USD: { 20: 1 } });
    await pay(1000);
    const second = await count({ USD: { 50: 1, 10: 1 } });
    expect((await sheet(second))?.usd_expected).toBe(6000);
    expect(await only(`select state as v from $s.cash_counts where id = $1`, [first])).toBe(
      "again",
    );
    expect((await sheet(first))?.usd_expected).toBe(5000);
    await expect(closeDay(first)).rejects.toThrow("no longer waiting");
    // Money after the count waits for the next one.
    await pay(700);
    await closeDay(second);
    await h.clock(`${plus(today, 1)} 12:00`);
    const next = await count({}, "desk", plus(today, 1));
    expect((await sheet(next))?.usd_expected).toBe(6700);
  });

  it("refuses notes that do not exist and numbers that are not whole", async () => {
    for (const notes of [
      { USD: { 3: 1 } },
      { LRD: { 1: 5 } },
      { USD: { 20: -1 } },
      { USD: { 20: 1.5 } },
    ])
      await expect(count(notes as unknown as Notes)).rejects.toThrow("whole numbers");
    await expect(count({}, "desk", plus(today, 1))).rejects.toThrow("today or a day before");
    await expect(count({}, "house")).rejects.toThrow("your role");
  });

  it("a closed day never changes: later money and corrections go to the next one", async () => {
    await cleanStart();
    const receipt = await pay(5000);
    const waiting = await pay(2000, { ref: `MM-${today}` });
    await closeDay(await count({ USD: { 50: 1 } }));
    const taken = () =>
      h.as(
        "owner",
        `select sum(amount_minor)::int as v from $s.takings($1, $1) where part = 'received' and currency = 'USD'`,
        [today],
      );
    expect(await taken()).toEqual([{ v: 5000 }]);
    // The same evening, after closing.
    await pay(800);
    await h.as("manager", `select $s.correct_payment($1, 'Wrong guest')`, [
      await only(`select id as v from $s.bill_payments where receipt = $1`, [receipt]),
    ]);
    await h.as("desk", `select $s.check_payment($1, true)`, [
      await only(`select id as v from $s.bill_payments where receipt = $1`, [waiting]),
    ]);
    await h.as("desk", `select $s.add_extra(null, $1, null, 1, 'Laundry', 500)`, [bill]);
    expect(await taken()).toEqual([{ v: 5000 }]);
    expect(
      await h.as(
        "owner",
        `select sum(amount_minor)::int as v from $s.takings($1, $1) where part = 'received'`,
        [plus(today, 1)],
      ),
    ).toEqual([{ v: 800 - 5000 + 2000 }]);
    expect(
      await only(
        `select to_char(max(day), 'YYYY-MM-DD') as v from $s.bill_lines where what = 'Laundry'`,
      ),
    ).toBe(plus(today, 1));
    for (const [table, column] of [
      ["bill_lines", "day"],
      ["box_moves", "day"],
    ] as const)
      await expect(
        h.raw(
          `insert into $s.${table} select (jsonb_populate_record(t, jsonb_build_object('id', gen_random_uuid(), '${column}', $1::text, 'payment_id', null))).* from $s.${table} t limit 1`,
          [today],
        ),
      ).rejects.toThrow("is closed");
    await expect(h.raw(`delete from $s.closed_days`)).rejects.toThrow();
    await expect(h.raw(`update $s.closed_days set usd_left = 0`)).rejects.toThrow();
    await expect(count({})).rejects.toThrow("already closed");
  });

  it("money at the same moment as closing is on one day only, and in one count", async () => {
    await cleanStart();
    await pay(1000);
    const id = await count({ USD: { 10: 1 } });
    const { won } = await race([
      closeDay(id),
      ...Array.from({ length: 6 }, () => pay(100)),
      expense(100).then(async (e) => {
        await decide(e, "manager");
        await payOut(e);
      }),
    ]);
    expect(won).toBe(8);
    const [closed] = await h.raw<{ sheet: { amount: number; part: string }[] }>(
      `select sheet from $s.closed_days where day = $1`,
      [today],
    );
    const now = await h.as<{ part: string; v: number }>(
      "owner",
      `select part, sum(amount_minor)::int as v from $s.takings($1, $1) group by part order by part`,
      [today],
    );
    // What was written down at closing is what the day still says.
    for (const { part, v } of now)
      expect(closed?.sheet.filter((x) => x.part === part).reduce((a, x) => a + x.amount, 0)).toBe(
        v,
      );
    await h.clock(`${plus(today, 1)} 12:00`);
    const next = await count({}, "desk", plus(today, 1));
    expect((await sheet(next))?.usd_expected).toBe(1000 + 600 - 100);
  });

  it("yesterday can still be closed in the morning, and today stays open", async () => {
    await cleanStart();
    await pay(1000);
    const tomorrow = plus(today, 1);
    await h.clock(`${tomorrow} 08:00`);
    await pay(300);
    const id = await count({ USD: { 10: 1, 1: 3 } }, "desk", today);
    expect((await sheet(id))?.usd_expected).toBe(1300);
    await closeDay(id);
    await pay(200);
    expect(
      await h.as(
        "owner",
        `select day::text, amount_minor::int as v from $s.takings($1, $2) order by day`,
        [today, tomorrow],
      ),
    ).toEqual([
      { day: today, v: 1000 },
      { day: tomorrow, v: 500 },
    ]);
  });

  it("change for the box and money for the bank, by the office only", async () => {
    await cleanStart();
    const move = (who: Person, amount: number, into: boolean, why = "Change") =>
      h.as(who, `select $s.move_cash($1, 'USD', $2, $3, $4)`, [
        crypto.randomUUID(),
        amount,
        into,
        why,
      ]);
    await expect(move("desk", 100, true)).rejects.toThrow("your role");
    await expect(move("manager", 100, true, " ")).rejects.toThrow("Write down why");
    await move("manager", 10000, true);
    await move("owner", 4000, false, "To the bank");
    const id = await count({ USD: { 20: 3 } });
    expect(await sheet(id)).toMatchObject({ usd_minor: 6000, usd_expected: 6000 });
    expect(
      await h.as("desk", `select kind, amount_minor::int as v from $s.count_sheet($1)`, [id]),
    ).toEqual([
      { kind: "put_in", v: 10000 },
      { kind: "taken_out", v: -4000 },
    ]);
  });
});

describe("HOT-07 and HOT-16: expenses", () => {
  it("nobody approves their own, and paid once after approval", async () => {
    await cleanStart();
    for (const who of ["manager", "owner"] as const) {
      const id = await expense(100, who);
      await expect(decide(id, who), who).rejects.toThrow("You asked for this yourself");
    }
    const id = await expense(5000);
    await expect(decide(id, "desk")).rejects.toThrow("your role");
    await expect(payOut(id)).rejects.toThrow("Only an expense that was approved");
    await expect(decide(id, "manager", false)).rejects.toThrow("why not");
    const { won } = await race([decide(id, "manager"), decide(id, "owner")]);
    expect(won).toBe(1);
    const paid = await race([payOut(id, "desk"), payOut(id, "desk2"), payOut(id, "manager")]);
    expect(paid.won).toBe(1);
    expect((await sheet(await count({})))?.usd_expected).toBe(-5000);
    await expect(
      h.raw(`update $s.expenses set amount_minor = 1 where id = $1`, [id]),
    ).rejects.toThrow("never changes");
    await expect(h.raw(`delete from $s.expenses where id = $1`, [id])).rejects.toThrow(
      "both lines stay",
    );
  });

  it("the Manager's limit: at it, a cent above, and in parts at the same moment", async () => {
    const at = await expense(20000);
    await decide(at, "manager");
    const more = await expense(1);
    await expect(decide(more, "manager")).rejects.toThrow("A Manager can allow US$200.00");
    await decide(more, "owner");
    const parts = await Promise.all([1, 2, 3].map(() => expense(9000, "desk2")));
    const { won } = await race(parts.map((p, i) => decide(p, i === 1 ? "manager2" : "manager")));
    expect(won).toBe(2);
    // Liberian dollars have their own limit.
    await decide(await expense(4000000, "desk", { currency: "LRD" }), "manager");
    // The Owner asks: the Manager is only the second person.
    await decide(await expense(900000, "owner"), "manager");
  });

  it("is taken back with a second line, by somebody else", async () => {
    await cleanStart();
    const id = await expense(3000);
    await decide(id, "manager");
    await payOut(id, "manager");
    const back = (who: Person) =>
      h.as(who, `select $s.correct_expense($1, 'The money came back')`, [id]);
    await expect(back("desk")).rejects.toThrow("your role");
    await expect(back("manager")).rejects.toThrow("You paid this yourself");
    const { won } = await race([back("manager2"), back("owner")]);
    expect(won).toBe(1);
    expect((await sheet(await count({})))?.usd_expected).toBe(0);
  });
});

describe("HOT-10: who never sees money", () => {
  it("the housekeeper and the restaurant read nothing", async () => {
    for (const who of ["house", "bar"] as const) {
      for (const table of ["expenses", "cash_counts", "closed_days", "box_moves"])
        expect(await h.as(who, `select * from $s.${table}`), `${who} ${table}`).toEqual([]);
      await expect(expense(100, who)).rejects.toThrow("your role");
    }
    for (const who of ["house", "bar", "desk"] as const) {
      for (const call of [
        `takings('2027-01-01', '2027-12-31')`,
        `occupancy('2027-01-01', '2027-01-31')`,
        "at_work()",
      ])
        await expect(h.as(who, `select * from $s.${call}`), `${who} ${call}`).rejects.toThrow(
          "your role",
        );
    }
    expect(
      await h.as("manager", `select * from $s.occupancy('2028-01-01', '2028-01-02')`),
    ).toMatchObject([
      { taken: 1, repair: 0, rooms: 6 },
      { taken: 1, repair: 0, rooms: 6 },
    ]);
    await h.as("manager", `select * from $s.at_work()`);
  });
});
