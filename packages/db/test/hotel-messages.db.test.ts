// Corex Hotel: messages to guests (H11; HOT-19). Only guests who agreed, once for each reason,
// never a room or an ID number.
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
let hall = "";
let n = 0;
const TODAY = "2027-01-15";

const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

beforeAll(async () => {
  h = await openHotel("hot_msg");
  hall = crypto.randomUUID();
  await h.as("owner", `select $s.save_hall($1, 'Garden Hall', 200, 6000, 50000, 5000)`, [hall]);
  await h.as("manager", `select $s.set_rate(190)`);
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  await h.clock(NOW);
  // Every test starts with nobody to write to.
  await h.raw(`update $s.guests set messages_ok = false where messages_ok`);
  await h.raw(
    `with n as (delete from $s.room_nights)
     update $s.booking_rooms set status = 'cancelled' where status = 'booked'`,
  );
  await h.raw(`delete from $s.message_texts`);
  await h.sql.begin(async (tx) => {
    await tx.unsafe(`delete from ${h.s}.hall_times`);
    await tx.unsafe(
      `update ${h.s}.events set status = 'cancelled', ended_at = now() where status = 'booked'`,
    );
  });
});

const guest = (o: { name?: string; phone?: string | null; ok?: boolean } = {}) => {
  n += 1;
  return h.one<string>("desk", `$s.save_guest(null, $1, $2, null, null, $3)`, [
    o.name ?? `Guest ${n}`,
    o.phone === undefined ? `+23177${1_000_000 + n}` : o.phone,
    o.ok ?? true,
  ]);
};
/** A room from one day to another, for a guest who agreed to messages. */
async function booking(
  from: string,
  until: string,
  o: { who?: string; room?: string; hold?: number; source?: string } = {},
) {
  const id = crypto.randomUUID();
  const who = o.who ?? (await guest());
  await h.as(
    "desk",
    `select $s.add_booking($1, $2, $3, $4, false, $5::jsonb, 1, 0, $6, null, null, $7)`,
    [
      id,
      who,
      from,
      until,
      [{ type: await h.typeId("Standard"), room: await h.roomId(o.room ?? "101"), guest: null }],
      o.source ?? "phone",
      o.hold ?? null,
    ],
  );
  return {
    id,
    guest: who,
    bill: await only(`select id as v from $s.bills where booking_id = $1`, [id]),
  };
}
const pay = (bill: string, method: "cash" | "mobile_money" = "cash", seen = true) =>
  h.one<string>("desk", `$s.take_payment(null, $1, $2, 'USD', 4500, $3, $4)`, [
    bill,
    method,
    method === "cash" ? null : `MM${crypto.randomUUID().slice(0, 8)}`,
    seen,
  ]);
type Due = { kind: string; ref_id: string; guest_id: string; name: string; phone: string };
const list = (who: Person = "desk") => h.as<Due>(who, `select * from $s.message_list()`);
/** Why somebody hears about this booking or event now. */
const why = async (ref: string) =>
  (await list())
    .filter((r) => r.ref_id === ref)
    .map((r) => r.kind)
    .join();
type Log = { as?: Person; channel?: string; body?: string; status?: string; hand?: boolean };
const log = (kind: string, ref: string, o: Log = {}) =>
  h.one<string>(o.as ?? "desk", `$s.log_message($1, $2, $3, $4, $5, $6)`, [
    kind,
    ref,
    o.channel ?? "whatsapp",
    o.body ?? "Hello, this is Test Hotel.",
    o.status ?? "sent",
    o.hand ?? false,
  ]);
async function event(day: string, o: { hold?: number; who?: string } = {}) {
  const id = crypto.randomUUID();
  await h.as(
    "desk",
    `select $s.save_event($1, 'Family party', $2, null, $3, $4, $4, $5, $5, 'day', 50, '[]'::jsonb, null, null, null, null, $6)`,
    [id, o.who ?? (await guest()), hall, `${day} 12:00`, `${day} 18:00`, o.hold ?? 0],
  );
  return id;
}

