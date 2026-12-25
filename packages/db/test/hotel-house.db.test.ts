// Corex Hotel, the house: checking in and out (HOT-15), repairs (HOT-01), cleaning, ID numbers
// (HOT-13), and what a housekeeper never sees (HOT-10).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Hotel, NOW, openHotel, type Person, race } from "./hotel-helpers.ts";

const GUEST = "Patience Nimely";
let h: Hotel;
let guest: string;
beforeAll(async () => {
  h = await openHotel("hot_house");
  guest = await h.one("desk", `$s.save_guest(null, $1, '+231770000001', null, null, true)`, [
    GUEST,
  ]);
}, 60_000);
afterAll(() => h.close());
beforeEach(async () => {
  await h.clock(NOW);
  // Every test starts in an empty, clean house.
  await h.sql.begin(async (tx) => {
    for (const query of [
      `update $s.booking_rooms set late_cancel = false where late_cancel`,
      `delete from $s.room_nights`,
      `update $s.booking_rooms set status = 'cancelled', arrived_at = null, left_at = null where id is not null`,
      `update $s.repairs set done_at = now() where done_at is null`,
      `update $s.rooms set state = 'clean' where id is not null`,
    ])
      await tx.unsafe(query.replaceAll("$s", h.s));
  });
});

type Booked = { booking: string; room: string };
/** Books one room and returns the ids. */
async function book(
  number: string,
  from: string,
  until: string,
  who: Person = "desk",
): Promise<Booked> {
  const booking = crypto.randomUUID();
  await h.one(
    who,
    `$s.add_booking($1, $2, $3, $4, $5, $6::jsonb, 1, 0, 'phone', '16:00', null, null)`,
    [booking, guest, from, until, from === until, [{ type: null, room: await h.roomId(number) }]],
  );
  const [row] = await h.raw<{ id: string }>(
    `select id from $s.booking_rooms where booking_id = $1`,
    [booking],
  );
  return { booking, room: row?.id ?? "" };
}
const checkIn = (b: Booked, who: Person = "desk") =>
  h.as(who, `select $s.check_in($1, $2)`, [b.booking, b.room]);
const checkOut = (b: Booked, who: Person = "manager") =>
  h.as(who, `select $s.check_out($1, 'Test', 'Test', '2027-12-31')`, [b.room]);
const setState = async (number: string, state: string, who: Person = "house") =>
  h.as(who, `select $s.set_room_state($1, $2)`, [await h.roomId(number), state]);
const stateOf = async (number: string) =>
  (await h.raw<{ state: string }>(`select state from $s.rooms where number = $1`, [number]))[0]
    ?.state;
const held = async (number: string) =>
  (
    await h.raw<{ d: string }>(
      `select to_char(n.night, 'MM-DD') as d from $s.room_nights n join $s.rooms r on r.id = n.room_id
       where r.number = $1 order by n.night`,
      [number],
    )
  ).map((r) => r.d);
const walkIn = async (number: string, until: string, dayUse = false, who: Person = "desk") =>
  h.one<string>(who, `$s.walk_in($1, $2, $3, $4, $5::jsonb, 1, 0, null)`, [
    crypto.randomUUID(),
    guest,
    until,
    dayUse,
    [{ room: await h.roomId(number) }],
  ]);

