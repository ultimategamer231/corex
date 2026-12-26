// Corex Hotel: company accounts, with agreed prices and one invoice for each month (H9; HOT-02,
// HOT-03, HOT-05, HOT-06, HOT-07, HOT-08 and HOT-10).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  EVERYBODY,
  type Hotel,
  NOW,
  openHotel,
  type Person,
  race as all,
} from "./hotel-helpers.ts";

let h: Hotel;
let company = "";
let laundry = "";
let guest = "";
let menu: Record<string, string> = {};
const NAME = "Naomi Reeves";

beforeAll(async () => {
  h = await openHotel("hot_firm");
  await h.as("manager", `select $s.set_rate(190)`);
  await h.as("owner", `select $s.save_extra(null, 'Laundry', 500)`);
  await h.as("owner", `select $s.save_extra(null, 'Airport taxi', 2500)`);
  laundry = await only(`select id as v from $s.extras where name = 'Laundry'`);
  menu = {};
  for (const [part, name, price] of [
    ["Mains", "Palm butter", 1500],
    ["Beer", "Club beer", 400],
  ] as const) {
    menu[name] = crypto.randomUUID();
    await h.as("owner", `select $s.save_menu_item($1, $2, $3, $4)`, [
      menu[name],
      part,
      name,
      price,
    ]);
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
    ])
      await tx.unsafe(query.replaceAll("$s", h.s));
  });
  company = await firm();
  guest = await person(NAME);
  await allow(company, guest);
});

/** The same thing `n` times at the same moment; every one has to work. */
async function race(n: number, run: () => Promise<unknown>) {
  expect((await all(Array.from({ length: n }, run))).why).toEqual([]);
}
const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;
let count = 0;
/** A new company that pays the room, meals up to US$20 a day without beer, and laundry. */
async function firm(pays: { room?: boolean; food?: number | null } = {}) {
  const id = await h.one<string>(
    "manager",
    `$s.save_company(null, $1, 'Ruth Kollie', null, null, 'Sinkor', null, 30)`,
    [`Rivercess Water ${++count}`],
  );
  await h.as("manager", `select $s.save_company_pays($1, $2, $3, $4, '{Beer}', $5)`, [
    id,
    pays.room ?? true,
    pays.food !== null,
    pays.food ?? 2000,
    [laundry],
  ]);
  await h.as("owner", `select $s.save_company_price($1, $2, 6000, null)`, [
    id,
    await h.typeId("Deluxe"),
  ]);
  return id;
}
const person = (name: string) =>
  h.one<string>("desk", `$s.save_guest(null, $1, null, null, null, false)`, [name]);
const allow = (firmId: string, who: string, may = true) =>
  h.as("manager", `select $s.set_company_guest($1, $2, $3)`, [firmId, who, may]);
/** In room 201 from today, for the company unless said otherwise. */
async function stay(
  o: { until?: string; who?: string; firm?: string | null; room?: string; by?: Person } = {},
) {
  const booking = crypto.randomUUID();
  await h.one(o.by ?? "desk", `$s.walk_in($1, $2, $3, false, $4::jsonb, 1, 0, null, $5)`, [
    booking,
    o.who ?? guest,
    o.until ?? "2027-01-18",
    [{ room: await h.roomId(o.room ?? "201") }],
    o.firm === undefined ? company : o.firm,
  ]);
  const room = await only(`select id as v from $s.booking_rooms where booking_id = $1`, [booking]);
  const bill = await only(`select id as v from $s.bills where booking_id = $1`, [booking]);
  return { booking, room, bill };
}
const total = (bill: string) =>
  only<string>(`select charged + discounts as v from $s.bill_state($1)`, [bill]).then(Number);
const open = (bill: string) =>
  only<string>(`select balance as v from $s.bill_state($1)`, [bill]).then(Number);
const invoice = (month = "2027-01-01", of = company) =>
  only(`select id as v from $s.bills where company_id = $1 and month = $2`, [of, month]);