describe("who is on the list", () => {
  it("a booking of the last two days, and one whose deposit just came", async () => {
    const a = await booking("2027-02-01", "2027-02-03");
    expect(await why(a.id)).toBe("confirmed");
    await h.clock("2027-01-17 15:00");
    expect(await why(a.id)).toBe("");

    await h.clock(NOW);
    const b = await booking("2027-02-01", "2027-02-03", { room: "102", hold: 72 });
    expect(await why(b.id)).toBe("deposit");
    // Money that somebody still looks for: no reminder.
    await h.clock("2027-01-18 10:00");
    await pay(b.bill, "mobile_money", false);
    expect(await why(b.id)).toBe("");
    const id = await only(`select id as v from $s.bill_payments where bill_id = $1`, [b.bill]);
    await h.as("manager", `select $s.check_payment($1, true)`, [id]);
    expect(await why(b.id)).toBe("confirmed");
  });

  it("who arrives tomorrow, and who left", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    expect(await why(a.id)).toBe("arrival");
    await h.clock("2027-01-16 15:00");
    expect(await why(a.id)).toBe("");
    await h.as("desk", `select $s.check_in($1, null)`, [a.id]);
    await pay(a.bill);
    await pay(a.bill);
    const room = await only(`select id as v from $s.booking_rooms where booking_id = $1`, [a.id]);
    await h.clock("2027-01-17 10:00");
    await h.as("desk", `select $s.catch_up()`);
    await h.as("manager", `select $s.check_out($1, null, 'Pays later', '2027-02-01')`, [room]);
    expect(await why(a.id)).toBe("");
    await h.clock("2027-01-18 10:00");
    expect(await why(a.id)).toBe("thanks");
    await h.clock("2027-01-21 10:00");
    expect(await why(a.id)).toBe("");
  });

  it("not somebody who walks in, cancelled, or whose hold is over", async () => {
    const a = await booking("2027-02-01", "2027-02-02", { source: "walk_in" });
    const b = await booking("2027-02-01", "2027-02-02", { room: "102", hold: 1 });
    const c = await booking("2027-01-16", "2027-01-17", { room: "103" });
    await h.as("desk", `select $s.cancel_booking($1, null, 'Changed the plan')`, [c.id]);
    await h.clock("2027-01-15 16:00");
    for (const x of [a, b, c]) expect(await why(x.id)).toBe("");
  });

  it("an event of the next three days, or one that waits for its deposit", async () => {
    const near = await event("2027-01-18");
    expect(await why(near)).toBe("event");
    const later = await event("2027-01-19");
    expect(await why(later)).toBe("");
    const waits = await event("2027-01-20", { hold: 48 });
    expect(await why(waits)).toBe("event_deposit");
    const bill = await only(`select id as v from $s.bills where event_id = $1`, [waits]);
    await pay(bill, "mobile_money", false);
    expect(await why(waits)).toBe("");
  });

  it("only guests who agreed and have a phone", async () => {
    const no = await booking("2027-01-16", "2027-01-17", { who: await guest({ ok: false }) });
    const none = await booking("2027-01-16", "2027-01-17", {
      who: await guest({ phone: null }),
      room: "102",
    });
    expect(await list()).toEqual([]);
    for (const hand of [true, false])
      for (const x of [no, none])
        await expect(log("arrival", x.id, { hand })).rejects.toThrow(/did not agree/);
  });
});

