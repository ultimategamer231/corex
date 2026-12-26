// Corex Hotel, bills and payments: nights by themselves (HOT-03), two currencies (HOT-04), nothing
// edited or deleted (HOT-05), money that is checked first (HOT-06), two people (HOT-07), leaving
// (HOT-08), limits (HOT-16) and tax (HOT-17).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, NOW, openHotel, type Person, race } from "./hotel-helpers.ts";

let h: Hotel;
let guest: string;
beforeAll(async () => {
  h = await openHotel("hot_money");
  guest = await h.one("desk", `$s.save_guest(null, 'Kebbeh Varnie', null, null, null, true)`);
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  await h.clock(NOW);
  // Every test starts in an empty, clean house without tax.
  await h.sql.begin(async (tx) => {
    for (const query of [
      `update $s.booking_rooms set late_cancel = false where late_cancel`,
      `delete from $s.room_nights`,
      `update $s.booking_rooms set status = 'cancelled', arrived_at = null, left_at = null where id is not null`,
      `update $s.rooms set state = 'clean' where id is not null`,
      `update $s.rules set tax_percent = 0 where id is not null`,
    ])
      await tx.unsafe(query.replaceAll("$s", h.s));
  });
});

type Stay = { booking: string; bill: string; room: string };
const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

/** Books rooms from today (a Friday: 50.00 in a Standard room, 45.00 on Sunday). */
async function book(numbers: string[], until: string, from = "2027-01-15"): Promise<Stay> {
  const booking = crypto.randomUUID();
  const rooms = await Promise.all(
    numbers.map(async (n) => ({ type: null, room: await h.roomId(n) })),
  );
  await h.one(
    "desk",
    `$s.add_booking($1, $2, $3, $4, $5, $6::jsonb, 1, 0, 'phone', '16:00', null, null)`,
    [booking, guest, from, until, from === until, rooms],
  );
  return {
    booking,
    bill: await only(`select id as v from $s.bills where booking_id = $1`, [booking]),
    room: await only(
      `select br.id as v from $s.booking_rooms br join $s.rooms r on r.id = br.room_id
       where br.booking_id = $1 and r.number = $2`,
      [booking, numbers[0]],
    ),
  };
}
async function stay(numbers: string[], until: string): Promise<Stay> {
  const s = await book(numbers, until);
  await h.as("desk", `select $s.check_in($1, null)`, [s.booking]);
  return s;
}
type State = { charged: string; discounts: string; tax: string; paid: string; balance: string };
/** Charged, discounts, paid and balance in cents. */
async function bill(s: Stay): Promise<[number, number, number, number]> {
  const [r] = await h.raw<State>(`select * from $s.bill_state($1)`, [s.bill]);
  return [Number(r?.charged), Number(r?.discounts), Number(r?.paid), Number(r?.balance)];
}
const pay = (
  s: Stay,
  amount: number,
  o: { who?: Person; currency?: string; method?: string; ref?: string; seen?: boolean } = {},
) =>
  h.one<string>(o.who ?? "desk", `$s.take_payment($1, $2, $3, $4, $5, $6, $7)`, [
    crypto.randomUUID(),
    s.bill,
    o.method ?? "cash",
    o.currency ?? "USD",
    amount,
    o.ref ?? null,
    o.seen ?? false,
  ]);
const paymentOf = (receipt: string) =>
  only(`select id as v from $s.bill_payments where receipt = $1`, [receipt]);
const extra = (s: Stay, amount: number, who: Person = "desk") =>
  h.as(who, `select $s.add_extra($1, $2, null, 1, 'Laundry', $3)`, [
    crypto.randomUUID(),
    s.bill,
    amount,
  ]);
const discount = (s: Stay, amount: number, who: Person = "desk") =>
  h.one<string>(who, `$s.give_discount($1, $2, $3, 'Noise at night')`, [
    crypto.randomUUID(),
    s.bill,
    amount,
  ]);