const catchUp = () => h.as("desk", `select $s.catch_up()`);
async function eat(room: string, lines: [string, number][]) {
  const id = crypto.randomUUID();
  await h.one("bar", `$s.save_order($1, 'Table 4', $2::jsonb)`, [
    id,
    lines.map(([name, n]) => ({ id: crypto.randomUUID(), item: menu[name], count: n })),
  ]);
  return h.one("bar", `$s.order_to_room($1, $2)`, [id, room]);
}
const pay = (
  amount: number,
  o: { id?: string; ref?: string; currency?: string; who?: Person; seen?: boolean } = {},
) =>
  h.one<string>(o.who ?? "desk", `$s.pay_company($1, $2, $3, $4, $5, $6, $7)`, [
    o.id ?? crypto.randomUUID(),
    company,
    o.ref ? "bank" : "cash",
    o.currency ?? "USD",
    amount,
    o.ref ?? null,
    o.seen ?? true,
  ]);
const send = (bill: string, who: Person = "manager") =>
  h.as(who, `select $s.send_invoice($1)`, [bill]);

describe("agreed prices (HOT-02)", () => {
  it("counts for the company and for nobody else", async () => {
    const offers = (firmId: string | null) =>
      h.as<{ name: string; total_minor: string }>(
        "desk",
        `select name, total_minor from $s.offers('2027-01-15', '2027-01-18', false, $1)`,
        [firmId],
      );
    const of = (rows: { name: string; total_minor: string }[], name: string) =>
      Number(rows.find((r) => r.name === name)?.total_minor);
    const list = await offers(null);
    const agreed = await offers(company);
    expect(of(agreed, "Deluxe")).toBe(18_000);
    expect(of(list, "Deluxe")).toBeGreaterThan(19_500);
    expect(of(agreed, "Standard")).toBe(of(list, "Standard"));
  });

  it("stays when the agreed price changes, and ends on its last day", async () => {
    const { room, booking } = await stay();
    const deluxe = await h.typeId("Deluxe");
    const prices = () =>
      h
        .raw<{ price_minor: string }>(
          `select price_minor from $s.booking_nights where booking_room_id = $1 order by night`,
          [room],
        )
        .then((r) => r.map((x) => Number(x.price_minor)));
    expect(await prices()).toEqual([6000, 6000, 6000]);
    await h.as("owner", `select $s.save_company_price($1, $2, 7000, '2027-01-19')`, [
      company,
      deluxe,
    ]);
    await h.as("desk", `select $s.change_dates($1, '2027-01-15', '2027-01-21')`, [room]);
    // 18 and 19 January at the new price, then the list again.
    expect(await prices()).toEqual([6000, 6000, 6000, 7000, 7000, 6500]);
    await h.as("owner", `select $s.save_company_price($1, $2, null, null)`, [company, deluxe]);
    expect(await prices()).toEqual([6000, 6000, 6000, 7000, 7000, 6500]);
    expect(await only(`select company_id as v from $s.bookings where id = $1`, [booking])).toBe(
      company,
    );
  });

  it("only the Owner sets it", async () => {
    const deluxe = await h.typeId("Deluxe");
    for (const who of EVERYBODY.filter((p) => !p.startsWith("owner")))
      await expect(
        h.as(who, `select $s.save_company_price($1, $2, 1, null)`, [company, deluxe]),
      ).rejects.toThrow("You cannot do this with your role.");
  });
});