describe("HOT-15: one guest in a room, and only in a clean one", () => {
  it("does not check in while the last guest is still there, nor before the room is clean", async () => {
    const first = await book("101", "2027-01-15", "2027-01-16");
    await checkIn(first);
    const second = await book("101", "2027-01-16", "2027-01-18");
    await h.clock("2027-01-16 12:30");
    await expect(checkIn(second)).rejects.toThrow("The last guest is still in room 101");
    await checkOut(first);
    expect(await stateOf("101")).toBe("dirty");
    await expect(checkIn(second)).rejects.toThrow("Room 101 is not clean yet");
    await setState("101", "cleaning");
    await expect(checkIn(second)).rejects.toThrow("Room 101 is not clean yet");
    await setState("101", "clean");
    await checkIn(second);
    // The index refuses it too, whatever the functions do.
    await expect(
      h.raw(
        `insert into $s.booking_rooms (booking_id, type_id, room_id, from_date, until_date, status, arrived_at)
         select booking_id, type_id, room_id, from_date, until_date, 'in', now()
         from $s.booking_rooms where id = $1`,
        [second.room],
      ),
    ).rejects.toThrow("booking_rooms_one_guest");
  });

  it("lets one of two people check in, and one of two walk-ins into the last room", async () => {
    const b = await book("102", "2027-01-15", "2027-01-17");
    const { won, why } = await race([checkIn(b, "desk"), checkIn(b, "desk2")]);
    expect(won).toBe(1);
    expect(why[0]).toContain("has changed in the meantime");
    const walk = await race([
      walkIn("103", "2027-01-16", false, "desk"),
      walkIn("103", "2027-01-16", false, "manager"),
      walkIn("103", "2027-01-17", false, "owner"),
    ]);
    expect(walk.won).toBe(1);
  });

  it("keeps the booking and the check-in of a walk-in together", async () => {
    await setState("103", "dirty");
    const before = await h.raw(`select 1 from $s.bookings`);
    await expect(walkIn("103", "2027-01-16")).rejects.toThrow("Room 103 is not clean yet");
    expect(await h.raw(`select 1 from $s.bookings`)).toHaveLength(before.length);
    expect(await held("103")).toEqual([]);
  });

  it("checks nobody in before the first day or after the last", async () => {
    const b = await book("101", "2027-01-16", "2027-01-17");
    await expect(checkIn(b)).rejects.toThrow("This booking starts on Sat 16 January");
    await h.clock("2027-01-17 09:00");
    await expect(checkIn(b)).rejects.toThrow("The nights of this booking are over");
    // At 03:00 the night of the 16th is still going on.
    await h.clock("2027-01-17 03:00");
    await checkIn(b);
  });
});

describe("staying and leaving", () => {
  it("moves a guest who is here into a clean room, and the old one is cleaned", async () => {
    const b = await book("101", "2027-01-15", "2027-01-18");
    await checkIn(b);
    await h.clock("2027-01-16 10:00");
    await setState("102", "dirty");
    const move = async (to: string) =>
      h.as("desk", `select $s.move_room($1, $2, false)`, [b.room, await h.roomId(to)]);
    await expect(move("102")).rejects.toThrow("Room 102 is not clean yet");
    await move("103");
    expect(await held("101")).toEqual(["01-15"]);
    expect(await held("103")).toEqual(["01-16", "01-17"]);
    expect(await stateOf("101")).toBe("dirty");
  });

  it("gives the coming nights back when somebody leaves early", async () => {
    const b = await book("201", "2027-01-15", "2027-01-20");
    await checkIn(b);
    await h.clock("2027-01-17 11:00");
    await checkOut(b);
    expect(await held("201")).toEqual(["01-15", "01-16"]);
    const [row] = await h.raw(
      `select count(*)::int as n from $s.booking_nights where booking_room_id = $1`,
      [b.room],
    );
    expect(row).toEqual({ n: 2 });
    await expect(checkOut(b)).rejects.toThrow("already left");
  });

  it("blocks the night after day use until the room is clean and somebody frees it", async () => {
    await walkIn("202", "2027-01-15", true);
    const [stay] = await h.raw<{ id: string; at: string }>(
      `select id, to_char(leave_by at time zone 'Africa/Monrovia', 'HH24:MI') as at
       from $s.booking_rooms where status = 'in'`,
    );
    expect(stay?.at).toBe("20:20");
    await h.clock("2027-01-15 18:00");
    await h.as("owner", `select $s.check_out($1, 'Test', 'Test', '2027-12-31')`, [stay?.id ?? ""]);
    const free = async () => h.as("desk", `select $s.free_tonight($1)`, [await h.roomId("202")]);
    await expect(free()).rejects.toThrow("not clean yet");
    await setState("202", "clean");
    await expect(walkIn("202", "2027-01-16")).rejects.toThrow("already taken");
    await free();
    await expect(walkIn("202", "2027-01-16")).resolves.toBeTruthy();
  });

  it("does not let the housekeeper change a room with a guest in it", async () => {
    await walkIn("101", "2027-01-16");
    await expect(setState("101", "dirty")).rejects.toThrow("The guest is still in room 101");
  });
});

