// Hospital & Clinic Management, lab (docs/clinic-plan.md, H4): CLN-17 results are corrected
// and never changed, CLN-18 who sees them, CLN-09 the feature switch.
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
const s = uniqueSchema("cliniclab");
const ROLES = {
  admin: "admin",
  doctor: "clinician",
  doctor2: "clinician",
  nurse: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
  pharmacist: "pharmacist",
} as const;
type Person = keyof typeof ROLES;
const people = Object.keys(ROLES) as Person[];
const users = {} as Record<Person, string>;
const test: Record<string, string> = {};

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
async function visit(
  first: string,
  { sex = "female", born = "1990-01-01", emergency = false, by = "doctor" as Person } = {},
) {
  const patient = randomUUID();
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name, sex, date_of_birth)
     values ($1, '', $2, 'Lab', $3, $4)`,
    [patient, first, sex, born],
  );
  const entry = await call("receptionist", "add_walk_in", patient, emergency);
  return { patient, encounter: await call(by, "start_encounter", entry) };
}
const ask = (encounter: string, code: string, who: Person = "doctor") =>
  call(who, "ask_lab_test", encounter, test[code]);
/** What is typed, by the name of the field. */
async function values(code: string, typed: Record<string, string>) {
  const fields = await as<{ id: string; name: string }>(
    "lab",
    `select id, name from ${s}.lab_fields where service_id = $1`,
    [test[code]],
  );
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(typed).map(([k, v]) => [fields.find((f) => f.name === k)?.id ?? k, v]),
    ),
  );
}
const send = async (
  request: string,
  code: string,
  typed: Record<string, string>,
  { after = 0, why = null as string | null, who = "lab" as Person } = {},
) =>
  as<{ v: string }>(who, `select ${s}.send_lab_result($1, $2::text::jsonb, $3, 'Note', $4) as v`, [
    request,
    await values(code, typed),
    after,
    why,
  ]).then((r) => r[0]?.v ?? "");
type Listed = {
  id: string;
  state: string;
  paid: boolean;
  urgent: boolean;
  abnormal: boolean | null;
  version: number | null;
  unread: boolean;
  first_name: string;
};
const list = (who: Person, name = "all", encounter: string | null = null) =>
  as<Listed>(who, `select * from ${s}.lab_list($1, null, now() - interval '1 hour', $2)`, [
    name,
    encounter,
  ]);
type Finding = { name: string; value: string; flag: string | null; low: number | null };
async function findings(request: string): Promise<Record<string, string | null>> {
  const [row] = await as<{ findings: Finding[] }>(
    "doctor",
    `select findings from ${s}.lab_results_of(array[$1]::uuid[])`,
    [request],
  );
  return Object.fromEntries((row?.findings ?? []).map((f) => [f.name, f.flag]));
}
const count = async (who: Person, table: string) =>
  Number((await as<{ n: string }>(who, `select count(*) as n from ${s}.${table}`))[0]?.n);

const FBC = [
  {
    name: "Hemoglobin",
    unit: "g/dL",
    kind: "number",
    low: 13,
    high: 17,
    female_low: 12,
    female_high: 15.5,
    child_low: 11,
    child_high: 14.5,
  },
  { name: "White cells", unit: "x10⁹/L", kind: "number", low: 4, high: 11 },
];

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Hospital')`);
  await setBoughtFeatures(sql, s, { add: "all" });
  await Promise.all(
    people.map(async (who) => {
      users[who] = await createTestUser(keys, testEmail(`lab-${who}`), "Test@2026pass");
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[who], ROLES[who], who],
      );
    }),
  );
  const rows = await sql.unsafe<{ id: string; code: string }[]>(
    `insert into ${s}.services (name, code, price_minor, currency, kind) values
       ('Full blood count', 'FBC', 800, 'USD', 'lab'), ('Malaria rapid test', 'MRDT', 500, 'USD', 'lab'),
       ('Stool exam', 'STOOL', 400, 'USD', 'lab'), ('Dressing', 'DRESS', 500, 'USD', 'service')
     returning id, code`,
  );
  for (const x of rows) test[x.code] = x.id;
  await sql.unsafe(`select ${s}.set_lab_fields($1, $2::text::jsonb)`, [
    test.FBC ?? "",
    JSON.stringify(FBC),
  ]);
  await sql.unsafe(`select ${s}.set_lab_fields($1, $2::text::jsonb)`, [
    test.MRDT ?? "",
    JSON.stringify([
      {
        name: "Result",
        kind: "choice",
        choices: ["Negative", "Positive"],
        normal_choice: "Negative",
      },
    ]),
  ]);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("asking for a test", () => {
  it("goes to the lab and to the cashier, once", async () => {
    const v = await visit("Hawa");
    const request = await ask(v.encounter, "FBC");
    await expect(ask(v.encounter, "FBC")).rejects.toThrow(/already asked for/);
    expect((await list("lab", "todo")).find((r) => r.id === request)).toMatchObject({
      first_name: "Hawa",
      state: "waiting",
      paid: false,
      urgent: false,
    });
    const charges = await as<{ id: string }>(
      "cashier",
      `select id from ${s}.charges where encounter_id = $1`,
      [v.encounter],
    );
    expect(charges).toHaveLength(1);
    const invoice = await call(
      "cashier",
      "bill_charges",
      charges.map((c) => c.id),
    );
    await as("cashier", `select ${s}.take_payment($1, $2, 'USD', $3::text::jsonb)`, [
      randomUUID(),
      invoice,
      JSON.stringify([{ method: "cash", amount_minor: 800 }]),
    ]);
    expect((await list("lab", "todo")).find((r) => r.id === request)?.paid).toBe(true);
    await expect(call("nurse", "set_charge_done", charges[0]?.id ?? "", true)).rejects.toThrow(
      /when the lab sends/,
    );
    await expect(call("doctor", "close_encounter", v.encounter)).rejects.toThrow(/not done yet/);
    await send(request, "FBC", { Hemoglobin: "13.1" });
    // The result makes the service done.
    await call("doctor", "close_encounter", v.encounter);
    await expect(ask(v.encounter, "MRDT")).rejects.toThrow(/visit is closed/);
  });

  it("asks only for a test, from somebody who treats the patient", async () => {
    const v = await visit("Kou");
    await expect(ask(v.encounter, "DRESS")).rejects.toThrow(/Choose a test/);
    await expect(call("doctor", "order_service", v.encounter, test.MRDT, 1)).rejects.toThrow(
      /under Lab tests/,
    );
    for (const who of ["receptionist", "cashier", "lab", "admin", "pharmacist"] as const)
      await expect(ask(v.encounter, "MRDT", who), who).rejects.toThrow(/Only a doctor or nurse/);
    await ask(v.encounter, "MRDT", "nurse");
  });

  it("marks an emergency as urgent and puts it first (CLN-15)", async () => {
    const calm = await visit("Early");
    await ask(calm.encounter, "MRDT");
    const v = await visit("Rush", { emergency: true });
    const request = await ask(v.encounter, "MRDT");
    const [first] = await list("lab", "todo");
    expect(first).toMatchObject({ id: request, urgent: true, paid: false });
    // Nobody waits for the cashier.
    await send(request, "MRDT", { Result: "Positive" });
  });

  it("leaves the lab's list when the doctor takes it off or the money goes back", async () => {
    const v = await visit("Teta");
    const off = await ask(v.encounter, "MRDT");
    const back = await ask(v.encounter, "FBC");
    const charge = async (id: string) =>
      (
        await as<{ charge_id: string }>(
          "doctor",
          `select charge_id from ${s}.lab_requests where id = $1`,
          [id],
        )
      )[0]?.charge_id ?? "";
    await call("doctor", "cancel_charge", await charge(off), "Not needed");
    const invoice = await call("cashier", "bill_charges", [await charge(back)]);
    await as("cashier", `select ${s}.take_payment($1, $2, 'USD', $3::text::jsonb)`, [
      randomUUID(),
      invoice,
      JSON.stringify([{ method: "cash", amount_minor: 800 }]),
    ]);
    const [line] = await as<{ line_id: string }>(
      "cashier",
      `select line_id from ${s}.refundable_lines($1)`,
      [invoice],
    );
    const refund = await call("cashier", "ask_refund", line?.line_id, 800, "cash", "No tubes");
    await expect(send(back, "FBC", { Hemoglobin: "13" })).rejects.toThrow(/being given back/);
    await call("admin", "decide_refund", refund, true);
    const open = (await list("lab", "todo")).map((r) => r.id);
    expect(open).not.toContain(off);
    expect(open).not.toContain(back);
    await expect(send(off, "MRDT", { Result: "Negative" })).rejects.toThrow(/took this test off/);
    expect((await list("doctor", "all", v.encounter)).map((r) => r.state)).toEqual([
      "stopped",
      "stopped",
    ]);
    // A new one can be asked for.
    await ask(v.encounter, "MRDT");
  });
});