describe("who may stay", () => {
  it("a stranger pays their own bill until the company says yes", async () => {
    const stranger = await person("Trokon Blay");
    await expect(stay({ who: stranger })).rejects.toThrow(
      "Trokon Blay is not on the list of Rivercess Water",
    );
    const { booking, bill, room } = await stay({ who: stranger, firm: null });
    const first = await total(bill);
    expect(first).toBeGreaterThan(6000);
    const set = (to: string | null) =>
      h.as("desk", `select $s.set_booking_company($1, $2)`, [booking, to]);
    await expect(set(company)).rejects.toThrow("is not on the list");
    await allow(company, stranger);
    await set(company);
    // What is on the bill stays with the guest; the next nights are the company's.
    await h.clock("2027-01-16 20:00");
    await catchUp();
    expect(await total(bill)).toBe(first);
    expect(await total(await invoice())).toBe(6000);
    await set(null);
    await h.clock("2027-01-17 20:00");
    await catchUp();
    expect(await total(bill)).toBe(first + 6500);
    expect(await total(await invoice())).toBe(6000);
    expect(room).toBeTruthy();
  });

  it("looks at every name in the booking", async () => {
    const { room, booking } = await stay();
    const rename = (name: string) =>
      h.as("desk", `select $s.save_room_guest($1, $2)`, [room, name]);
    await expect(rename("Somebody Else")).rejects.toThrow("Somebody Else is not on the list");
    await allow(company, await person("Yei Gonleh"));
    await rename("yei gonleh");
    await expect(
      h.as(
        "desk",
        `select $s.add_room_to_booking($1, '2027-01-15', '2027-01-16', $2, null, 'A Friend')`,
        [booking, await h.typeId("Standard")],
      ),
    ).rejects.toThrow("A Friend is not on the list");
  });

  it("a guest who was taken off the list stays until leaving", async () => {
    const { room } = await stay();
    await allow(company, guest, false);
    await h.as("desk", `select $s.change_dates($1, '2027-01-15', '2027-01-19')`, [room]);
    await expect(stay({ room: "202" })).rejects.toThrow("is not on the list");
  });

  it("the same guest twice becomes one, also on the list", async () => {
    const made = async () =>
      h.one<string>("desk", `$s.save_guest(null, 'Twice Here', '+231770000099', null, null, true)`);
    const [first, second] = [await made(), await made()];
    await allow(company, second);
    const { booking } = await stay({ who: second });
    await h.as("desk", `select $s.same_guest($1, $2)`, [booking, first]);
    expect(
      await h.raw(
        `select guest_id from $s.company_guests where company_id = $1 and guest_id = any ($2)`,
        [company, [first, second]],
      ),
    ).toEqual([{ guest_id: first }]);
  });
});

describe("what the company pays", () => {
  it("never reaches the bill of the guest, who leaves without paying (HOT-08)", async () => {
    const { bill, room } = await stay();
    await h.as("desk", `select $s.add_extra(null, $1, $2, 2, null, null)`, [bill, laundry]);
    await h.clock("2027-01-18 10:00");
    await catchUp();
    expect(await total(bill)).toBe(0);
    expect(await total(await invoice())).toBe(3 * 6000 + 1000);
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [room]);
    const [line] = await h.raw(
      `select booking_id, what from $s.bill_lines where bill_id = $1 and kind = 'extra'`,
      [await invoice()],
    );
    expect(line).toMatchObject({ what: "2 x Laundry" });
  });

  it("other extras are for the guest", async () => {
    const { bill, room } = await stay({ until: "2027-01-16" });
    await h.as("desk", `select $s.add_extra(null, $1, null, 1, 'A broken glass', 300)`, [bill]);
    await h.clock("2027-01-16 10:00");
    expect(await total(bill)).toBe(300);
    await expect(h.as("desk", `select $s.check_out($1, null, null, null)`, [room])).rejects.toThrow(
      "US$3.00 is not paid",
    );
  });

  it("meals up to the amount for one day, without the beer", async () => {
    const { bill, room } = await stay();
    expect(
      await eat(room, [
        ["Palm butter", 1],
        ["Club beer", 2],
      ]),
    ).toBe("201");
    // US$15 for the company, US$8 of beer for the guest.
    expect(await total(bill)).toBe(800);
    await eat(room, [["Palm butter", 1]]);
    // US$5 were left of the day; the guest pays the other ten.
    expect(await total(bill)).toBe(1800);
    expect(await total(await invoice())).toBe(6000 + 2000);
    await h.clock("2027-01-16 13:00");
    await eat(room, [["Palm butter", 1]]);
    expect(await total(bill)).toBe(1800);
    expect(
      await h.raw(
        `select what, amount_minor::int from $s.bill_lines where bill_id = $1 order by created_at, amount_minor`,
        [bill],
      ),
    ).toEqual([
      { what: "2 x Club beer", amount_minor: 800 },
      { what: "Palm butter, the rest", amount_minor: 1000 },
    ]);
  });

  it("two orders at the same moment share one amount for the day", async () => {
    const { bill, room } = await stay();
    await race(6, () => eat(room, [["Palm butter", 1]]));
    expect(await total(await invoice())).toBe(6000 + 2000);
    expect(await total(bill)).toBe(6 * 1500 - 2000);
  });

  it("a late check-out goes where the room goes", async () => {
    const { bill, room } = await stay({ until: "2027-01-16" });
    await h.clock("2027-01-16 14:00");
    await h.as("desk", `select $s.charge_late($1)`, [room]);
    await h.as("desk", `select $s.charge_late($1)`, [room]);
    expect(await total(bill)).toBe(0);
    expect(await total(await invoice())).toBe(6000 + 3000);
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [room]);
  });

  it("changes only what comes afterwards", async () => {
    const { bill } = await stay();
    await h.clock("2027-01-16 20:00");
    // Nobody opened the system since yesterday: that night is still the company's.
    await h.as("manager", `select $s.save_company_pays($1, false, false, null, null, null)`, [
      company,
    ]);
    await h.clock("2027-01-17 20:00");
    await catchUp();
    expect(await total(await invoice())).toBe(12_000);
    expect(await total(bill)).toBe(6000);
  });

  it("the bill of the guest does not promise nights the company pays", async () => {
    const { bill } = await stay();
    const coming = (id: string) =>
      only<string>(`select coming_minor as v from $s.bill_list where id = $1`, [id]).then(Number);
    expect(await coming(bill)).toBe(0);
    const own = await stay({ firm: null, room: "202" });
    expect(await coming(own.bill)).toBeGreaterThan(0);
  });
});