describe("HOT-01 with rooms under repair", () => {
  const problem = async (number: string, who: Person = "house") => {
    const id = crypto.randomUUID();
    await h.as(who, `select $s.report_problem($1, $2, null, 'The tap drips')`, [
      id,
      await h.roomId(number),
    ]);
    return id;
  };

  it("never closes a room somebody has, and never sells a closed one", async () => {
    const id = await problem("301");
    const { won } = await race([
      h.as("manager", `select $s.close_room($1, '2027-01-20')`, [id]),
      book("301", "2027-01-18", "2027-01-19"),
    ]);
    expect(won).toBe(1);
    const other = await problem("201");
    await h.as("owner", `select $s.close_room($1, '2027-01-20')`, [other]);
    await expect(book("201", "2027-01-19", "2027-01-20")).rejects.toThrow("already taken");
    // Longer, then repaired: the rest of the nights is free, and the room is cleaned first.
    await h.as("owner", `select $s.close_room($1, '2027-01-25')`, [other]);
    expect(await held("201")).toHaveLength(10);
    await h.clock("2027-01-17 09:00");
    await h.as("desk", `select $s.finish_repair($1, 'New tap')`, [other]);
    expect(await held("201")).toEqual(["01-15", "01-16"]);
    expect(await stateOf("201")).toBe("dirty");
  });

  it("lets only the office close a room, and everybody in the house report a problem", async () => {
    const id = await problem("102");
    for (const who of ["desk", "house", "bar"] as const)
      await expect(h.as(who, `select $s.close_room($1, '2027-01-20')`, [id])).rejects.toThrow(
        "your role",
      );
    await expect(problem("102", "bar")).rejects.toThrow("your role");
    // Sent twice, written down once.
    await h.as("house", `select $s.report_problem($1, null, 'Stairs', 'Dark')`, [id]);
    expect(await h.raw(`select 1 from $s.repairs where id = $1`, [id])).toHaveLength(1);
  });
});

describe("HOT-10: what a housekeeper never sees", () => {
  it("gives rooms and times, in the order they are needed", async () => {
    await checkIn(await book("101", "2027-01-15", "2027-01-16"));
    await book("103", "2027-01-15", "2027-01-16");
    await setState("103", "dirty");
    await setState("202", "dirty");
    const list = await h.as<{ number: string; busy: boolean; needed_by: string | null }>(
      "house",
      `select number, busy, needed_by from $s.cleaning_list()`,
    );
    expect(list).toEqual([
      { number: "103", busy: false, needed_by: "16:00:00" },
      { number: "202", busy: false, needed_by: null },
    ]);
    await h.clock("2027-01-16 08:00");
    const next = await h.as<{ number: string; busy: boolean }>(
      "house",
      `select number, busy from $s.cleaning_list() where busy`,
    );
    expect(next).toEqual([{ number: "101", busy: true }]);
  });

  it("answers no name, phone or price through any table or function", async () => {
    await checkIn(await book("101", "2027-01-15", "2027-01-18"));
    await book("102", "2027-01-15", "2027-01-18");
    const tables = await h.raw<{ name: string }>(
      `select c.relname::text as name from pg_class c
       where c.relnamespace = '$s'::regnamespace and c.relkind in ('r', 'v')
         and has_table_privilege('authenticated', c.oid, 'select')`,
    );
    const functions = await h.raw<{ name: string; types: string[] }>(
      `select p.proname::text as name,
              array(select format_type(t, null) from unnest(p.proargtypes) t)::text[] as types
       from pg_proc p
       where p.pronamespace = '$s'::regnamespace and p.prorettype <> 'trigger'::regtype
         and has_function_privilege('authenticated', p.oid, 'execute')`,
    );
    const rooms = await h.raw<{ id: string }>(`select id from $s.rooms order by number`);
    const ask = (types: string[]) =>
      types.map((t) => (t === "uuid" ? `'${rooms[0]?.id ?? ""}'::uuid` : `null::${t}`)).join(", ");
    for (const who of ["house", "bar"] as const) {
      const heard: string[] = [];
      // To put a bill on a room the restaurant needs the last name of who is in it, and only
      // these two answer it.
      const names: string[] = [];
      for (const { name } of tables)
        heard.push(JSON.stringify(await h.as(who, `select * from $s.${name}`)));
      for (const f of functions)
        (who === "bar" && ["signing_rooms", "desk_copy"].includes(f.name) ? names : heard).push(
          JSON.stringify(
            await h
              .as(who, `select $s.${f.name}(${ask(f.types)})::text as v`)
              .catch((error: Error) => error.message),
          ),
        );
      const all = heard.join("\n");
      expect(all.length).toBeGreaterThan(500);
      expect(all).not.toMatch(/Nimely|Patience|770000001|_minor":"?[1-9]/);
      if (who === "house") expect(names).toEqual([]);
      else expect(names).toHaveLength(2);
      for (const answer of names) {
        expect(answer).toContain("101");
        expect(answer.match(/Nimely/g)).toHaveLength(1);
        expect(answer).not.toMatch(/Patience|770000001|102/);
      }
    }
  });
});

