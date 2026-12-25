// Corex Hotel: the restaurant with bills on a room, what repairs cost, and lost and found
// (HOT-05, HOT-06, HOT-07, HOT-08, HOT-10 and HOT-21).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, NOW, openHotel, type Person, race } from "./hotel-helpers.ts";

let h: Hotel;
const item: Record<string, string> = {};
const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

beforeAll(async () => {
  h = await openHotel("hot_food");
  await h.as("manager", `select $s.set_rate(190)`);
  for (const [part, name, price] of [
    ["Mains", "Grilled snapper", 1700],
    ["Mains", "Cassava leaf", 1300],
    ["Drinks", "Club beer", 400],
  ] as const) {
    const id = crypto.randomUUID();
    item[name] = id;
    await h.as("owner", `select $s.save_menu_item($1, $2, $3, $4)`, [id, part, name, price]);
  }
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  await h.clock(NOW);
  await h.sql.begin(async (tx) => {
    for (const query of [
      `delete from $s.room_nights`,
      `update $s.booking_rooms set status = 'cancelled', arrived_at = null, left_at = null where id is not null`,
      `update $s.rooms set state = 'clean' where id is not null`,
      `update $s.menu_items set sold_out = false where id is not null`,
    ])
      await tx.unsafe(query.replaceAll("$s", h.s));
  });
});

const line = (name: string, count = 1, id = crypto.randomUUID()) => ({
  id,
  item: item[name],
  count,
});
type Lines = ReturnType<typeof line>[];
/** A bill for a table; the snapper unless said otherwise. */
async function order(lines: Lines = [line("Grilled snapper")], who: Person = "bar") {
  const id = crypto.randomUUID();
  await h.one(who, `$s.save_order($1, 'Table 4', $2::jsonb)`, [id, lines]);
  return id;
}
const add = (id: string, lines: Lines, who: Person = "bar") =>
  h.one(who, `$s.save_order($1, null, $2::jsonb)`, [id, lines]);
const pay = (
  id: string,
  amount: number,
  o: { who?: Person; currency?: string; ref?: string; seen?: boolean; payment?: string } = {},
) =>
  h.one<string>(o.who ?? "bar", `$s.pay_order($1, $2, $3, $4, $5, $6, $7)`, [
    o.payment ?? crypto.randomUUID(),
    id,
    o.ref ? "mobile_money" : "cash",
    o.currency ?? "USD",
    amount,
    o.ref ?? null,
    o.seen ?? false,
  ]);
/** Somebody in room 101. */
async function guest(name = "Kebbeh Varnie", room = "101") {
  const booking = crypto.randomUUID();
  const g = await h.one("desk", `$s.save_guest(null, $1, '+231770000001', null, null, true)`, [
    name,
  ]);
  await h.one("desk", `$s.walk_in($1, $2, '2027-01-17', false, $3::jsonb, 1, 0, null)`, [
    booking,
    g,
    [{ room: await h.roomId(room) }],
  ]);
  return {
    booking,
    guest: g as string,
    stay: await only(`select id as v from $s.booking_rooms where booking_id = $1`, [booking]),
    bill: await only(`select id as v from $s.bills where booking_id = $1`, [booking]),
  };
}
const onRoom = (id: string, stay: string, who: Person = "bar") =>
  h.one<string>(who, `$s.order_to_room($1, $2)`, [id, stay]);
const open = async (id: string) =>
  Number(await only(`select open_minor as v from $s.order_list where id = $1`, [id]));
const food = async (bill: string) =>
  Number(
    await only(
      `select coalesce(sum(amount_minor), 0) as v from $s.bill_lines where bill_id = $1 and kind = 'food'`,
      [bill],
    ),
  );
const state = (id: string) => only(`select state as v from $s.orders where id = $1`, [id]);

