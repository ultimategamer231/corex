// Hospital & Clinic Management, wards and beds (docs/clinic-plan.md, H7): CLN-21 one bed for one
// patient, CLN-23 moves and cleaning, CLN-24 each night once, CLN-25 an open bill keeps nobody,
// CLN-31 a deposit's reference counts once, CLN-01 who reads what, CLN-09 the switch.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setBoughtFeatures } from "../src/clinic-features.ts";
import { migrateSchema } from "../src/migrations.ts";
import {
  asUser,
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const s = uniqueSchema("clinicward");
const ROLES = {
  admin: "admin",
  doctor: "clinician",
  nurse: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
} as const;
type Person = keyof typeof ROLES;
const people = Object.keys(ROLES) as Person[];
const users = {} as Record<Person, string>;
const price = { women: "", private: "", visit: "" };
const ward = { women: "", private: "", free: "" };

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
async function one<T extends object>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await sql.unsafe<T[]>(query, params as never[]);
  if (!row) throw new Error(`No row: ${query}`);
  return row;
}
const add = (table: string, columns: string, values: string, params: unknown[]) =>
  one<{ id: string }>(
    `insert into ${s}.${table} (${columns}) values (${values}) returning id`,
    params,
  ).then((r) => r.id);

async function visitOf(name = "Garmai"): Promise<{ patient: string; visit: string }> {
  const patient = await add(
    "patients",
    "id, patient_number, first_name, last_name",
    "$1, '', $2, 'Sackie'",
    [randomUUID(), name],
  );
  const visit = await add("encounters", "patient_id, clinician_id", "$1, $2", [
    patient,
    users.doctor,
  ]);
  return { patient, visit };
}
let next = 0;
/** A bed nobody used yet. */
async function newBed(wardId = ward.women): Promise<string> {
  next += 1;
  return add("beds", "ward_id, name", "$1, $2", [wardId, `T${next}`]);
}
async function waiting(wardId = ward.women) {
  const v = await visitOf();
  const admission = await call("doctor", "ask_admission", v.visit, wardId, "Severe malaria");
  return { ...v, admission };
}
async function inBed(wardId = ward.women) {
  const w = await waiting(wardId);
  const bedId = await newBed(wardId);
  await call("nurse", "give_bed", w.admission, bedId);
  return { ...w, bedId };
}
/** Puts the start of a stay `days` back, at noon. */
const since = async (admission: string, days: number) => {
  await sql.unsafe(
    `update ${s}.admissions set admitted_at = (current_date - $2::int) + interval '12 hours',
       nights_counted_to = current_date - $2::int where id = $1`,
    [admission, days],
  );
  await sql.unsafe(
    `update ${s}.bed_stays set from_at = (current_date - $2::int) + interval '12 hours'
     where admission_id = $1`,
    [admission, days],
  );
};
const nights = (admission: string) =>
  sql
    .unsafe<{ ago: number; amount: string; description: string }[]>(
      `select (current_date - night)::int as ago, unit_price_minor as amount, description
       from ${s}.charges where admission_id = $1 order by night`,
      [admission],
    )
    .then((r) => r.map((c) => [c.ago, Number(c.amount)]));

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const who of people) {
    users[who] = await createTestUser(keys, testEmail(`ward-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], ROLES[who], who],
    );
  }
  await sql.unsafe(
    `insert into ${s}.settings (org_name, timezone) values ('Test Hospital', 'UTC')`,
  );
  const service = (name: string, code: string, amount: number, kind: string) =>
    add("services", "name, code, price_minor, currency, kind", "$1, $2, $3, 'USD', $4", [
      name,
      code,
      amount,
      kind,
    ]);
  price.women = await service("Night in a ward", "NIGHT", 2000, "night");
  price.private = await service("Night in a private room", "PRIV", 5000, "night");
  price.visit = await service("Consultation", "CONS", 1000, "service");
  ward.women = await call("admin", "set_ward", null, "Women's ward", true, price.women);
  ward.private = await call("admin", "set_ward", null, "Private rooms", true, price.private);
  ward.free = await call("admin", "set_ward", null, "Observation", true, null);
}, 120_000);

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("setting up", () => {
  it("numbers new beds after the last one", async () => {
    await call("admin", "add_beds", ward.women, "w", 3);
    await call("admin", "add_beds", ward.private, "W", 2);
    const beds = await sql.unsafe<{ name: string }[]>(
      `select name from ${s}.beds where name like 'W%' order by name`,
    );
    expect(beds.map((b) => b.name)).toEqual(["W1", "W2", "W3", "W4", "W5"]);
    await expect(call("admin", "add_beds", ward.women, "W-", 3)).rejects.toThrow("letters");
    await expect(call("admin", "add_beds", ward.women, "W", 51)).rejects.toThrow("1 to 50");
  });

  it("belongs to the Admin, and prices to the price list (CLN-32)", async () => {
    await expect(call("nurse", "set_ward", null, "Mine", true, null)).rejects.toThrow(
      "Only the Admin",
    );
    await expect(call("receptionist", "add_beds", ward.women, "W", 1)).rejects.toThrow(
      "Only the Admin",
    );
    await expect(call("admin", "set_ward", null, "Men", true, price.visit)).rejects.toThrow(
      "price of a night",
    );
    await expect(call("admin", "set_ward", null, "women's WARD", true, null)).rejects.toThrow(
      "already",
    );
    await expect(
      as("admin", `update ${s}.services set active = false where id = $1`, [price.women]),
    ).rejects.toThrow("A ward uses this price");
    await expect(as("admin", `insert into ${s}.wards (name) values ('Direct')`)).rejects.toThrow(
      "permission denied",
    );
  });

  it("does not close a ward or a bed with a patient", async () => {
    const { bedId } = await inBed();
    await expect(
      call("admin", "set_ward", ward.women, "Women's ward", false, null),
    ).rejects.toThrow("Somebody is in this ward");
    await expect(call("admin", "set_bed", bedId, "T900", false)).rejects.toThrow(/in this bed/);
  });
});

describe("into a bed (CLN-21)", () => {
  it("the doctor asks, the front desk gives", async () => {
    const { visit } = await visitOf();
    for (const who of ["nurse", "receptionist", "cashier", "admin"] as const)
      await expect(call(who, "ask_admission", visit, ward.women, "x")).rejects.toThrow(
        "Only a doctor",
      );
    await expect(call("doctor", "ask_admission", visit, ward.women, " ")).rejects.toThrow(
      "Write why",
    );
    const admission = await call("doctor", "ask_admission", visit, ward.women, "Fever");
    await expect(call("doctor", "ask_admission", visit, ward.women, "Fever")).rejects.toThrow(
      "already",
    );
    const free = await newBed();
    await expect(call("cashier", "give_bed", admission, free)).rejects.toThrow(
      "Only the front desk",
    );
    await call("receptionist", "give_bed", admission, free);
    await expect(call("receptionist", "give_bed", admission, await newBed())).rejects.toThrow(
      "not waiting",
    );
  });

  it("gives one bed to one patient, also at the same second", async () => {
    const [a, b] = [await waiting(), await waiting()];
    const free = await newBed();
    const both = await Promise.allSettled([
      call("nurse", "give_bed", a.admission, free),
      call("receptionist", "give_bed", b.admission, free),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = both.find((r) => r.status === "rejected");
    expect(String(refused?.reason)).toMatch(/given to somebody else/);
    const { n } = await one<{ n: number }>(
      `select count(*)::int as n from ${s}.bed_stays where bed_id = $1`,
      [free],
    );
    expect(n).toBe(1);
  });

  it("gives one patient one bed, also at the same second", async () => {
    const { admission } = await waiting();
    const beds = [await newBed(), await newBed()];
    const both = await Promise.allSettled(beds.map((x) => call("nurse", "give_bed", admission, x)));
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("takes the wish back only while the patient waits", async () => {
    const { admission, patient, visit } = await waiting();
    await expect(call("receptionist", "cancel_admission", admission, "x")).rejects.toThrow(
      "Only a doctor or nurse",
    );
    await call("nurse", "cancel_admission", admission, "Goes home after all");
    await expect(call("nurse", "give_bed", admission, await newBed())).rejects.toThrow(
      "not waiting",
    );
    const again = await call("doctor", "ask_admission", visit, ward.women, "Worse again");
    await call("nurse", "give_bed", again, await newBed());
    await expect(call("nurse", "cancel_admission", again, "x")).rejects.toThrow("not waiting");
    expect(patient).toBeTruthy();
  });

  it("takes the patient out of the waiting room and keeps the visit open", async () => {
    const { patient, visit } = await visitOf();
    const entry = await add(
      "queue_entries",
      "patient_id, encounter_id, status",
      "$1, $2, 'with_clinician'",
      [patient, visit],
    );
    const admission = await call("doctor", "ask_admission", visit, ward.women, "Fever");
    expect(
      (
        await one<{ status: string }>(`select status from ${s}.queue_entries where id = $1`, [
          entry,
        ])
      ).status,
    ).toBe("done");
    await expect(call("doctor", "close_encounter", visit)).rejects.toThrow("in a ward");
    await call("nurse", "give_bed", admission, await newBed());
    await call("doctor", "let_go", admission, "home");
    await call("nurse", "leave_bed", admission);
    await call("doctor", "close_encounter", visit);
  });
});

describe("moving and cleaning (CLN-23)", () => {
  it("keeps every bed in the history and cleans the old one", async () => {
    const { admission, bedId } = await inBed();
    const second = await newBed(ward.private);
    await call("nurse", "move_patient", admission, second, "Asked for a private room");
    const stays = await as<{ bed_id: string; until_at: Date | null; move_reason: string | null }>(
      "receptionist",
      `select bed_id, until_at, move_reason from ${s}.bed_stays where admission_id = $1
       order by until_at nulls last`,
      [admission],
    );
    expect(stays.map((x) => [x.bed_id, x.until_at === null, x.move_reason])).toEqual([
      [bedId, false, null],
      [second, true, "Asked for a private room"],
    ]);
    const other = await waiting();
    await expect(call("nurse", "give_bed", other.admission, bedId)).rejects.toThrow(
      "being cleaned",
    );
    await expect(call("cashier", "set_bed_clean", bedId, true)).rejects.toThrow(
      "Only the front desk",
    );
    await call("receptionist", "set_bed_clean", bedId, true);
    await call("nurse", "give_bed", other.admission, bedId);
    await expect(call("nurse", "set_bed_clean", bedId, false)).rejects.toThrow("in this bed");
    await expect(call("nurse", "move_patient", admission, bedId, null)).rejects.toThrow(
      "somebody else",
    );
    await expect(call("nurse", "move_patient", admission, second, null)).rejects.toThrow("already");
  });

  it("keeps the patient in the old bed when the new one is refused", async () => {
    const { admission, bedId } = await inBed();
    const dirty = await newBed();
    await call("nurse", "set_bed_clean", dirty, false);
    await expect(call("nurse", "move_patient", admission, dirty, null)).rejects.toThrow("cleaned");
    const { bed_id } = await one<{ bed_id: string }>(
      `select bed_id from ${s}.bed_stays where admission_id = $1 and until_at is null`,
      [admission],
    );
    expect(bed_id).toBe(bedId);
  });
});

describe("nights (CLN-24)", () => {
  it("counts each night once, however often it runs", async () => {
    const { admission } = await inBed();
    await since(admission, 3);
    await Promise.all([
      call("cashier", "refresh_nights"),
      call("nurse", "refresh_nights"),
      call("admin", "refresh_nights"),
    ]);
    await call("cashier", "refresh_nights");
    expect(await nights(admission)).toEqual([
      [3, 2000],
      [2, 2000],
      [1, 2000],
    ]);
    await expect(call("lab", "refresh_nights")).rejects.toThrow("Only the front desk");
  });

  it("charges the ward the patient slept in", async () => {
    const { admission } = await inBed();
    await since(admission, 3);
    // Two nights in the ward, then one in a private room.
    await sql.unsafe(
      `update ${s}.bed_stays set until_at = current_date - interval '14 hours' where admission_id = $1`,
      [admission],
    );
    await add(
      "bed_stays",
      "admission_id, bed_id, from_at",
      "$1, $2, current_date - interval '14 hours'",
      [admission, await newBed(ward.private)],
    );
    await call("cashier", "refresh_nights");
    expect(await nights(admission)).toEqual([
      [3, 2000],
      [2, 2000],
      [1, 5000],
    ]);
  });

  it("keeps the old price for the nights before it changed", async () => {
    const own = await add(
      "services",
      "name, code, price_minor, currency, kind",
      "'Night, men', 'MEN', 1500, 'USD', 'night'",
      [],
    );
    const men = await call("admin", "set_ward", null, "Men's ward", true, own);
    const { admission } = await inBed(men);
    await since(admission, 2);
    await as("admin", `update ${s}.services set price_minor = 1800 where id = $1`, [own]);
    expect(await nights(admission)).toEqual([
      [2, 1500],
      [1, 1500],
    ]);
    // The same when the ward gets another price.
    await since(admission, 0);
    await sql.unsafe(`update ${s}.admissions set nights_counted_to = current_date where id = $1`, [
      admission,
    ]);
    await call("admin", "set_ward", men, "Men's ward", true, price.private);
    expect(await nights(admission)).toHaveLength(2);
  });

  it("charges a day stay one night, unless the center does not", async () => {
    const first = await inBed();
    await call("doctor", "let_go", first.admission, "home");
    await call("receptionist", "leave_bed", first.admission);
    await call("receptionist", "leave_bed", first.admission);
    expect(await nights(first.admission)).toEqual([[0, 2000]]);

    await call("admin", "set_day_stay", false);
    const second = await inBed();
    await call("doctor", "let_go", second.admission, "home");
    await call("receptionist", "leave_bed", second.admission);
    expect(await nights(second.admission)).toEqual([]);
    await call("admin", "set_day_stay", true);
  });

  it("does not add a day stay after a night, and charges nothing in a free ward", async () => {
    const { admission } = await inBed();
    await since(admission, 1);
    await call("doctor", "let_go", admission, "home");
    await call("nurse", "leave_bed", admission);
    expect(await nights(admission)).toEqual([[1, 2000]]);
    const free = await inBed(ward.free);
    await since(free.admission, 2);
    await call("nurse", "refresh_nights");
    expect(await nights(free.admission)).toEqual([]);
  });

  it("cannot be ordered or taken off by hand", async () => {
    const { admission, visit } = await inBed();
    await expect(call("doctor", "order_service", visit, price.women, 1)).rejects.toThrow(
      "counted by themselves",
    );
    await since(admission, 1);
    await call("cashier", "refresh_nights");
    const { id } = await one<{ id: string }>(
      `select id from ${s}.charges where admission_id = $1`,
      [admission],
    );
    await expect(call("cashier", "cancel_charge", id, "x")).rejects.toThrow("cannot be taken off");
  });
});

describe("leaving", () => {
  it("needs the doctor's word; a nurse writes down who walks out", async () => {
    const { admission, bedId } = await inBed();
    await expect(call("nurse", "leave_bed", admission)).rejects.toThrow("A doctor has to say");
    await expect(call("nurse", "let_go", admission, "home")).rejects.toThrow("Only a doctor");
    await expect(call("receptionist", "let_go", admission, "against_advice")).rejects.toThrow(
      "Only",
    );
    await call("doctor", "let_go", admission, "home");
    await expect(call("nurse", "let_go", admission, null)).rejects.toThrow("Only a doctor");
    await call("doctor", "let_go", admission, null);
    await expect(call("nurse", "leave_bed", admission)).rejects.toThrow("A doctor has to say");
    await call("nurse", "let_go", admission, "against_advice");
    await call("nurse", "leave_bed", admission);
    const { cleaning } = await one<{ cleaning: boolean }>(
      `select cleaning_since is not null as cleaning from ${s}.beds where id = $1`,
      [bedId],
    );
    expect(cleaning).toBe(true);
    await expect(call("doctor", "let_go", admission, "home")).rejects.toThrow("not in a bed");
  });

  it("never waits for the bill (CLN-25), and says only that something is open", async () => {
    const { admission, patient } = await inBed();
    await since(admission, 2);
    await call("nurse", "refresh_nights");
    const open = await as<{ patient_id: string }>(
      "nurse",
      `select * from ${s}.open_bills($1::uuid[])`,
      [[patient]],
    );
    expect(open).toEqual([{ patient_id: patient }]);
    await call("doctor", "let_go", admission, "home");
    await call("receptionist", "leave_bed", admission);
    await expect(
      as("lab", `select * from ${s}.open_bills($1::uuid[])`, [[patient]]),
    ).rejects.toThrow("Only the front desk");
  });
});

describe("money paid when admitted", () => {
  it("counts at once, once for each reference, and comes off the bill (CLN-31)", async () => {
    const { admission, patient } = await inBed();
    await since(admission, 2);
    const id = randomUUID();
    const take = (
      who: Person,
      key: string,
      amount: number,
      method: string,
      reference: string | null,
    ) => call(who, "take_deposit", key, admission, amount, "USD", method, reference);
    await expect(take("receptionist", id, 3000, "cash", null)).rejects.toThrow();
    await expect(take("cashier", id, 0, "cash", null)).rejects.toThrow("Enter the amount");
    await expect(take("cashier", id, 3000, "mobile_money", " ")).rejects.toThrow("reference");
    const number = await take("cashier", id, 3000, "mobile_money", "OM 77 A");
    expect(Number(number)).toBeGreaterThan(1000);
    // A second press is the same deposit.
    expect(await take("cashier", id, 3000, "mobile_money", "OM 77 A")).toBe(number);
    await expect(take("cashier", randomUUID(), 100, "mobile_money", "om77a")).rejects.toThrow(
      "already used",
    );

    await call("cashier", "refresh_nights");
    const charges = await sql.unsafe<{ id: string }[]>(
      `select id from ${s}.charges where admission_id = $1`,
      [admission],
    );
    const invoice = await call(
      "cashier",
      "bill_charges",
      charges.map((c) => c.id),
    );
    await as("cashier", `select * from ${s}.use_deposit($1, $2, $3)`, [randomUUID(), id, invoice]);
    const { status } = await one<{ status: string }>(
      `select status from ${s}.invoices where id = $1`,
      [invoice],
    );
    expect(status).toBe("partially_paid");
    const [left] = await as<{ left_minor: string; admission_id: string }>(
      "cashier",
      `select left_minor, admission_id from ${s}.deposit_balances where id = $1`,
      [id],
    );
    expect(left).toEqual({ left_minor: "0", admission_id: admission });

    await call("doctor", "let_go", admission, "home");
    await call("nurse", "leave_bed", admission);
    await expect(take("cashier", randomUUID(), 100, "cash", null)).rejects.toThrow("has left");
    expect(patient).toBeTruthy();
  });
});

describe("who sees what (CLN-01) and the switch (CLN-09)", () => {
  it("shows names and beds to the front desk, the reason to doctors and nurses only", async () => {
    const { admission } = await inBed();
    const reads = async (who: Person, table: string) =>
      (await as(who, `select id from ${s}.${table} where id = $1`, [admission])).length;
    for (const who of ["doctor", "nurse"] as const) {
      expect(await reads(who, "admissions")).toBe(1);
      expect(await reads(who, "admission_details")).toBe(1);
    }
    for (const who of ["receptionist", "cashier", "admin"] as const) {
      expect(await reads(who, "admissions")).toBe(1);
      expect(await reads(who, "admission_details")).toBe(0);
    }
    expect(await reads("lab", "admissions")).toBe(0);
    const log = (who: Person) =>
      as<{ table_name: string }>(
        who,
        `select distinct table_name from ${s}.audit_events where table_name like 'admission%'`,
      ).then((r) => r.map((x) => x.table_name));
    expect(await log("admin")).toEqual(["admissions"]);
  });

  it("changes nothing directly", async () => {
    const { admission } = await inBed();
    for (const query of [
      `update ${s}.admissions set status = 'left' where id = $1`,
      `delete from ${s}.bed_stays where admission_id = $1`,
      `update ${s}.admission_details set reason = 'x' where id = $1`,
    ])
      await expect(as("doctor", query, [admission])).rejects.toThrow("permission denied");
  });

  it("cannot be switched off with a patient in a bed, and is closed behind the screens", async () => {
    await expect(call("admin", "set_feature", "wards", false)).rejects.toThrow("in a bed or wait");
    await setBoughtFeatures(sql, s, { remove: ["wards"] });
    const { visit } = await visitOf();
    await expect(call("doctor", "ask_admission", visit, ward.women, "x")).rejects.toThrow(
      "switched off",
    );
    await expect(call("admin", "set_ward", null, "More", true, null)).rejects.toThrow(
      "switched off",
    );
    await setBoughtFeatures(sql, s, { add: ["wards"] });
  });
});
