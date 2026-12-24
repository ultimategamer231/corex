// Hospital & Clinic Management, pharmacy stock (docs/clinic-plan.md, H9): CLN-26 stock changes
// only by a delivery, a medicine given out or a count, and never goes below zero; CLN-27 the batch
// that ends first goes first, and nothing past its date; CLN-28 allergies; CLN-15 and CLN-25 who
// does not wait for money; CLN-01 a bill never names the medicine.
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
const s = uniqueSchema("clinicpharm");
const ROLES = {
  admin: "admin",
  doctor: "clinician",
  nurse: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
  pharmacist: "pharmacist",
} as const;
type Person = keyof typeof ROLES;
const people = Object.keys(ROLES) as Person[];
const users = {} as Record<Person, string>;
let ward = "";
let beds = 0;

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

async function patientWithVisit(allergy?: string) {
  const patient = await add(
    "patients",
    "id, patient_number, first_name, last_name, has_allergies, allergy_notes",
    "$1, '', 'Kebeh', 'Kamara', $2, $3",
    [randomUUID(), allergy !== undefined, allergy ?? null],
  );
  const visit = await add("encounters", "patient_id, clinician_id", "$1, $2", [
    patient,
    users.doctor,
  ]);
  return { patient, visit };
}
const prescribe = (visit: string, medicine: string, home = false, allergies = false) =>
  call(
    "doctor",
    "prescribe",
    visit,
    medicine,
    "2 tablets",
    "Morning and evening",
    3,
    null,
    allergies,
    home,
  );

let names = 0;
/** A medicine at US$0.25 with these batches: [days until it ends, how many]. */
async function medicine(...batches: [number, number][]) {
  names += 1;
  const name = `Medicine ${names} 500 mg`;
  const id = await call("pharmacist", "set_medicine", name, "Tablet", 10);
  await call("admin", "set_medicine_price", id, 25, "USD");
  for (const [days, quantity] of batches) await deliver(id, days, quantity);
  return { id, name };
}
const day = async (days: number) =>
  (await one<{ d: string }>(`select (current_date + $1::int)::text as d`, [days])).d;
/** As the page sends it. A batch that is past its date gets there as time does. */
async function deliver(id: string, days: number, quantity: number, who: Person = "pharmacist") {
  const expires = days > 0 ? await day(days) : await day(1);
  await as(who, `select ${s}.add_delivery($1, $2::text::jsonb, 'Supplier')`, [
    randomUUID(),
    JSON.stringify([{ medicine_id: id, quantity, expires_on: expires, batch_no: `B${days}` }]),
  ]);
  if (days <= 0)
    await sql.unsafe(
      `update ${s}.medicine_batches set expires_on = $1 where medicine_id = $2 and batch_no = $3`,
      [await day(days), id, `B${days}`],
    );
}
type Batch = { id: string; batch_no: string; units_left: number };
const batches = async (id: string) =>
  Object.fromEntries(
    (
      await as<Batch>("pharmacist", `select * from ${s}.medicine_batches where medicine_id = $1`, [
        id,
      ])
    ).map((b) => [b.batch_no, b]),
  );
const stock = async (id: string, who: Person = "pharmacist") =>
  (
    await as<{ in_stock: number; promised: number; past_date: number; used_30_days: number }>(
      who,
      `select * from ${s}.medicine_stock($1)`,
      [id],
    )
  )[0];
const prepare = (lines: object[], allergies = false, who: Person = "pharmacist") =>
  as(who, `select ${s}.prepare_medicines($1::text::jsonb, $2)`, [JSON.stringify(lines), allergies]);
type Line = {
  item_id: string;
  dispensing_id: string;
  medicine_id: string | null;
  state: string;
  allergy_notes: string | null;
  stopped: boolean;
};
const list = (patient: string, which = "open", who: Person = "pharmacist") =>
  as<Line>(who, `select * from ${s}.pharmacy_list($1) where patient_id = $2`, [which, patient]);
const give = (id: string | undefined, who: Person = "pharmacist") =>
  as(who, `select ${s}.give_medicines($1::uuid[])`, [[id]]);
const charge = (patient: string) =>
  one<{
    id: string;
    description: string;
    unit_price_minor: string;
    done_at: Date | null;
    cancelled_at: Date | null;
    invoice_id: string | null;
  }>(
    `select * from ${s}.charges where patient_id = $1 and source = 'medicine' order by created_at desc limit 1`,
    [patient],
  );