describe("the menu", () => {
  it("only the Owner sets prices; the restaurant says what is sold out", async () => {
    for (const who of ["manager", "desk", "house", "bar"] as const) {
      await expect(
        h.as(who, `select $s.save_menu_item($1, 'Mains', 'Grilled snapper', 1)`, [
          item["Grilled snapper"],
        ]),
        who,
      ).rejects.toThrow("your role");
      await expect(
        h.as(who, `select $s.remove_menu_item($1)`, [item["Club beer"]]),
      ).rejects.toThrow("your role");
    }
    await expect(
      h.as("owner", `select $s.save_menu_item(null, 'Drinks', 'club BEER ', 100)`),
    ).rejects.toThrow("already on the menu");
    for (const who of ["desk", "house"] as const)
      await expect(
        h.as(who, `select $s.set_sold_out($1, true)`, [item["Club beer"]]),
      ).rejects.toThrow("your role");
    await h.as("bar", `select $s.set_sold_out($1, true)`, [item["Club beer"]]);
    await expect(order([line("Club beer")])).rejects.toThrow("Club beer is sold out");
  });

  it("a new price does not change a bill that is open", async () => {
    const id = await order([line("Cassava leaf", 2)]);
    const price = (n: number) =>
      h.as("owner", `select $s.save_menu_item($1, 'Mains', 'Cassava leaf', $2)`, [
        item["Cassava leaf"],
        n,
      ]);
    await price(9900);
    expect(await open(id)).toBe(2600);
    await price(1300);
  });
});

describe("a bill in the restaurant", () => {
  it("grows, and the same press twice adds once", async () => {
    const beer = line("Club beer", 3);
    const id = await order([line("Grilled snapper"), line("Cassava leaf", 2)]);
    const { won } = await race([1, 2, 3, 4].map(() => add(id, [beer])));
    expect(won).toBeGreaterThan(0);
    expect(await open(id)).toBe(1700 + 2600 + 1200);
    expect(await only(`select what as v from $s.order_list where id = $1`, [id])).toContain(
      "3 x Club beer",
    );
  });

  it("is paid in dollars and Liberian dollars, never added together (HOT-04)", async () => {
    const id = await order([line("Grilled snapper"), line("Cassava leaf")]);
    await pay(id, 1000);
    expect(await open(id)).toBe(2000);
    expect(await state(id)).toBe("billed");
    await expect(add(id, [line("Club beer")])).rejects.toThrow("already being paid");
    await expect(pay(id, 2100)).rejects.toThrow("The bill is US$20.00");
    // L$3,800 is US$20; L$3,805 is what the notes in the box allow.
    await pay(id, 380_500, { currency: "LRD" });
    expect(await open(id)).toBe(0);
    await expect(pay(id, 100)).rejects.toThrow("already paid");
    const rows = await h.raw(
      `select p.currency, amount_minor::int as amount, counts_minor::int as counts, lrd_per_usd::int as rate
       from $s.bill_payments p join $s.bills b on b.id = p.bill_id where b.order_id = $1 order by p.receipt`,
      [id],
    );
    expect(rows).toEqual([
      { currency: "USD", amount: 1000, counts: 1000, rate: null },
      { currency: "LRD", amount: 380_500, counts: 2000, rate: 190 },
    ]);
  });

  it("is paid once when two people press at the same moment", async () => {
    const id = await order();
    const { won, why } = await race([pay(id, 1700), pay(id, 1700, { who: "manager" })]);
    expect(won).toBe(1);
    expect(why[0]).toContain("already paid");
    const payment = crypto.randomUUID();
    const other = await order();
    const receipts = await Promise.all(
      [1, 2, 3].map(() => pay(other, 1700, { payment }).catch(() => "")),
    );
    expect(new Set(receipts.filter(Boolean)).size).toBe(1);
  });

  it("cash goes in the box of the hotel, and the day counts it (HOT-09)", async () => {
    const id = await order();
    const box = () =>
      only<string>(`select coalesce(sum(amount_minor), 0)::text as v from $s.box_moves
        where currency = 'USD'`);
    const before = Number(await box());
    await pay(id, 1700);
    expect(Number(await box()) - before).toBe(1700);
  });

  it("mobile money waits until the front desk has found it (HOT-06)", async () => {
    const id = await order();
    // The restaurant cannot say that it is there.
    await pay(id, 1700, { ref: "MP 77-01", seen: true });
    const payment = () =>
      only(
        `select p.state as v from $s.bill_payments p join $s.bills b on b.id = p.bill_id
         where b.order_id = $1`,
        [id],
      );
    expect(await payment()).toBe("to_check");
    expect(await open(id)).toBe(0);
    await expect(pay(await order(), 1700, { ref: "mp7701" })).rejects.toThrow("already used");
    const pid = await only(
      `select p.id as v from $s.bill_payments p join $s.bills b on b.id = p.bill_id where b.order_id = $1`,
      [id],
    );
    await expect(h.as("bar", `select $s.check_payment($1, true)`, [pid])).rejects.toThrow(
      "your role",
    );
    await h.as("desk", `select $s.check_payment($1, false)`, [pid]);
    expect(await open(id)).toBe(1700);
    await pay(id, 1700);
    expect(await open(id)).toBe(0);
  });

  it("a mistake is taken back with a reason, by who made it or by the office (HOT-05)", async () => {
    const mine = line("Club beer", 2);
    const id = await order([line("Grilled snapper"), mine]);
    const back = (who: Person, why = "Wrong table") =>
      h.as(who, `select $s.take_item_back($1, $2)`, [mine.id, why]);
    await expect(back("bar", " ")).rejects.toThrow("Write down why");
    await expect(back("desk")).rejects.toThrow("your role");
    await back("bar");
    await expect(back("manager")).rejects.toThrow("already taken back");
    expect(await open(id)).toBe(1700);
    expect(
      await only(`select count(*)::int as v from $s.order_items where order_id = $1`, [id]),
    ).toBe(3);
    const theirs = line("Club beer");
    await add(id, [theirs], "manager");
    await expect(
      h.as("bar", `select $s.take_item_back($1, 'Not drunk')`, [theirs.id]),
    ).rejects.toThrow("The Manager can take it off");
    // After the first payment it is money, and two people are needed as on every bill.
    await pay(id, 500);
    await expect(
      h.as("manager", `select $s.take_item_back($1, 'Not drunk')`, [theirs.id]),
    ).rejects.toThrow("already being paid");
  });

  it("without anything left on it, it is cancelled and owes nothing", async () => {
    const one = line("Club beer");
    const id = await order([one]);
    await h.as("bar", `select $s.take_item_back($1, 'They left')`, [one.id]);
    expect(await state(id)).toBe("cancelled");
    await expect(pay(id, 400)).rejects.toThrow("already cancelled");
  });

  it("nothing is edited or deleted, whoever asks (HOT-05)", async () => {
    const id = await order();
    for (const table of ["orders", "order_items"]) {
      for (const who of EVERYBODY)
        for (const query of [
          `delete from $s.${table} where id is not null`,
          `update $s.${table} set id = id where id is not null`,
        ])
          await expect(h.as(who, query), `${who} ${table}`).rejects.toThrow("permission denied");
      expect(
        await only(
          `select has_table_privilege('service_role', '$s.${table}', 'insert, update, delete, truncate') as v`,
        ),
      ).toBe(false);
      await expect(h.raw(`delete from $s.${table} where id is not null`)).rejects.toThrow();
    }
    await expect(
      h.raw(`update $s.order_items set count = 1 where order_id = $1`, [id]),
    ).rejects.toThrow();
  });
});