const askRefund = async (s: Stay, amount: number, who: Person = "desk", currency = "USD") => {
  const id = crypto.randomUUID();
  await h.as(who, `select $s.ask_refund($1, $2, $3, 'cash', $4, 'Paid too much')`, [
    id,
    s.bill,
    amount,
    currency,
  ]);
  return id;
};
const decide = (id: string, who: Person, yes = true, note: string | null = null) =>
  h.one<string | null>(who, `$s.decide_request($1, $2, $3)`, [id, yes, note]);
const checkOut = (
  s: Stay,
  who: Person = "desk",
  o: { free?: string; open?: string; payBy?: string } = {},
) =>
  h.as(who, `select $s.check_out($1, $2, $3, $4)`, [
    s.room,
    o.free ?? null,
    o.open ?? null,
    o.payBy ?? null,
  ]);
const count = () => h.as("desk", `select $s.catch_up()`);
const lateFee = async (s: Stay) =>
  Number(
    (await h.as<{ amount_minor: string }>("desk", `select * from $s.late_fee($1)`, [s.room]))[0]
      ?.amount_minor ?? 0,
  );

describe("HOT-03: every night is on the bill once, by itself", () => {
  it("adds the first night at check-in and each other one in its evening", async () => {
    const s = await stay(["101"], "2027-01-18");
    expect(await bill(s)).toEqual([5000, 0, 0, 5000]);
    await h.clock("2027-01-16 17:59");
    await count();
    expect((await bill(s))[0]).toBe(5000);
    await h.clock("2027-01-16 18:01");
    await race([count(), count(), count(), count()]);
    expect((await bill(s))[0]).toBe(10000);
    await count();
    expect((await bill(s))[0]).toBe(10000);
  });

  it("catches up after days without anybody, and stops at the last agreed night", async () => {
    const s = await stay(["101"], "2027-01-18");
    await h.clock("2027-01-25 09:00");
    await count();
    // Friday 50, Saturday 50, Sunday 45. Staying on is never charged in silence.
    expect(await bill(s)).toEqual([14500, 0, 0, 14500]);
  });

  it("does not bring back a night that was taken off the bill", async () => {
    const s = await stay(["101"], "2027-01-17");
    const line = await only(`select id as v from $s.bill_lines where bill_id = $1`, [s.bill]);
    expect(await h.one("owner", `$s.cancel_line(null, $1, 'No water')`, [line])).toBe("done");
    await count();
    expect(await bill(s)).toEqual([0, 0, 0, 0]);
    expect(
      await only(`select count(*)::int as v from $s.bill_lines where bill_id = $1`, [s.bill]),
    ).toBe(2);
  });

  it("does not let a charged night disappear from the stay", async () => {
    const s = await stay(["101"], "2027-01-18");
    await h.clock("2027-01-16 20:00");
    await count();
    await expect(
      h.as("desk", `select $s.change_dates($1, '2027-01-15', '2027-01-16')`, [s.room]),
    ).rejects.toThrow();
    expect((await bill(s))[0]).toBe(10000);
  });

  it("charges day use once, at its own price", async () => {
    const s = await stay(["101"], "2027-01-15");
    await count();
    expect(await bill(s)).toEqual([2000, 0, 0, 2000]);
  });
});

