// Corex Hotel: halls and events (H10; HOT-14, and HOT-02, HOT-05, HOT-07, HOT-08 and HOT-10 for halls).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  EVERYBODY,
  FEATURES,
  type Hotel,
  NOW,
  openHotel,
  type Person,
  race,
} from "./hotel-helpers.ts";

let h: Hotel;
let garden = "";
let small = "";
let buffet = "";
let sound = "";
let guest = "";

const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

beforeAll(async () => {
  h = await openHotel("hot_hall");
  await h.as("manager", `select $s.set_rate(190)`);
  garden = crypto.randomUUID();
  small = crypto.randomUUID();
  buffet = crypto.randomUUID();
  sound = crypto.randomUUID();
  await h.as("owner", `select $s.save_hall($1, 'Garden Hall', 200, 6000, 50000, 5000)`, [garden]);
  await h.as("owner", `select $s.save_hall($1, 'Small Hall', 40, 2500, null, 0)`, [small]);
  await h.as("owner", `select $s.save_event_package($1, 'Buffet', true, 1200)`, [buffet]);
  await h.as("owner", `select $s.save_event_package($1, 'Sound system', false, 7500)`, [sound]);
  guest = await h.one(
    "desk",
    `$s.save_guest(null, 'Musu Zinnah', '+231770000111', null, null, false)`,
  );
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  await h.clock(NOW);
  await h.sql.begin(async (tx) => {
    for (const query of [
      `delete from $s.hall_times`,
      `update $s.events set status = 'cancelled', ended_at = now() where status = 'booked'`,
    ])
      await tx.unsafe(query.replaceAll("$s", h.s));
  });
});

type Event = {
  id?: string;
  name?: string;
  who?: string;
  company?: string | null;
  hall?: string;
  setup?: string;
  from?: string;
  to?: string;
  clear?: string;
  by?: "hour" | "day";
  people?: number;
  packages?: { id: string; count?: number }[];
  hold?: number | null;
  payBy?: string;
  as?: Person;
};
/** A wedding in the Garden Hall on Saturday, 12:00 to 22:00, with half a day around it. */
async function event(o: Event = {}) {
  const id = o.id ?? crypto.randomUUID();
  const from = o.from ?? "2027-01-23 12:00";
  const to = o.to ?? "2027-01-23 22:00";
  await h.as(
    o.as ?? "desk",
    `select $s.save_event($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, null, null, $13, null, $14)`,
    [
      id,
      o.name ?? "Zinnah wedding",
      o.who ?? guest,
      o.company ?? null,
      o.hall ?? garden,
      o.setup ?? null,
      from,
      to,
      o.clear ?? null,
      o.by ?? "hour",
      o.people ?? 100,
      o.packages ?? [],
      o.payBy ?? null,
      o.hold ?? null,
    ],
  );
  const bill = await only(`select id as v from $s.bills where event_id = $1`, [id]);
  return { id, bill };
}
const cost = (id: string) =>
  only<string>(`select total_minor as v from $s.event_list where id = $1`, [id]).then(Number);
const lines = (id: string) =>
  h.raw<{ what: string; amount_minor: string }>(
    `select what, amount_minor from $s.bill_lines l where event_id = $1 and reverses_id is null
       and not exists (select 1 from $s.bill_lines r where r.reverses_id = l.id) order by created_at, amount_minor desc`,
    [id],
  );
const state = async (id: string) =>
  (await h.as<{ v: string }>("desk", `select state as v from $s.event_list where id = $1`, [id]))[0]
    ?.v;
const payCash = (bill: string, amount: number, who: Person = "desk") =>
  h.as(who, `select $s.take_payment($1, $2, 'cash', 'USD', $3, null, true)`, [
    crypto.randomUUID(),
    bill,
    amount,
  ]);