describe("results (CLN-17)", () => {
  it("compares with the normal values of a man, a woman and a child", async () => {
    for (const [who, options, flag] of [
      ["Man", { sex: "male" }, "low"],
      ["Woman", { sex: "female" }, "normal"],
      ["Child", { sex: "male", born: "2022-05-01" }, "normal"],
    ] as const) {
      const v = await visit(who, options);
      const request = await ask(v.encounter, "FBC");
      await send(request, "FBC", { Hemoglobin: "12.4", "White cells": "12" });
      // Children have no normal value for white cells here, so nothing is said about it.
      expect(await findings(request), who).toEqual({
        Hemoglobin: flag,
        "White cells": who === "Child" ? null : "high",
      });
    }
  });

  it("refuses what cannot be right", async () => {
    const v = await visit("Wrong");
    const fbc = await ask(v.encounter, "FBC");
    const mrdt = await ask(v.encounter, "MRDT");
    const stool = await ask(v.encounter, "STOOL");
    await expect(send(fbc, "FBC", {})).rejects.toThrow(/Enter the result/);
    await expect(send(fbc, "FBC", { Hemoglobin: "twelve" })).rejects.toThrow(/a number for/);
    await expect(send(fbc, "FBC", { Hemoglobin: "NaN" })).rejects.toThrow(/a number for/);
    await expect(send(fbc, "FBC", { [randomUUID()]: "12" })).rejects.toThrow(/was changed/);
    await expect(send(mrdt, "MRDT", { Result: "Maybe" })).rejects.toThrow(/from the list/);
    await expect(send(stool, "STOOL", { result: " " })).rejects.toThrow(/Enter the result/);
    await send(stool, "STOOL", { result: "Hookworm eggs seen" });
    expect(await findings(stool)).toEqual({ Result: undefined });
    for (const who of ["doctor", "nurse", "admin", "cashier", "receptionist"] as const)
      await expect(send(mrdt, "MRDT", { Result: "Negative" }, { who }), who).rejects.toThrow(
        /Only the Lab/,
      );
  });

  it("adds a correction next to the first result, and the doctor is told again", async () => {
    const v = await visit("Fix");
    const request = await ask(v.encounter, "MRDT");
    const first = await send(request, "MRDT", { Result: "Negative" });
    const unread = async (who: Person) =>
      (await list(who, "new")).filter((r) => r.id === request).length;
    expect(await unread("doctor")).toBe(1);
    expect(await unread("doctor2")).toBe(0);
    await expect(call("doctor2", "mark_result_read", first)).rejects.toThrow(/of this visit/);
    await expect(call("lab", "mark_result_read", first)).rejects.toThrow(/Only a doctor/);
    await call("doctor", "mark_result_read", first);
    expect(await unread("doctor")).toBe(0);

    await expect(send(request, "MRDT", { Result: "Positive" })).rejects.toThrow(/in the meantime/);
    await expect(send(request, "MRDT", { Result: "Positive" }, { after: 1 })).rejects.toThrow(
      /what was wrong/,
    );
    await send(request, "MRDT", { Result: "Positive" }, { after: 1, why: "Read too early" });
    expect(await unread("doctor")).toBe(1);
    const versions = await as<{ version: number; findings: Finding[]; correction_reason: string }>(
      "doctor",
      `select version, findings, correction_reason from ${s}.lab_results_of(array[$1]::uuid[])`,
      [request],
    );
    expect(versions.map((x) => [x.version, x.findings[0]?.value, x.correction_reason])).toEqual([
      [2, "Positive", "Read too early"],
      [1, "Negative", null],
    ]);
  });

  it("cannot be changed or deleted, not even by a script", async () => {
    for (const query of [
      `update ${s}.lab_results set findings = '[]'`,
      `update ${s}.lab_results set note = 'Other'`,
      `update ${s}.lab_results set read_at = null where read_at is not null`,
      `delete from ${s}.lab_results`,
      `delete from ${s}.lab_requests`,
    ])
      await expect(sql.unsafe(query), query).rejects.toThrow();
    for (const who of ["lab", "doctor", "admin"] as const)
      await expect(as(who, `update ${s}.lab_results set note = 'Other'`)).rejects.toThrow(
        /permission denied/,
      );
  });

  it("keeps the normal values of the day it was sent", async () => {
    const v = await visit("Keep");
    const request = await ask(v.encounter, "MRDT");
    await send(request, "MRDT", { Result: "Positive" });
    await as("lab", `select ${s}.set_lab_fields($1, $2::text::jsonb)`, [
      test.MRDT,
      JSON.stringify([{ name: "Result", kind: "choice", choices: ["Negative", "Positive"] }]),
    ]);
    expect(await findings(request)).toEqual({ Result: "abnormal" });
    for (const who of ["doctor", "nurse", "cashier"] as const)
      await expect(
        as(who, `select ${s}.set_lab_fields($1, '[]'::jsonb)`, [test.MRDT]),
      ).rejects.toThrow(/Only the Admin or the Lab/);
    await expect(
      as("admin", `select ${s}.set_lab_fields($1, $2::text::jsonb)`, [
        test.MRDT,
        JSON.stringify([{ name: "Level", kind: "number", low: 9, high: 2 }]),
      ]),
    ).rejects.toThrow();
  });
});