describe("HOT-04: two currencies, never added together", () => {
  it("keeps what was handed over, the rate, and what it counts for", async () => {
    await h.raw(`alter table $s.rates disable trigger never_deleted`);
    await h.raw(`delete from $s.rates where id is not null`);
    await h.raw(`alter table $s.rates enable trigger never_deleted`);
    const s = await stay(["101"], "2027-01-16");
    await expect(pay(s, 380000, { currency: "LRD" })).rejects.toThrow("sets the rate of the day");
    await expect(h.as("desk", `select $s.set_rate(190)`)).rejects.toThrow("your role");
    await h.as("manager", `select $s.set_rate(190)`);
    const first = await pay(s, 380000, { currency: "LRD" });
    expect(await bill(s)).toEqual([5000, 0, 2000, 3000]);
    await h.clock("2027-01-15 15:00");
    await h.as("owner", `select $s.set_rate(200)`);
    await pay(s, 200000, { currency: "LRD" });
    await pay(s, 2000);
    expect(await bill(s)).toEqual([5000, 0, 5000, 0]);
    const rows = await h.raw(
      `select currency, amount_minor::int as amount, lrd_per_usd::text as rate, counts_minor::int as counts
       from $s.bill_payments where bill_id = $1 order by taken_at, lrd_per_usd nulls last`,
      [s.bill],
    );
    expect(rows).toEqual([
      { currency: "LRD", amount: 380000, rate: "190.00", counts: 2000 },
      { currency: "LRD", amount: 200000, rate: "200.00", counts: 1000 },
      { currency: "USD", amount: 2000, rate: null, counts: 2000 },
    ]);
    // Taken back at the rate it was taken at, not at the rate of now.
    await h.as("manager", `select $s.correct_payment($1, 'Wrong guest')`, [await paymentOf(first)]);
    expect(await bill(s)).toEqual([5000, 0, 3000, 2000]);
  });

  it("gives a refund in the other currency at the rate of now", async () => {
    await h.as("owner", `select $s.set_rate(200)`);
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 6000);
    const id = await askRefund(s, 1000, "desk", "LRD");
    const receipt = await decide(id, "manager");
    expect(
      await h.raw(
        `select currency, amount_minor::int as amount, counts_minor::int as counts from $s.bill_payments where receipt = $1`,
        [receipt],
      ),
    ).toEqual([{ currency: "LRD", amount: -200000, counts: -1000 }]);
    expect(await bill(s)).toEqual([5000, 0, 5000, 0]);
  });
});

describe("HOT-05: nothing on a bill is edited or deleted", () => {
  it("refuses every role, the server, and the database itself", async () => {
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 1000);
    for (const table of ["bills", "bill_lines", "bill_payments", "requests", "rates"]) {
      const change = table === "rates" ? "lrd_per_usd = 1" : "id = id";
      for (const who of EVERYBODY) {
        await expect(
          h.as(who, `delete from $s.${table} where id is not null`),
          `${who} ${table}`,
        ).rejects.toThrow("permission denied");
        await expect(
          h.as(who, `update $s.${table} set ${change} where id is not null`),
        ).rejects.toThrow("permission denied");
      }
      const allowed = await only(
        `select has_table_privilege('service_role', '$s.${table}', 'insert, update, delete, truncate') as v`,
      );
      expect(allowed, table).toBe(false);
    }
    await expect(h.raw(`delete from $s.bill_lines where id is not null`)).rejects.toThrow(
      "both lines stay",
    );
    await expect(h.raw(`delete from $s.bill_payments where id is not null`)).rejects.toThrow(
      "both lines stay",
    );
    await expect(
      h.raw(`update $s.bill_lines set amount_minor = 1 where id is not null`),
    ).rejects.toThrow();
    await expect(
      h.raw(`update $s.bill_payments set counts_minor = 1 where id is not null`),
    ).rejects.toThrow("A payment never changes");
  });

  it("takes a payment back once, never by the person who took it", async () => {
    const s = await stay(["101"], "2027-01-16");
    const id = await paymentOf(await pay(s, 5000, { who: "manager" }));
    const correct = (who: Person, why = "Wrong amount") =>
      h.as(who, `select $s.correct_payment($1, $2)`, [id, why]);
    await expect(correct("desk")).rejects.toThrow("your role");
    await expect(correct("manager")).rejects.toThrow("You took this payment yourself");
    await expect(correct("manager2", " ")).rejects.toThrow("Write down why");
    const { won, why } = await race([correct("manager2"), correct("owner")]);
    expect(won).toBe(1);
    expect(why[0]).toContain("already taken back");
    expect(await bill(s)).toEqual([5000, 0, 0, 5000]);
  });

  it("the same press twice is one payment and one receipt", async () => {
    const s = await stay(["101"], "2027-01-16");
    const id = crypto.randomUUID();
    const press = () =>
      h.one<string>("desk", `$s.take_payment($1, $2, 'cash', 'USD', 1000, null, false)`, [
        id,
        s.bill,
      ]);
    const [a, b] = await Promise.all([press(), press()]);
    expect(a).toBe(b);
    expect((await bill(s))[2]).toBe(1000);
  });
});

