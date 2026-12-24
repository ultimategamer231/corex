// Hospital & Clinic Management, care in the ward (docs/clinic-plan.md, H8): CLN-22 every dose
// ticked once and corrected, never changed; CLN-18 and CLN-01 who reads what, and for how long;
// CLN-03 a signed summary; what is due; what happens after a patient has died.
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
const s = uniqueSchema("cliniccare");
const ROLES = {
  admin: "admin",
  doctor: "clinician",
  doctor2: "clinician",
  nurse: "nurse",
  night: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
  pharmacist: "pharmacist",
} as const;
type Person = keyof typeof ROLES;
const people = Object.keys(ROLES) as Person[];
const users = {} as Record<Person, string>;
let ward = "";
let test = "";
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

/** A patient in a bed since yesterday noon, with a medicine at 08:00 and 20:00. */
async function inBed() {
  const patient = await add(
    "patients",
    "id, patient_number, first_name, last_name",
    "$1, '', 'Garmai', 'Sackie'",
    [randomUUID()],
  );
  const visit = await add("encounters", "patient_id, clinician_id", "$1, $2", [
    patient,
    users.doctor,
  ]);
  const stay = await call("doctor", "ask_admission", visit, ward, "Severe malaria");
  beds += 1;
  const bed = await add("beds", "ward_id, name", "$1, $2", [ward, `T${beds}`]);
  await call("nurse", "give_bed", stay, bed);
  await sql.unsafe(
    `update ${s}.admissions set admitted_at = current_date - interval '12 hours',
       nights_counted_to = current_date - 1 where id = $1`,
    [stay],
  );
  const item = await prescribe(visit, "Artesunate injection");
  await setTimes(stay, item, ["08:00", "20:00"]);
  // As if the hours were set when the patient came.
  await sql.unsafe(
    `update ${s}.medicine_times set from_at = current_date - interval '12 hours' where item_id = $1`,
    [item],
  );
  return { patient, visit, stay, item };
}
const prescribe = (visit: string, medicine: string, home = false) =>
  call(
    "doctor",
    "prescribe",
    visit,
    medicine,
    "120 mg",
    "Morning and evening",
    null,
    null,
    false,
    home,
  );
const setTimes = (stay: string, item: string, times: string[], who: Person = "nurse") =>
  as(who, `select ${s}.set_medicine_times($1, $2, $3::text[]::time[])`, [stay, item, times]);
type Line = {
  item_id: string;
  due_at: Date | null;
  dose_id: string | null;
  given: boolean | null;
  reason: string | null;
  ticked_by_name: string | null;
  correction_reason: string | null;
};
const chart = (stay: string, who: Person = "nurse") =>
  as<Line>(who, `select * from ${s}.medicine_chart($1)`, [stay]);
/** Yesterday evening at 20:00: always past, and after the patient came. */
const lastEvening = () =>
  one<{ at: Date }>(`select current_date - interval '4 hours' as at`).then((r) => r.at);
const due = async (stay: string, who: Person = "nurse") =>
  (
    await as<{
      admission_id: string;
      doses_due: number;
      next_dose_at: Date | null;
      no_times: number;
      vitals_due_at: Date | null;
      handover: boolean;
      orders_open: number;
    }>(who, `select * from ${s}.ward_due()`)
  ).find((d) => d.admission_id === stay);