describe("a bill on a room", () => {
  it("stands on the bill of the guest, once", async () => {
    const g = await guest();
    const id = await order([line("Grilled snapper"), line("Club beer", 2)]);
    const { won } = await race([onRoom(id, g.stay), onRoom(id, g.stay, "manager")]);
    // The second one hears the same answer.
    expect(won).toBe(2);
    expect(await food(g.bill)).toBe(2500);
    await expect(pay(id, 2500)).rejects.toThrow("already on room 101");
    // The guest cannot leave without paying it (HOT-08).
    await h.as("desk", `select $s.take_payment(null, $1, 'cash', 'USD', 5000, null, false)`, [
      g.bill,
    ]);
    await expect(
      h.as("desk", `select $s.check_out($1, null, null, null)`, [g.stay]),
    ).rejects.toThrow();
  });

  it("is either paid or on the room, when two people press at once", async () => {
    const g = await guest();
    for (let i = 0; i < 4; i++) {
      const id = await order([line("Club beer")]);
      const before = await food(g.bill);
      const { won, why } = await race([pay(id, 400), onRoom(id, g.stay, "manager")]);
      expect(won, why.join()).toBe(1);
      const paid = Number(
        await only(
          `select count(*) as v from $s.bill_payments p join $s.bills b on b.id = p.bill_id where b.order_id = $1`,
          [id],
        ),
      );
      expect(paid * 400 + (await food(g.bill)) - before).toBe(400);
    }
  });

  it("never lands on the bill of a guest who has just left", async () => {
    for (const room of ["101", "102", "103"]) {
      const g = await guest("Kebbeh Varnie", room);
      await h.as("desk", `select $s.take_payment(null, $1, 'cash', 'USD', 5000, null, false)`, [
        g.bill,
      ]);
      const id = await order([line("Club beer")]);
      const { won, why } = await race([
        h.as("desk", `select $s.check_out($1, null, null, null)`, [g.stay]),
        onRoom(id, g.stay),
      ]);
      expect(won, why.join()).toBe(1);
      const left =
        (await only(`select status as v from $s.booking_rooms where id = $1`, [g.stay])) === "out";
      expect(await food(g.bill)).toBe(left ? 0 : 400);
      expect(await state(id)).toBe(left ? "open" : "on_room");
    }
  });

  it("the front desk can say that a guest pays at the table", async () => {
    const g = await guest();
    const id = await order();
    await expect(h.as("bar", `select $s.set_may_sign($1, false)`, [g.booking])).rejects.toThrow(
      "your role",
    );
    await h.as("desk", `select $s.set_may_sign($1, false)`, [g.booking]);
    expect(await h.as("bar", `select * from $s.signing_rooms()`)).toEqual([]);
    await expect(onRoom(id, g.stay)).rejects.toThrow("room 101 pays at the table");
  });

  it("comes off the guest's bill only with two people, and stays in sight", async () => {
    const g = await guest();
    await onRoom(await order(), g.stay);
    const id = await only(
      `select id as v from $s.bill_lines where bill_id = $1 and kind = 'food'`,
      [g.bill],
    );
    await expect(h.as("bar", `select $s.cancel_line(null, $1, 'Mistake')`, [id])).rejects.toThrow(
      "your role",
    );
    expect(await h.one("desk", `$s.cancel_line(null, $1, 'It was cold')`, [id])).toBe("asked");
    await h.as(
      "manager",
      `select $s.decide_request((select id from $s.requests where line_id = $1), true, null)`,
      [id],
    );
    expect(await food(g.bill)).toBe(0);
    expect(
      await only(
        `select count(*)::int as v from $s.bill_lines where bill_id = $1 and kind = 'food'`,
        [g.bill],
      ),
    ).toBe(2);
  });
});

