// Corex Hotel without internet: HOT-12 (kept rooms), HOT-21 (nothing twice, nothing lost) and
// HOT-22 (closing a day while a computer may still have work).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, openHotel, type Person, race } from "./hotel-helpers.ts";

const SECRET = "a".repeat(43);
const OTHER = "b".repeat(43);
let h: Hotel;
let day = 0;
let today = "";
const plus = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

beforeAll(async () => {
  h = await openHotel("hot_off");
  await h.as("owner", `select $s.set_rate(190)`);
  await h.as("owner", `select $s.add_computer('Reception', $1)`, [SECRET]);
}, 60_000);
afterAll(() => h.close());
/** Every test has a week of its own, with an empty house. */
beforeEach(async () => {
  today = plus("2027-03-01", 7 * day++);
  await h.clock(`${today} 12:00`);
  await h.raw(`update $s.booking_rooms set status = 'out', left_at = now() where status = 'in'`);
  await h.raw(`update $s.rooms set state = 'clean' where active`);
  await h.raw(`delete from $s.room_nights where kind = 'kept'`);
  await h.raw(`update $s.desk_computers set removed_at = now() where number > 1`);
});

type Copy = {
  version: number;
  day: string;
  kept: string[];
  stays: { id: string; booking: string; room: string; guest: string; status: string }[];
  bills: { booking: string; open_rooms: number }[];
  computer: { number: number; last_receipt: number };
};
/** The computer looks, stores a copy and says that it has it. */
async function look(secret = SECRET, who: Person = "desk"): Promise<Copy> {
  await h.from(secret, who, `$s.desk_signal(null, null, 0)`);
  const copy = await h.from<Copy>(secret, who, `$s.desk_copy()`);
  await h.from(secret, who, `$s.desk_signal($1, $2, 0)`, [copy.version, copy.day]);
  return copy;
}
const send = (
  kind: string,
  payload: object,
  o: { at?: string; id?: string; who?: Person; secret?: string } = {},
) =>
  h.from<string>(o.secret ?? SECRET, o.who ?? "desk", `$s.desk_apply($1, $2, $3, $4::jsonb)`, [
    o.id ?? crypto.randomUUID(),
    kind,
    `${o.at ?? `${today} 12:00`}+00`,
    payload,
  ]);
const roomNumber = async (id: string) =>
  only(`select number as v from $s.rooms where id = $1`, [id]);
async function book(room: string, from: string, until: string, who: Person = "manager") {
  const id = crypto.randomUUID();
  const guest = await h.one(
    who,
    `$s.save_guest(null, 'Naomi Reeves', '+231770000001', null, null, true)`,
  );
  await h.one(
    who,
    `$s.add_booking($1, $2, $3, $4, false, $5::jsonb, 1, 0, 'phone', null, null, null)`,
    [id, guest, from, until, [{ type: null, room: await h.roomId(room) }]],
  );
  return {
    booking: id,
    stay: await only(`select id as v from $s.booking_rooms where booking_id = $1`, [id]),
  };
}
const walkIn = (room: string, booking = crypto.randomUUID(), told = 4500) => ({
  booking,
  guest: crypto.randomUUID(),
  name: "Augustine Zeah",
  phone: "+231770000126",
  messages: true,
  room,
  adults: 1,
  children: 0,
  told,
});
const problem = (id: string) =>
  only<string | null>(`select problem as v from $s.desk_entries where id = $1`, [id]);

