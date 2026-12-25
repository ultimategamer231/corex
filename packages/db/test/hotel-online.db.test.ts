// Corex Hotel, the booking page: free rooms and prices only (HOT-11), a booking opens only on
// the guest's phone or with a link that works once (HOT-18), and a room is never given twice,
// also not to the page (HOT-01).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, NOW, openHotel, race, type Row } from "./hotel-helpers.ts";

let h: Hotel;
let ids: Record<"Standard" | "Deluxe" | "Family", string>;
beforeAll(async () => {
  h = await openHotel("hot_online");
  ids = {
    Standard: await h.typeId("Standard"),
    Deluxe: await h.typeId("Deluxe"),
    Family: await h.typeId("Family"),
  };
}, 60_000);
afterAll(() => h.close());

const PAY_TO = "Mobile money +231 77 000 0000";
/** The Owner's settings; an empty number to pay to means that no deposit is asked for. */
const settings = (payTo: string | null = PAY_TO, types: string[] = Object.values(ids)) =>
  h.as("owner", `select $s.save_online(365, 30, 12, $1, 'Breakfast from 07:00', $2)`, [
    payTo,
    types,
  ]);
beforeEach(async () => {
  await h.clock(NOW);
  await settings();
  // Every test starts with an empty house.
  await h.raw(
    `with n as (delete from $s.room_nights), b as (update $s.bookings set hold_until = null)
     update $s.booking_rooms set status = 'cancelled' where status = 'booked'`,
  );
});

/** The server, which is the only one that may ask for the page. */
const page = <T = Row>(name: string, ...args: unknown[]) =>
  h
    .server<{ v: T }>(`select $s.${name}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as v`, args)
    .then((r) => r[0]?.v as T);
const phone = (n: number) => String(n).padStart(64, "a");
let turn = 0;
type Ask = {
  id?: string;
  device?: string;
  type?: keyof typeof ids;
  from?: string;
  until?: string;
  adults?: number;
  tel?: string;
  name?: string;
  reference?: string;
  currency?: string;
};
async function book(ask: Ask = {}) {
  turn += 1;
  const id = ask.id ?? crypto.randomUUID();
  const device = ask.device ?? phone(turn);
  const [row] = await h.server<{ v: string }>(
    `select $s.online_book($1, $2, $3, $4, $5, $6, 0, $7, $8, true, null, $9, $10) as v`,
    [
      id,
      device,
      ids[ask.type ?? "Standard"],
      ask.from ?? "2027-02-05",
      ask.until ?? "2027-02-07",
      ask.adults ?? 2,
      ask.name ?? "Joseph Mulbah",
      ask.tel ?? `+2317700${String(10000 + turn)}`,
      ask.reference ?? null,
      ask.reference ? (ask.currency ?? "USD") : null,
    ],
  );
  return { id, device, number: row?.v ?? "" };
}
const mine = (device: string) => page<Row[]>("online_mine", device);
const paymentOf = async (booking: string) =>
  (
    await h.raw<{ id: string; state: string; amount: string; currency: string; counts: string }>(
      `select p.id, p.state, p.amount_minor as amount, p.currency, p.counts_minor as counts
       from $s.bill_payments p join $s.bills b on b.id = p.bill_id
       where b.booking_id = $1 and p.kind = 'payment' order by p.taken_at desc, p.receipt desc`,
      [booking],
    )
  )[0];