describe("who sees results (CLN-18)", () => {
  it("shows them to the lab and the doctors only", async () => {
    const v = await visit("Private");
    const request = await ask(v.encounter, "FBC");
    await send(request, "FBC", { Hemoglobin: "8" });
    const file = [randomUUID(), `lab_results/${request}/x.pdf`] as const;
    const [result] = await as<{ id: string }>("lab", `select id from ${s}.lab_results limit 1`);
    const add = (who: Person, id: string, owner = result?.id ?? "") =>
      as(
        who,
        `insert into ${s}.files (id, bucket_path, owner_table, owner_id, mime_type, size_bytes)
         values ($1, $2, 'lab_results', $3, 'application/pdf', 10)`,
        [id, `${file[1]}-${id}`, owner],
      );
    await add("lab", file[0]);
    await expect(add("lab", randomUUID(), randomUUID())).rejects.toThrow(/row-level security/);
    for (const who of people) {
      const sees = ["doctor", "doctor2", "lab"].includes(who);
      expect((await count(who, "lab_results")) > 0, who).toBe(sees);
      expect(
        (await as(who, `select 1 from ${s}.files where owner_table = 'lab_results'`)).length > 0,
        who,
      ).toBe(sees);
      expect((await list(who, "all")).length > 0, who).toBe(sees);
      expect(
        (await as(who, `select 1 from ${s}.lab_results_of(array[$1]::uuid[])`, [request])).length,
        who,
      ).toBe(sees ? 1 : 0);
      if (!["lab", "admin"].includes(who) && who !== "doctor")
        await expect(add(who, randomUUID()), who).rejects.toThrow(/row-level security/);
    }
    await expect(add("admin", randomUUID())).rejects.toThrow(/row-level security/);
    const [forNurse] = await list("nurse", "all", v.encounter);
    expect(forNurse).toMatchObject({ state: "sent", abnormal: null });
    for (const who of ["receptionist", "cashier", "admin"] as const)
      expect(await list(who, "all", v.encounter), who).toEqual([]);
  });

  it("keeps the patient list, visits and notes away from the lab", async () => {
    for (const table of ["patients", "encounters", "queue_entries", "clinical_notes", "charges"])
      expect(await count("lab", table), table).toBe(0);
    const tables = await as<{ table_name: string }>(
      "admin",
      `select distinct table_name from ${s}.audit_events`,
    );
    const names = tables.map((t) => t.table_name);
    expect(names).toContain("lab_fields");
    expect(names).not.toContain("lab_results");
    expect(names).not.toContain("lab_requests");
  });
});

describe("the switch (CLN-09)", () => {
  it("waits for open tests, then refuses new ones and keeps old results readable", async () => {
    await expect(call("admin", "set_feature", "lab_tests", false)).rejects.toThrow(
      /still wait for a result/,
    );
    for (const r of await list("lab", "todo")) {
      const [row] = await as<{ charge_id: string }>(
        "doctor",
        `select charge_id from ${s}.lab_requests where id = $1`,
        [r.id],
      );
      await call("doctor", "cancel_charge", row?.charge_id ?? "", "End of the test");
    }
    await call("admin", "set_feature", "lab_tests", false);
    const v = await visit("Off");
    await expect(ask(v.encounter, "FBC")).rejects.toThrow(/switched off/);
    // Without the lab, a test is a service like the others.
    await call("doctor", "order_service", v.encounter, test.FBC, 1);
    expect(await count("doctor", "lab_results")).toBeGreaterThan(0);
    await call("admin", "set_feature", "lab_tests", true);
  });
});