describe("a hall is never booked twice (HOT-14)", () => {
  it("refuses every kind of overlap, with setting up and clearing", async () => {
    await event({ setup: "2027-01-22 18:00", clear: "2027-01-23 24:00".replace("24:00", "23:30") });
    const other = (from: string, to: string, more: Event = {}) =>
      event({ name: "Another", from, to, ...more });
    // Inside, around, over the start, over the end, and only in the time for setting up.
    for (const [from, to] of [
      ["2027-01-23 14:00", "2027-01-23 15:00"],
      ["2027-01-22 08:00", "2027-01-24 20:00"],
      ["2027-01-23 10:00", "2027-01-23 13:00"],
      ["2027-01-23 21:30", "2027-01-24 02:00"],
      ["2027-01-22 17:00", "2027-01-22 18:30"],
      ["2027-01-23 23:00", "2027-01-24 02:00"],
    ] as const)
      await expect(other(from, to)).rejects.toThrow(
        /^Garden Hall is not free then: Zinnah wedding, with setting up and clearing Fri 22 Jan, 18:00 to Sat 23 Jan, 23:30\.$/,
      );
    // Its own setting up may not run into the other one either.
    await expect(
      other("2027-01-24 08:00", "2027-01-24 10:00", { setup: "2027-01-23 20:00" }),
    ).rejects.toThrow(/not free/);
    // One after the other, touching, and another hall at the same time.
    await other("2027-01-22 10:00", "2027-01-22 18:00");
    await other("2027-01-23 23:30", "2027-01-24 02:00");
    await other("2027-01-23 12:00", "2027-01-23 22:00", { hall: small, people: 20 });
  });

  it("gives the hall to one of ten people who press at the same moment", async () => {
    const people: Person[] = ["owner", "manager", "desk", "desk2", "desk"];
    const { won, why } = await race(
      [...people, ...people].map((as, i) =>
        event({
          as,
          name: `Try ${i}`,
          from: `2027-02-06 ${10 + (i % 4)}:00`,
          to: "2027-02-06 18:00",
        }),
      ),
    );
    expect(won).toBe(1);
    expect(why).toHaveLength(9);
    for (const reason of why) expect(reason).toMatch(/^Garden Hall is not free then/);
  });

  it("holds even if a mistake in the program goes around the check", async () => {
    const a = await event();
    const b = await event({ from: "2027-01-24 12:00", to: "2027-01-24 13:00" });
    await expect(
      h.raw(
        `insert into $s.hall_times (hall_id, starts_at, event_id) values ($1, '2027-01-23 12:00+00', $2)`,
        [garden, b.id],
      ),
    ).rejects.toThrow(/hall_times_pkey/);
    await expect(
      h.raw(
        `update $s.events set ends_at = ends_at + interval '1 day', clear_until = clear_until + interval '1 day' where id = $1`,
        [a.id],
      ),
    ).rejects.toThrow(/does not hold its own time/);
    await expect(h.server(`delete from $s.hall_times where event_id = $1`, [a.id])).rejects.toThrow(
      /permission denied/,
    );
  });

  it("an event that moves takes its new time and gives the old one back", async () => {
    const a = await event();
    const b = await event({ from: "2027-01-24 12:00", to: "2027-01-24 18:00", name: "Sunday" });
    await expect(
      event({ id: a.id, from: "2027-01-24 10:00", to: "2027-01-24 12:30" }),
    ).rejects.toThrow(/not free then: Sunday/);
    await event({ id: a.id, from: "2027-01-24 10:00", to: "2027-01-24 12:00" });
    await event({ name: "In its place" });
    // Both want the time of the other's neighbour at the same moment.
    const { won } = await race([
      event({ id: a.id, from: "2027-01-25 10:00", to: "2027-01-25 12:00" }),
      event({ id: b.id, from: "2027-01-25 11:00", to: "2027-01-25 13:00", name: "Sunday" }),
    ]);
    expect(won).toBe(1);
  });
});