describe("HOT-11: what the page shows", () => {
  const rooms = (from = "2027-02-05", until = "2027-02-07", adults = 2) =>
    page<Row[]>("online_rooms", from, until, adults, 0);

  it("has free types with the whole price and the first night, and nothing else", async () => {
    const list = await rooms();
    expect(list.map((r) => [r.name, r.total_minor, r.deposit_minor])).toEqual([
      ["Standard", 10_000, 5000],
      ["Deluxe", 14_400, 7200],
      ["Family", 19_000, 9500],
    ]);
    for (const room of list)
      expect(Object.keys(room).sort()).toEqual(
        [
          "deposit_lrd",
          "deposit_minor",
          "detail",
          "id",
          "left",
          "name",
          "sleeps",
          "total_minor",
        ].sort(),
      );
  });

  it("says how many are left only when it is three or fewer", async () => {
    await h.raw(
      `insert into $s.rooms (number, type_id, floor) select '10' || n, $1, 0 from generate_series(4, 5) n
       on conflict do nothing`,
      [ids.Standard],
    );
    const left = async () => (await rooms()).find((r) => r.name === "Standard")?.left;
    expect(await left()).toBeNull();
    await book();
    expect(await left()).toBeNull();
    await book();
    expect(await left()).toBe(3);
    await h.raw(`update $s.rooms set active = false where number in ('104', '105')`);
  });

  it("leaves out what is full, too small, or not for the page", async () => {
    await book({ type: "Family" });
    expect((await rooms()).map((r) => r.name)).toEqual(["Standard", "Deluxe"]);
    expect(await rooms("2027-02-05", "2027-02-07", 4)).toEqual([]);
    expect((await rooms("2027-02-08", "2027-02-09", 4)).map((r) => r.name)).toEqual(["Family"]);
    await settings(PAY_TO, [ids.Deluxe]);
    expect((await rooms()).map((r) => r.name)).toEqual(["Deluxe"]);
    await expect(book({ type: "Standard" })).rejects.toThrow("Choose a room");
  });

  it("never holds a guest, a room number or a number of rooms", async () => {
    const guest = await h.one(
      "desk",
      `$s.save_guest(null, 'Secret Person', '+231770999999', null, 'Wants quiet', true)`,
    );
    await h.one(
      "desk",
      `$s.add_booking(gen_random_uuid(), $1, '2027-02-05', '2027-02-07', false, $2::jsonb, 2, 0, 'desk', null, null, null)`,
      [guest, [{ type: ids.Deluxe }]],
    );
    const booked = await book();
    const all = JSON.stringify([
      await page("online_welcome"),
      await rooms(),
      await mine(booked.device),
    ]);
    for (const secret of ["Secret", "999999", "quiet", '"101"', '"201"', '"202"', "room_numbers"])
      expect(all).not.toContain(secret);
  });

  it("refuses days that make no sense, too far away or too long", async () => {
    await expect(rooms("2027-01-10", "2027-01-12")).rejects.toThrow("This day is over");
    await expect(rooms("2027-02-07", "2027-02-05")).rejects.toThrow("leaves before arriving");
    await expect(rooms("2028-01-16", "2028-01-17")).rejects.toThrow("up to 365 days ahead");
    await expect(rooms("2027-02-01", "2027-03-10")).rejects.toThrow("up to 30 nights");
    await expect(rooms("2027-02-01", "2027-02-02", 0)).rejects.toThrow("how many people");
  });

  it("is closed while the feature is off, and for everybody but the server", async () => {
    const waiting = await book();
    await h.as("owner", `select $s.set_feature('online_booking', false)`);
    expect(await page("online_welcome")).toMatchObject({ open: false, pay_to: null });
    // Who waits already can still pay and cancel.
    expect((await mine(waiting.device))[0]).toMatchObject({ pay_to: PAY_TO });
    await page("online_pay", waiting.device, waiting.id, "LATER-1", "USD");
    await page("online_cancel", waiting.device, waiting.id);
    await expect(rooms()).rejects.toThrow("switched off");
    await expect(book()).rejects.toThrow("switched off");
    await h.as("owner", `select $s.set_feature('online_booking', true)`);
    const calls = [
      "online_welcome()",
      "online_rooms('2027-02-05', '2027-02-07', 2, 0)",
      `online_mine('${phone(1)}')`,
      `online_cancel('${phone(1)}', gen_random_uuid())`,
      `online_pay('${phone(1)}', gen_random_uuid(), 'MP1234', 'USD')`,
      `online_open('${phone(1)}', '${phone(2)}')`,
      `online_link('${phone(1)}')`,
      "online_within_limit('a', 1, 1)",
    ];
    for (const who of EVERYBODY)
      for (const call of calls)
        await expect(h.as(who, `select $s.${call}`)).rejects.toThrow("permission denied");
  });
});