describe("HOT-06: mobile money counts when somebody has seen it", () => {
  it("waits, then counts or not, and one number works once however it is typed", async () => {
    const s = await stay(["101"], "2027-01-16");
    const t = await stay(["102"], "2027-01-16");
    const receipt = await pay(s, 5000, { method: "mobile_money", ref: "ab 12-34x" });
    expect(await bill(s)).toEqual([5000, 0, 0, 5000]);
    await expect(pay(t, 100, { method: "bank", ref: "AB1234X" })).rejects.toThrow(
      `This number was already used, for receipt ${receipt}`,
    );
    await expect(pay(t, 100, { method: "bank", ref: "--" })).rejects.toThrow("Enter the number");
    const id = await paymentOf(receipt);
    const { won, why } = await race([
      h.as("desk", `select $s.check_payment($1, true)`, [id]),
      h.as("manager", `select $s.check_payment($1, true)`, [id]),
    ]);
    expect(won).toBe(1);
    expect(why[0]).toContain("already checked");
    expect(await bill(s)).toEqual([5000, 0, 5000, 0]);
    const same = await race([
      pay(t, 100, { method: "mobile_money", ref: "ZZ 9999" }),
      pay(s, 100, { method: "mobile_money", ref: "zz-9999" }),
    ]);
    expect(same.won).toBe(1);
    expect(same.why[0]).toContain("already used");
  });

  it("frees a number that was not found, or written on the wrong bill", async () => {
    const s = await stay(["101"], "2027-01-16");
    const t = await stay(["102"], "2027-01-16");
    const first = await paymentOf(await pay(s, 5000, { method: "mobile_money", ref: "NOT-1" }));
    await h.as("desk", `select $s.check_payment($1, false)`, [first]);
    expect((await bill(s))[2]).toBe(0);
    const second = await paymentOf(
      await pay(s, 5000, { method: "mobile_money", ref: "NOT-1", seen: true }),
    );
    await h.as("manager", `select $s.correct_payment($1, 'It was for room 102')`, [second]);
    await pay(t, 5000, { method: "mobile_money", ref: "not1", seen: true });
    expect((await bill(t))[3]).toBe(0);
  });

  it("does not free the room while a deposit is being checked", async () => {
    const s = await book(["101"], "2027-01-22", "2027-01-20");
    await h.raw(`update $s.bookings set hold_until = '2027-01-16 10:00+00' where id = $1`, [
      s.booking,
    ]);
    const id = await paymentOf(await pay(s, 1000, { method: "mobile_money", ref: "DEP-77" }));
    await h.clock("2027-01-17 10:00");
    await count();
    const status = () => only(`select status as v from $s.booking_rooms where id = $1`, [s.room]);
    expect(await status()).toBe("booked");
    await h.as("desk", `select $s.check_payment($1, false)`, [id]);
    await count();
    // Twelve hours to send it properly.
    expect(await status()).toBe("booked");
    await h.clock("2027-01-17 23:00");
    await count();
    expect(await status()).toBe("cancelled");
  });
});