/** The cashier makes the bill and takes the money. */
async function pay(patient: string, cents: number) {
  const bill = await call("cashier", "bill_charges", [(await charge(patient)).id]);
  await as("cashier", `select * from ${s}.record_payment($1, $2, $3, 'USD', 'cash')`, [
    randomUUID(),
    bill,
    cents,
  ]);
  return bill;
}
/** Prepared, with the dispensing. */
async function prepared(quantity: number, ...stocked: [number, number][]) {
  const m = await medicine(...stocked);
  const p = await patientWithVisit();
  const item = await prescribe(p.visit, m.name);
  await prepare([{ item_id: item, medicine_id: m.id, quantity }]);
  const [line] = await list(p.patient);
  return { ...p, medicine: m, item, id: line?.dispensing_id ?? "" };
}
/** A patient in a bed with a medicine for the ward. */
async function inBed(name: string) {
  const p = await patientWithVisit();
  const stay = await call("doctor", "ask_admission", p.visit, ward, "Severe malaria");
  beds += 1;
  await call(
    "nurse",
    "give_bed",
    stay,
    await add("beds", "ward_id, name", "$1, $2", [ward, `T${beds}`]),
  );
  return { ...p, stay, item: await prescribe(p.visit, name) };
}
const bring = (id: string, lines: object[], who: Person = "pharmacist") =>
  as(who, `select ${s}.bring_to_ward($1, $2, $3::text::jsonb)`, [id, ward, JSON.stringify(lines)]);

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const who of people) {
    users[who] = await createTestUser(keys, testEmail(`pharm-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], ROLES[who], who],
    );
  }
  await sql.unsafe(
    `insert into ${s}.settings (org_name, timezone) values ('Test Hospital', 'UTC')`,
  );
  ward = await call("admin", "set_ward", null, "Women's ward", true, null);
}, 120_000);

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("the stock (CLN-26, CLN-27)", () => {
  it("grows with a delivery, once, and joins the same batch", async () => {
    const m = await medicine([100, 40]);
    await deliver(m.id, 100, 10);
    expect((await batches(m.id)).B100?.units_left).toBe(50);
    const id = randomUUID();
    const lines = JSON.stringify([
      { medicine_id: m.id, quantity: 5, expires_on: await day(30), batch_no: "N" },
    ]);
    for (let i = 0; i < 2; i += 1)
      await as("pharmacist", `select ${s}.add_delivery($1, $2::text::jsonb)`, [id, lines]);
    expect((await stock(m.id))?.in_stock).toBe(55);
  });

  it("refuses a delivery past its date, of nothing, and by anybody else", async () => {
    const m = await medicine();
    const send = async (who: Person, quantity: number, days: number) =>
      as(who, `select ${s}.add_delivery($1, $2::text::jsonb)`, [
        randomUUID(),
        JSON.stringify([{ medicine_id: m.id, quantity, expires_on: await day(days) }]),
      ]);
    await expect(send("pharmacist", 5, 0)).rejects.toThrow(/still to come/);
    await expect(send("pharmacist", 0, 5)).rejects.toThrow(/how many/);
    for (const who of ["admin", "nurse", "cashier", "doctor"] as const)
      await expect(send(who, 5, 5), who).rejects.toThrow(/Only the pharmacist/);
    expect((await stock(m.id))?.in_stock).toBe(0);
  });

  it("uses the batch that ends first, over two batches, and never one past its date", async () => {
    const p = await prepared(30, [200, 50], [20, 25], [-1, 100]);
    expect(await stock(p.medicine.id)).toMatchObject({
      in_stock: 75,
      promised: 30,
      past_date: 100,
    });
    await pay(p.patient, 750);
    await give(p.id);
    const left = await batches(p.medicine.id);
    expect(left.B20?.units_left).toBe(0);
    expect(left.B200?.units_left).toBe(45);
    expect(left["B-1"]?.units_left).toBe(100);
    expect(await stock(p.medicine.id)).toMatchObject({
      in_stock: 45,
      promised: 0,
      used_30_days: 30,
    });
  });

  it("never promises or gives more than there is", async () => {
    const p = await prepared(8, [50, 10]);
    const other = await patientWithVisit();
    const item = await prescribe(other.visit, p.medicine.name);
    const ask = (quantity: number) =>
      prepare([{ item_id: item, medicine_id: p.medicine.id, quantity }]);
    await expect(ask(3)).rejects.toThrow(/Only 2 left/);
    await ask(2);
    await expect(
      sql.unsafe(`update ${s}.medicine_batches set units_left = -1 where medicine_id = $1`, [
        p.medicine.id,
      ]),
    ).rejects.toThrow();
  });

  it("gives the last ones to one of two patients at the same second", async () => {
    const m = await medicine([50, 5]);
    const a = await inBed(m.name);
    const b = await inBed(m.name);
    const done = await Promise.allSettled(
      [a, b].map((p) => bring(randomUUID(), [{ item_id: p.item, medicine_id: m.id, quantity: 4 }])),
    );
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect((await stock(m.id))?.in_stock).toBe(1);
  });

  it("is counted by batch, and a difference needs a reason that the Admin sees", async () => {
    const m = await medicine([50, 20], [90, 30]);
    const now = await batches(m.id);
    const count = (
      first: number,
      second: number,
      reason?: string,
      was = 20,
      who: Person = "pharmacist",
    ) =>
      as<{ d: number }>(who, `select ${s}.count_stock($1, $2::text::jsonb, $3) as d`, [
        m.id,
        JSON.stringify([
          { batch_id: now.B50?.id, was, counted: first },
          { batch_id: now.B90?.id, was: 30, counted: second },
        ]),
        reason ?? null,
      ]);
    expect((await count(20, 30))[0]?.d).toBe(0);
    await expect(count(18, 30)).rejects.toThrow(/Write why/);
    await expect(count(18, 30, "Broken", 19)).rejects.toThrow(/changed while/);
    await expect(count(18, 30, "Broken", 20, "admin")).rejects.toThrow(/Only the pharmacist/);
    expect((await count(18, 30, "Two were broken"))[0]?.d).toBe(-2);
    const history = `select kind, quantity, reason, moved_by from ${s}.stock_history($1, 'count')`;
    expect(await as("admin", history, [m.id])).toEqual([
      { kind: "count", quantity: -2, reason: "Two were broken", moved_by: "pharmacist" },
    ]);
    expect(await as("nurse", history, [m.id])).toHaveLength(0);
    // A batch that was left out of the count is noticed.
    await expect(
      as("pharmacist", `select ${s}.count_stock($1, '[]'::jsonb, 'x')`, [m.id]),
    ).rejects.toThrow(/changed while/);
  });

  it("adds up: what is left is the sum of its moves, and no move can be changed", async () => {
    const wrong = await sql.unsafe(
      `select b.id from ${s}.medicine_batches b left join ${s}.stock_moves m on m.batch_id = b.id
       group by b.id having b.units_left <> coalesce(sum(m.quantity), 0)`,
    );
    expect(wrong).toHaveLength(0);
    await expect(sql.unsafe(`update ${s}.stock_moves set quantity = 1 where true`)).rejects.toThrow(
      /as it was written/,
    );
    for (const query of [
      `update ${s}.medicine_batches set units_left = 9 where true`,
      `insert into ${s}.stock_moves (medicine_id) values (gen_random_uuid())`,
      `update ${s}.medicines set price_minor = 1 where true`,
      `select ${s}.move_stock(gen_random_uuid(), 'count', 5, 'x')`,
      `select ${s}.take_stock(gen_random_uuid(), 5, gen_random_uuid())`,
    ])
      await expect(as("pharmacist", query), query).rejects.toThrow(/permission denied/);
  });
});

describe("the list of medicines", () => {
  it("has each name once, and only the Admin sets the price (CLN-32)", async () => {
    const m = await medicine();
    await expect(
      call("pharmacist", "set_medicine", m.name.toUpperCase(), "Tablet", 0),
    ).rejects.toThrow(/already/);
    await expect(call("pharmacist", "set_medicine_price", m.id, 5, "USD")).rejects.toThrow(
      /Only the Admin/,
    );
    for (const who of ["nurse", "doctor", "cashier"] as const)
      await expect(call(who, "set_medicine", "Mine", "Tablet", 0)).rejects.toThrow(
        /Only the pharmacist/,
      );
  });

  it("cannot be left without a price, and stays while some is left", async () => {
    const id = await call("pharmacist", "set_medicine", "No price 5 mg", "Tablet", 0);
    await deliver(id, 40, 10);
    const p = await patientWithVisit();
    const item = await prescribe(p.visit, "No price 5 mg");
    const line = [{ item_id: item, medicine_id: id, quantity: 1 }];
    await expect(prepare(line)).rejects.toThrow(/no price yet/);
    await expect(
      call("pharmacist", "set_medicine", "No price 5 mg", "Tablet", 0, false, id),
    ).rejects.toThrow(/still some left/);
    // Zero is a price: nothing to pay, ready at once.
    await call("admin", "set_medicine_price", id, 0, "USD");
    await prepare(line);
    expect((await list(p.patient))[0]?.state).toBe("ready");
  });

  it("tells the doctor what is on the shelf", async () => {
    const m = await medicine([60, 7], [-3, 50]);
    const found = await as<{ medicine: string; in_stock: number | null }>(
      "doctor",
      `select * from ${s}.medicine_names()`,
    );
    expect(found.find((f) => f.medicine === m.name)?.in_stock).toBe(7);
    expect(await as("nurse", `select * from ${s}.medicine_names()`)).toHaveLength(0);
  });
});

describe("giving out over the counter", () => {
  it("goes from new to paid to given, and nobody pays twice", async () => {
    const m = await medicine([50, 40]);
    const p = await patientWithVisit();
    const item = await prescribe(p.visit, m.name.toLowerCase());
    // The same name is found by itself.
    expect((await list(p.patient))[0]).toMatchObject({ state: "new", medicine_id: m.id });
    await prepare([{ item_id: item, medicine_id: m.id, quantity: 12 }]);
    await expect(prepare([{ item_id: item, medicine_id: m.id, quantity: 12 }])).rejects.toThrow(
      /already/,
    );
    const [line] = await list(p.patient);
    expect(line?.state).toBe("to_pay");
    await expect(give(line?.dispensing_id)).rejects.toThrow(/not paid yet/);
    // The cashier and the Admin never read which medicine it is (CLN-01).
    const owed = await charge(p.patient);
    expect(owed.description).toBe("Medicine from the pharmacy");
    expect(Number(owed.unit_price_minor)).toBe(300);
    await pay(p.patient, 300);
    expect((await list(p.patient))[0]?.state).toBe("ready");
    await give(line?.dispensing_id);
    await give(line?.dispensing_id);
    expect((await stock(m.id))?.in_stock).toBe(28);
    expect(await list(p.patient)).toHaveLength(0);
    expect((await list(p.patient, "done"))[0]?.state).toBe("given");
    expect((await charge(p.patient)).done_at).not.toBeNull();
  });

  it("lets nobody else prepare or give", async () => {
    const p = await prepared(2, [50, 10]);
    for (const who of ["admin", "nurse", "doctor", "cashier", "receptionist"] as const) {
      await expect(prepare([{ item_id: p.item }], false, who), who).rejects.toThrow(
        /Only the pharmacist/,
      );
      await expect(give(p.id, who), who).rejects.toThrow(/Only the pharmacist/);
      expect(await list(p.patient, "open", who), who).toHaveLength(0);
    }
  });

  it("asks to read the allergies first, every time (CLN-28)", async () => {
    const m = await medicine([50, 10]);
    const p = await patientWithVisit("Penicillin");
    const item = await prescribe(p.visit, m.name, false, true);
    expect((await list(p.patient))[0]?.allergy_notes).toBe("Penicillin");
    const line = [{ item_id: item, medicine_id: m.id, quantity: 1 }];
    await expect(prepare(line)).rejects.toThrow(/Check the allergies first: Penicillin/);
    await prepare(line, true);
    expect(
      await one(`select allergies_seen from ${s}.dispensings where item_id = $1`, [item]),
    ).toEqual({ allergies_seen: "Penicillin" });
  });

  it("does not let an emergency wait for money (CLN-15)", async () => {
    const p = await prepared(2, [50, 10]);
    await sql.unsafe(
      `insert into ${s}.queue_entries (patient_id, encounter_id, status, emergency_at) values ($1, $2, 'done', now())`,
      [p.patient, p.visit],
    );
    expect((await list(p.patient))[0]?.state).toBe("ready");
    await give(p.id);
    // It is still to be paid.
    expect(await charge(p.patient)).toMatchObject({ cancelled_at: null, invoice_id: null });
  });

  it("can be bought elsewhere, or undone while nothing is on a bill", async () => {
    const m = await medicine([50, 10]);
    const p = await patientWithVisit();
    const item = await prescribe(p.visit, m.name);
    await prepare([{ item_id: item }]);
    expect(await list(p.patient)).toHaveLength(0);
    const [elsewhere] = await list(p.patient, "done");
    expect(elsewhere?.state).toBe("elsewhere");
    await call("pharmacist", "undo_medicine", elsewhere?.dispensing_id, "It came in");
    await prepare([{ item_id: item, medicine_id: m.id, quantity: 4 }]);
    const [line] = await list(p.patient);
    await expect(call("pharmacist", "undo_medicine", line?.dispensing_id, " ")).rejects.toThrow(
      /Write why/,
    );
    await call("pharmacist", "undo_medicine", line?.dispensing_id, "Wrong number");
    expect((await charge(p.patient)).cancelled_at).not.toBeNull();
    expect((await list(p.patient))[0]?.state).toBe("new");
  });

  it("puts a wrong hand-over back in the same batches", async () => {
    const p = await prepared(8, [10, 5], [80, 20]);
    await pay(p.patient, 200);
    await give(p.id);
    await call("pharmacist", "undo_medicine", p.id, "Wrong patient");
    const left = await batches(p.medicine.id);
    expect([left.B10?.units_left, left.B80?.units_left]).toEqual([5, 20]);
    expect((await list(p.patient))[0]?.state).toBe("ready");
    expect((await charge(p.patient)).done_at).toBeNull();
    // Paid, so the money goes back first.
    await expect(call("pharmacist", "undo_medicine", p.id, "Not needed")).rejects.toThrow(
      /on a bill already/,
    );
    await give(p.id);
    await call("pharmacist", "undo_medicine", p.id, "Again");
    expect((await stock(p.medicine.id))?.in_stock).toBe(25);
  });

  it("gives nothing while the money goes back, and starts again after that (CLN-30)", async () => {
    const p = await prepared(4, [50, 10]);
    const bill = await pay(p.patient, 100);
    const line = await one<{ id: string }>(
      `select id from ${s}.invoice_lines where invoice_id = $1`,
      [bill],
    );
    const refund = await call("cashier", "ask_refund", line.id, 100, "cash", "Not wanted");
    expect((await list(p.patient))[0]?.state).toBe("refund");
    await expect(give(p.id)).rejects.toThrow(/being given back/);
    await as("admin", `select ${s}.decide_refund($1, true)`, [refund]);
    await call("pharmacist", "undo_medicine", p.id, "Money is back");
    expect((await list(p.patient))[0]?.state).toBe("new");
  });

  it("stops when the doctor takes the medicine off", async () => {
    const p = await prepared(4, [50, 10]);
    await call("doctor", "stop_medicine", p.item, "Rash");
    expect(await list(p.patient)).toHaveLength(0);
    expect((await charge(p.patient)).cancelled_at).not.toBeNull();
    const paid = await prepared(4, [50, 10]);
    await pay(paid.patient, 100);
    await call("doctor", "stop_medicine", paid.item, "Rash");
    // Still on the list, so somebody gives the money back.
    expect((await list(paid.patient))[0]?.stopped).toBe(true);
    await expect(give(paid.id)).rejects.toThrow(/taken off/);
  });

  it("drops a line that was never paid after a week, and shows it again with the money", async () => {
    const p = await prepared(4, [50, 10]);
    await sql.unsafe(
      `update ${s}.dispensings set prepared_at = now() - interval '8 days' where id = $1`,
      [p.id],
    );
    expect(await list(p.patient)).toHaveLength(0);
    await pay(p.patient, 100);
    expect((await list(p.patient))[0]?.state).toBe("ready");
  });

  it("is not switched off while something is paid and not given", async () => {
    const p = await prepared(1, [50, 10]);
    await pay(p.patient, 25);
    const open = await one<{ v: string | null }>(`select ${s}.feature_open_work('pharmacy') as v`);
    expect(open.v).toMatch(/not given to the patient yet/);
  });

  it("does not hold up the end of a visit", async () => {
    const p = await prepared(1, [50, 10]);
    await pay(p.patient, 25);
    expect(await as("doctor", `select * from ${s}.visit_services($1)`, [p.visit])).toHaveLength(0);
    await call("doctor", "close_encounter", p.visit);
    await give(p.id);
  });
});

describe("the ward round", () => {
  it("brings medicines to the ward, on the bill of the stay, once", async () => {
    const m = await medicine([50, 40]);
    const p = await inBed(m.name);
    // A ward line is not for the counter.
    expect(await list(p.patient)).toHaveLength(0);
    const id = randomUUID();
    const line = [{ item_id: p.item, medicine_id: m.id, quantity: 6 }];
    await bring(id, line);
    await bring(id, line);
    await bring(randomUUID(), line);
    expect((await stock(m.id))?.in_stock).toBe(28);
    const [row] = await as<{ brought_total: number; medicine_id: string }>(
      "pharmacist",
      `select * from ${s}.pharmacy_wards($1) where patient_id = $2`,
      [ward, p.patient],
    );
    expect(row).toMatchObject({ brought_total: 12, medicine_id: m.id });
    expect((await charge(p.patient)).done_at).not.toBeNull();
    expect(await as("nurse", `select * from ${s}.pharmacy_wards()`)).toHaveLength(0);
  });

  it("takes a wrong one back until it is on a bill", async () => {
    const m = await medicine([50, 40]);
    const p = await inBed(m.name);
    const line = [{ item_id: p.item, medicine_id: m.id, quantity: 6 }];
    await bring(randomUUID(), line);
    const last = () =>
      one<{ id: string }>(
        `select id from ${s}.dispensings where item_id = $1 and undone_at is null limit 1`,
        [p.item],
      ).then((r) => r.id);
    await call("pharmacist", "undo_medicine", await last(), "Wrong bed");
    expect((await stock(m.id))?.in_stock).toBe(40);
    expect((await charge(p.patient)).cancelled_at).not.toBeNull();
    await bring(randomUUID(), line);
    await call("cashier", "bill_charges", [(await charge(p.patient)).id]);
    await expect(call("pharmacist", "undo_medicine", await last(), "Wrong bed")).rejects.toThrow(
      /on a bill already/,
    );
  });

  it("keeps the medicines for home at the counter, without waiting for money (CLN-25)", async () => {
    const m = await medicine([50, 40]);
    const p = await inBed(m.name);
    const home = await prescribe(p.visit, m.name, true);
    await expect(
      bring(randomUUID(), [{ item_id: home, medicine_id: m.id, quantity: 1 }]),
    ).rejects.toThrow(/not found/);
    await prepare([{ item_id: home, medicine_id: m.id, quantity: 3 }]);
    expect((await list(p.patient))[0]?.state).toBe("ready");
  });

  it("goes only to somebody who is in that ward", async () => {
    const m = await medicine([50, 40]);
    const p = await inBed(m.name);
    await call("doctor", "let_go", p.stay, "home");
    await call("receptionist", "leave_bed", p.stay);
    await expect(
      bring(randomUUID(), [{ item_id: p.item, medicine_id: m.id, quantity: 1 }]),
    ).rejects.toThrow(/not in this ward any more/);
    expect((await stock(m.id))?.in_stock).toBe(40);
  });
});

describe("who reads what (CLN-01)", () => {
  it("shows the Admin the stock, and never who got which medicine", async () => {
    const p = await prepared(2, [50, 10]);
    expect(await stock(p.medicine.id, "admin")).toMatchObject({ in_stock: 10 });
    expect(await as("admin", `select id from ${s}.dispensings`)).toHaveLength(0);
    expect(
      await as("admin", `select id from ${s}.audit_events where table_name = 'dispensings'`),
    ).toHaveLength(0);
    expect(await as("pharmacist", `select id from ${s}.patients`)).toHaveLength(0);
    expect(await as("pharmacist", `select id from ${s}.clinical_notes`)).toHaveLength(0);
    for (const who of ["nurse", "cashier", "receptionist", "lab"] as const)
      for (const table of [
        "medicines",
        "medicine_batches",
        "stock_moves",
        "dispensings",
        "deliveries",
      ])
        expect(await as(who, `select id from ${s}.${table}`), `${who} ${table}`).toHaveLength(0);
  });

  it("does nothing while the feature is off", async () => {
    await sql.unsafe(`update ${s}.features set enabled = false where id = 'pharmacy'`);
    await expect(call("pharmacist", "set_medicine", "Off", "Tablet", 0)).rejects.toThrow(
      /switched off/,
    );
    await sql.unsafe(`update ${s}.features set enabled = true where id = 'pharmacy'`);
  });
});