describe("one invoice for each month", () => {
  it("a stay over the end of the month is on two of them, each night once (HOT-03)", async () => {
    await h.clock("2027-01-30 14:20");
    await stay({ until: "2027-02-02" });
    await h.clock("2027-02-02 09:00");
    await race(20, () => catchUp());
    expect(await total(await invoice("2027-01-01"))).toBe(12_000);
    expect(await total(await invoice("2027-02-01"))).toBe(6000);
  });

  it("is sent when the month is over, and nothing new goes on it", async () => {
    await h.clock("2027-01-30 14:20");
    const { bill } = await stay({ until: "2027-02-03" });
    const january = await invoice("2027-01-01");
    await expect(send(january)).rejects.toThrow("January 2027 is not over yet");
    await h.clock("2027-02-01 09:00");
    // The night of the 31st is not on it yet: sending counts it first.
    await send(january);
    expect(await total(january)).toBe(12_000);
    expect(
      await h.raw(`select due::text, sent_by is not null as sent from $s.bills where id = $1`, [
        january,
      ]),
    ).toEqual([{ due: "2027-03-03", sent: true }]);
    await expect(
      h.as("manager", `select $s.add_extra(null, $1, null, 1, 'Something', 100)`, [january]),
    ).rejects.toThrow("already sent");
    await h.as("desk", `select $s.add_extra(null, $1, $2, 1, null, null)`, [bill, laundry]);
    expect(await total(january)).toBe(12_000);
    expect(await total(await invoice("2027-02-01"))).toBe(500);
  });

  it("a night that is counted after sending goes on the next invoice", async () => {
    await h.clock("2027-01-30 14:20");
    const { room } = await stay({ until: "2027-02-01" });
    await h.clock("2027-02-01 09:00");
    const january = await invoice("2027-01-01");
    await send(january);
    await h.as(
      "owner",
      `select $s.cancel_line(null, (select id from $s.bill_lines where bill_id = $1 and night = '2027-01-31'), 'Wrong')`,
      [january],
    );
    expect(await total(january)).toBe(6000);
    // It was taken back on the paper it was on, and does not return by itself.
    await catchUp();
    expect(await invoice("2027-02-01")).toBeUndefined();
    expect(room).toBeTruthy();
  });

  it("charging and sending at the same moment loses nothing", async () => {
    await h.clock("2027-01-31 14:20");
    const { bill } = await stay({ until: "2027-02-05" });
    const january = await invoice("2027-01-01");
    await h.clock("2027-02-01 09:00");
    await Promise.all([
      send(january),
      race(5, () =>
        h.as("desk", `select $s.add_extra(null, $1, $2, 1, null, null)`, [bill, laundry]),
      ),
    ]);
    expect((await total(january)) + (await total(await invoice("2027-02-01")))).toBe(6000 + 2500);
  });

  it("first guests of two rooms at once make one invoice", async () => {
    await allow(company, await person("Yei Gonleh"));
    const yei = await person("Yei Two");
    await allow(company, yei);
    await Promise.all([stay({ room: "201" }), stay({ room: "202", who: yei })]);
    expect(await total(await invoice())).toBe(12_000);
  });
});

