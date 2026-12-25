// Corex Hotel: the reports and the activity log (H12; HOT-05, HOT-08 and CORE-03). Every figure
// is compared with what the bills, the payments and the box say.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Hotel, openHotel, type Person } from "./hotel-helpers.ts";

let h: Hotel;
let palm = "";
let company = "";
let naomi = "";
let samuel = "";
let first = { booking: "", room: "", bill: "" };

const only = async <T = string>(query: string, args: unknown[] = []) =>
  (await h.raw<{ v: T }>(query, args))[0]?.v as T;

async function stay(who: string, room: string, until: string, firm: string | null = null) {
  const booking = crypto.randomUUID();
  await h.one("desk", `$s.walk_in($1, $2, $3, false, $4::jsonb, 1, 0, null, $5)`, [
    booking,
    who,
    until,
    [{ room: await h.roomId(room) }],
    firm,
  ]);
  return {
    booking,
    room: await only(`select id as v from $s.booking_rooms where booking_id = $1`, [booking]),
    bill: await only(`select id as v from $s.bills where booking_id = $1`, [booking]),
  };
}
const guest = (name: string) =>
  h.one<string>("desk", `$s.save_guest(null, $1, null, null, null, false)`, [name]);
const report = <T extends Record<string, unknown>>(
  name: string,
  from = "2027-01-15",
  to = "2027-01-17",
  who: Person = "manager",
) => h.as<T>(who, `select * from $s.${name}($1, $2)`, [from, to]);

beforeAll(async () => {
  h = await openHotel("hot_report");
  await h.as("manager", `select $s.set_rate(200)`);
  palm = crypto.randomUUID();
  await h.as("owner", `select $s.save_menu_item($1, 'Mains', 'Palm butter', 1500)`, [palm]);
  company = await h.one<string>(
    "manager",
    `$s.save_company(null, 'Rivercess Water', 'Ruth Kollie', null, null, 'Sinkor', null, 30)`,
  );
  await h.as("manager", `select $s.save_company_pays($1, true, false, null, '{}', '{}')`, [
    company,
  ]);
  naomi = await guest("Naomi Reeves");
  samuel = await guest("Samuel Toe");
  await h.as("manager", `select $s.set_company_guest($1, $2, true)`, [company, naomi]);

  // Friday: Samuel in 101 for two nights, Naomi in 201 for the company, and 102 is broken.
  first = await stay(samuel, "101", "2027-01-17");
  await stay(naomi, "201", "2027-01-16", company);
  const repair = crypto.randomUUID();
  await h.as("desk", `select $s.report_problem($1, $2, null, 'Water on the floor')`, [
    repair,
    await h.roomId("102"),
  ]);
  await h.as("manager", `select $s.close_room($1, '2027-01-17')`, [repair]);
  await h.one("desk", `$s.take_payment($1, $2, 'cash', 'LRD', 400000, null, null)`, [
    crypto.randomUUID(),
    first.bill,
  ]);
  const order = crypto.randomUUID();
  const spare = crypto.randomUUID();
  await h.one("bar", `$s.save_order($1, 'Table 4', $2::jsonb)`, [
    order,
    [
      { id: crypto.randomUUID(), item: palm, count: 2 },
      { id: spare, item: palm, count: 1 },
    ],
  ]);
  await h.one("bar", `$s.take_item_back($1, 'Dropped')`, [spare]);
  await h.one("bar", `$s.order_to_room($1, $2)`, [order, first.room]);
  await h.clock("2027-01-16 14:30");
  await h.as("desk", `select $s.catch_up()`);
}, 90_000);
afterAll(() => h.close());

describe("rooms", () => {
  type Night = {
    night: string;
    type_id: string;
    sold: number;
    could: number;
    repair: number;
    amount_minor: string;
  };
  it("a night is sold when it is on a bill, and a broken room could not be sold", async () => {
    const standard = await h.typeId("Standard");
    const deluxe = await h.typeId("Deluxe");
    const list = await h.as<Night>(
      "manager",
      `select night::text, type_id, sold, could, repair, amount_minor
       from $s.night_report('2027-01-14', '2027-01-16')`,
    );
    const of = (night: string, type: string) =>
      list.find((n) => n.night === night && n.type_id === type);
    // Three standard rooms, one under repair, one sold. A Friday costs more.
    expect(of("2027-01-15", standard)).toMatchObject({
      sold: 1,
      could: 2,
      repair: 1,
      amount_minor: "5000",
    });
    expect(of("2027-01-15", deluxe)).toMatchObject({ sold: 1, could: 2, amount_minor: "7200" });
    // In the afternoon tonight is on no bill yet, but Samuel stays.
    expect(of("2027-01-16", standard)).toMatchObject({ sold: 1, could: 2, repair: 1 });
    expect(of("2027-01-16", deluxe)).toMatchObject({ sold: 0, could: 2, amount_minor: "0" });
    // Before the rooms were there.
    expect(list.filter((n) => n.night === "2027-01-14")).toEqual([]);
  });

  it("is the same money as on the bills, once the night has begun", async () => {
    await h.clock("2027-01-16 19:00");
    await h.as("desk", `select $s.catch_up()`);
    const list = await report<{ amount_minor: string }>("night_report");
    const lines = await only<string>(
      `select sum(amount_minor) as v from $s.bill_lines where kind = 'night'`,
    );
    expect(list.reduce((t, n) => t + Number(n.amount_minor), 0)).toBe(Number(lines));
  });
});