describe("HOT-12: rooms kept for the front desk computer", () => {
  it("keeps one room for every 12, and nobody else can take it", async () => {
    const copy = await look();
    expect(copy.kept).toHaveLength(1);
    const kept = await roomNumber(copy.kept[0] ?? "");
    // Twenty others want every room there is; the kept one is not among them.
    const tomorrow = plus(today, 1);
    const rooms = await h.raw<{ id: string; number: string }>(`select id, number from $s.rooms`);
    const { won, why } = await race(
      rooms.flatMap((r) => [
        book(r.number, today, tomorrow),
        book(r.number, today, tomorrow, "desk2"),
      ]),
    );
    expect(won).toBe(rooms.length - 1);
    expect(why.filter((w) => w.includes("kept for the front desk computer"))).toHaveLength(2);
    expect(await h.as("desk2", `select why from $s.kept_tonight()`)).toEqual([
      { why: "Kept for the front desk, D1" },
    ]);
    // The computer itself: online like any other room, or without internet.
    expect(await h.from(SECRET, "desk", `(select count(*)::int from $s.kept_tonight())`)).toBe(0);
    expect(await send("walk_in", walkIn(copy.kept[0] ?? ""))).toBe("done");
    expect(
      await only(
        `select g.name as v from $s.room_nights n join $s.booking_rooms b on b.id = n.booking_room_id
         join $s.bookings k on k.id = b.booking_id join $s.guests g on g.id = k.guest_id
         where n.night = $1 and n.room_id = (select id from $s.rooms where number = $2)`,
        [today, kept],
      ),
    ).toBe("Augustine Zeah");
  });

  it("the Owner sets how many, and a switched-off feature keeps none", async () => {
    await h.as("owner", `select $s.save_kept_rooms(3)`);
    await expect(h.as("manager", `select $s.save_kept_rooms(1)`)).rejects.toThrow("your role");
    expect((await look()).kept).toHaveLength(3);
    await h.as("owner", `select $s.set_feature('offline_walk_ins', false)`);
    expect((await look()).kept).toHaveLength(0);
    await look();
    expect(
      await only<number>(`select count(*)::int as v from $s.room_nights where kind = 'kept'`),
    ).toBe(0);
    await h.as("owner", `select $s.set_feature('offline_walk_ins', true)`);
    await h.as("owner", `select $s.save_kept_rooms(null)`);
  });

  it("cut the connection, move the booking, check in, connect: one guest in one room", async () => {
    await h.as("owner", `select $s.save_kept_rooms(0)`);
    const { booking, stay } = await book("101", today, plus(today, 2));
    const copy = await look();
    const room = await h.roomId("101");
    expect(copy.stays).toMatchObject([{ id: stay, room, guest: "Naomi Reeves" }]);
    // Another computer moves the guest. The old room is not for sale until D1 has seen it.
    await h.as("manager", `select $s.move_room($1, $2, false)`, [stay, await h.roomId("102")]);
    await expect(book("101", today, plus(today, 1))).rejects.toThrow(
      "kept for the front desk computer",
    );
    // D1 did not know, and lets the guest into 101.
    const id = crypto.randomUUID();
    expect(await send("check_in", { booking, stay, room }, { id })).toBe("attention");
    expect(await problem(id)).toContain("The guest is in room 101");
    expect(
      await h.raw(
        `select r.number, n.kind from $s.room_nights n join $s.rooms r on r.id = n.room_id
         where n.night = $1 and (n.kind = 'booking' or r.number in ('101', '102')) order by 1`,
        [today],
      ),
    ).toEqual([
      { number: "101", kind: "booking" },
      { number: "102", kind: "kept" },
    ]);
    // When D1 has a new copy, 102 is free again.
    await look();
    await book("102", today, plus(today, 1));
    await h.as("owner", `select $s.save_kept_rooms(null)`);
  });

  it("a booking that was cancelled meanwhile: the guest who came keeps the room", async () => {
    const { booking, stay } = await book("103", today, plus(today, 2));
    await look();
    await h.as("manager", `select $s.cancel_booking($1, null, 'Called us')`, [booking]);
    const id = crypto.randomUUID();
    const room = await h.roomId("103");
    expect(await send("check_in", { booking, stay, room }, { id })).toBe("attention");
    expect(await problem(id)).toContain("cancelled while the computer had no internet");
    // Money of this guest finds the new bill, and the check-out the new stay.
    const paid = {
      booking,
      stay,
      receipt: "D1-0100",
      method: "cash",
      currency: "USD",
      amount: 4500,
    };
    expect(await send("payment", paid)).toBe("done");
    expect(await send("check_out", { booking, stay }, { at: `${today} 12:00` })).toBe("done");
    await h.as("manager", `select $s.settle_entry($1, null)`, [id]);
    await expect(h.as("manager", `select $s.settle_entry($1, null)`, [id])).rejects.toThrow(
      "already looked",
    );
  });

  it("the old room is free at once when no computer could use it", async () => {
    const later = await book("201", plus(today, 3), plus(today, 4));
    await look();
    await h.as("manager", `select $s.move_room($1, $2, false)`, [
      later.stay,
      await h.roomId("202"),
    ]);
    await book("201", plus(today, 3), plus(today, 4));
    // A computer that was signed out has no copy.
    const now = await book("201", today, plus(today, 1));
    await h.from(SECRET, "desk", `$s.desk_signal(null, null, 0)`);
    await h.as("manager", `select $s.cancel_booking($1, null, 'x')`, [now.booking]);
    await book("201", today, plus(today, 1));
  });

  it("two computers: both must have seen the change; a removed one no longer counts", async () => {
    await h.as("owner", `select $s.add_computer('Bar', $1)`, [OTHER]);
    const { stay } = await book("301", today, plus(today, 1));
    await look();
    await look(OTHER, "desk2");
    await h.from(SECRET, "desk", `$s.move_room($1, $2, false)`, [stay, await h.roomId("202")]);
    const again = () =>
      h.from(
        SECRET,
        "desk",
        `$s.add_booking($1, $2, $3, $4, false, $5::jsonb, 1, 0, 'phone', null, null, null)`,
        [crypto.randomUUID(), guest, today, plus(today, 1), [{ type: null, room }]],
      );
    const guest = await only(`select id as v from $s.guests limit 1`);
    const room = await h.roomId("301");
    await look();
    await expect(again()).rejects.toThrow("kept for the front desk computer");
    await h.as("owner", `select $s.remove_computer(id) from $s.computers() where name = 'Bar'`);
    await again();
    expect(await h.from(OTHER, "desk", `$s.desk_copy()`)).toBeNull();
  });
});