const leave = async (stay: string, how: string) => {
  await call("doctor", "let_go", stay, how);
  await call("receptionist", "leave_bed", stay);
};

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const who of people) {
    users[who] = await createTestUser(keys, testEmail(`care-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], ROLES[who], who],
    );
  }
  await sql.unsafe(
    `insert into ${s}.settings (org_name, timezone) values ('Test Hospital', 'UTC')`,
  );
  ward = await call("admin", "set_ward", null, "Women's ward", true, null);
  test = await add(
    "services",
    "name, code, price_minor, currency, kind",
    "'Blood count', 'FBC', 800, 'USD', 'lab'",
    [],
  );
}, 120_000);

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("the medicine chart (CLN-22)", () => {
  it("shows every hour since the patient came, until tomorrow", async () => {
    const { stay } = await inBed();
    const lines = await chart(stay);
    // Yesterday 20:00, today twice, and tomorrow's hours until 24 hours from now.
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.length).toBeLessThanOrEqual(5);
    expect(lines[0]?.due_at).toEqual(await lastEvening());
    expect(lines.every((l) => l.dose_id === null)).toBe(true);
  });

  it("takes one tick for an hour, with a name and a time", async () => {
    const { stay, item } = await inBed();
    const at = await lastEvening();
    const id = randomUUID();
    await call("nurse", "tick_dose", id, stay, item, true, at, null);
    // A second press on the same page changes nothing.
    await call("nurse", "tick_dose", id, stay, item, true, at, null);
    await expect(
      call("night", "tick_dose", randomUUID(), stay, item, true, at, null),
    ).rejects.toThrow("ticked already");
    expect((await chart(stay))[0]).toMatchObject({ given: true, ticked_by_name: "nurse" });
  });

  it("asks why when it was not given", async () => {
    const { stay, item } = await inBed();
    const at = await lastEvening();
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, false, at, " "),
    ).rejects.toThrow("Write why");
    await call("nurse", "tick_dose", randomUUID(), stay, item, false, at, "Vomiting");
    expect((await chart(stay, "doctor"))[0]).toMatchObject({ given: false, reason: "Vomiting" });
  });

  it("never lets two nurses tick the same hour at the same second", async () => {
    const { stay, item } = await inBed();
    const at = await lastEvening();
    const both = await Promise.allSettled([
      call("nurse", "tick_dose", randomUUID(), stay, item, true, at, null),
      call("night", "tick_dose", randomUUID(), stay, item, true, at, null),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("refuses an hour that is not on the chart, or far ahead", async () => {
    const { stay, item } = await inBed();
    const { odd, later } = await one<{ odd: Date; later: Date }>(
      `select current_date - interval '5 hours' as odd, now() + interval '3 hours' as later`,
    );
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, true, odd, null),
    ).rejects.toThrow("not on the chart");
    const [h, m] = [later.getUTCHours(), later.getUTCMinutes()];
    await setTimes(stay, item, [`${String(h)}:${String(m).padStart(2, "0")}`]);
    const ahead = (await chart(stay)).find((l) => l.due_at && l.due_at.getTime() > Date.now());
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, true, ahead?.due_at, null),
    ).rejects.toThrow("too early");
  });

  it("gives a dose outside the hours, once", async () => {
    const { stay, visit } = await inBed();
    const item = await prescribe(visit, "Paracetamol 500 mg");
    await setTimes(stay, item, []);
    expect((await chart(stay)).filter((l) => l.item_id === item)).toHaveLength(0);
    await call("nurse", "tick_dose", randomUUID(), stay, item, true, null, "Headache");
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, true, null, null),
    ).rejects.toThrow("a moment ago");
    expect((await chart(stay)).filter((l) => l.item_id === item)).toMatchObject([
      { due_at: null, given: true, reason: "Headache" },
    ]);
  });

  it("corrects a mistake with a new row and keeps the old one", async () => {
    const { stay, item } = await inBed();
    const at = await lastEvening();
    const first = randomUUID();
    await call("nurse", "tick_dose", first, stay, item, true, at, null);
    await expect(
      call("nurse", "correct_dose", randomUUID(), first, false, "", "Asleep"),
    ).rejects.toThrow("what was wrong");
    await call("nurse", "correct_dose", randomUUID(), first, false, "Wrong patient", "Asleep");
    await expect(
      call("night", "correct_dose", randomUUID(), first, true, "Again", null),
    ).rejects.toThrow("corrected already");
    const lines = (await chart(stay)).filter((l) => l.due_at?.getTime() === at.getTime());
    expect(lines).toMatchObject([
      { given: false, reason: "Asleep", correction_reason: "Wrong patient" },
    ]);
    // Still one tick for this hour, and both rows are there.
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, true, at, null),
    ).rejects.toThrow("ticked already");
    expect(
      Number(
        (
          await one<{ n: string }>(
            `select count(*) as n from ${s}.medicine_doses where item_id = $1`,
            [item],
          )
        ).n,
      ),
    ).toBe(2);
    for (const change of ["set given = true", "set reason = 'x'"])
      await expect(
        sql.unsafe(`update ${s}.medicine_doses ${change} where id = $1`, [first]),
      ).rejects.toThrow("kept as it was written");
    await expect(
      as(
        "nurse",
        `insert into ${s}.medicine_doses (id, admission_id, item_id, given)
                   values (gen_random_uuid(), $1, $2, true)`,
        [stay, item],
      ),
    ).rejects.toThrow("permission denied");
  });

  it("keeps the hours of yesterday when the hours change", async () => {
    const { stay, item } = await inBed();
    await setTimes(stay, item, ["06:00", "14:00", "22:00", "14:00"]);
    const lines = await chart(stay);
    expect(lines[0]?.due_at).toEqual(await lastEvening());
    expect(new Set(lines.map((l) => l.due_at?.toISOString())).size).toBe(lines.length);
  });

  it("ends with the doctor's word and after the days that were written", async () => {
    const { stay, item, visit } = await inBed();
    const before = (await chart(stay)).length;
    await call("doctor", "stop_medicine", item, "Now tablets");
    const after = await chart(stay);
    expect(after.length).toBeLessThan(before);
    expect(after.every((l) => (l.due_at?.getTime() ?? 0) <= Date.now())).toBe(true);
    await expect(setTimes(stay, item, ["09:00"])).rejects.toThrow("stopped");
    await expect(
      call("nurse", "tick_dose", randomUUID(), stay, item, true, null, null),
    ).rejects.toThrow("stopped");

    const [oneDay] = await as<{ v: string }>(
      "doctor",
      `select ${s}.prescribe($1, 'Quinine', '1 tablet', 'Once a day', 1) as v`,
      [visit],
    );
    await setTimes(stay, oneDay?.v ?? "", ["00:00", "12:00"]);
    await sql.unsafe(
      `update ${s}.medicine_times set from_at = current_date - interval '12 hours' where item_id = $1`,
      [oneDay?.v ?? ""],
    );
    expect((await chart(stay)).filter((l) => l.item_id === oneDay?.v)).toHaveLength(2);
  });

  it("leaves the medicines for home off the chart", async () => {
    const { stay, visit, item } = await inBed();
    // The same medicine may be on both.
    const home = await prescribe(visit, "Artesunate injection", true);
    expect(home).not.toBe(item);
    await expect(prescribe(visit, "Artesunate injection", true)).rejects.toThrow("already");
    await expect(setTimes(stay, home, ["08:00"])).rejects.toThrow("not found");
    expect((await due(stay))?.no_times).toBe(0);
  });

  it("is for doctors and nurses only", async () => {
    const { stay, item } = await inBed();
    for (const who of ["admin", "receptionist", "cashier", "lab", "pharmacist"] as const) {
      expect(await chart(stay, who), who).toEqual([]);
      await expect(
        call(who, "tick_dose", randomUUID(), stay, item, true, null, null),
        who,
      ).rejects.toThrow("Only doctors and nurses");
      expect(await as(who, `select 1 from ${s}.ward_due()`), who).toEqual([]);
    }
  });
});

describe("what the nurse reads (CLN-18)", () => {
  it("covers patients in a bed, until they leave", async () => {
    const { patient, visit, stay } = await inBed();
    await call("doctor", "ask_lab_test", visit, test);
    const { id: request } = await one<{ id: string }>(
      `select id from ${s}.lab_requests where patient_id = $1`,
      [patient],
    );
    await add(
      "lab_results",
      "request_id, version, findings, abnormal, sent_by",
      "$1, 1, '[]'::jsonb, false, $2",
      [request, users.lab],
    );
    const seen = async (who: Person) => [
      (await as(who, `select 1 from ${s}.lab_results where request_id = $1`, [request])).length,
      (await as(who, `select 1 from ${s}.lab_results_of(array[$1]::uuid[])`, [request])).length,
      (await as(who, `select 1 from ${s}.prescription_items where patient_id = $1`, [patient]))
        .length,
    ];
    expect(await seen("nurse")).toEqual([1, 1, 1]);
    expect(await seen("doctor")).toEqual([1, 1, 1]);
    for (const who of ["admin", "receptionist", "cashier"] as const)
      expect(await seen(who), who).toEqual([0, 0, 0]);
    // The notes stay with the doctors.
    expect(await as("nurse", `select 1 from ${s}.clinical_notes`)).toEqual([]);
    await call("nurse", "write_ward_note", stay, "Slept well", false);
    await leave(stay, "home");
    expect(await seen("nurse")).toEqual([0, 0, 0]);
    expect(
      await as("nurse", `select 1 from ${s}.ward_notes where admission_id = $1`, [stay]),
    ).toEqual([]);
    expect(
      await as("doctor", `select 1 from ${s}.ward_notes where admission_id = $1`, [stay]),
    ).toHaveLength(1);
    expect(await chart(stay)).toEqual([]);
    await expect(call("nurse", "write_ward_note", stay, "Late", false)).rejects.toThrow(
      "not in a bed",
    );
  });

  it("hides all of it from the Admin's activity log (CLN-01)", async () => {
    const { rows } = await one<{ rows: string }>(
      `select count(*) as rows from ${s}.audit_events
       where table_name in ('medicine_times', 'medicine_doses', 'ward_orders', 'ward_notes', 'stay_summaries')`,
    );
    expect(Number(rows)).toBeGreaterThan(0);
    expect(
      await as(
        "admin",
        `select 1 from ${s}.audit_events
         where table_name in ('medicine_times', 'medicine_doses', 'ward_orders', 'ward_notes', 'stay_summaries')`,
      ),
    ).toEqual([]);
  });
});

describe("what is due", () => {
  it("counts doses, medicines without hours, orders and an unread hand-over", async () => {
    const { stay, item, visit } = await inBed();
    const first = await due(stay);
    expect(first?.doses_due).toBeGreaterThanOrEqual(1);
    const at = await lastEvening();
    await call("nurse", "tick_dose", randomUUID(), stay, item, true, at, null);
    expect((await due(stay))?.doses_due).toBe((first?.doses_due ?? 0) - 1);

    await prescribe(visit, "Folic acid");
    const order = await call("doctor", "ask_ward", stay, "Drip until 4 pm");
    await expect(call("nurse", "ask_ward", stay, "Mine")).rejects.toThrow("Only a doctor");
    const note = await call("nurse", "write_ward_note", stay, "Drip ends at 4 pm", true);
    expect(await due(stay)).toMatchObject({ no_times: 1, orders_open: 1, handover: true });
    await expect(call("nurse", "read_handover", note)).rejects.toThrow("next shift");
    await call("night", "read_handover", note);
    await call("nurse", "set_ward_order_done", order, true);
    await call("night", "set_ward_order_done", order, true);
    expect(await one(`select done_by from ${s}.ward_orders where id = $1`, [order])).toEqual({
      done_by: users.nurse,
    });
    expect(await due(stay)).toMatchObject({ orders_open: 0, handover: false });
  });

  it("asks for vital signs every six hours, or as the doctor says", async () => {
    const { stay, patient } = await inBed();
    const { came } = await one<{ came: Date }>(
      `select admitted_at as came from ${s}.admissions where id = $1`,
      [stay],
    );
    const hours = async () =>
      (((await due(stay))?.vitals_due_at?.getTime() ?? 0) - came.getTime()) / 3_600_000;
    expect(await hours()).toBe(6);
    await call("doctor", "set_vitals_every", stay, 2);
    expect(await hours()).toBe(2);
    await expect(call("nurse", "set_vitals_every", stay, 24)).rejects.toThrow("Only a doctor");
    await expect(call("doctor", "set_vitals_every", stay, 5)).rejects.toThrow("how often");
    await as(
      "nurse",
      `insert into ${s}.vitals (id, patient_id, temperature_c, recorded_at)
       values (gen_random_uuid(), $1, 37.2, $2)`,
      [patient, new Date(came.getTime() + 3 * 3_600_000)],
    );
    expect(await hours()).toBe(5);
    await call("doctor", "set_vitals_every", stay, null);
    expect((await due(stay))?.vitals_due_at).toBeNull();
  });
});

describe("another doctor", () => {
  it("takes over the stay and the visit", async () => {
    const { stay, visit } = await inBed();
    await expect(call("nurse", "set_stay_doctor", stay, users.doctor2)).rejects.toThrow(
      "Only a doctor",
    );
    await expect(call("doctor", "set_stay_doctor", stay, users.nurse)).rejects.toThrow(
      "Choose a doctor",
    );
    await call("doctor", "set_stay_doctor", stay, users.doctor2);
    expect(
      await one(
        `select a.doctor_id, e.clinician_id from ${s}.admissions a
         join ${s}.encounters e on e.id = a.encounter_id where a.id = $1 and e.id = $2`,
        [stay, visit],
      ),
    ).toEqual({ doctor_id: users.doctor2, clinician_id: users.doctor2 });
  });
});

describe("the summary (CLN-03)", () => {
  const save = (who: Person, stay: string, sign: boolean, was: string | null, why?: string) =>
    call(who, "save_summary", stay, was, "Medicine by drip", "Rest", sign, null, null, why ?? null);

  it("is a draft until a doctor signs, then only corrected", async () => {
    const { stay } = await inBed();
    await expect(save("nurse", stay, false, "Malaria")).rejects.toThrow("Only a doctor");
    const draft = await save("doctor", stay, false, null);
    const read = (who: Person) =>
      as<{ version: number; what_it_was: string }>(
        who,
        `select version, what_it_was from ${s}.stay_summaries where admission_id = $1 order by version`,
        [stay],
      );
    expect(await read("nurse")).toEqual([]);
    await expect(save("doctor", stay, true, " ")).rejects.toThrow("before you sign");
    expect(await save("doctor", stay, true, "Malaria")).toBe(draft);
    expect(await read("nurse")).toEqual([{ version: 1, what_it_was: "Malaria" }]);
    for (const who of ["admin", "receptionist", "cashier"] as const)
      expect(await read(who), who).toEqual([]);

    await expect(save("doctor2", stay, true, "Pneumonia")).rejects.toThrow("what was wrong");
    await save("doctor2", stay, true, "Pneumonia", "Wrong word");
    expect((await read("doctor")).map((r) => r.version)).toEqual([1, 2]);
    await expect(
      sql.unsafe(`update ${s}.stay_summaries set at_home = 'x' where id = $1`, [draft]),
    ).rejects.toThrow("Write a correction");
    // Also after the patient has left.
    await leave(stay, "home");
    await save("doctor", stay, false, "Typhoid", "One more");
    expect(await read("doctor")).toHaveLength(3);
  });

  it("does not ask somebody back in the past", async () => {
    const { stay } = await inBed();
    await expect(
      call("doctor", "save_summary", stay, "A", "B", null, true, "2020-01-01", null, null),
    ).rejects.toThrow("still to come");
  });
});

describe("when a patient has died", () => {
  const book = (patient: string, days: number) =>
    add(
      "appointments",
      "id, patient_id, clinician_id, starts_at",
      `gen_random_uuid(), $1, $2, date_trunc('hour', now()) + $3::int * interval '1 day'
         + $4::int * interval '1 minute'`,
      [patient, users.doctor2, days, beds * 20],
    );

  it("cancels what is to come once the bed is empty, and books nothing new", async () => {
    const { patient, stay } = await inBed();
    const appointment = await book(patient, 5);
    await call("doctor", "let_go", stay, "died");
    // The doctor may still have pressed the wrong one.
    expect(await one(`select died_on from ${s}.patients where id = $1`, [patient])).toEqual({
      died_on: null,
    });
    await call("nurse", "leave_bed", stay);
    expect(
      await one(`select status, cancel_reason from ${s}.appointments where id = $1`, [appointment]),
    ).toEqual({ status: "cancelled", cancel_reason: "The patient has died" });
    await expect(book(patient, 9)).rejects.toThrow("has died");
    await expect(
      as(
        "receptionist",
        `insert into ${s}.queue_entries (id, patient_id) values (gen_random_uuid(), $1)`,
        [patient],
      ),
    ).rejects.toThrow("has died");
    // A mistake is put right by a doctor.
    await expect(call("receptionist", "set_died", patient, null)).rejects.toThrow("Only a doctor");
    await call("doctor", "set_died", patient, null);
    await book(patient, 9);
  });

  it("is not typed in the patient form", async () => {
    const { patient } = await inBed();
    await expect(
      as("receptionist", `update ${s}.patients set died_on = current_date where id = $1`, [
        patient,
      ]),
    ).rejects.toThrow("Only a doctor");
    await expect(call("doctor", "set_died", patient, "2099-01-01")).rejects.toThrow("not come yet");
    await expect(call("doctor", "set_died", patient, "2026-01-01")).rejects.toThrow("in a ward");
  });
});