describe("what an event costs", () => {
  it("counts hours, days, setting up and packages", async () => {
    const a = await event({
      setup: "2027-01-22 08:00",
      clear: "2027-01-24 08:00",
      to: "2027-01-23 22:30",
      packages: [{ id: buffet }, { id: sound }],
    });
    expect((await lines(a.id)).map((l) => [l.what, Number(l.amount_minor)])).toEqual([
      ["Buffet, 100 guests at US$12.00", 120_000],
      ["Garden Hall, Sat 23 Jan, 12:00 to 22:30", 63_000],
      ["Garden Hall, setting up and clearing, 2 days", 10_000],
      ["Sound system", 7500],
    ]);
    // Setting up on the same day costs nothing more.
    const b = await event({
      setup: "2027-01-26 07:00",
      from: "2027-01-26 09:00",
      to: "2027-01-27 17:00",
      by: "day",
      packages: [{ id: sound, count: 2 }],
    });
    expect((await lines(b.id)).map((l) => [l.what, Number(l.amount_minor)])).toEqual([
      ["Garden Hall, Tue 26 Jan, 09:00 to Wed 27 Jan, 17:00", 100_000],
      ["2 x Sound system", 15_000],
    ]);
    // Until midnight.
    const c = await event({ from: "2027-01-29 20:00", to: "2027-01-30 00:00" });
    expect((await lines(c.id))[0]?.what).toBe("Garden Hall, Fri 29 Jan, 20:00 to 24:00");
  });

  it("keeps the agreed prices when the list changes, and writes only what is different", async () => {
    const a = await event({ packages: [{ id: buffet }] });
    expect(await cost(a.id)).toBe(180_000);
    await h.as("owner", `select $s.save_hall($1, 'Garden Hall', 200, 9000, 50000, 5000)`, [garden]);
    await h.as("owner", `select $s.save_event_package($1, 'Buffet', true, 1500)`, [buffet]);
    try {
      // Nothing changed: no new line.
      await event({ id: a.id, packages: [{ id: buffet }] });
      const written = () =>
        only<string>(`select count(*) as v from $s.bill_lines where event_id = $1`, [a.id]).then(
          Number,
        );
      expect(await written()).toBe(2);
      // More people: only the buffet is written again, at the price that was agreed.
      await event({ id: a.id, people: 120, packages: [{ id: buffet }] });
      expect(await cost(a.id)).toBe(60_000 + 120 * 1200);
      expect(await written()).toBe(4);
      // One hour more, and back again.
      await event({ id: a.id, to: "2027-01-23 23:00", packages: [{ id: buffet }] });
      expect(await cost(a.id)).toBe(66_000 + 120_000);
      await event({ id: a.id, packages: [{ id: buffet }] });
      expect(await cost(a.id)).toBe(180_000);
      // By the day is a new agreement, at the price of today.
      await event({ id: a.id, by: "day" });
      expect(await cost(a.id)).toBe(50_000);
      // A new event has the new prices.
      expect(
        await cost((await event({ from: "2027-01-28 12:00", to: "2027-01-28 13:00" })).id),
      ).toBe(9000);
    } finally {
      await h.as("owner", `select $s.save_hall($1, 'Garden Hall', 200, 6000, 50000, 5000)`, [
        garden,
      ]);
      await h.as("owner", `select $s.save_event_package($1, 'Buffet', true, 1200)`, [buffet]);
    }
  });

  it("a line the Manager took off does not come back, and a discount stays", async () => {
    const a = await event({ packages: [{ id: sound }] });
    const line = await only(
      `select id as v from $s.bill_lines where event_id = $1 and what = 'Sound system'`,
      [a.id],
    );
    // The front desk may only ask for that.
    expect(await h.one("desk", `$s.cancel_line(null, $1, 'They bring their own')`, [line])).toBe(
      "asked",
    );
    expect(await h.one("owner", `$s.cancel_line(null, $1, 'They bring their own')`, [line])).toBe(
      "done",
    );
    expect(
      await h.one("owner", `$s.give_discount(null, $1, 30000, 'Family of the owner')`, [a.bill]),
    ).toBe("given");
    await event({
      id: a.id,
      from: "2027-01-23 13:00",
      to: "2027-01-23 23:00",
      packages: [{ id: sound }],
    });
    expect(await cost(a.id)).toBe(30_000);
    // A discount can never be more than what is left.
    await expect(
      event({
        id: a.id,
        from: "2027-01-23 13:00",
        to: "2027-01-23 15:00",
        packages: [{ id: sound }],
      }),
    ).rejects.toThrow(/discount on this bill would be too large/);
    // No hotel tax on halls, and none taken off by the discount.
    expect(
      await only(`select sum(abs(tax_minor))::int as v from $s.bill_lines where bill_id = $1`, [
        a.bill,
      ]),
    ).toBe(0);
  });

  it("counts on the day of the event, also when it is changed or cancelled", async () => {
    const day = (d: string, id: string) =>
      only<string>(
        `select coalesce(sum(amount_minor), 0) as v from $s.bill_lines where event_id = $1 and day = $2`,
        [id, d],
      ).then(Number);
    const a = await event();
    expect(await day("2027-01-23", a.id)).toBe(60_000);
    expect(await day("2027-01-15", a.id)).toBe(0);
    await event({ id: a.id, from: "2027-01-24 12:00", to: "2027-01-24 22:00" });
    expect(await day("2027-01-23", a.id)).toBe(0);
    expect(await day("2027-01-24", a.id)).toBe(60_000);
    await h.as("desk", `select $s.cancel_event($1, 'Postponed', 0)`, [a.id]);
    expect(await day("2027-01-24", a.id)).toBe(0);
  });
});