describe("HOT-21: once, with its time and its number, and never lost", () => {
  it("a whole evening, sent in parts, twice, and by two connections at once", async () => {
    const copy = await look();
    const room = copy.kept[0] ?? "";
    const booking = crypto.randomUUID();
    const extra = await only(`select id as v from $s.extras where name = 'Laundry'`).catch(
      () => null,
    );
    const list: [string, object, string, string][] = [
      ["walk_in", walkIn(room, booking), `${today} 20:10`, crypto.randomUUID()],
      [
        "payment",
        {
          booking,
          stay: null,
          receipt: "D1-0201",
          method: "cash",
          currency: "LRD",
          amount: 855000,
          rate: 190,
        },
        `${today} 20:12`,
        crypto.randomUUID(),
      ],
      [
        "extra",
        { booking, stay: null, extra: null, count: 1, what: "Water", amount: 100, told: 100 },
        `${today} 21:00`,
        crypto.randomUUID(),
      ],
      [
        "payment",
        {
          booking,
          stay: null,
          receipt: "D1-0202",
          method: "mobile_money",
          currency: "USD",
          amount: 100,
          reference: `off ${today}`,
        },
        `${today} 21:01`,
        crypto.randomUUID(),
      ],
      ["check_out", { booking, stay: null }, `${plus(today, 1)} 08:00`, crypto.randomUUID()],
    ];
    expect(extra).toBeFalsy();
    // The internet is back the next afternoon, with another rate.
    await h.clock(`${plus(today, 1)} 15:00`);
    await h.as("owner", `select $s.set_rate(200)`);
    const answers: string[] = [];
    for (const [kind, payload, at, id] of list) {
      const twice = await Promise.all([1, 2].map(() => send(kind, payload, { at, id })));
      expect(twice.filter((x) => x === "exists")).toHaveLength(1);
      answers.push(twice.find((x) => x !== "exists") ?? "");
      expect(await send(kind, payload, { at, id })).toBe("exists");
    }
    // Mobile money is not found yet, so a dollar is open: somebody has to look.
    expect(answers).toEqual(["done", "done", "done", "done", "attention"]);
    const [bill] = await h.as<Record<string, unknown>>(
      "manager",
      `select charged_minor::int, paid_minor::int, to_check_minor::int, balance_minor::int, status, left_open_reason
       from $s.bill_list where booking_id = $1`,
      [booking],
    );
    expect(bill).toEqual({
      charged_minor: 4600,
      paid_minor: 4500,
      to_check_minor: 100,
      balance_minor: 100,
      status: "out",
      left_open_reason: "The guest left while there was no internet",
    });
    expect(
      await h.raw(
        `select receipt, lrd_per_usd::text as rate, to_char(taken_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as at
         from $s.bill_payments where receipt like 'D1-02%' order by 1`,
      ),
    ).toEqual([
      { receipt: "D1-0201", rate: "190.00", at: `${today} 20:12` },
      { receipt: "D1-0202", rate: null, at: `${today} 21:01` },
    ]);
    const [d1] = await h.as<{ last_receipt: number; missing: number[] }>(
      "manager",
      `select last_receipt, missing from $s.computers()`,
    );
    expect(d1?.last_receipt).toBe(202);
    // A number that never came is seen: only 100, 201 and 202 did.
    expect(d1?.missing.slice(0, 3)).toEqual([1, 2, 3]);
    await h.as("owner", `select $s.set_rate(190)`);
  });

  it("an old rate does not count, and a false number does not hide the receipts", async () => {
    await h.raw(
      `insert into $s.rates (lrd_per_usd, set_at) values
         (99, $1::timestamptz - interval '20 days'), (120, $1::timestamptz - interval '15 days')`,
      [`${today} 12:00+00`],
    );
    await h.clock(`${today} 10:00`);
    await h.as("owner", `select $s.set_rate(190)`);
    await h.clock(`${today} 12:00`);
    const copy = await look();
    const booking = crypto.randomUUID();
    await send("walk_in", walkIn(copy.kept[0] ?? "", booking), { at: `${today} 11:00` });
    const pay = (receipt: string, rate: number) =>
      send("payment", {
        booking,
        stay: null,
        receipt,
        method: "cash",
        currency: "LRD",
        amount: 19_000,
        rate,
      });
    const last = async () =>
      (
        await h.as<{ last_receipt: number }>(
          "manager",
          `select last_receipt from $s.computers() where number = 1`,
        )
      )[0]?.last_receipt;
    const before = await last();
    await pay("D1-0301", 99);
    await pay("D1-0302", 190);
    expect(
      await h.raw(
        `select receipt, lrd_per_usd::int as rate, counts_minor::int as counts
         from $s.bill_payments where receipt in ('D1-0301', 'D1-0302') order by 1`,
      ),
    ).toEqual([
      { receipt: "D1-0301", rate: 190, counts: 100 },
      { receipt: "D1-0302", rate: 190, counts: 100 },
    ]);
    expect(await last()).toBe(Math.max(before ?? 0, 302));
    await pay("D1-99999999", 190);
    expect(await last()).toBe(Math.max(before ?? 0, 302));
  });

  it("what cannot be used waits, keeps its room, and works after the reason is gone", async () => {
    const copy = await look();
    const room = copy.kept[0] ?? "";
    const booking = crypto.randomUUID();
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    // A guest is still in the room, says the system: nobody checked them out.
    const old = await book("202", plus(today, 0), plus(today, 2));
    await h.as("desk", `select $s.check_in($1, null)`, [old.booking]);
    const wrong = { ...walkIn(await h.roomId("202"), booking, 6500) };
    expect(await send("walk_in", wrong, { id: first })).toBe("attention");
    expect(await problem(first)).toContain("Room 202 is already taken");
    const paid = {
      booking,
      stay: null,
      receipt: "D1-0300",
      method: "cash",
      currency: "USD",
      amount: 6500,
    };
    expect(await send("payment", paid, { id: second, who: "desk" })).toBe("attention");
    expect(await problem(second)).toContain("did not arrive");
    for (const who of ["desk", "house"] as const)
      await expect(h.as(who, `select $s.retry_entry($1)`, [first])).rejects.toThrow("your role");
    expect(await h.one("manager", `$s.retry_entry($1)`, [first])).toBe("attention");
    await h.as("manager", `select $s.check_out($1, null, 'Wrong room', $2)`, [old.stay, today]);
    await h.raw(`delete from $s.room_nights where booking_room_id = $1`, [old.stay]);
    expect(await h.one("manager", `$s.retry_entry($1)`, [first])).toBe("done");
    const { won } = await race([
      h.as("manager", `select $s.retry_entry($1)`, [second]),
      h.as("owner", `select $s.retry_entry($1)`, [second]),
    ]);
    expect(won).toBe(1);
    // The money keeps the name of the person who took it.
    expect(
      await h.raw(`select receipt, taken_by from $s.bill_payments where id = $1`, [second]),
    ).toEqual([{ receipt: "D1-0300", taken_by: h.users.desk }]);
    expect(room).not.toBe("");
  });

  it("settling something that was not used needs a word, and frees the room", async () => {
    await look();
    const { booking, stay } = await book("201", today, plus(today, 1));
    const id = crypto.randomUUID();
    // The rooms are mixed up: 301 belongs to somebody else for tomorrow only.
    await h.raw(`update $s.booking_rooms set status = 'booked' where id = $1`, [stay]);
    const bad = walkIn(await h.roomId("301"));
    expect(await send("walk_in", { ...bad, name: "" }, { id })).toBe("attention");
    await expect(book("301", today, plus(today, 1))).rejects.toThrow(
      "kept for the front desk computer",
    );
    await expect(h.as("manager", `select $s.settle_entry($1, ' ')`, [id])).rejects.toThrow(
      "what you did instead",
    );
    await h.as("manager", `select $s.settle_entry($1, 'Nobody was there')`, [id]);
    await book("301", today, plus(today, 1));
    expect(booking).toBeTruthy();
    await expect(h.raw(`delete from $s.desk_entries`)).rejects.toThrow("stay");
  });

  it("a wrong clock cannot reach the future, and an old 'clean' never beats a newer word", async () => {
    const room = await h.roomId("103");
    const id = crypto.randomUUID();
    await send(
      "clean",
      { room, state: "dirty" },
      { at: `${plus(today, 90)} 12:00`, id, who: "house" },
    );
    expect(
      await only(
        `select (happened_at = received_at)::text as v from $s.desk_entries where id = $1`,
        [id],
      ),
    ).toBe("true");
    await h.clock(`${today} 14:00`);
    await send("clean", { room, state: "clean" }, { at: `${today} 11:00`, who: "house" });
    expect(await only(`select state as v from $s.rooms where id = $1`, [room])).toBe("dirty");
    await send("clean", { room, state: "clean" }, { at: `${today} 13:00`, who: "house" });
    expect(await only(`select state as v from $s.rooms where id = $1`, [room])).toBe("clean");
  });

  it("a new booking is confirmed when there is a room, and waits when there is none", async () => {
    const from = plus(today, 2);
    const type = await h.typeId("Family");
    const ask = () => ({
      ...walkIn(""),
      room: undefined,
      type,
      from,
      until: plus(from, 1),
    });
    const id = crypto.randomUUID();
    expect(await send("booking", ask())).toBe("done");
    expect(await send("booking", ask(), { id })).toBe("attention");
    expect(await problem(id)).toContain("Not enough free rooms");
  });
});