describe("the company pays", () => {
  /** Two sent invoices: US$120 for January, US$60 for February. */
  async function twoMonths() {
    await h.clock("2027-01-30 14:20");
    const { room } = await stay({ until: "2027-02-02" });
    await h.clock("2027-02-02 09:00");
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [room]);
    await h.clock("2027-03-01 09:00");
    const bills = [await invoice("2027-01-01"), await invoice("2027-02-01")] as const;
    for (const b of bills) await send(b);
    return bills;
  }

  it("one payment for the oldest invoice first, with one reference (HOT-06)", async () => {
    const [january, february] = await twoMonths();
    const id = crypto.randomUUID();
    const first = await pay(15_000, { id, ref: "BT 4471", seen: false });
    expect(await pay(15_000, { id, ref: "BT 4471", seen: false })).toBe(first);
    expect([await open(january), await open(february)]).toEqual([12_000, 6000]);
    await expect(pay(100, { ref: "bt-4471" })).rejects.toThrow("already used");
    const [whole] = await h.raw(
      `select whole_minor::int, amount_minor::int from $s.bill_payments where id = $1`,
      [id],
    );
    expect(whole).toEqual({ whole_minor: 15_000, amount_minor: 12_000 });
    // Whoever finds it finds all of it, from whichever invoice.
    const part = await only(`select id as v from $s.bill_payments where part_of = $1`, [id]);
    await h.as("desk", `select $s.check_payment($1, true)`, [part]);
    expect([await open(january), await open(february)]).toEqual([0, 3000]);
    // And taking it back takes all of it back, by somebody else.
    await expect(
      h.as("desk", `select $s.correct_payment($1, 'Wrong company')`, [part]),
    ).rejects.toThrow("You cannot do this with your role.");
    await h.as("manager", `select $s.correct_payment($1, 'Wrong company')`, [part]);
    expect([await open(january), await open(february)]).toEqual([12_000, 6000]);
    await pay(100, { ref: "BT4471" });
  });

  it("Liberian dollars, to the cent (HOT-04)", async () => {
    const [january, february] = await twoMonths();
    await pay(120 * 19_000 + 60 * 19_000, { currency: "LRD" });
    expect([await open(january), await open(february)]).toEqual([0, 0]);
    expect(
      await only<string>(
        `select sum(amount_minor) as v from $s.bill_payments where bill_id = any ($1)`,
        [[january, february]],
      ),
    ).toBe(String(180 * 19_000));
  });

  it("two payments at the same moment do not pay the same invoice twice", async () => {
    const [january, february] = await twoMonths();
    await race(3, () => pay(6000));
    expect([await open(january), await open(february)]).toEqual([0, 0]);
  });

  it("what is too much waits for the next invoice", async () => {
    const [january, february] = await twoMonths();
    await pay(20_000);
    expect([await open(january), await open(february)]).toEqual([0, -2000]);
    const [row] = await h.raw(`select owed_minor::int, late from $s.company_list where id = $1`, [
      company,
    ]);
    expect(row).toEqual({ owed_minor: -2000, late: 0 });
    // Before the first invoice it is the start of this month's.
    company = await firm();
    await pay(5000);
    expect(await open(await invoice("2027-03-01"))).toBe(-5000);
  });

  it("says who is late", async () => {
    await twoMonths();
    const late = () =>
      only<number>(`select late as v from $s.company_list where id = $1`, [company]);
    expect(await late()).toBe(0);
    await h.clock("2027-04-01 09:00");
    expect(await late()).toBe(2);
    await pay(12_000);
    expect(await late()).toBe(1);
  });

  it("a discount on a whole month is for the office (HOT-16)", async () => {
    const [january] = await twoMonths();
    await expect(
      h.as("desk", `select $s.give_discount(null, $1, 100, 'Please')`, [january]),
    ).rejects.toThrow("You cannot do this with your role.");
    await h.as("manager", `select $s.give_discount(null, $1, 100, 'A good customer')`, [january]);
    expect(await total(january)).toBe(11_900);
  });
});

