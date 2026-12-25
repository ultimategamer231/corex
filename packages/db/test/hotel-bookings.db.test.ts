// Corex Hotel, bookings: one room, one night, one guest (HOT-01), and the agreed price stays
// (HOT-02).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, NOW, openHotel, type Person, race } from "./hotel-helpers.ts";

let h: Hotel;
let guest: string;
beforeAll(async () => {
  h = await openHotel("hot_book");
  guest = await h.one(
    "desk",
    `$s.save_guest(null, 'Patience Nimely', '+231770000001', null, null, true)`,
  );
}, 60_000);
afterAll(() => h.close());
beforeEach(() => h.clock(NOW));

type Extra = { room?: string; dayUse?: boolean; count?: number; id?: string; hold?: number };
/** Books by type name; `until` may be the same day for day use. */
async function book(who: Person, type: string, from: string, until: string, extra: Extra = {}) {
  const rooms = Array.from({ length: extra.count ?? 1 }, () => ({
    type: ids[type],
    room: extra.room,
  }));
  return h.one<string>(
    who,
    `$s.add_booking($1, $2, $3, $4, $5, $6::jsonb, 2, 0, 'desk', null, null, $7)`,
    [
      extra.id ?? crypto.randomUUID(),
      guest,
      from,
      until,
      extra.dayUse ?? false,
      rooms,
      extra.hold ?? null,
    ],
  );
}
let ids: Record<string, string>;
beforeAll(async () => {
  ids = {
    Standard: await h.typeId("Standard"),
    Deluxe: await h.typeId("Deluxe"),
    Family: await h.typeId("Family"),
  };
});
const roomsOf = (number: string) =>
  h.raw<{ id: string; status: string; room: string; from: string; until: string }>(
    `select br.id, br.status, r.number as room, br.from_date::text as from, br.until_date::text as until
     from $s.booking_rooms br join $s.bookings b on b.id = br.booking_id
     join $s.rooms r on r.id = br.room_id where b.number = $1 order by r.number`,
    [number],
  );
/** The room of a booking that has one. */
async function roomOf(number: string) {
  const [room] = await roomsOf(number);
  if (!room) throw new Error(`${number} has no room`);
  return room;
}
const nightsOf = async (id: string) =>
  (
    await h.raw<{ v: string }>(
      `select r.number || ' ' || to_char(n.night, 'MM-DD') as v from $s.room_nights n
       join $s.rooms r on r.id = n.room_id where n.booking_room_id = $1 order by n.night`,
      [id],
    )
  ).map((r) => r.v);
const pricesOf = async (id: string) =>
  (
    await h.raw<{ v: string }>(
      `select price_minor as v from $s.booking_nights where booking_room_id = $1 order by night`,
      [id],
    )
  ).map((r) => Number(r.v));