describe("Who may do what", () => {
  it("the front desk's work only from a front desk computer, and only by its roles", async () => {
    const id = crypto.randomUUID();
    const room = await h.roomId("101");
    expect(await send("walk_in", walkIn(room), { id, secret: "unknown" })).toBe("attention");
    expect(await problem(id)).toContain("not a front desk computer");
    // The Manager knows this computer, so the guest gets in.
    await h.one("manager", `$s.retry_entry($1)`, [id]);
    expect(await problem(id)).toBeNull();
    expect(await send("payment", { booking: crypto.randomUUID() }, { who: "house" })).toBe(
      "attention",
    );
    const cleaned = crypto.randomUUID();
    expect(await send("clean", { room, state: "clean" }, { who: "bar", id: cleaned })).toBe(
      "attention",
    );
    expect(await problem(cleaned)).toContain("your role");
    for (const who of ["manager", "desk", "house", "bar"] as const)
      await expect(
        h.as(who, `select $s.add_computer('Mine', $1)`, ["c".repeat(43)]),
        who,
      ).rejects.toThrow("your role");
  });

  it("a copy never holds an ID number, a note, an address or a guest who left", async () => {
    await h.as("owner", `select $s.set_feature('id_numbers', true)`);
    const { booking } = await book("101", today, plus(today, 1));
    await h.as(
      "desk",
      `select $s.save_id(guest_id, 'passport', 'PX-556677') from $s.bookings where id = $1`,
      [booking],
    );
    await h.raw(`update $s.guests set email = 'secret@example.com', note = 'Likes quiet'`);
    const text = JSON.stringify(await look());
    for (const word of ["PX-556677", "556677", "secret@example.com", "Likes quiet", "secret_hash"])
      expect(text).not.toContain(word);
    expect(text).toContain("Naomi Reeves");
    for (const who of EVERYBODY) {
      const copy = await h.one<{ kind: string } | null>(who, `$s.desk_copy()`);
      if (who === "bar") expect(copy?.kind).toBe("bar");
      else if (who !== "house") expect(copy, who).toBeNull();
      else {
        expect(copy?.kind).toBe("house");
        expect(JSON.stringify(copy)).not.toMatch(/Naomi|77000|amount|price/);
      }
    }
    await expect(h.as("manager", `select * from $s.desk_computers`)).rejects.toThrow(
      "permission denied",
    );
    // Only what they sent themselves.
    for (const who of ["house", "bar"] as const)
      expect(
        await h.as(who, `select * from $s.desk_entries where user_id <> $1`, [h.users[who]]),
      ).toEqual([]);
  });

  it("a guest who is forgotten is forgotten in what arrived", async () => {
    const copy = await look();
    const who = walkIn(copy.kept[0] ?? "");
    await send("walk_in", who);
    await send("payment", {
      booking: who.booking,
      stay: null,
      receipt: "D1-0400",
      method: "cash",
      currency: "USD",
      amount: 4500,
    });
    await send("check_out", { booking: who.booking, stay: null });
    await h.as("owner", `select $s.forget_guest($1)`, [who.guest]);
    expect(
      await h.raw(`select 1 from $s.desk_entries where payload::text like $1`, [
        `%${who.guest}%Zeah%`,
      ]),
    ).toEqual([]);
    expect(
      await h.raw(
        `select 1 from $s.audit_events where coalesce(before, after)::text like '%Augustine%'`,
      ),
    ).toEqual([]);
  });
});