describe("HOT-01: against the booking page", () => {
  it("gives the last room to one of twelve: guests on their phones and the front desk", async () => {
    const guest = await h.one(
      "desk",
      `$s.save_guest(null, 'Patience Nimely', '+231770000001', null, null, true)`,
    );
    const desk = (who: "desk" | "manager") =>
      h.one(
        who,
        `$s.add_booking(gen_random_uuid(), $1, '2027-02-05', '2027-02-07', false, $2::jsonb, 2, 0, 'phone', null, null, null)`,
        [guest, [{ type: ids.Family }]],
      );
    const { won, why } = await race([
      ...Array.from({ length: 8 }, () => book({ type: "Family" })),
      desk("desk"),
      desk("manager"),
      desk("desk"),
      desk("manager"),
    ]);
    expect(won).toBe(1);
    expect(why.every((w) => w.includes("full on some of these nights"))).toBe(true);
  });

  it("makes one booking when the phone sends it again", async () => {
    const first = await book({ reference: "MP-AGAIN-1" });
    const again = await Promise.all([
      book({ ...first, reference: "MP-AGAIN-1" }),
      book({ ...first, reference: "MP-AGAIN-1" }),
    ]);
    expect(again.map((a) => a.number)).toEqual([first.number, first.number]);
    expect(await mine(first.device)).toHaveLength(1);
  });

  it("does not answer with somebody else's booking for a known id", async () => {
    const first = await book();
    await expect(book({ id: first.id, device: phone(999) })).rejects.toThrow();
  });
});

describe("deposits and rooms that nobody pays for", () => {
  it("holds the room for 12 hours, then gives it back by itself", async () => {
    const b = await book({ type: "Family" });
    expect((await mine(b.device))[0]).toMatchObject({
      status: "booked",
      deposit_minor: 9500,
      total_minor: 19_000,
      to_pay_minor: 19_000,
      hold_until: "2027-01-16T02:20:00+00:00",
    });
    await h.clock("2027-01-16 02:19");
    await expect(book({ type: "Family" })).rejects.toThrow("full");
    await h.clock("2027-01-16 02:21");
    await book({ type: "Family" });
    expect((await mine(b.device))[0]).toMatchObject({ status: "cancelled" });
  });

  it("counts the money only after somebody found it, and keeps the room until then", async () => {
    const b = await book({ reference: "CI270115.1512.A83" });
    expect(await paymentOf(b.id)).toMatchObject({ state: "to_check", amount: "5000" });
    expect((await mine(b.device))[0]).toMatchObject({ paid_minor: 0, to_check_minor: 5000 });
    await h.clock("2027-01-20 12:00");
    await h.as("desk", `select $s.catch_up()`);
    expect((await mine(b.device))[0]).toMatchObject({ status: "booked" });
    await h.as("desk", `select $s.check_payment($1, true)`, [(await paymentOf(b.id))?.id]);
    expect((await mine(b.device))[0]).toMatchObject({
      paid_minor: 5000,
      to_check_minor: 0,
      to_pay_minor: 5000,
      hold_until: null,
    });
  });

  it("uses a number once, however it is typed (HOT-06)", async () => {
    await book({ reference: "cw 270115.99" });
    await expect(book({ reference: "CW270115-99" })).rejects.toThrow("already used");
    const { won } = await race([
      book({ reference: "SAME-1" }),
      book({ reference: "same 1", type: "Deluxe" }),
    ]);
    expect(won).toBe(1);
  });

  it("asks again when the money is not there, three times at most", async () => {
    const b = await book({ reference: "FAKE-0" });
    for (const n of [1, 2, 3]) {
      await expect(page("online_pay", b.device, b.id, "OTHER-1", "USD")).rejects.toThrow(
        "still looking",
      );
      await h.as("desk", `select $s.check_payment($1, false)`, [(await paymentOf(b.id))?.id]);
      expect((await mine(b.device))[0]).toMatchObject({ not_found: true, status: "booked" });
      if (n < 3) await page("online_pay", b.device, b.id, `FAKE-${n}`, "USD");
    }
    await expect(page("online_pay", b.device, b.id, "FAKE-9", "USD")).rejects.toThrow(
      "three times",
    );
  });

  it("takes Liberian dollars at the rate of the moment, in whole dollars (HOT-04)", async () => {
    await expect(book({ reference: "LRD-0", currency: "LRD" })).rejects.toThrow(
      "in the money of the price",
    );
    await h.as("manager", `select $s.set_rate(190.55)`);
    const b = await book({ reference: "LRD-1", currency: "LRD" });
    expect(await paymentOf(b.id)).toMatchObject({
      amount: "952800",
      currency: "LRD",
      counts: "5000",
    });
    expect((await mine(b.device))[0]).toMatchObject({ deposit_lrd: 952_800 });
  });

  it("lets one phone hold two unpaid bookings, by its secret and by its number", async () => {
    const device = phone(500);
    const tel = "+231770500500";
    await book({ device, tel });
    await book({ device, tel, type: "Deluxe" });
    await expect(book({ device, tel: "+231770500501" })).rejects.toThrow("two bookings");
    await expect(book({ device: phone(501), tel })).rejects.toThrow("two bookings");
    // Paid ones do not count.
    const [first] = await mine(device);
    await page("online_pay", device, first?.id, "PAID-500", "USD");
    await h.as("desk", `select $s.check_payment($1, true)`, [
      (await paymentOf(String(first?.id)))?.id,
    ]);
    await book({ device, tel });
  });

  it("never lets unpaid bookings from the page fill the whole house", async () => {
    for (let i = 0; i < 4; i += 1)
      await book({ from: `2027-03-0${i + 1}`, until: `2027-03-0${i + 2}` });
    await expect(book({ type: "Family" })).rejects.toThrow("Many people are booking");
  });

  it("books at once when the hotel asks for no deposit", async () => {
    await settings(null);
    const b = await book();
    expect((await mine(b.device))[0]).toMatchObject({ hold_until: null, status: "booked" });
    await expect(page("online_pay", b.device, b.id, "NOT-ASKED", "USD")).rejects.toThrow(
      "does not wait for a deposit",
    );
  });

  it("does not let the Owner switch the deposit off while somebody waits", async () => {
    await book();
    await expect(h.as("owner", `select $s.set_feature('booking_deposit', false)`)).rejects.toThrow(
      "One booking still waits for the deposit",
    );
  });
});