describe("who may do what (HOT-10)", () => {
  it("housekeepers and the restaurant see nothing of it", async () => {
    await stay();
    for (const who of ["house", "bar"] as const)
      for (const table of [
        "companies",
        "company_guests",
        "company_prices",
        "company_list",
        "company_invoices",
      ])
        expect(await h.as(who, `select * from $s.${table}`)).toEqual([]);
    for (const table of ["companies", "company_list", "company_invoices"])
      expect((await h.as("desk", `select * from $s.${table}`)).length).toBeGreaterThan(0);
    for (const who of ["house", "bar"] as const)
      await expect(h.as(who, `select * from $s.company_stays($1)`, [company])).rejects.toThrow(
        "You cannot do this with your role.",
      );
  });

  it("the front desk books and takes money, the office does the rest", async () => {
    await stay();
    const bill = await invoice();
    for (const who of ["desk", "house", "bar"] as const)
      for (const call of [
        `$s.save_company(null, 'My friends', null, null, null, null, null, 30)`,
        `$s.save_company_pays('${company}', true, true, null, null, null)`,
        `$s.set_company_guest('${company}', '${guest}', true)`,
        `$s.close_company('${company}')`,
        `$s.send_invoice('${bill}')`,
      ])
        await expect(h.as(who, `select ${call}`), `${who} ${call}`).rejects.toThrow(
          "You cannot do this with your role.",
        );
    for (const who of ["house", "bar"] as const)
      for (const call of [
        `$s.set_booking_company('${crypto.randomUUID()}', '${company}')`,
        `$s.pay_company('${crypto.randomUUID()}', '${company}', 'cash', 'USD', 100, null, true)`,
      ])
        await expect(h.as(who, `select ${call}`)).rejects.toThrow(
          "You cannot do this with your role.",
        );
    for (const call of [`$s.company_bill('${company}', '2027-01-15')`, `$s.food_today('${guest}')`])
      await expect(h.as("owner", `select ${call}`)).rejects.toThrow("permission denied");
  });

  it("the restaurant does not hear who pays", async () => {
    const { room } = await stay();
    const answer = JSON.stringify(await h.as("bar", `select * from $s.signing_rooms()`));
    expect(answer).toContain("Reeves");
    expect(answer).not.toContain("Rivercess");
    expect(await eat(room, [["Palm butter", 1]])).toBe("201");
    expect(await h.as("bar", `select * from $s.bill_lines where booking_id is not null`)).toEqual(
      [],
    );
  });

  it("an account closes, and the feature goes off, when everything is settled", async () => {
    const { room } = await stay({ until: "2027-01-16" });
    const close = () => h.as("manager", `select $s.close_company($1)`, [company]);
    await expect(close()).rejects.toThrow("are here or have a booking");
    await h.clock("2027-01-16 10:00");
    await h.as("desk", `select $s.check_out($1, null, null, null)`, [room]);
    await expect(close()).rejects.toThrow("has not paid everything yet");
    await expect(h.as("owner", `select $s.set_feature('companies', false)`)).rejects.toThrow(
      "Finish that first.",
    );
    await pay(6000);
    await close();
    await expect(stay()).rejects.toThrow("has no account any more");
  });

  it("the log keeps no names of people", async () => {
    expect(
      await only<number>(
        `select count(*)::int as v from $s.audit_events
         where table_name = 'companies' and (before::text || coalesce(after::text, '') ilike '%Kollie%' or after::text ilike '%Kollie%')`,
      ),
    ).toBe(0);
  });
});
