// Hospital & Clinic Management, front desk (docs/clinic-plan.md, H2): CLN-14 sending to a
// doctor, CLN-15 emergencies never wait for payment, the consultation fee, and referrals.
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
const s = uniqueSchema("clinicdesk");
const ROLES = {
  admin: "admin",
  doctor: "clinician",
  doctor2: "clinician",
  nurse: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
} as const;
type Person = keyof typeof ROLES;
const users = {} as Record<Person, string>;
let consultation = "";

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
/** Calls one function as a person and returns its single value. */
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
async function newPatient(first: string): Promise<string> {
  const id = randomUUID();
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name) values ($1, '', $2, 'Test')`,
    [id, first],
  );
  return id;
}
const walkIn = async (first: string, emergency = false) =>
  call("receptionist", "add_walk_in", await newPatient(first), emergency);
const requests = (entry: string) =>
  as<{ doctor_id: string; answer: string; note: string | null; source: string }>(
    "receptionist",
    `select doctor_id, answer, note, source from ${s}.doctor_requests
     where queue_entry_id = $1 order by asked_at, id`,
    [entry],
  );
const fees = (who: Person) =>
  as<{ queue_entry_id: string; amount_minor: string; billed: boolean }>(
    who,
    `select * from ${s}.queue_fees()`,
  );

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Hospital')`);
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const [who, role] of Object.entries(ROLES) as [Person, string][]) {
    users[who] = await createTestUser(keys, testEmail(`desk-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], role, who],
    );
  }
  const [service] = await sql.unsafe<{ id: string }[]>(
    `insert into ${s}.services (name, code, price_minor, currency)
     values ('Consultation', 'CONS', 1500, 'USD') returning id`,
  );
  consultation = service?.id ?? "";
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("sending to a doctor (CLN-14)", () => {
  it("keeps the patient in the queue until the doctor accepts", async () => {
    const entry = await walkIn("Naomi");
    const request = await call("receptionist", "send_to_doctor", entry, users.doctor);
    expect(await requests(entry)).toMatchObject([{ answer: "waiting", source: "desk" }]);
    await expect(call("doctor2", "answer_request", request, true)).rejects.toThrow(
      /Only the doctor who was asked/,
    );
    await expect(call("nurse", "answer_request", request, true)).rejects.toThrow(/Only the doctor/);
    await call("doctor", "answer_request", request, true);
    expect(await requests(entry)).toMatchObject([{ answer: "accepted" }]);
    const [row] = await as<{ status: string }>(
      "receptionist",
      `select status from ${s}.queue_entries where id = $1`,
      [entry],
    );
    expect(row?.status).toBe("waiting");
  });

  it("shows a no at once, with its words, and sends the patient on", async () => {
    const entry = await walkIn("Satta");
    const request = await call("nurse", "send_to_doctor", entry, users.doctor);
    await call("doctor", "answer_request", request, false, " In surgery until 3 ");
    expect(await requests(entry)).toMatchObject([
      { answer: "declined", note: "In surgery until 3" },
    ]);
    await expect(call("doctor", "answer_request", request, true)).rejects.toThrow(/no longer/);
    await call("receptionist", "send_to_doctor", entry, users.doctor2);
    expect((await requests(entry)).map((r) => r.answer)).toEqual(["declined", "waiting"]);
  });

  it("belongs to one doctor at a time, also when two people send at once", async () => {
    const entry = await walkIn("Musu");
    await Promise.all([
      call("receptionist", "send_to_doctor", entry, users.doctor),
      call("nurse", "send_to_doctor", entry, users.doctor2),
      call("receptionist", "send_to_doctor", entry, users.doctor),
    ]);
    const open = (await requests(entry)).filter((r) => r.answer === "waiting");
    expect(open).toHaveLength(1);
  });

  it("lets a colleague open the visit only after taking the patient", async () => {
    const entry = await walkIn("Peter");
    await call("receptionist", "send_to_doctor", entry, users.doctor);
    await expect(call("doctor2", "start_encounter", entry)).rejects.toThrow(/was sent to doctor\./);
    await call("doctor2", "send_to_doctor", entry, users.doctor2);
    expect((await requests(entry)).map((r) => [r.source, r.answer])).toEqual([
      ["desk", "moved"],
      ["self", "accepted"],
    ]);
    const visit = await call("doctor2", "start_encounter", entry);
    expect(visit).toBeTruthy();
    await expect(call("receptionist", "send_to_doctor", entry, users.doctor)).rejects.toThrow(
      /already started/,
    );
  });

  it("gives a booked patient to the doctor of the appointment", async () => {
    const patient = await newPatient("Hawa");
    const [appointment] = await as<{ id: string }>(
      "receptionist",
      `insert into ${s}.appointments (patient_id, clinician_id, starts_at)
       values ($1, $2, '2027-02-01T09:00:00Z') returning id`,
      [patient, users.doctor2],
    );
    const entry = await call("receptionist", "check_in", appointment?.id);
    expect(await requests(entry)).toMatchObject([
      { doctor_id: users.doctor2, answer: "accepted", source: "appointment" },
    ]);
  });

  it("counts who waits for each doctor", async () => {
    const load = await as<{ user_id: string; waiting: number; minutes: number }>(
      "receptionist",
      `select * from ${s}.doctors_load()`,
    );
    expect(load.map((l) => l.user_id).sort()).toEqual([users.doctor, users.doctor2].sort());
    const [open] = await sql.unsafe<{ n: number }[]>(
      `select count(*)::int as n from ${s}.doctor_requests d
       join ${s}.queue_entries q on q.id = d.queue_entry_id
       where d.answer in ('waiting', 'accepted') and q.status = 'waiting'`,
    );
    expect(load.reduce((sum, l) => sum + l.waiting, 0)).toBe(open?.n);
    expect(load.every((l) => l.waiting === 0 || l.minutes >= 15)).toBe(true);
    expect(await as("lab", `select * from ${s}.doctors_load()`)).toHaveLength(0);
  });

  it("refuses a nurse as doctor, the cashier and the lab as senders, and direct changes", async () => {
    const entry = await walkIn("Tenneh");
    await expect(call("receptionist", "send_to_doctor", entry, users.nurse)).rejects.toThrow(
      /Choose a doctor/,
    );
    for (const who of ["cashier", "lab", "admin"] as const) {
      await expect(call(who, "send_to_doctor", entry, users.doctor)).rejects.toThrow(/front desk/);
    }
    await expect(
      as(
        "receptionist",
        `insert into ${s}.doctor_requests (queue_entry_id, doctor_id, source) values ($1, $2, 'desk')`,
        [entry, users.doctor],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("tells the front desk that the nurse is done, not what was measured", async () => {
    const entry = await walkIn("Korto");
    await as("nurse", `update ${s}.queue_entries set status = 'with_nurse' where id = $1`, [entry]);
    await as(
      "nurse",
      `insert into ${s}.vitals (id, patient_id, pulse_bpm, recorded_by)
       select $1, patient_id, 80, $2 from ${s}.queue_entries where id = $3`,
      [randomUUID(), users.nurse, entry],
    );
    const [row] = await as<{ status: string; seen: boolean }>(
      "receptionist",
      `select status, vitals_at is not null as seen from ${s}.queue_entries where id = $1`,
      [entry],
    );
    expect(row).toEqual({ status: "waiting", seen: true });
    expect(await as("receptionist", `select 1 from ${s}.vitals`)).toHaveLength(0);
  });

  it("does not add the same patient twice, also at the same moment", async () => {
    const patient = await newPatient("Boima");
    const tries = await Promise.allSettled([
      call("receptionist", "add_walk_in", patient, false),
      call("nurse", "add_walk_in", patient, false),
    ]);
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("the consultation fee and emergencies (CLN-15)", () => {
  it("needs a service from the price list before it is switched on", async () => {
    const switchOn = () => call("admin", "set_feature", "consultation_fee_first", true);
    await expect(switchOn()).rejects.toThrow(/Choose the consultation fee/);
    await expect(call("receptionist", "set_consultation_service", consultation)).rejects.toThrow(
      /Only the Admin/,
    );
    await call("admin", "set_consultation_service", consultation);
    await switchOn();
    await expect(
      as("admin", `update ${s}.services set active = false where id = $1`, [consultation]),
    ).rejects.toThrow(/Patients pay this service first/);
  });

  it("holds the patient until the cashier is paid, and copies the price of the day", async () => {
    const entry = await walkIn("Pewee");
    await expect(call("receptionist", "send_to_doctor", entry, users.doctor)).rejects.toThrow(
      /not paid yet/,
    );
    await expect(call("doctor", "start_encounter", entry)).rejects.toThrow(/not paid yet/);
    expect(await fees("receptionist")).toMatchObject([
      { queue_entry_id: entry, amount_minor: "1500", billed: false },
    ]);
    expect(await fees("lab")).toHaveLength(0);
    for (const who of ["receptionist", "nurse", "lab"] as const)
      expect(await as(who, `select 1 from ${s}.charges`), who).toHaveLength(0);
    await as("admin", `update ${s}.services set price_minor = 2000 where id = $1`, [consultation]);

    const [charge] = await as<{ id: string }>(
      "cashier",
      `select id from ${s}.charges where queue_entry_id = $1`,
      [entry],
    );
    await expect(call("receptionist", "bill_charges", [charge?.id])).rejects.toThrow(
      /cannot record billing/,
    );
    const bill = await call("cashier", "bill_charges", [charge?.id]);
    await expect(call("cashier", "bill_charges", [charge?.id])).rejects.toThrow(
      /already on a bill/,
    );
    expect((await fees("receptionist"))[0]?.billed).toBe(true);
    // Half is not enough.
    const pay = `select * from ${s}.record_payment($1, $2, $3, 'USD', 'cash')`;
    await as("cashier", pay, [randomUUID(), bill, 700]);
    await expect(call("doctor", "start_encounter", entry)).rejects.toThrow(/not paid yet/);
    await as("cashier", pay, [randomUUID(), bill, 800]);
    expect(await fees("receptionist")).toHaveLength(0);
    await call("receptionist", "send_to_doctor", entry, users.doctor);
    await call("doctor", "start_encounter", entry);
    const [done] = await as<{ done: boolean; visit: boolean }>(
      "cashier",
      `select done_at is not null as done, encounter_id is not null as visit
       from ${s}.charges where id = $1`,
      [charge?.id],
    );
    expect(done).toEqual({ done: true, visit: true });
  });

  it("does not hold a patient whose insurance or company gets the bill", async () => {
    const entry = await walkIn("Insured");
    const [charge] = await as<{ id: string }>(
      "cashier",
      `select id from ${s}.charges where queue_entry_id = $1`,
      [entry],
    );
    await expect(call("cashier", "bill_charges", [charge?.id], "insurance", "")).rejects.toThrow();
    await call("cashier", "bill_charges", [charge?.id], "insurance", "Activa");
    await call("receptionist", "send_to_doctor", entry, users.doctor);
  });

  it("never holds an emergency, and records who marked it", async () => {
    const entry = await walkIn("Urgent");
    await expect(call("doctor", "start_encounter", entry)).rejects.toThrow(/not paid yet/);
    await expect(call("cashier", "set_emergency", entry, true)).rejects.toThrow(/front desk/);
    await expect(
      as("receptionist", `update ${s}.queue_entries set emergency_at = now() where id = $1`, [
        entry,
      ]),
    ).rejects.toThrow(/Only the queue status/);
    await call("nurse", "set_emergency", entry, true);
    const [row] = await as<{ emergency_by: string }>(
      "receptionist",
      `select emergency_by from ${s}.queue_entries where id = $1`,
      [entry],
    );
    expect(row?.emergency_by).toBe(users.nurse);
    await call("doctor", "start_encounter", entry);
    // The fee is still on the list for the cashier.
    const open = await as(
      "cashier",
      `select 1 from ${s}.charges where queue_entry_id = $1 and invoice_id is null
       and cancelled_at is null`,
      [entry],
    );
    expect(open).toHaveLength(1);
  });

  it("starts an emergency that arrives as one without waiting", async () => {
    const entry = await walkIn("Ambulance", true);
    await call("receptionist", "send_to_doctor", entry, users.doctor2);
    await call("doctor2", "start_encounter", entry);
  });

  it("cancels the fee when somebody leaves, also when the bill is cancelled later", async () => {
    const left = await walkIn("Left");
    const billed = await walkIn("Billed");
    const charge = async (entry: string) =>
      (
        await as<{ id: string; cancelled: boolean; billed: boolean }>(
          "cashier",
          `select id, cancelled_at is not null as cancelled, invoice_id is not null as billed
           from ${s}.charges where queue_entry_id = $1`,
          [entry],
        )
      )[0];
    const bill = await call("cashier", "bill_charges", [(await charge(billed))?.id]);
    for (const entry of [left, billed])
      await as("receptionist", `update ${s}.queue_entries set status = 'done' where id = $1`, [
        entry,
      ]);
    expect(await charge(left)).toMatchObject({ cancelled: true });
    expect(await charge(billed)).toMatchObject({ cancelled: false, billed: true });
    await call("cashier", "void_invoice", bill, "Patient left");
    expect(await charge(billed)).toMatchObject({ cancelled: true, billed: false });
  });

  it("asks for nothing once the feature is off (CLN-09)", async () => {
    const entry = await walkIn("Later");
    await call("admin", "set_feature", "consultation_fee_first", false);
    expect(await fees("receptionist")).toHaveLength(0);
    await call("doctor", "start_encounter", entry);
    const next = await walkIn("Free");
    expect(
      await as("cashier", `select 1 from ${s}.charges where queue_entry_id = $1`, [next]),
    ).toHaveLength(0);
  });
});

describe("referrals", () => {
  it("sends the patient to a colleague, who answers, without telling the desk why", async () => {
    const entry = await walkIn("Referred", true);
    const visit = await call("doctor", "start_encounter", entry);
    await expect(
      call("nurse", "refer_patient", visit, "Heart murmur", users.doctor2, null),
    ).rejects.toThrow(/Only a doctor/);
    await expect(call("doctor", "refer_patient", visit, "Me", users.doctor, null)).rejects.toThrow(
      /another doctor/,
    );
    await expect(call("doctor", "refer_patient", visit, "Where", null, " ")).rejects.toThrow(
      /Choose a doctor here/,
    );
    const id = await call("doctor", "refer_patient", visit, "Heart murmur", users.doctor2, null);
    const [next] = await as<{ id: string; emergency: boolean }>(
      "receptionist",
      `select id, emergency_at is not null as emergency from ${s}.queue_entries where referral_id = $1`,
      [id],
    );
    // Still an emergency for the next doctor.
    expect(next?.emergency).toBe(true);
    expect(await requests(next?.id ?? "")).toMatchObject([
      { doctor_id: users.doctor2, source: "referral", answer: "waiting" },
    ]);
    await expect(
      call("doctor", "refer_patient", visit, "Again", users.doctor2, null),
    ).rejects.toThrow(/already waiting/);
    for (const who of ["admin", "nurse", "receptionist", "cashier", "lab"] as const)
      expect(await as(who, `select letter from ${s}.referrals`), who).toHaveLength(0);
    expect(
      await as("admin", `select 1 from ${s}.audit_events where table_name = 'referrals'`),
    ).toHaveLength(0);
  });

  it("writes a letter to a hospital, which nobody can change", async () => {
    const entry = await walkIn("Elsewhere");
    const visit = await call("doctor", "start_encounter", entry);
    await call("doctor", "refer_patient", visit, "Hernia", null, "County hospital, surgery");
    const letters = await as<{ to_place: string }>(
      "doctor2",
      `select to_place from ${s}.referrals where encounter_id = $1`,
      [visit],
    );
    expect(letters).toEqual([{ to_place: "County hospital, surgery" }]);
    await expect(
      as("doctor", `update ${s}.referrals set letter = 'x' where encounter_id = $1`, [visit]),
    ).rejects.toThrow(/permission denied/);
  });
});