describe("HOT-22: closing a day while a computer may still have work", () => {
  it("asks for a word, and late work goes to the next day with its real time", async () => {
    const { booking, stay } = await book("101", today, plus(today, 2));
    await look();
    await h.as("desk", `select $s.check_in($1, null)`, [booking]);
    await h.clock(`${today} 22:00`);
    const count = await h.one("desk", `$s.count_cash(null, $1, '{}')`, [today]);
    const close = (unsent: string | null) =>
      h.as("manager", `select $s.close_day($1, 0, 0, 'Test', $2)`, [count, unsent]);
    await expect(close(null)).rejects.toThrow("D1, Reception may still have work to send");
    // It is there, but says that it has work.
    await h.from(SECRET, "desk", `$s.desk_signal(null, null, 2)`);
    await expect(close(" ")).rejects.toThrow("may still have work");
    await close("The computer is broken, Lela knows");
    await h.clock(`${plus(today, 1)} 09:00`);
    expect(
      await send(
        "payment",
        { booking, stay, receipt: "D1-0500", method: "cash", currency: "USD", amount: 2000 },
        { at: `${today} 21:00` },
      ),
    ).toBe("done");
    expect(
      await h.raw(
        `select counted_day::text as day, to_char(taken_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as at
         from $s.bill_payments where receipt = 'D1-0500'`,
      ),
    ).toEqual([{ day: plus(today, 1), at: `${today} 21:00` }]);
  });

  it("closes without a word when every computer has just been heard", async () => {
    await h.clock(`${plus(today, 0)} 22:00`);
    const count = await h.one("desk", `$s.count_cash(null, $1, '{}')`, [today]);
    await h.from(SECRET, "desk", `$s.desk_signal(null, null, 0)`);
    await h.as("manager", `select $s.close_day($1, 0, 0, 'Test')`, [count]);
  });
});