describe("HOT-07: two people for a refund", () => {
  it("nobody decides on their own request, whatever the role", async () => {
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 9000);
    for (const who of ["desk", "manager", "owner"] as const) {
      const id = await askRefund(s, 100, who);
      await expect(decide(id, who), who).rejects.toThrow(
        who === "desk" ? "your role" : "You asked for this yourself",
      );
      await expect(decide(id, "house")).rejects.toThrow("your role");
      await expect(decide(id, who === "manager" ? "owner" : "manager", false)).rejects.toThrow(
        "why not",
      );
      await decide(id, who === "manager" ? "owner" : "manager", false, "Not today");
    }
    expect((await bill(s))[2]).toBe(9000);
  });

  it("two approvals at once pay once, and never more than was paid", async () => {
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 8000);
    const id = await askRefund(s, 3000);
    await expect(askRefund(s, 5001)).rejects.toThrow("You can give back US$50.00 at most");
    const { won, why } = await race([decide(id, "manager"), decide(id, "owner")]);
    expect(won).toBe(1);
    expect(why[0]).toContain("already decided");
    expect(await bill(s)).toEqual([5000, 0, 5000, 0]);
    const asked = await race([askRefund(s, 3000, "desk"), askRefund(s, 3000, "desk2")]);
    expect(asked.won).toBe(1);
  });

  it("a night comes off the bill with a second person only", async () => {
    const s = await stay(["101"], "2027-01-16");
    const line = await only(`select id as v from $s.bill_lines where bill_id = $1`, [s.bill]);
    expect(await h.one("manager", `$s.cancel_line(null, $1, 'No water')`, [line])).toBe("asked");
    const id = await only(`select id as v from $s.requests where line_id = $1`, [line]);
    await expect(decide(id, "manager")).rejects.toThrow("You asked for this yourself");
    await decide(id, "manager2");
    expect(await bill(s)).toEqual([0, 0, 0, 0]);
  });

  it("an extra: alone on the same day, by the person who added it", async () => {
    const s = await stay(["101"], "2027-01-18");
    await extra(s, 700);
    const line = await only(
      `select id as v from $s.bill_lines where bill_id = $1 and kind = 'extra'`,
      [s.bill],
    );
    expect(await h.one("desk2", `$s.cancel_line(null, $1, 'Not his')`, [line])).toBe("asked");
    expect(await h.one("desk", `$s.cancel_line(null, $1, 'Not his')`, [line])).toBe("done");
    expect((await bill(s))[0]).toBe(5000);
    await expect(h.one("desk", `$s.cancel_line(null, $1, 'Again')`, [line])).rejects.toThrow(
      "already taken back",
    );
  });
});

describe("HOT-16: discounts inside the limits", () => {
  // Front desk 5%, Manager 20% of what was charged.
  it("at the limit, one cent above, and in three parts", async () => {
    await h.raw(
      `update $s.rules set front_discount_percent = 5, manager_discount_percent = 20 where id is not null`,
    );
    const s = await stay(["101"], "2027-01-16");
    expect(await discount(s, 251)).toBe("asked");
    expect(await discount(s, 250)).toBe("given");
    expect(await discount(s, 1)).toBe("asked");
    const t = await stay(["102"], "2027-01-16");
    const parts = await Promise.all([
      discount(t, 100),
      discount(t, 100, "desk2"),
      discount(t, 100),
    ]);
    expect(parts.sort()).toEqual(["asked", "given", "given"]);
    // The Manager's own limit counts the discounts of the front desk too.
    expect(await discount(t, 801, "manager")).toBe("asked");
    expect(await discount(t, 800, "manager")).toBe("given");
    expect(await discount(t, 1, "manager2")).toBe("asked");
    expect(await discount(t, 4000, "owner")).toBe("given");
    await expect(discount(t, 1, "owner")).rejects.toThrow("never more than what is on the bill");
  });

  it("a request above the Manager's limit needs the Owner", async () => {
    const s = await stay(["101"], "2027-01-16");
    expect(await discount(s, 1500)).toBe("asked");
    const id = await only(`select id as v from $s.requests where bill_id = $1`, [s.bill]);
    await expect(decide(id, "manager")).rejects.toThrow("Only the Owner can decide");
    await decide(id, "owner");
    expect(await bill(s)).toEqual([5000, -1500, 0, 3500]);
  });

  it("a charge added for a larger discount cannot be taken back alone", async () => {
    const s = await stay(["101"], "2027-01-16");
    await extra(s, 100000);
    expect(await discount(s, 5000)).toBe("given");
    const line = await only(
      `select id as v from $s.bill_lines where bill_id = $1 and kind = 'extra'`,
      [s.bill],
    );
    await expect(h.one("desk", `$s.cancel_line(null, $1, 'Mistake')`, [line])).rejects.toThrow(
      "Take the discount back first",
    );
  });
});