describe("cancelling on the phone", () => {
  const paid = async (ask: Ask) => {
    const b = await book(ask);
    await h.as("desk", `select $s.check_payment($1, true)`, [(await paymentOf(b.id))?.id]);
    return b;
  };

  it("is free until two days before: the money goes back through two people", async () => {
    const b = await paid({ reference: "FREE-1" });
    await h.clock("2027-02-03 20:00");
    expect((await mine(b.device))[0]).toMatchObject({ free_now: true, free_until: "2027-02-03" });
    await page("online_cancel", b.device, b.id);
    expect((await mine(b.device))[0]).toMatchObject({ status: "cancelled", back_minor: 5000 });
    await expect(page("online_cancel", b.device, b.id)).rejects.toThrow("This booking is over");
  });

  it("keeps the deposit later", async () => {
    const b = await paid({ reference: "LATE-1" });
    await h.clock("2027-02-04 09:00");
    expect((await mine(b.device))[0]).toMatchObject({ free_now: false });
    await page("online_cancel", b.device, b.id);
    expect((await mine(b.device))[0]).toMatchObject({ status: "cancelled", back_minor: 0 });
  });

  it("keeps it also when the money is found only after the guest cancelled", async () => {
    const b = await book({ reference: "LATE-2" });
    await h.clock("2027-02-04 09:00");
    await page("online_cancel", b.device, b.id);
    await h.as("desk", `select $s.check_payment($1, true)`, [(await paymentOf(b.id))?.id]);
    expect((await mine(b.device))[0]).toMatchObject({ paid_minor: 5000, back_minor: 0 });
  });

  it("frees the room for the next guest at once", async () => {
    const b = await book({ type: "Family" });
    await page("online_cancel", b.device, b.id);
    await book({ type: "Family" });
  });
});