describe("one press at the table", () => {
  const settle = (id: string, lines: Lines, o: { stay?: string; pay?: number } = {}) =>
    h.as(
      "bar",
      `select $s.settle_order($1, 'Table 9', $2::jsonb, $3, $4, 'cash', 'USD', $5, null, false)`,
      [id, lines, o.stay ?? null, o.pay ? crypto.randomUUID() : null, o.pay ?? null],
    );

  it("does all of it or nothing", async () => {
    const id = crypto.randomUUID();
    const lines = [line("Club beer", 2)];
    await expect(settle(id, lines, { pay: 5000 })).rejects.toThrow("The bill is US$8.00");
    expect(await state(id)).toBeUndefined();
    await settle(id, lines, { pay: 800 });
    expect(await open(id)).toBe(0);
    const g = await guest();
    const other = crypto.randomUUID();
    await settle(
      other,
      lines.map(() => line("Club beer")),
    );
    expect(await state(other)).toBe("open");
    // The same press twice, because the answer got lost.
    const more = [line("Grilled snapper")];
    await settle(other, more, { stay: g.stay });
    await settle(other, more, { stay: g.stay });
    expect(await food(g.bill)).toBe(2100);
  });
});

describe("HOT-10: what the restaurant sees of a guest", () => {
  it("the room and the last name of who is here now, and nothing of who has left", async () => {
    const g = await guest("Mary Ann  Varnie");
    expect(await h.as("bar", `select * from $s.signing_rooms()`)).toEqual([
      { stay: g.stay, room: "101", last_name: "Varnie" },
    ]);
    const id = await order();
    await onRoom(id, g.stay);
    await h.as("desk", `select $s.take_payment(null, $1, 'cash', 'USD', 6700, null, false)`, [
      g.bill,
    ]);
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [g.stay]);
    expect(await h.as("bar", `select * from $s.signing_rooms()`)).toEqual([]);
    const all = JSON.stringify([
      await h.as("bar", `select * from $s.order_list`),
      await h.as("bar", `select * from $s.orders`),
      await h.one("bar", `$s.desk_copy()`),
    ]);
    expect(all).toContain("room_number");
    expect(all).not.toContain("Varnie");
    // Its own bills, never the bill of a guest.
    const paid = await order();
    await pay(paid, 1700);
    const bills = await h.as<{ kind: string }>("bar", `select kind from $s.bills`);
    expect(bills.length).toBeGreaterThan(0);
    expect(new Set(bills.map((b) => b.kind))).toEqual(new Set(["order"]));
    for (const table of ["bill_lines", "bill_payments"])
      expect(await h.as("bar", `select 1 from $s.${table} where bill_id = $1`, [g.bill])).toEqual(
        [],
      );
  });

  it("housekeepers read nothing of it, and nobody else writes", async () => {
    await order();
    for (const table of ["menu_items", "orders", "order_items", "order_list"])
      expect(await h.as("house", `select * from $s.${table}`), table).toEqual([]);
    for (const who of ["desk", "house"] as const) {
      await expect(order([line("Club beer")], who), who).rejects.toThrow("your role");
      await expect(h.as(who, `select * from $s.signing_rooms()`)).rejects.toThrow("your role");
    }
  });

  it("is not switched off while a guest still has to pay", async () => {
    await h.raw(
      `update $s.orders set state = 'cancelled', settled_at = now() where state = 'open'`,
    );
    const bills = await h.raw<{ id: string; open: string }>(
      `select id, open_minor as open from $s.order_list where open_minor > 0`,
    );
    for (const b of bills) await pay(b.id, Number(b.open));
    const id = await order([line("Club beer")]);
    await expect(h.as("owner", `select $s.set_feature('restaurant', false)`)).rejects.toThrow(
      "One bill in the restaurant is not paid yet",
    );
    await pay(id, 400);
    await h.as("owner", `select $s.set_feature('restaurant', false)`);
    await expect(order()).rejects.toThrow("switched off");
    expect(await h.one("bar", `$s.desk_copy()`)).toBeNull();
    await h.as("owner", `select $s.set_feature('restaurant', true)`);
  });
});

