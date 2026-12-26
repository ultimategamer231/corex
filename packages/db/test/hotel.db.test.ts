// Corex Hotel (docs/hotel-plan.md): the rules of the house, features, room types, rooms,
// prices and seasons, and who reads them (HOT-10, HOT-16).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EVERYBODY, type Hotel, openHotel, type Person, race } from "./hotel-helpers.ts";

let h: Hotel;
beforeAll(async () => {
  h = await openHotel("hot");
}, 60_000);
afterAll(() => h.close());

const NOT_OWNER = EVERYBODY.filter((p) => !p.startsWith("owner"));
const price = async (type: string, night: string) =>
  Number(
    (
      await h.raw<{ v: string }>(`select $s.price_of($1, $2) as v`, [await h.typeId(type), night])
    )[0]?.v,
  );

describe("the hotel's day", () => {
  it("runs from 06:00 to 06:00", async () => {
    await h.clock("2027-01-16 05:59");
    expect(await h.one("desk", "$s.today()::text")).toBe("2027-01-15");
    await h.clock("2027-01-16 06:00");
    expect(await h.one("desk", "$s.today()::text")).toBe("2027-01-16");
    await h.clock("2027-01-15 14:20");
  });
});

describe("room types and prices", () => {
  it("has a price for week nights, the weekend and a season", async () => {
    expect(await price("Standard", "2027-01-14")).toBe(4500);
    expect(await price("Standard", "2027-01-15")).toBe(5000);
    expect(await price("Standard", "2027-01-16")).toBe(5000);
    expect(await price("Standard", "2027-01-17")).toBe(4500);
    await h.as("owner", `select $s.save_season(null, 'Holiday', '2027-07-24', '2027-07-27', 15)`);
    // Saturday 24 July: the season wins over the weekend.
    expect(await price("Standard", "2027-07-24")).toBe(5175);
    expect(await price("Standard", "2027-07-28")).toBe(4500);
  });

  it("never has two seasons for one night, also when two people press at once", async () => {
    await expect(
      h.as("owner", `select $s.save_season(null, 'Other', '2027-07-27', '2027-07-30', 5)`),
    ).rejects.toThrow("meet the season Holiday");
    const { won } = await race(
      (["owner", "owner2"] as const).map((who) =>
        h.as(who, `select $s.save_season(null, $1, '2027-12-20', '2028-01-03', 20)`, [who]),
      ),
    );
    expect(won).toBe(1);
  });

  it("adds a whole floor, or nothing at all", async () => {
    const type = await h.typeId("Standard");
    await expect(
      h.as("owner", `select $s.add_rooms($1, 4, $2)`, [type, ["401", "402", "101"]]),
    ).rejects.toThrow("These rooms exist already: 101");
    await expect(
      h.as("owner", `select $s.add_rooms($1, 4, $2)`, [type, ["401", "401"]]),
    ).rejects.toThrow("there twice");
    expect(await h.one("owner", `$s.add_rooms($1, 4, $2)`, [type, ["401", "402"]])).toBe(2);
    await expect(h.as("owner", `select $s.remove_room_type($1)`, [type])).rejects.toThrow(
      "Some rooms still have this type",
    );
    for (const n of ["401", "402"])
      await h.as("owner", `select $s.remove_room($1)`, [await h.roomId(n)]);
    // The number is free for a new room.
    expect(await h.one("owner", `$s.add_rooms($1, 4, $2)`, [type, ["401"]])).toBe(1);
  });
});