describe("HOT-01: one room, one night, one guest", () => {
  it("gives the last room to one of twenty people who press at the same moment", async () => {
    const four = ["owner", "manager", "desk", "desk2"] as const;
    const people = [...four, ...four, ...four, ...four, ...four];
    const { won, why } = await race(
      people.map((p) => book(p, "Family", "2027-02-01", "2027-02-04")),
    );
    expect(won).toBe(1);
    expect(why).toHaveLength(19);
    for (const reason of why) expect(reason).toMatch(/Family is full on some of these nights/);
    expect(await h.raw(`select 1 from $s.bookings`)).toHaveLength(1);
  });

  it("does not let a longer stay, a move and a new booking take the same night", async () => {
    const a = await book("desk", "Standard", "2027-02-01", "2027-02-03", {
      room: await h.roomId("101"),
    });
    const b = await book("desk", "Standard", "2027-02-03", "2027-02-05", {
      room: await h.roomId("102"),
    });
    const ra = await roomOf(a);
    const rb = await roomOf(b);
    const room = await h.roomId("101");
    const { won } = await race([
      h.as("desk", `select $s.change_dates($1, '2027-02-01', '2027-02-05')`, [ra.id]),
      h.as("desk2", `select $s.move_room($1, $2, false)`, [rb.id, room]),
      book("manager", "Standard", "2027-02-03", "2027-02-04", { room }),
    ]);
    expect(won).toBe(1);
  });

  it("books several rooms for all nights, or none at all", async () => {
    await book("desk", "Deluxe", "2027-03-02", "2027-03-03", { room: await h.roomId("202") });
    await expect(book("desk", "Deluxe", "2027-03-01", "2027-03-04", { count: 2 })).rejects.toThrow(
      "Deluxe is full on some of these nights. Nothing was saved.",
    );
    expect(await h.raw(`select 1 from $s.room_nights where night = '2027-03-01'`)).toHaveLength(0);
    const number = await book("desk", "Deluxe", "2027-03-03", "2027-03-05", { count: 2 });
    expect((await roomsOf(number)).map((r) => r.room)).toEqual(["201", "202"]);
  });

  it("names the room and the night that is taken", async () => {
    await expect(
      book("desk", "Deluxe", "2027-03-01", "2027-03-04", { room: await h.roomId("202") }),
    ).rejects.toThrow("Room 202 is already taken on Tue 2 March. Nothing was saved.");
  });

  it("lets two guests share a day, but not a night, and day use takes the night", async () => {
    const room = await h.roomId("103");
    await book("desk", "Standard", "2027-03-10", "2027-03-12", { room });
    await book("desk", "Standard", "2027-03-12", "2027-03-13", { room });
    await book("desk", "Standard", "2027-03-13", "2027-03-13", { room, dayUse: true });
    await expect(book("desk", "Standard", "2027-03-13", "2027-03-14", { room })).rejects.toThrow(
      "Room 103 is already taken",
    );
    await expect(
      book("desk", "Family", "2027-03-20", "2027-03-20", { dayUse: true }),
    ).rejects.toThrow("Family has no price for day use");
  });

  it("refuses a direct write as every person and as the server itself", async () => {
    const write = `insert into $s.room_nights (room_id, night, kind)
                   select id, '2027-05-01', 'repair' from $s.rooms limit 1`;
    for (const who of EVERYBODY)
      await expect(h.as(who, write), who).rejects.toThrow("permission denied");
    for (const query of [
      write,
      `delete from $s.room_nights`,
      `update $s.booking_nights set price_minor = 0`,
    ])
      await expect(
        h.sql.begin(async (tx) => {
          await tx.unsafe("set local role service_role");
          await tx.unsafe(query.replaceAll("$s", h.s));
        }),
      ).rejects.toThrow("permission denied");
    // Even somebody with every right meets the primary key and the second guard.
    await expect(
      h.raw(`insert into $s.room_nights select * from $s.room_nights limit 1`),
    ).rejects.toThrow("duplicate key");
    await expect(h.raw(`delete from $s.room_nights where night = '2027-03-11'`)).rejects.toThrow(
      "does not hold its own nights",
    );
  });

  it("makes one booking when the same one is sent twice", async () => {
    const id = crypto.randomUUID();
    const [a, b] = await Promise.all([
      book("desk", "Standard", "2027-04-01", "2027-04-02", { id }),
      book("desk", "Standard", "2027-04-01", "2027-04-02", { id }),
    ]);
    expect(a).toBe(b);
    expect(a).toMatch(/^TH-\d{4}$/);
    expect(await h.raw(`select 1 from $s.room_nights where night = '2027-04-01'`)).toHaveLength(1);
  });

  it("refuses days that are over, and a guest who leaves before arriving", async () => {
    await expect(book("desk", "Standard", "2027-01-14", "2027-01-16")).rejects.toThrow(
      "day is over",
    );
    await expect(book("desk", "Standard", "2027-02-10", "2027-02-10")).rejects.toThrow(
      "leaves before arriving",
    );
    // At 03:00 it is still Friday, so the night that is ending can be booked.
    await h.clock("2027-01-16 03:00");
    await expect(book("desk", "Standard", "2027-01-15", "2027-01-16")).resolves.toBeTruthy();
  });
});