describe("sending", () => {
  it("goes out once, also when ten people press at the same moment", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    const people: Person[] = ["desk", "desk2", "manager", "owner"];
    const done = await race(
      Array.from({ length: 10 }, (_, i) => log("arrival", a.id, { as: people[i % 4] })),
    );
    expect(done.won).toBe(1);
    expect(new Set(done.why)).toEqual(
      new Set(["A colleague sent this already, or it is no longer needed."]),
    );
    expect(await why(a.id)).toBe("");
    // By hand it goes again: the guest lost the message.
    await log("arrival", a.id, { hand: true });
    expect(
      await only<number>(`select count(*)::int as v from $s.messages where ref_id = $1`, [a.id]),
    ).toBe(2);
  });

  it("can be skipped, and put back for a day", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    const id = await log("arrival", a.id, { status: "skipped" });
    expect(await why(a.id)).toBe("");
    await h.as("desk2", `select $s.put_message_back($1)`, [id]);
    expect(await why(a.id)).toBe("arrival");
    const sent = await log("arrival", a.id);
    await h.clock("2027-01-16 15:00");
    await expect(h.as("desk", `select $s.put_message_back($1)`, [sent])).rejects.toThrow(
      /any more/,
    );
  });

  it("a text message the provider refused is on the list again, for its sender only", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    const id = await log("arrival", a.id, { channel: "sms" });
    await h.as("desk2", `select $s.message_failed($1)`, [id]);
    expect(await why(a.id)).toBe("");
    await expect(h.as("desk", `select $s.put_message_back($1)`, [id])).rejects.toThrow(/any more/);
    await h.as("desk", `select $s.message_failed($1)`, [id]);
    expect(await why(a.id)).toBe("arrival");
  });

  it("stops for everybody with the phone of somebody who said stop", async () => {
    const phone = "+231775550001";
    const one = await guest({ phone });
    const two = await guest({ phone });
    const a = await booking("2027-01-16", "2027-01-17", { who: one });
    const b = await booking("2027-01-16", "2027-01-17", { who: two, room: "102" });
    expect(await list()).toHaveLength(2);
    // One says stop while a colleague presses send: it is one or the other, never both after.
    await h.as("desk", `select $s.stop_messages($1)`, [one]);
    expect(await list()).toEqual([]);
    for (const x of [a, b])
      await expect(log("arrival", x.id, { hand: true })).rejects.toThrow(/did not agree/);
  });

  it("a receipt, an offer and an invoice of a company", async () => {
    const a = await booking("2027-02-01", "2027-02-03");
    await pay(a.bill);
    const paid = await only(`select id as v from $s.bill_payments where bill_id = $1`, [a.bill]);
    await log("receipt", paid, { hand: true });
    const party = await event("2027-03-01");
    await log("offer", party, { hand: true });
    await expect(log("receipt", paid)).rejects.toThrow(/no longer needed/);
    await expect(log("receipt", crypto.randomUUID(), { hand: true })).rejects.toThrow(/nobody/);
    await expect(log("gossip", a.id, { hand: true })).rejects.toThrow(/nobody/);

    const firm = await h.one<string>(
      "owner",
      `$s.save_company(null, 'River Works', 'Ruth', null, null, null, null, 30)`,
    );
    const invoice = await only(
      `insert into $s.bills (number, kind, title, company_id, month, currency)
       values ('INV-TEST', 'company', 'River Works', $1, '2026-12-01', 'USD') returning id as v`,
      [firm],
    );
    await expect(log("invoice", invoice, { hand: true })).rejects.toThrow(/no phone number/);
    await h.raw(`update $s.companies set phone = '+231770009999' where id = $1`, [firm]);
    await log("invoice", invoice, { hand: true });
  });
});