describe("HOT-21: the restaurant without internet", () => {
  const send = (payload: object, id = crypto.randomUUID(), who: Person = "bar") =>
    h.one<string>(who, `$s.desk_apply($1, 'order', '2027-01-15 13:05+00', $2::jsonb)`, [
      id,
      payload,
    ]);
  const told = (name: string, count: number, price: number) => ({
    ...line(name, count),
    told: price,
  });
  const problem = () =>
    only<string>(
      `select problem as v from $s.desk_entries where kind = 'order' and problem is not null`,
    );
  const clear = () => h.raw(`update $s.desk_entries set problem = null where kind = 'order'`);

  it("cash that was taken arrives once, at the time it happened", async () => {
    const id = crypto.randomUUID();
    const entry = crypto.randomUUID();
    const payload = {
      order: id,
      place: "Bar",
      items: [told("Club beer", 2, 400)],
      pay: { id: crypto.randomUUID(), currency: "LRD", amount: 152_000, rate: 190 },
      stay: null,
    };
    const answers = await Promise.all([1, 2, 3].map(() => send(payload, entry)));
    expect(answers.sort()).toEqual(["done", "exists", "exists"]);
    expect(await open(id)).toBe(0);
    expect(
      await only(
        `select to_char(opened_at at time zone 'utc', 'HH24:MI') as v from $s.orders where id = $1`,
        [id],
      ),
    ).toBe("13:05");
    const [paid] = await h.raw(
      `select amount_minor::int as amount, counts_minor::int as counts, taken_by as who
       from $s.bill_payments p join $s.bills b on b.id = p.bill_id where b.order_id = $1`,
      [id],
    );
    expect(paid).toEqual({ amount: 152_000, counts: 800, who: h.users.bar });
  });

  it("cash at a rate of long ago counts by the rate of now", async () => {
    await h.raw(
      `insert into $s.rates (lrd_per_usd, set_at) values
         (99, now() - interval '9 years'), (120, now() - interval '8 years')`,
    );
    const id = crypto.randomUUID();
    await send({
      order: id,
      place: "Bar",
      items: [told("Club beer", 2, 400)],
      pay: { id: crypto.randomUUID(), currency: "LRD", amount: 76_000, rate: 99 },
      stay: null,
    });
    expect(
      await only(
        `select counts_minor::int as v from $s.bill_payments p join $s.bills b on b.id = p.bill_id
         where b.order_id = $1`,
        [id],
      ),
    ).toBe(400);
    await clear();
  });

  it("goes on with a bill that was open, and puts it on a room", async () => {
    const g = await guest();
    const id = await order();
    const copy = await h.one<{
      kind: string;
      bar: { orders: { id: string }[]; signing: { stay: string }[]; menu: unknown[] };
    }>("bar", `$s.desk_copy()`);
    expect(copy.kind).toBe("bar");
    expect(copy.bar.orders.map((o) => o.id)).toContain(id);
    expect(copy.bar.signing.map((r) => r.stay)).toEqual([g.stay]);
    expect(copy.bar.menu).toHaveLength(3);
    expect(
      await send({
        order: id,
        place: "Table 4",
        items: [told("Club beer", 1, 400)],
        pay: null,
        stay: g.stay,
      }),
    ).toBe("done");
    expect(await food(g.bill)).toBe(2100);
  });

  it("keeps the bill open when the guest has left meanwhile, and tells the Manager", async () => {
    await clear();
    const g = await guest();
    await h.as("desk", `select $s.take_payment(null, $1, 'cash', 'USD', 5000, null, false)`, [
      g.bill,
    ]);
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [g.stay]);
    const id = crypto.randomUUID();
    expect(
      await send({
        order: id,
        place: "Table 1",
        items: [told("Cassava leaf", 1, 1300)],
        pay: null,
        stay: g.stay,
      }),
    ).toBe("attention");
    expect(await open(id)).toBe(1300);
    expect(await problem()).toMatch(/has left.*F-\d+ of Table 1 is open.*US\$13\.00/);
  });

  it("keeps the price the guest was told, and says so", async () => {
    await clear();
    const id = crypto.randomUUID();
    expect(
      await send({
        order: id,
        place: "Table 2",
        items: [told("Club beer", 1, 300)],
        pay: { id: crypto.randomUUID(), currency: "USD", amount: 300, rate: null },
        stay: null,
      }),
    ).toBe("attention");
    expect(await open(id)).toBe(0);
    expect(await problem()).toContain("Club beer was sold for US$3.00, the menu says US$4.00");
  });

  it("a bill that somebody else settled meanwhile waits for the Manager", async () => {
    await clear();
    const id = await order();
    await pay(id, 1700);
    const payload = {
      order: id,
      place: "Table 4",
      items: [],
      pay: { id: crypto.randomUUID(), currency: "USD", amount: 1700, rate: null },
      stay: null,
    };
    expect(await send(payload)).toBe("attention");
    expect(await problem()).toContain("already being paid");
    expect(
      await only(
        `select count(*)::int as v from $s.bill_payments p join $s.bills b on b.id = p.bill_id where b.order_id = $1`,
        [id],
      ),
    ).toBe(1);
  });

  it("the front desk and housekeepers cannot send one", async () => {
    for (const who of ["desk", "house"] as const) {
      await clear();
      const id = crypto.randomUUID();
      expect(
        await send({ order: id, place: "Bar", items: [told("Club beer", 1, 400)] }, undefined, who),
      ).toBe("attention");
      expect(await only(`select count(*)::int as v from $s.orders where id = $1`, [id])).toBe(0);
    }
  });
});

