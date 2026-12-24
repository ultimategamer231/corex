// Hospital & Clinic Management, foundation (docs/clinic-plan.md, H1): CLN-09 features that
// can be chosen, what the Lab and Pharmacist roles see, CLN-16 corrections after a visit.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clinicFeatures, setBoughtFeatures } from "../src/clinic-features.ts";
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
const s = uniqueSchema("clinicfeat");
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
const users = {} as Record<Person, string>;
const patient = randomUUID();
let visit = "";
let note = "";

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
const on = async (id: string) =>
  (await sql.unsafe<{ on: boolean }[]>(`select ${s}.feature_on($1) as on`, [id]))[0]?.on;
const switchTo = (who: Person, id: string, value: boolean) =>
  as(who, `select ${s}.set_feature($1, $2)`, [id, value]);

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Hospital')`);
  for (const [who, role] of Object.entries(ROLES) as [Person, string][]) {
    users[who] = await createTestUser(keys, testEmail(`feat-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], role, who],
    );
  }
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name, address)
     values ($1, '', 'Musu', 'Kollie', 'Sinkor')`,
    [patient],
  );
  await as(
    "receptionist",
    `insert into ${s}.appointments (patient_id, clinician_id, starts_at, duration_minutes, reason)
     values ($1, $2, '2027-01-04T09:00:00Z', 20, 'Private reason')`,
    [patient, users.doctor],
  );
  await as("receptionist", `insert into ${s}.queue_entries (patient_id) values ($1)`, [patient]);
  const [opened] = await as<{ id: string }>(
    "doctor",
    `select ${s}.start_encounter(id) as id from ${s}.queue_entries`,
  );
  visit = opened?.id ?? "";
  const [written] = await as<{ id: string }>(
    "doctor",
    `insert into ${s}.clinical_notes (encounter_id, assessment) values ($1, 'Malaria') returning id`,
    [visit],
  );
  note = written?.id ?? "";
  await as("doctor", `select ${s}.sign_note($1)`, [note]);
  await as("doctor", `select ${s}.close_encounter($1)`, [visit]);
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("CLN-09 features", () => {
  it("starts an existing client with nothing bought", async () => {
    const features = await clinicFeatures(sql, s);
    expect(features).toHaveLength(11);
    expect(features.filter((f) => f.bought)).toEqual([]);
    expect(await on("wards")).toBe(false);
  });

  it("lets nobody in the organization add a feature", async () => {
    await expect(switchTo("admin", "wards", true)).rejects.toThrow(/Ask Corex/);
    for (const who of ["admin", "doctor", "cashier"] as const) {
      await expect(as(who, `update ${s}.features set bought = true`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(
        as(who, `insert into ${s}.features (id, bought) values ('free', true)`),
      ).rejects.toThrow(/permission denied/);
    }
    expect(await on("wards")).toBe(false);
  });

  it("adds what a feature needs, and removes what needs it", async () => {
    await setBoughtFeatures(sql, s, { add: ["booking_deposit", "wards"] });
    expect(await on("online_booking")).toBe(true);
    expect(await on("booking_deposit")).toBe(true);
    await setBoughtFeatures(sql, s, { remove: ["online_booking"] });
    expect(await on("booking_deposit")).toBe(false);
    const bought = (await clinicFeatures(sql, s)).filter((f) => f.bought).map((f) => f.id);
    expect(bought).toEqual(["wards"]);
    await expect(setBoughtFeatures(sql, s, { add: ["ward"] })).rejects.toThrow(/Unknown feature/);
  });

  it("lets only the Admin switch, and records who did", async () => {
    for (const who of ["doctor", "receptionist", "cashier", "lab"] as const) {
      await expect(switchTo(who, "wards", false)).rejects.toThrow(/Only the Admin/);
    }
    await switchTo("admin", "wards", false);
    expect(await on("wards")).toBe(false);
    await switchTo("admin", "wards", true);
    expect(await on("wards")).toBe(true);
    const log = await as<{ actor_id: string; record_id: string }>(
      "admin",
      `select actor_id, record_id from ${s}.audit_events
       where table_name = 'features' and actor_id is not null`,
    );
    expect(log).toHaveLength(2);
    expect(log[0]).toEqual({ actor_id: users.admin, record_id: "wards" });
  });

  it("switches a feature off with the one it needs", async () => {
    await setBoughtFeatures(sql, s, { add: ["booking_deposit"] });
    await switchTo("admin", "online_booking", false);
    expect(await on("booking_deposit")).toBe(false);
    await expect(switchTo("admin", "booking_deposit", true)).rejects.toThrow(/needs first/);
    // Patients must find something to book.
    await expect(switchTo("admin", "online_booking", true)).rejects.toThrow(/opening hours/);
    await sql.unsafe(
      `insert into ${s}.opening_hours (id, opens, closes) values (1, '08:00', '16:00')`,
    );
    await sql.unsafe(`insert into ${s}.booking_doctors (doctor_id, weekdays) values ($1, '{1}')`, [
      users.doctor,
    ]);
    await sql.unsafe(
      `insert into ${s}.services (name, code, price_minor, currency, online)
       values ('Consultation', 'ONLINE', 1000, 'USD', true)`,
    );
    await switchTo("admin", "online_booking", true);
    expect(await on("booking_deposit")).toBe(true);
  });

  it("starts the consultation fee switched off, and refuses unknown names", async () => {
    await setBoughtFeatures(sql, s, { add: "all" });
    expect(await on("consultation_fee_first")).toBe(false);
    await expect(on("ward")).rejects.toThrow(/Unknown feature/);
    await expect(switchTo("admin", "ward", true)).rejects.toThrow(/from the list/);
  });
});

describe("Lab and Pharmacist", () => {
  it.each(["lab", "pharmacist"] as const)(
    "gives the %s no patient list, reasons, visits, queue, notes, files or money",
    async (who) => {
      for (const table of [
        "patients",
        "appointments",
        "encounters",
        "queue_entries",
        "vitals",
        "clinical_notes",
        "files",
        "invoices",
        "payments",
        "audit_events",
      ]) {
        expect(await as(who, `select 1 from ${s}.${table}`), table).toHaveLength(0);
      }
      await expect(
        as(
          who,
          `insert into ${s}.patients (id, patient_number, first_name, last_name) values ($1, '', 'A', 'B')`,
          [randomUUID()],
        ),
      ).rejects.toThrow(/row-level security/);
    },
  );

  it("leaves what the other roles see as it was", async () => {
    for (const who of ["admin", "doctor", "nurse", "receptionist", "cashier"] as const) {
      expect(await as(who, `select 1 from ${s}.patients`), who).toHaveLength(1);
      expect(await as(who, `select 1 from ${s}.appointments`), who).toHaveLength(1);
      expect(await as(who, `select 1 from ${s}.queue_entries`), who).toHaveLength(1);
    }
  });
});

describe("CLN-16 corrections after the visit", () => {
  it("takes no new note on a finished visit", async () => {
    await expect(
      as("doctor", `insert into ${s}.clinical_notes (encounter_id, plan) values ($1, 'Late')`, [
        visit,
      ]),
    ).rejects.toThrow(/This visit is finished/);
  });

  it("lets a doctor correct the signed note as a new version, one at a time", async () => {
    const amend = (who: Person, id: string) =>
      as<{ id: string }>(who, `select ${s}.amend_note($1) as id`, [id]).then(([r]) => r?.id ?? "");
    for (const who of ["nurse", "admin", "receptionist"] as const) {
      await expect(amend(who, note)).rejects.toThrow(/Only a doctor/);
    }
    const draft = await amend("doctor2", note);
    expect(await amend("doctor2", note)).toBe(draft);
    await expect(amend("doctor", note)).rejects.toThrow(/Another doctor/);
    await as(
      "doctor2",
      `update ${s}.clinical_notes set assessment = 'Malaria, confirmed' where id = $1`,
      [draft],
    );
    await as("doctor2", `select ${s}.sign_note($1)`, [draft]);
    await expect(amend("doctor", note)).rejects.toThrow(/newest version/);
    const versions = await as<{ version: number; assessment: string }>(
      "doctor",
      `select version, assessment from ${s}.clinical_notes order by version`,
    );
    expect(versions).toEqual([
      { version: 1, assessment: "Malaria" },
      { version: 2, assessment: "Malaria, confirmed" },
    ]);
  });
});