describe("what cannot be booked", () => {
  it("says why", async () => {
    for (const [change, why] of [
      [{ people: 201 }, /Garden Hall is for up to 200 people/],
      [{ people: 0 }, /how many people/],
      [{ name: "  " }, /Enter a name/],
      [{ to: "2027-01-23 11:00" }, /ends before it starts/],
      [{ setup: "2027-01-23 13:00" }, /Setting up is before/],
      [{ clear: "2027-01-23 20:00" }, /Setting up is before/],
      [{ from: "2027-01-23 12:10" }, /full or half hours/],
      [{ to: "2027-02-10 12:00" }, /14 days at most/],
      [{ from: "2027-01-14 12:00", to: "2027-01-16 12:00" }, /This time is over/],
      [{ from: "2031-01-14 12:00", to: "2031-01-14 13:00" }, /three years/],
      [{ hall: small, by: "day", people: 10 }, /Small Hall has no such price/],
      [{ hall: crypto.randomUUID() }, /Choose a hall/],
    ] as [Event, RegExp][])
      await expect(event(change), JSON.stringify(change)).rejects.toThrow(why);
    const a = await event();
    await h.clock("2027-01-23 23:00");
    await expect(event({ id: a.id, people: 90 })).rejects.toThrow(/This event is over/);
  });

  it("a hall or a package leaves the list, events stay as they are", async () => {
    const tent = crypto.randomUUID();
    await h.as("owner", `select $s.save_hall($1, 'Tent', 80, 1000, null, 0)`, [tent]);
    await expect(
      h.as("owner", `select $s.save_hall(null, 'tent', 80, 1000, null, 0)`),
    ).rejects.toThrow(/on the list already/);
    const a = await event({ hall: tent, people: 50 });
    await expect(h.as("owner", `select $s.remove_hall($1)`, [tent])).rejects.toThrow(
      /events in this hall/,
    );
    await h.as("desk", `select $s.cancel_event($1, 'Rain', 0)`, [a.id]);
    await h.as("owner", `select $s.remove_hall($1)`, [tent]);
    await expect(event({ hall: tent, people: 50 })).rejects.toThrow(/Choose a hall/);
    await expect(
      h.as("owner", `select $s.save_hall(null, 'Hut', 80, null, null, 0)`),
    ).rejects.toThrow(/price for one hour or for one day/);
  });
});