describe("HOT-18: who opens a booking", () => {
  const link = (n: number) => String(n).padStart(64, "f");
  const give = (booking: string, hash: string, who: "desk" | "house" = "desk") =>
    h.as(who, `select $s.make_guest_link($1, $2)`, [booking, hash]);

  it("needs the phone: a number, a phone number or an id opens nothing", async () => {
    const b = await book({ tel: "+231770600600" });
    for (const guess of [phone(601), b.number, "+231770600600", b.id])
      expect(await mine(guess)).toEqual([]);
    await expect(page("online_cancel", phone(601), b.id)).rejects.toThrow("not on this phone");
    await expect(page("online_pay", phone(601), b.id, "MP-601", "USD")).rejects.toThrow(
      "not on this phone",
    );
    // Somebody else who types the same number sees only their own booking.
    const other = await book({ tel: "+231770600600", type: "Deluxe" });
    expect((await mine(other.device)).map((m) => m.number)).toEqual([other.number]);
  });

  it("lets a link work once, and the old phone no longer opens it", async () => {
    const b = await book();
    await give(b.id, link(1));
    expect(await page("online_link", link(1))).toBe(true);
    const { won } = await race([
      h.server(`select $s.online_open($1, $2)`, [link(1), phone(701)]),
      h.server(`select $s.online_open($1, $2)`, [link(1), phone(702)]),
    ]);
    expect(won).toBe(1);
    expect(await page("online_link", link(1))).toBe(false);
    expect(await mine(b.device)).toEqual([]);
    expect([...(await mine(phone(701))), ...(await mine(phone(702)))]).toHaveLength(1);
    await expect(page("online_open", link(1), phone(703))).rejects.toThrow("already used");
  });

  it("ends a link after seven days, and when a newer one is made", async () => {
    const b = await book({ reference: "LINK-7" });
    await give(b.id, link(2));
    await give(b.id, link(3));
    expect(await page("online_link", link(2))).toBe(false);
    expect(await page("online_link", link(3))).toBe(true);
    await h.clock("2027-01-22 14:21");
    await expect(page("online_open", link(3), phone(710))).rejects.toThrow("too old");
  });

  it("is made by the front desk only, and nobody reads the hashes", async () => {
    const b = await book();
    await expect(give(b.id, link(4), "house")).rejects.toThrow("with your role");
    for (const who of EVERYBODY)
      for (const table of ["guest_phones", "guest_links", "online_tries"])
        await expect(h.as(who, `select * from $s.${table}`)).rejects.toThrow("permission denied");
  });
});

describe("the front desk afterwards", () => {
  it("puts a guest who was here before together with the new booking", async () => {
    const known = await h.one<string>(
      "desk",
      `$s.save_guest(null, 'Joseph K. Mulbah', '+231770800800', null, null, true)`,
    );
    const stranger = await h.one<string>(
      "desk",
      `$s.save_guest(null, 'Somebody Else', '+231770800801', null, null, true)`,
    );
    const b = await book({ tel: "+231770800800" });
    await expect(h.as("desk", `select $s.same_guest($1, $2)`, [b.id, stranger])).rejects.toThrow(
      "same phone number",
    );
    await expect(h.as("house", `select $s.same_guest($1, $2)`, [b.id, known])).rejects.toThrow(
      "with your role",
    );
    await h.as("desk", `select $s.same_guest($1, $2)`, [b.id, known]);
    expect(await h.raw(`select name from $s.guests where phone = '+231770800800'`)).toEqual([
      { name: "Joseph K. Mulbah" },
    ]);
  });

  it("lets only the Owner change what the page offers", async () => {
    for (const who of ["manager", "desk", "house", "bar"] as const)
      await expect(
        h.as(who, `select $s.save_online(10, 10, 10, null, null, '{}')`),
      ).rejects.toThrow("with your role");
  });

  it("counts tries, and stops at the limit", async () => {
    const ok = await Promise.all(
      Array.from({ length: 6 }, () => page<boolean>("online_within_limit", "key", 4, 600)),
    );
    expect(ok.filter(Boolean)).toHaveLength(4);
  });
});