describe("HOT-02: the agreed price stays", () => {
  it("whatever happens to the price list, and new nights get the price of the day", async () => {
    const room = await h.roomId("101");
    // Thursday, Friday, Saturday: 45, 50, 50.
    const number = await book("desk", "Standard", "2027-05-13", "2027-05-16", { room });
    const r = await roomOf(number);
    expect(await pricesOf(r.id)).toEqual([4500, 5000, 5000]);
    await h.as("owner", `select $s.save_room_type($1, 'Standard', null, 2, 9000, 9900, 2000)`, [
      ids.Standard,
    ]);
    await h.as("owner", `select $s.save_season(null, 'Dear', '2027-05-01', '2027-05-31', 100)`);
    expect(await pricesOf(r.id)).toEqual([4500, 5000, 5000]);
    // One night longer, by the season of today: twice 90.
    await h.as("desk", `select $s.change_dates($1, '2027-05-13', '2027-05-17')`, [r.id]);
    expect(await pricesOf(r.id)).toEqual([4500, 5000, 5000, 18000]);
    // Shorter again: the nights that stay keep their price.
    await h.as("desk", `select $s.change_dates($1, '2027-05-14', '2027-05-16')`, [r.id]);
    expect(await pricesOf(r.id)).toEqual([5000, 5000]);
    await expect(
      h.raw(`update $s.booking_nights set price_minor = 1 where booking_room_id = $1`, [r.id]),
    ).rejects.toThrow("never changes");
    await h.as("owner", `select $s.save_room_type($1, 'Standard', null, 2, 4500, 5000, 2000)`, [
      ids.Standard,
    ]);
    await h.raw(`delete from $s.seasons where name = 'Dear'`);
  });

  it("moves a guest at the agreed price, or at the price of the better room", async () => {
    const number = await book("desk", "Standard", "2027-06-02", "2027-06-04", {
      room: await h.roomId("101"),
    });
    const r = await roomOf(number);
    await h.as("desk", `select $s.move_room($1, $2, false)`, [r.id, await h.roomId("201")]);
    expect(await pricesOf(r.id)).toEqual([4500, 4500]);
    expect(await nightsOf(r.id)).toEqual(["201 06-02", "201 06-03"]);
    await h.as("desk", `select $s.move_room($1, $2, true)`, [r.id, await h.roomId("301")]);
    expect(await pricesOf(r.id)).toEqual([8500, 8500]);
    await expect(
      h.as("desk", `select $s.move_room($1, $2, true)`, [r.id, await h.roomId("301")]),
    ).rejects.toThrow("already has this room");
  });
});