describe("HOT-13: ID numbers", () => {
  it("keeps them closed, and writes down who opened one", async () => {
    const save = (who: Person) =>
      h.as(who, `select $s.save_id($1, 'passport', 'PP123456')`, [guest]);
    await expect(save("desk")).rejects.toThrow("switched off");
    await h.raw(`update $s.features set enabled = true where id = 'id_numbers'`);
    await save("desk");
    for (const who of ["house", "bar"] as const) {
      await expect(save(who)).rejects.toThrow("your role");
      await expect(h.as(who, `select * from $s.show_id($1)`, [guest])).rejects.toThrow("your role");
    }
    await expect(h.as("owner", `select * from $s.guest_ids`)).rejects.toThrow("permission denied");
    expect(await h.as("manager", `select * from $s.show_id($1)`, [guest])).toEqual([
      { kind: "passport", number: "PP123456" },
    ]);
    const log = await h.raw<{ action: string; actor: string; text: string }>(
      `select action, actor_id as actor, to_jsonb(e)::text as text from $s.audit_events e
       where table_name = 'guest_ids' order by action`,
    );
    expect(log.map((l) => [l.action, l.actor])).toEqual([
      ["create", h.users.desk],
      ["view", h.users.manager],
    ]);
    expect(log.map((l) => l.text).join()).not.toContain("PP123456");
  });

  it("forgets a guest who asks, for the Owner only, and never one who is here", async () => {
    const id = await h.one<string>(
      "desk",
      `$s.save_guest(null, 'Old Guest', '+231770000009', null, 'x', true)`,
    );
    await h.as("desk", `select $s.save_id($1, 'passport', 'PP999999')`, [id]);
    await expect(h.as("manager", `select $s.forget_guest($1)`, [id])).rejects.toThrow("your role");
    await h.as("owner", `select $s.forget_guest($1)`, [id]);
    expect(await h.raw(`select name, phone, note from $s.guests where id = $1`, [id])).toEqual([
      { name: "Removed guest", phone: null, note: null },
    ]);
    expect(await h.raw(`select 1 from $s.guest_ids where guest_id = $1`, [id])).toEqual([]);
    await book("101", "2027-01-18", "2027-01-19");
    await expect(h.as("owner", `select $s.forget_guest($1)`, [guest])).rejects.toThrow(
      "has a booking",
    );
  });
});

it("shows the whole house on the room board", async () => {
  await checkIn(await book("101", "2027-01-15", "2027-01-16"));
  await book("102", "2027-01-15", "2027-01-18");
  const board = await h.as<Record<string, unknown>>(
    "desk",
    `select number, stay_guest, next_guest, repair_what from $s.room_board()`,
  );
  expect(board).toHaveLength(6);
  expect(board[0]).toMatchObject({ number: "101", stay_guest: GUEST, next_guest: null });
  expect(board[1]).toMatchObject({ number: "102", stay_guest: null, next_guest: GUEST });
});