describe("deposits and cancelling (HOT-08, HOT-07)", () => {
  it("waits for a deposit, and is free again when none came", async () => {
    const a = await event({ hold: 48 });
    const b = await event({ hold: 48, from: "2027-01-25 12:00", to: "2027-01-25 14:00" });
    const c = await event({ hold: 48, from: "2027-01-26 12:00", to: "2027-01-26 14:00" });
    expect(await state(a.id)).toBe("waiting");
    await payCash(a.bill, 20_000);
    expect(await state(a.id)).toBe("booked");
    // Money that is still to check keeps the hall.
    await h.as(
      "desk",
      `select $s.take_payment($1, $2, 'mobile_money', 'USD', 5000, 'MP99', false)`,
      [crypto.randomUUID(), c.bill],
    );
    await h.clock("2027-01-17 14:30");
    await h.as("desk", `select $s.catch_up()`);
    expect(await state(a.id)).toBe("booked");
    expect(await state(b.id)).toBe("cancelled");
    expect(await state(c.id)).toBe("waiting");
    expect(await cost(b.id)).toBe(0);
    expect(
      await only(`select count(*)::int as v from $s.hall_times where event_id = $1`, [b.id]),
    ).toBe(0);
    // Somebody else gets the time without waiting for the clean-up.
    const d = await event({ hold: 1, from: "2027-01-27 12:00", to: "2027-01-27 14:00" });
    await h.clock("2027-01-17 16:00");
    await event({ from: "2027-01-27 12:00", to: "2027-01-27 14:00" });
    expect(await state(d.id)).toBe("cancelled");
  });

  it("money that was paid is given back by two people, and the Manager says what is kept", async () => {
    const a = await event();
    await payCash(a.bill, 20_000);
    await expect(h.as("desk", `select $s.cancel_event($1, 'Ill', 0)`, [a.id])).rejects.toThrow(
      /Only the Manager or the Owner/,
    );
    await expect(h.as("manager", `select $s.cancel_event($1, '', 0)`, [a.id])).rejects.toThrow(
      /why/,
    );
    await expect(
      h.as("manager", `select $s.cancel_event($1, 'Ill', 20001)`, [a.id]),
    ).rejects.toThrow(/can keep US\$200\.00 at most/);
    await h.as("manager", `select $s.cancel_event($1, 'Ill', 5000)`, [a.id]);
    const left = await only<string>(`select balance as v from $s.bill_state($1)`, [a.bill]);
    expect(Number(left)).toBe(-15_000);
    await expect(h.as("manager", `select $s.cancel_event($1, 'Ill', 0)`, [a.id])).rejects.toThrow(
      /cancelled already/,
    );
    // The time is free.
    await event();
  });

  it("cannot be cancelled once it has started", async () => {
    const a = await event();
    await h.clock("2027-01-23 12:00");
    expect(await state(a.id)).toBe("now");
    await expect(h.as("owner", `select $s.cancel_event($1, 'x', 0)`, [a.id])).rejects.toThrow(
      /has started/,
    );
    // They stay longer, which costs more.
    await event({ id: a.id, to: "2027-01-23 23:00" });
    expect(await cost(a.id)).toBe(66_000);
    await h.clock("2027-01-23 23:00");
    expect(await state(a.id)).toBe("over");
    const add = (who: Person) =>
      h.as(who, `select $s.add_to_event($1, $2, 'Broken chairs', 3000)`, [
        crypto.randomUUID(),
        a.id,
      ]);
    await expect(add("desk")).rejects.toThrow(/This event is over/);
    await add("manager");
    expect(await cost(a.id)).toBe(69_000);
  });
});