describe("what a message never says (HOT-19)", () => {
  it("a room number or the ID number", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    await h.as("owner", `select $s.set_feature('id_numbers', true)`);
    await h.as("desk", `select $s.save_id($1, 'passport', 'PP-123 4567')`, [a.guest]);
    for (const body of [
      "You have room 101.",
      "ROOM  101 is ready",
      "Room no. 101",
      "room number 101!",
    ])
      await expect(log("arrival", a.id, { body }), body).rejects.toThrow(/room number out/);
    for (const body of ["Your passport PP-123 4567", "pp1234567", "PP 1234567."])
      await expect(log("arrival", a.id, { body }), body).rejects.toThrow(/ID number out/);
    await expect(
      h.as("manager", `select $s.save_message_text('arrival', 'Come to room 101', true)`),
    ).rejects.toThrow(/room number out/);
    // Money and nights are fine, also with the same digits.
    await log("arrival", a.id, {
      body: "A room for 2 nights, US$101.00. Room 1010 does not exist.",
    });
  });

  it("and the activity log keeps no text and no name", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    await log("arrival", a.id, { body: "Hello Secret Person" });
    expect(
      await h.raw(
        `select 1 from $s.audit_events where coalesce(before::text, '') || coalesce(after::text, '') like '%Secret Person%'`,
      ),
    ).toEqual([]);
    expect(
      await only<number>(
        `select count(*)::int as v from $s.audit_events where table_name = 'messages'`,
      ),
    ).toBeGreaterThan(0);
  });

  it("a guest who is forgotten leaves no message behind, and one who is merged keeps theirs", async () => {
    const phone = "+231775550002";
    const old = await guest({ phone, name: "Old Name" });
    const again = await guest({ phone, name: "New Name" });
    const a = await booking("2027-01-16", "2027-01-17", { who: again });
    await log("arrival", a.id);
    await h.as("desk", `select $s.same_guest($1, $2)`, [a.id, old]);
    expect(await only(`select guest_id as v from $s.messages where ref_id = $1`, [a.id])).toBe(old);
    await h.as("desk", `select $s.cancel_booking($1, null, 'Ill')`, [a.id]);
    await h.as("owner", `select $s.forget_guest($1)`, [old]);
    expect(await h.raw(`select 1 from $s.messages where ref_id = $1`, [a.id])).toEqual([]);
  });
});

describe("who may do what", () => {
  it("the desk and the office send, only the office changes the words", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    for (const who of ["house", "bar", null] as const) {
      await expect(h.as(who, `select * from $s.message_list()`), String(who)).rejects.toThrow();
      await expect(
        h.one(who, `$s.log_message('arrival', $1, 'whatsapp', 'x', 'sent', true)`, [a.id]),
      ).rejects.toThrow();
      await expect(h.as(who, `select $s.stop_messages($1)`, [a.guest])).rejects.toThrow();
      if (who) expect(await h.as(who, `select * from $s.messages`)).toEqual([]);
    }
    for (const who of EVERYBODY) {
      const save = h.as(who, `select $s.save_message_text('arrival', 'Welcome, [name].', true)`);
      if (["owner", "owner2", "manager", "manager2"].includes(who)) await save;
      else await expect(save, who).rejects.toThrow(/role/);
      await expect(h.as(who, `delete from $s.messages`), who).rejects.toThrow(/permission denied/);
      await expect(h.as(who, `select * from $s.message_rows()`), who).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("a kind of message the office switched off puts nobody on the list", async () => {
    const a = await booking("2027-01-16", "2027-01-17");
    await h.as("manager", `select $s.save_message_text('arrival', null, false)`);
    expect(await why(a.id)).toBe("");
    await h.as("manager", `select $s.save_message_text('arrival', '', true)`);
    expect(await why(a.id)).toBe("arrival");
  });

  it("is a feature: off means no list and no sending", async () => {
    expect(FEATURES).toContain("whatsapp");
    const a = await booking("2027-01-16", "2027-01-17");
    await h.as("owner", `select $s.set_feature('sms', false)`);
    await expect(log("arrival", a.id, { channel: "sms" })).rejects.toThrow(/switched off/);
    expect(await why(a.id)).toBe("arrival");
    await h.as("owner", `select $s.set_feature('whatsapp', false)`);
    expect(await list()).toEqual([]);
    await expect(log("arrival", a.id, { hand: true })).rejects.toThrow(/switched off/);
    await expect(
      h.as("manager", `select $s.save_message_text('arrival', 'Hi', true)`),
    ).rejects.toThrow(/switched off/);
    await h.as("owner", `select $s.set_feature('sms', true)`);
    await h.as("owner", `select $s.set_feature('whatsapp', true)`);
    expect(TODAY).toBe(await h.one("desk", `$s.today()::text`));
  });
});