describe("what a repair costs", () => {
  it("is the sum of its expenses, for the office only", async () => {
    const id = crypto.randomUUID();
    await h.as("house", `select $s.report_problem($1, $2, null, 'The tap drips')`, [
      id,
      await h.roomId("103"),
    ]);
    await expect(h.as("house", `select $s.set_fixer($1, 'Moses')`, [id])).rejects.toThrow(
      "your role",
    );
    await h.as("desk", `select $s.set_fixer($1, ' Moses the plumber ')`, [id]);
    const expense = crypto.randomUUID();
    await h.as(
      "desk",
      `select $s.ask_expense($1, 'repairs', 'New tap', null, 2500, 'USD', 'cash', $2)`,
      [expense, id],
    );
    const costs = () =>
      h.as(
        "manager",
        `select currency, amount_minor::int as amount from $s.repair_costs($1::uuid[])`,
        [[id]],
      );
    expect(await costs()).toEqual([]);
    await h.as("manager", `select $s.decide_expense($1, true, null)`, [expense]);
    await h.as("desk", `select $s.pay_expense($1)`, [expense]);
    expect(await costs()).toEqual([{ currency: "USD", amount: 2500 }]);
    for (const who of ["desk", "house", "bar"] as const)
      await expect(
        h.as(who, `select * from $s.repair_costs($1::uuid[])`, [[id]]),
        who,
      ).rejects.toThrow("your role");
    // Taken back, it costs nothing.
    await h.as("manager", `select $s.correct_expense($1, 'The shop took it back')`, [expense]);
    expect(await costs()).toEqual([]);
  });
});