describe("a company books a hall", () => {
  let company = "";
  beforeAll(async () => {
    company = await h.one<string>(
      "manager",
      `$s.save_company(null, 'Rivercess Water', 'Ruth Kollie', null, null, 'Sinkor', null, 30)`,
    );
  });
  const invoiced = (month: string) =>
    only<string>(
      `select coalesce(sum(l.amount_minor), 0) as v from $s.bill_lines l join $s.bills b on b.id = l.bill_id
       where b.company_id = $1 and b.month = $2`,
      [company, month],
    ).then(Number);

  it("pays with the invoice of the month of the event", async () => {
    const a = await event({ company, from: "2027-02-10 09:00", to: "2027-02-10 17:00", by: "day" });
    expect(a.bill).toBeUndefined();
    expect(await invoiced("2027-02-01")).toBe(50_000);
    expect(await cost(a.id)).toBe(50_000);
    await h.as("desk", `select $s.add_to_event($1, $2, 'Projector', 4000)`, [
      crypto.randomUUID(),
      a.id,
    ]);
    expect(await cost(a.id)).toBe(54_000);
    // Another month: another invoice.
    await event({ id: a.id, company, from: "2027-03-10 09:00", to: "2027-03-10 17:00", by: "day" });
    expect(await invoiced("2027-02-01")).toBe(4000);
    expect(await invoiced("2027-03-01")).toBe(50_000);
    await expect(
      event({ id: a.id, from: "2027-03-10 09:00", to: "2027-03-10 17:00", by: "day" }),
    ).rejects.toThrow(/Who pays cannot be changed/);
    await expect(h.as("manager", `select $s.close_company($1)`, [company])).rejects.toThrow(
      /event in a hall/,
    );
    await h.as("desk", `select $s.cancel_event($1, 'Moved', 0)`, [a.id]);
    expect(await invoiced("2027-02-01")).toBe(0);
    expect(await invoiced("2027-03-01")).toBe(0);
  });

  it("is not changed after its invoice was sent", async () => {
    const a = await event({ company, from: "2027-01-31 20:00", to: "2027-02-01 10:00", by: "day" });
    await h.clock("2027-02-01 07:00");
    const bill = await only(
      `select id as v from $s.bills where company_id = $1 and month = '2027-01-01'`,
      [company],
    );
    await h.as("manager", `select $s.send_invoice($1)`, [bill]);
    await expect(
      event({
        id: a.id,
        company,
        from: "2027-01-31 20:00",
        to: "2027-02-01 09:00",
        by: "day",
        people: 90,
      }),
    ).rejects.toThrow(/already sent/);
  });
});