describe("money", () => {
  it("what was sold is every line of every bill", async () => {
    const list = await report<{ kind: string; count: number; amount_minor: string }>("sold_report");
    expect(list.find((l) => l.kind === "night")).toMatchObject({ count: 3 });
    expect(list.find((l) => l.kind === "food")).toMatchObject({ amount_minor: "3000" });
    expect(list.reduce((t, l) => t + Number(l.amount_minor), 0)).toBe(
      Number(await only<string>(`select sum(amount_minor) as v from $s.bill_lines`)),
    );
  });

  it("the restaurant counts what was eaten, not what was taken back", async () => {
    expect(await report("food_report")).toEqual([
      { part: "Mains", name: "Palm butter", count: 2, amount_minor: "3000" },
    ]);
  });

  it("what a company bought, paid and still owes", async () => {
    expect(await report("company_report")).toEqual([
      {
        company_id: company,
        name: "Rivercess Water",
        currency: "USD",
        nights: 1,
        bought_minor: "7200",
        paid_minor: "0",
        open_minor: "7200",
      },
    ]);
  });

  it("lists every discount and every line that was taken off, with who and why (HOT-05)", async () => {
    await h.as("desk", `select $s.give_discount($1, $2, 200, 'Noise in the night')`, [
      crypto.randomUUID(),
      first.bill,
    ]);
    const list = await report<{ kind: string; reason: string; asked_by: string }>(
      "taken_off_report",
    );
    expect(list.find((l) => l.kind === "discount")).toMatchObject({
      reason: "Noise in the night",
      about: "Samuel Toe",
      amount_minor: "-200",
      asked_by: h.users.desk,
      currency: "USD",
    });
    expect(list.find((l) => l.kind === "order")).toMatchObject({
      reason: "Dropped",
      about: "Table 4",
      amount_minor: "-1500",
      asked_by: h.users.bar,
    });
  });
});

const REPORTS = [
  "night_report",
  "sold_report",
  "food_report",
  "company_report",
  "taken_off_report",
];
describe("who may read", () => {
  it("only the Manager and the Owner open a report (HOT-08)", async () => {
    for (const name of REPORTS) {
      await expect(report(name, "2027-01-15", "2027-01-17", "owner")).resolves.toBeDefined();
      for (const who of ["desk", "house", "bar"] as const)
        await expect(
          report(name, "2027-01-15", "2027-01-17", who),
          `${name} ${who}`,
        ).rejects.toThrow("You cannot do this with your role.");
    }
  });
});

type Entry = {
  at: string;
  actor_id: string;
  actor_name: string;
  changes: { table: string; action: string; count: number; guest: string | null; room: string }[];
};
const log = (who: Person, list = "changes", more = "") =>
  h.as<Entry>(who, `select * from $s.activity_log('${list}'${more})`);

describe("the activity log (CORE-03)", () => {
  it("one step of a person is one entry, with the names of today", async () => {
    const list = await log("owner");
    const paid = list.find((e) => e.changes.some((c) => c.table === "bill_payments"));
    expect(paid).toMatchObject({ actor_id: h.users.desk, actor_name: "desk" });
    expect(paid?.changes.find((c) => c.table === "bill_payments")).toMatchObject({
      action: "create",
      guest: "Samuel Toe",
    });
    // The nights of a room are written with the booking and are no entry by themselves.
    expect(list.flatMap((e) => e.changes).some((c) => c.table === "room_nights")).toBe(false);
  });

  it("nobody but the Owner reads it, and nobody changes it", async () => {
    for (const who of ["manager", "desk", "house", "bar"] as const)
      expect(await log(who)).toEqual([]);
    for (const query of [
      `delete from $s.audit_events where id is not null`,
      `update $s.audit_events set reason = 'x' where id is not null`,
    ])
      await expect(h.as("owner", query)).rejects.toThrow(/permission denied/);
  });

  it("goes back in time, and to one person or one part of the work", async () => {
    const all = await log("owner");
    const second = all[1] as Entry;
    const older = await h.as<Entry>("owner", `select * from $s.activity_log(p_before => $1)`, [
      second.at,
    ]);
    expect(older[0]?.at).toEqual(all[2]?.at);
    const bar = await h.as<Entry>("owner", `select * from $s.activity_log(p_actor => $1)`, [
      h.users.bar,
    ]);
    expect(bar.length).toBeGreaterThan(1);
    expect(new Set(bar.map((e) => e.actor_id))).toEqual(new Set([h.users.bar]));
    const orders = await h.as<Entry>(
      "owner",
      `select * from $s.activity_log(p_tables => '{orders}')`,
    );
    expect(new Set(orders.flatMap((e) => e.changes.map((c) => c.table)))).toEqual(
      new Set(["orders"]),
    );
  });

  it("says who opened an ID number, never the number", async () => {
    await h.raw(`update $s.features set enabled = true where id = 'id_numbers'`);
    await h.as("desk", `select $s.save_id($1, 'passport', 'MP4471')`, [samuel]);
    await h.as("desk", `select $s.show_id($1)`, [samuel]);
    const [seen] = await log("owner", "views");
    expect(seen).toMatchObject({ actor_name: "desk" });
    expect(seen?.changes[0]).toMatchObject({ table: "guest_ids", guest: "Samuel Toe" });
    expect(JSON.stringify([...(await log("owner")), seen])).not.toContain("MP4471");
  });
});