describe("HOT-17: tax", () => {
  it("is inside the price, at the rate of the day the line was written", async () => {
    await h.raw(`update $s.rules set tax_percent = 10 where id is not null`);
    const s = await stay(["101"], "2027-01-18");
    await h.clock("2027-01-16 20:00");
    await h.raw(`update $s.rules set tax_percent = 25 where id is not null`);
    await count();
    await extra(s, 1000);
    expect(
      await h.raw(
        `select kind, tax_percent::float as percent, tax_minor::int as tax from $s.bill_lines
         where bill_id = $1 order by kind, night`,
        [s.bill],
      ),
    ).toEqual([
      { kind: "extra", percent: 0, tax: 0 },
      { kind: "night", percent: 10, tax: 455 },
      { kind: "night", percent: 25, tax: 1000 },
    ]);
    // The guest pays the price that was agreed, not more.
    expect((await bill(s))[0]).toBe(11000);
  });
});

describe("HOT-08: nobody leaves with an open bill", () => {
  it("not with one cent, and only the office can write down why", async () => {
    const s = await stay(["101"], "2027-01-16");
    await h.clock("2027-01-16 10:00");
    await pay(s, 4999);
    await expect(checkOut(s)).rejects.toThrow("US$0.01 is not paid");
    await expect(checkOut(s, "owner")).rejects.toThrow("US$0.01 is not paid");
    await expect(checkOut(s, "desk", { open: "Later", payBy: "2027-01-20" })).rejects.toThrow(
      "your role",
    );
    await expect(checkOut(s, "manager", { open: "Later", payBy: "2027-01-10" })).rejects.toThrow(
      "today or later",
    );
    const state = () => only(`select status as v from $s.booking_rooms where id = $1`, [s.room]);
    expect(await state()).toBe("in");
    await checkOut(s, "manager", { open: "Pays on Friday", payBy: "2027-01-22" });
    expect(await state()).toBe("out");
    const [row] = await h.as(
      "desk",
      `select balance_minor::int as balance, left_open_reason as why, guest_name from $s.bill_list where id = $1`,
      [s.bill],
    );
    expect(row).toEqual({ balance: 1, why: "Pays on Friday", guest_name: "Kebbeh Varnie" });
    // It can still be paid.
    await pay(s, 1);
    expect((await bill(s))[3]).toBe(0);
  });

  it("each role can check out a paid bill, except the house and the restaurant", async () => {
    for (const who of ["desk", "manager", "owner"] as const) {
      const s = await stay(["101"], "2027-01-16");
      await pay(s, 5000);
      await checkOut(s, who);
      await h.raw(`update $s.rooms set state = 'clean' where id is not null`);
      await h.raw(`delete from $s.room_nights`);
    }
    const s = await stay(["102"], "2027-01-16");
    await pay(s, 5000);
    for (const who of ["house", "bar"] as const)
      await expect(checkOut(s, who)).rejects.toThrow("your role");
  });

  it("looks at one bill for several rooms when the last one leaves", async () => {
    const s = await stay(["101", "102"], "2027-01-16");
    expect((await bill(s))[0]).toBe(10000);
    await checkOut(s);
    const other = await only(
      `select id as v from $s.booking_rooms where booking_id = $1 and id <> $2`,
      [s.booking, s.room],
    );
    await expect(checkOut({ ...s, room: other })).rejects.toThrow("US$100.00 is not paid");
  });

  it("counts the night of a guest who leaves in the evening", async () => {
    const s = await stay(["101"], "2027-01-18");
    await h.clock("2027-01-16 19:00");
    await pay(s, 5000);
    await expect(checkOut(s)).rejects.toThrow("US$50.00 is not paid");
  });

  it("offers a late check-out, and never charges it in silence", async () => {
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 5000);
    await h.clock("2027-01-16 11:59");
    expect(await lateFee(s)).toBe(0);
    await h.clock("2027-01-16 14:00");
    expect(await lateFee(s)).toBe(2500);
    await h.clock("2027-01-16 18:30");
    expect(await lateFee(s)).toBe(5000);
    await h.clock("2027-01-17 14:00");
    expect(await lateFee(s)).toBe(7500);
    await expect(checkOut(s)).rejects.toThrow(
      "add US$75.00 to the bill, or write down why it is free",
    );
    await checkOut(s, "desk", { free: "The car broke down" });
    expect(
      await only(`select late_free_reason as v from $s.booking_rooms where id = $1`, [s.room]),
    ).toBe("The car broke down");
    expect((await bill(s))[3]).toBe(0);
  });

  it("puts the late check-out on the bill once, then asks for the money", async () => {
    const s = await stay(["101"], "2027-01-16");
    await pay(s, 5000);
    await h.clock("2027-01-16 14:00");
    const charge = (who: Person) => h.as(who, `select $s.charge_late($1)`, [s.room]);
    await expect(charge("house")).rejects.toThrow("your role");
    await Promise.all([charge("desk"), charge("desk2"), charge("manager")]);
    expect(await bill(s)).toEqual([7500, 0, 5000, 2500]);
    await expect(checkOut(s)).rejects.toThrow("US$25.00 is not paid");
    await pay(s, 2500);
    await checkOut(s);
  });

  it("a late check-out that was agreed is paid once", async () => {
    const s = await stay(["101"], "2027-01-16");
    await h.clock("2027-01-16 09:00");
    await h.as("desk", `select $s.allow_late($1)`, [s.room]);
    await expect(h.as("desk", `select $s.allow_late($1)`, [s.room])).rejects.toThrow(
      "already on the bill",
    );
    await h.clock("2027-01-16 16:00");
    expect(await lateFee(s)).toBe(0);
    expect((await bill(s))[0]).toBe(7500);
  });
});