describe("who may (HOT-10, HOT-16)", () => {
  const writes: [string, string][] = [
    ["prices", `select $s.save_room_type(null, 'Free', null, 2, 1, 1, null)`],
    ["rooms", `select $s.add_rooms(gen_random_uuid(), 1, '{900}')`],
    ["seasons", `select $s.save_season(null, 'x', '2030-01-01', '2030-01-02', 10)`],
    ["limits", `select $s.save_limits(100, 100, 1, 1, 'Tax', 0)`],
    ["times", `select $s.save_times('06:00', '14:00', '12:00', '18:00', 50, 6, 2, '{5,6}')`],
    ["features", `select $s.set_feature('halls', false)`],
  ];
  it.each(writes)("only the Owner changes %s", async (_name, query) => {
    for (const who of NOT_OWNER)
      await expect(h.as(who, query), who).rejects.toThrow("You cannot do this with your role");
    await expect(h.as(null, query)).rejects.toThrow("permission denied");
  });

  it("lets nobody write to a table directly", async () => {
    for (const table of ["rules", "features", "room_types", "rooms", "seasons"])
      for (const who of ["owner", "manager", "desk"] as Person[])
        await expect(h.as(who, `delete from $s.${table}`), table).rejects.toThrow(
          "permission denied",
        );
  });

  it("shows the housekeeper and the restaurant no price and no room list", async () => {
    for (const who of ["house", "bar"] as const) {
      for (const table of ["rules", "room_types", "rooms", "seasons"])
        expect(await h.as(who, `select * from $s.${table}`), table).toEqual([]);
      await expect(
        h.as(who, `select $s.price_of(gen_random_uuid(), '2027-01-15')`),
      ).rejects.toThrow("permission denied");
      // Their own membership only, not their colleagues.
      expect(await h.as(who, `select 1 from $s.memberships`)).toHaveLength(1);
    }
    expect((await h.as("desk", `select * from $s.rooms`)).length).toBeGreaterThan(5);
  });

  it("does not let an Owner change their own role", async () => {
    await expect(
      h.as("owner", `update $s.memberships set role = 'manager' where user_id = $1`, [
        h.users.owner,
      ]),
    ).rejects.toThrow("You cannot change your own role");
  });

  it("keeps the limits in order", async () => {
    await expect(h.as("owner", `select $s.save_limits(30, 20, 1, 1, 'Tax', 0)`)).rejects.toThrow(
      "cannot give more than the Manager",
    );
    await expect(
      h.as("owner", `select $s.save_times('06:00', '14:00', '19:00', '18:00', 50, 6, 2, '{5,6}')`),
    ).rejects.toThrow("must follow each other");
  });
});

describe("features", () => {
  it("are on only when bought, switched on, and what they need is on", async () => {
    const on = (id: string) => h.one("desk", `$s.feature_on($1)`, [id]);
    expect(await on("booking_deposit")).toBe(true);
    await h.as("owner", `select $s.set_feature('online_booking', false)`);
    expect(await on("booking_deposit")).toBe(false);
    await expect(h.as("owner", `select $s.set_feature('booking_deposit', true)`)).rejects.toThrow(
      "Switch on the feature it needs first",
    );
    await h.as("owner", `select $s.set_feature('online_booking', true)`);
    expect(await on("booking_deposit")).toBe(true);
    await h.raw(`update $s.features set bought = false where id = 'sms'`);
    await expect(h.as("owner", `select $s.set_feature('sms', true)`)).rejects.toThrow("Ask Corex");
    await h.raw(`update $s.features set bought = true where id = 'sms'`);
  });

  it("asks for an ID number only when the hotel switches it on (HOT-13)", async () => {
    expect(await h.one("desk", `$s.feature_on('id_numbers')`)).toBe(false);
  });
});

describe("every hotel function", () => {
  it("is closed to the public, and safe against a changed search path", async () => {
    const rows = await h.raw<{ name: string; anon: boolean; path: string[] | null }>(
      `select p.proname::text as name, has_function_privilege('anon', p.oid, 'execute') as anon,
              p.proconfig as path
       from pg_proc p where p.pronamespace = '$s'::regnamespace and p.proname <> 'clock'`,
    );
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => r.anon).map((r) => r.name)).toEqual([]);
    expect(
      rows.filter((r) => !r.path?.some((c) => /^search_path=(""|)$/.test(c))).map((r) => r.name),
    ).toEqual([]);
  });

  it("has every table read-only and in the activity log (CORE-03)", async () => {
    const tables = await h.raw<{ name: string }>(
      `select c.relname::text as name from pg_class c
       where c.relnamespace = '$s'::regnamespace and c.relkind = 'r'
         and c.relname not in ('_migrations', 'audit_events', 'document_sequences', 'counters', 'desk_signals', 'online_tries', 'test_clock')
         and (not c.relrowsecurity or not exists (
           select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'audit_row'))`,
    );
    expect(tables.map((t) => t.name)).toEqual([]);
  });
});