describe("lost and found", () => {
  const found = async (who: Person = "house", room = "101") => {
    const id = crypto.randomUUID();
    await h.as(who, `select $s.found_thing($1, $2, null, 'A blue phone', null)`, [
      id,
      await h.roomId(room),
    ]);
    return id;
  };
  const get = async (id: string) =>
    (
      await h.raw(`select state, given_to, closed_note from $s.found_things where id = $1`, [id])
    )[0];

  it("a housekeeper writes it down, and the front desk gives it back once", async () => {
    const g = await guest("Kebbeh Varnie", "101");
    const id = await found();
    expect(
      await h.as("house", `select what from $s.found_things where id = $1`, [id]),
    ).toHaveLength(1);
    const owners = `select guest_id, name from $s.likely_owners(array[$1::uuid])`;
    expect((await h.as("desk", owners, [id]))[0]).toEqual({
      guest_id: g.guest,
      name: "Kebbeh Varnie",
    });
    const give = (who: Person) =>
      h.as(who, `select $s.give_back($1, $2, null, null)`, [id, g.guest]);
    for (const who of ["house", "bar"] as const) {
      await expect(give(who), who).rejects.toThrow("your role");
      await expect(h.as(who, owners, [id]), who).rejects.toThrow("your role");
    }
    const { won, why } = await race([give("desk"), give("desk2"), give("manager")]);
    expect(won).toBe(1);
    expect(why[0]).toContain("already given this back");
    expect(await get(id)).toMatchObject({ state: "back", given_to: "Kebbeh Varnie" });
    // The name of the owner is not for the housekeeper.
    expect(await h.as("house", `select * from $s.found_things where id = $1`, [id])).toEqual([]);
    expect(await h.as("bar", `select * from $s.found_things`)).toEqual([]);
  });

  it("only the office gives a thing away, and says where it went", async () => {
    const id = await found("desk");
    await expect(h.as("desk", `select $s.give_away($1, 'Mine')`, [id])).rejects.toThrow(
      "your role",
    );
    await expect(h.as("manager", `select $s.give_away($1, '')`, [id])).rejects.toThrow(
      "what happened",
    );
    await h.as("manager", `select $s.give_away($1, 'Given to the church after 90 days')`, [id]);
    expect(await get(id)).toMatchObject({ state: "gone", given_to: null });
    await expect(h.raw(`delete from $s.found_things where id is not null`)).rejects.toThrow();
  });

  it("a guest who is forgotten is forgotten here too", async () => {
    const g = await guest("Kebbeh Varnie", "101");
    const id = await found();
    await h.as("desk", `select $s.give_back($1, $2, null, 'Her sister came')`, [id, g.guest]);
    await h.as("desk", `select $s.take_payment(null, $1, 'cash', 'USD', 5000, null, false)`, [
      g.bill,
    ]);
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [g.stay]);
    await h.as("owner", `select $s.forget_guest($1)`, [g.guest]);
    expect(await get(id)).toEqual({ state: "back", given_to: "Removed guest", closed_note: null });
  });

  it("arrives from a phone that had no internet, once", async () => {
    const id = crypto.randomUUID();
    const send = () =>
      h.one("house", `$s.desk_apply($1, 'found', '2027-01-15 13:00+00', $2::jsonb)`, [
        id,
        { room: null, place: "The stairs", what: "An umbrella" },
      ]);
    expect(await send()).toBe("done");
    expect(await send()).toBe("exists");
    expect(await only(`select place as v from $s.found_things where id = $1`, [id])).toBe(
      "The stairs",
    );
  });
});