describe("deposits", () => {
  it("a late cancellation keeps the deposit up to one night, the rest goes back", async () => {
    const s = await book(["101"], "2027-01-18");
    await pay(s, 6000);
    await h.as("desk", `select $s.cancel_booking($1, null, 'Did not travel')`, [s.booking]);
    expect(await bill(s)).toEqual([5000, 0, 6000, -1000]);
    // An early one keeps nothing.
    const t = await book(["102"], "2027-02-18", "2027-02-15");
    await pay(t, 4500);
    await h.as("desk", `select $s.cancel_booking($1, null, 'Did not travel')`, [t.booking]);
    expect(await bill(t)).toEqual([0, 0, 4500, -4500]);
    // Nothing was paid, so nothing is asked for.
    const u = await book(["103"], "2027-01-18");
    await h.as("desk", `select $s.cancel_booking($1, null, 'Did not travel')`, [u.booking]);
    expect(await bill(u)).toEqual([0, 0, 0, 0]);
  });
});

describe("HOT-10: who never sees money", () => {
  it("the housekeeper and the restaurant read nothing and can do nothing", async () => {
    const s = await stay(["101"], "2027-01-16");
    for (const who of ["house", "bar"] as const) {
      for (const table of [
        "bills",
        "bill_lines",
        "bill_payments",
        "requests",
        "extras",
        "bill_list",
        // The restaurant takes Liberian dollars too, so it knows the rate.
        ...(who === "house" ? ["rates"] : []),
      ])
        expect(await h.as(who, `select * from $s.${table}`), `${who} ${table}`).toEqual([]);
      await expect(pay(s, 100, { who })).rejects.toThrow("your role");
      await expect(extra(s, 100, who)).rejects.toThrow("your role");
      await expect(discount(s, 100, who)).rejects.toThrow("your role");
      await expect(askRefund(s, 100, who)).rejects.toThrow("your role");
    }
  });
});