describe("cancelling", () => {
  it("frees the nights at once, and knows whether it was in time", async () => {
    const early = await book("desk", "Family", "2027-01-17", "2027-01-19");
    const cancel = (number: string, reason: string) =>
      h.as(
        "desk",
        `select $s.cancel_booking((select id from $s.bookings where number = $1), null, $2)`,
        [number, reason],
      );
    await expect(cancel(early, " ")).rejects.toThrow("Write down why");
    await cancel(early, "Plans changed");
    const late = await book("desk", "Family", "2027-01-16", "2027-01-18");
    await cancel(late, "Sick");
    const state = await h.raw<{ number: string; late: boolean }>(
      `select b.number, br.late_cancel as late from $s.booking_rooms br
       join $s.bookings b on b.id = br.booking_id where b.number = any ($1) order by 1`,
      [[early, late]],
    );
    expect(state).toEqual([
      { number: early, late: false },
      { number: late, late: true },
    ]);
    await expect(cancel(late, "Again")).rejects.toThrow("has changed in the meantime");
  });

  it("cancels one room of several, and writes down who did not come", async () => {
    const number = await book("desk", "Standard", "2027-07-01", "2027-07-03", { count: 2 });
    const [first] = await roomsOf(number);
    await h.as(
      "desk",
      `select $s.cancel_booking((select id from $s.bookings where number = $1), $2, 'One less')`,
      [number, first?.id ?? null],
    );
    const noShow = () =>
      h.as("desk", `select $s.mark_no_show((select id from $s.bookings where number = $1))`, [
        number,
      ]);
    await expect(noShow()).rejects.toThrow("Nobody of this booking should be here yet");
    await h.clock("2027-07-02 09:00");
    await noShow();
    expect((await roomsOf(number)).map((r) => r.status)).toEqual(["cancelled", "no_show"]);
    expect(await h.raw(`select 1 from $s.room_nights where night = '2027-07-02'`)).toHaveLength(0);
  });

  it("frees rooms whose deposit did not come, as soon as somebody needs them", async () => {
    await book("desk", "Family", "2027-08-01", "2027-08-02", { hold: 12 });
    await expect(book("desk", "Family", "2027-08-01", "2027-08-02")).rejects.toThrow("full");
    await h.clock("2027-01-16 02:21");
    await expect(book("desk", "Family", "2027-08-01", "2027-08-02")).resolves.toBeTruthy();
  });
});

describe("who may (HOT-10)", () => {
  it("keeps guests and bookings away from the housekeeper and the restaurant", async () => {
    for (const who of ["house", "bar"] as const) {
      for (const t of [
        "guests",
        "bookings",
        "booking_rooms",
        "booking_nights",
        "room_nights",
        "booking_list",
      ])
        expect(await h.as(who, `select * from $s.${t}`), `${who} ${t}`).toEqual([]);
      await expect(book(who, "Standard", "2027-09-01", "2027-09-02")).rejects.toThrow("your role");
      await expect(
        h.as(who, `select * from $s.offers('2027-09-01', '2027-09-02', false)`),
      ).rejects.toThrow("your role");
      await expect(
        h.as(who, `select $s.save_guest(null, 'x', null, null, null, false)`),
      ).rejects.toThrow("your role");
    }
  });

  it("offers what is free, with the whole price", async () => {
    await book("desk", "Standard", "2027-09-03", "2027-09-04");
    const offers = await h.as<{ name: string; free: number; total_minor: string }>(
      "desk",
      `select name, free, total_minor from $s.offers('2027-09-02', '2027-09-04', false)`,
    );
    // Thursday and Friday.
    expect(offers.map((o) => [o.name, o.free, Number(o.total_minor)])).toEqual([
      ["Standard", 2, 9500],
      ["Deluxe", 2, 13700],
      ["Family", 1, 18000],
    ]);
  });

  it("writes in the log that a guest changed, never the name or the phone", async () => {
    await h.as(
      "desk",
      `select $s.save_guest($1, 'Patience Nimely-Doe', '+231770000001', null, null, true)`,
      [guest],
    );
    const log = await h.raw<{ v: string }>(
      `select coalesce(before::text, '') || coalesce(after::text, '') as v from $s.audit_events
       where table_name in ('guests', 'bookings', 'booking_rooms')`,
    );
    expect(log.length).toBeGreaterThan(5);
    expect(log.filter((e) => /Nimely|770000001/.test(e.v))).toEqual([]);
    expect(log.some((e) => e.v.includes('"details_changed": true'))).toBe(true);
  });

  it("does not remove a room that somebody will sleep in", async () => {
    await book("desk", "Standard", "2027-10-01", "2027-10-02", { room: await h.roomId("102") });
    await expect(
      h.as("owner", `select $s.remove_room($1)`, [await h.roomId("102")]),
    ).rejects.toThrow("Room 102 is taken on some coming nights");
  });
});