describe("who may (HOT-10)", () => {
  it("only the Owner changes halls and packages, only the desk and the office book", async () => {
    for (const who of ["manager", "desk", "house", "bar"] as const) {
      await expect(h.as(who, `select $s.save_hall(null, 'X', 10, 100, null, 0)`)).rejects.toThrow();
      await expect(h.as(who, `select $s.remove_hall($1)`, [small])).rejects.toThrow();
      await expect(
        h.as(who, `select $s.save_event_package(null, 'X', false, 100)`),
      ).rejects.toThrow();
      await expect(h.as(who, `select $s.remove_event_package($1)`, [buffet])).rejects.toThrow();
    }
    const a = await event({ as: "manager" });
    for (const who of ["house", "bar"] as const) {
      await expect(
        event({ as: who, from: "2027-01-28 12:00", to: "2027-01-28 13:00" }),
      ).rejects.toThrow();
      await expect(h.as(who, `select $s.cancel_event($1, 'x', 0)`, [a.id])).rejects.toThrow();
      await expect(
        h.as(who, `select $s.add_to_event(null, $1, 'x', 100)`, [a.id]),
      ).rejects.toThrow();
    }
  });

  it("nobody else sees events, and nobody writes around the functions", async () => {
    await event();
    const see = async (who: Person, what: string) =>
      (await h.as(who, `select 1 from $s.${what}`)).length;
    for (const what of ["events", "event_list", "halls", "hall_times", "event_packages"]) {
      expect(await see("desk", what), what).toBeGreaterThan(0);
      expect(await see("house", what), what).toBe(0);
      expect(await see("bar", what), what).toBe(0);
    }
    for (const who of EVERYBODY)
      for (const change of [
        `delete from $s.hall_times`,
        `update $s.events set people = 1`,
        `update $s.halls set hour_minor = 1`,
        `delete from $s.event_choices`,
      ])
        await expect(h.as(who, change)).rejects.toThrow(/permission denied/);
    for (const inner of [`$s.release_halls()`, `$s.end_event('${crypto.randomUUID()}', 'x')`])
      await expect(h.as("owner", `select ${inner}`)).rejects.toThrow(/permission denied/);
  });

  it("does not change what the list says about other bills", async () => {
    const a = await event();

    const seen = async (id: string) =>
      (
        await h.as<{ v: string }>("desk", `select status as v from $s.bill_list where id = $1`, [
          id,
        ])
      )[0]?.v;
    expect(await seen(a.bill)).toBe("booked");
    const firm = await only(`select id as v from $s.bills where kind = 'company' limit 1`);
    expect(await seen(firm)).toBe("other");
  });

  it("is a feature, and cannot be switched off while there is work", async () => {
    expect(FEATURES).toContain("halls");
    await event();
    await expect(h.as("owner", `select $s.set_feature('halls', false)`)).rejects.toThrow(
      /still to come/,
    );
    await h.raw(`update $s.features set enabled = false where id = 'halls'`);
    try {
      await expect(event({ from: "2027-01-28 12:00", to: "2027-01-28 13:00" })).rejects.toThrow(
        /switched off/,
      );
    } finally {
      await h.raw(`update $s.features set enabled = true where id = 'halls'`);
    }
  });
});

describe("guests and rooms of an event", () => {
  it("a room can be booked for an event and keeps its own bill", async () => {
    const a = await event();
    const booking = crypto.randomUUID();
    await h.as(
      "desk",
      `select $s.walk_in($1, $2, '2027-01-17', false, $3::jsonb, 1, 0, null, null)`,
      [booking, guest, [{ room: await h.roomId("201") }]],
    );
    await h.as("desk", `select $s.set_booking_event($1, $2)`, [booking, a.id]);
    expect(await only(`select event_id as v from $s.bookings where id = $1`, [booking])).toBe(a.id);
    expect(await cost(a.id)).toBe(60_000);
    await h.as("desk", `select $s.set_booking_event($1, null)`, [booking]);
    await h.as("desk", `select $s.cancel_event($1, 'x', 0)`, [a.id]);
    await expect(
      h.as("desk", `select $s.set_booking_event($1, $2)`, [booking, a.id]),
    ).rejects.toThrow(/no longer there/);
  });

  it("a guest is forgotten after the event, with its name", async () => {
    const who = await h.one<string>(
      "desk",
      `$s.save_guest(null, 'Old Friend', null, null, null, false)`,
    );
    const a = await event({ who, name: "Birthday of Old Friend" });
    const forget = () => h.as("owner", `select $s.forget_guest($1)`, [who]);
    await expect(forget()).rejects.toThrow(/event in a hall/);
    await h.as("desk", `select $s.cancel_event($1, 'x', 0)`, [a.id]);
    await forget();
    expect(await only(`select name as v from $s.events where id = $1`, [a.id])).toBe(
      "Removed guest",
    );
    const log = await h.raw(
      `select 1 from $s.audit_events where after::text ilike '%Old Friend%' or before::text ilike '%Old Friend%'`,
    );
    expect(log).toHaveLength(0);
  });
});
