// Hospital & Clinic Management, dashboards and reports (docs/clinic-plan.md, H10): counts and
// sums for the Admin without what is medical (CLN-01), and what people did.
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
const s = uniqueSchema("clinicrep");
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
let patient = "";
let visit = "";
let today = "";
const others: string[] = [];

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function add(table: string, columns: string, values: string, params: unknown[] = []) {
  const [row] = await sql.unsafe<{ id: string }[]>(
    `insert into ${s}.${table} (${columns}) values (${values}) returning id`,
    params as never[],
  );
  return row?.id ?? "";
}
const charge = (source: string, price: number, service: string | null = null, currency = "USD") =>
  add(
    "charges",
    "patient_id, encounter_id, service_id, description, unit_price_minor, currency, source",
    "$1, $2, $3, $4, $5, $6, $7",
    [patient, visit, service, `A ${source}`, price, currency, source],
  );
const bill = (ids: string[]) =>
  as<{ id: string }>("cashier", `select ${s}.bill_charges($1::uuid[]) as id`, [ids]).then(
    (r) => r[0]?.id ?? "",
  );
type Billed = { kind: string; currency: string; amount_minor: string };
const billed = async (who: Person) =>
  Object.fromEntries(
    (await as<Billed>(who, `select * from ${s}.billed_by_kind($1::date, $1::date)`, [today])).map(
      (r) => [`${r.kind} ${r.currency}`, Number(r.amount_minor)],
    ),
  );

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const p of people) {
    users[p] = await createTestUser(keys, testEmail(`rep-${p}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[p], ROLES[p], `Test ${p}`],
    );
  }
  await sql.unsafe(
    `insert into ${s}.settings (org_name, timezone) values ('Test Hospital', 'UTC')`,
  );
  patient = await add(
    "patients",
    "id, patient_number, first_name, last_name, has_allergies, phone",
    "$1, '', 'Kebeh', 'Kamara', false, '0770000001'",
    [randomUUID()],
  );
  visit = await add("encounters", "patient_id, clinician_id", "$1, $2", [patient, users.doctor]);
  const [d] = await sql.unsafe<{ d: string }[]>(`select ${s}.local_today()::text as d`);
  today = d?.d ?? "";
}, 120_000);

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users), ...others);
  await sql.end();
});

describe("visits", () => {
  it("counts a patient once, and says who is new", async () => {
    // A second visit today with another doctor, and one for somebody who came last year too.
    const old = await add(
      "patients",
      "id, patient_number, first_name, last_name, has_allergies",
      "$1, '', 'Musu', 'Dolo', false",
      [randomUUID()],
    );
    const other = await createTestUser(keys, testEmail("rep-other"), "Test@2026pass");
    others.push(other);
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'clinician', 'Test other')`,
      [other],
    );
    await sql.unsafe(
      `insert into ${s}.encounters (patient_id, clinician_id, opened_at, closed_at, status)
       values ($1, $3, now() - interval '20 minutes', now(), 'closed'),
              ($2, $3, now() - interval '10 minutes', now(), 'closed'),
              ($2, $3, now() - interval '1 year', now() - interval '1 year', 'closed')`,
      [patient, old, other],
    );
    // Just after midnight in UTC the visits above can be yesterday's.
    const [first] = await sql.unsafe<{ d: string }[]>(
      `select min(opened_at at time zone 'UTC')::date::text as d from ${s}.encounters
       where opened_at > now() - interval '1 hour'`,
    );
    const list = await as<{ name: string | null }>(
      "cashier",
      `select name, visits, patients, new_patients, minutes from ${s}.visits_by_doctor($1::date, $2::date)`,
      [first?.d, today],
    );
    expect(list).toEqual([
      { name: null, visits: 3, patients: 2, new_patients: 1, minutes: 15 },
      { name: "Test other", visits: 2, patients: 2, new_patients: 1, minutes: 15 },
      { name: "Test doctor", visits: 1, patients: 1, new_patients: 1, minutes: null },
    ]);
    const days = await as<{ visits: number }>(
      "admin",
      `select visits from ${s}.visits_by_day($1::date, $2::date)`,
      [first?.d, today],
    );
    expect(days.reduce((n, d) => n + d.visits, 0)).toBe(3);
    // The Lab and the Pharmacist do not see who came.
    for (const who of ["lab", "pharmacist"] as const) {
      expect(
        await as(who, `select * from ${s}.visits_by_day($1::date, $1::date)`, [today]),
      ).toEqual([]);
      const [all] = await as<{ visits: number }>(
        who,
        `select * from ${s}.visits_by_doctor($1::date, $1::date)`,
        [today],
      );
      expect(all?.visits, who).toBe(0);
    }
  });
});

describe("what was billed", () => {
  it("adds up by kind of work, less what came off, and equals the bills", async () => {
    const lab = await add(
      "services",
      "code, name, price_minor, currency, kind",
      "upper(left(md5(random()::text), 6)), 'Malaria test', 500, 'USD', 'lab'",
    );
    const dressing = await add(
      "services",
      "code, name, price_minor, currency",
      "upper(left(md5(random()::text), 6)), 'Dressing', 1000, 'USD'",
    );
    const first = await bill([
      await charge("consultation", 1500),
      await charge("order", 500, lab),
      await charge("order", 1000, dressing),
      await charge("medicine", 250),
      await charge("product", 700),
    ]);
    await bill([await charge("medicine", 40_000, null, "LRD")]);
    await as("admin", `select ${s}.give_discount($1::uuid, 300, 'Family of staff')`, [first]);
    // Typed on the bill, as the page New bill does: known by its name and code.
    const typed = await add(
      "invoices",
      "party_type, party_id, currency, payer_type",
      "'patient', $1, 'USD', 'self'",
      [patient],
    );
    await sql.unsafe(
      `insert into ${s}.invoice_lines (invoice_id, description, quantity, unit_amount_minor)
       select $1, name || ' (' || code || ')', 1, 450 from ${s}.services where id = $2`,
      [typed, lab],
    );
    await as("cashier", `select ${s}.issue_invoice($1::uuid)`, [typed]);
    // A void bill does not count.
    const wrong = await bill([await charge("product", 9900)]);
    await as("cashier", `select ${s}.void_invoice($1::uuid, 'Typed twice')`, [wrong]);
    expect(await billed("admin")).toEqual({
      "consultation USD": 1500,
      "discount USD": -300,
      "lab USD": 950,
      "medicine LRD": 40_000,
      "medicine USD": 250,
      "product USD": 700,
      "service USD": 1000,
    });
    expect(await billed("cashier")).toEqual(await billed("admin"));
    const balances = await sql.unsafe<{ currency: string; total: string }[]>(
      `select b.currency, sum(b.total_minor) as total from ${s}.invoice_balances b
       join ${s}.invoices i on i.id = b.invoice_id where i.status <> 'void' group by 1 order by 1`,
    );
    expect(balances.map((b) => Number(b.total))).toEqual([40_000, 4100]);
  });

  it("is empty for everybody else", async () => {
    for (const who of ["doctor", "nurse", "receptionist", "lab", "pharmacist"] as const) {
      expect(await billed(who), who).toEqual({});
      expect(await as(who, `select * from ${s}.unpaid_bills()`), who).toEqual([]);
    }
  });

  it("lists the bills with something to pay, the oldest first", async () => {
    await sql.unsafe(
      `update ${s}.invoices set issue_date = issue_date - 40 where currency = 'LRD'`,
    );
    const list = await as<{ days: number; currency: string; total_minor: string }>(
      "cashier",
      `select * from ${s}.unpaid_bills()`,
    );
    expect(list.map((b) => [b.days, b.currency, Number(b.total_minor)])).toEqual([
      [40, "LRD", 40_000],
      [0, "USD", 3650],
      [0, "USD", 450],
    ]);
  });
});

describe("the lab, the wards and the pharmacy in numbers", () => {
  const window = "now() - interval '1 day', now() + interval '1 hour'";

  it("counts tests and how long they took, without names", async () => {
    const service = await add(
      "services",
      "code, name, price_minor, currency, kind",
      "upper(left(md5(random()::text), 6)), 'Full blood count', 900, 'USD', 'lab'",
    );
    for (const [minutes, urgent] of [
      [30, true],
      [50, false],
      [null, false],
    ] as const)
      await sql.unsafe(
        `insert into ${s}.lab_requests (charge_id, encounter_id, patient_id, service_id, test_name, urgent, asked_by, asked_at, sent_at)
         values ($1, $2, $3, $4, 'Full blood count', $5, $6, now() - interval '2 hours',
                 now() - interval '2 hours' + $7::integer * interval '1 minute')`,
        [
          await charge("order", 900, service),
          visit,
          patient,
          service,
          urgent,
          users.doctor,
          minutes,
        ],
      );
    const query = `select * from ${s}.lab_report(${window})`;
    const [row] = await as("lab", query);
    expect(row).toEqual({
      test_name: "Full blood count",
      asked: 3,
      sent: 2,
      urgent: 1,
      corrected: 0,
      minutes: 40,
    });
    expect(await as("admin", query)).toHaveLength(1);
    expect(await as("cashier", query)).toEqual([]);
  });

  it("counts a night in the ward where the patient was at midnight (CLN-24)", async () => {
    const wards: string[] = [];
    const beds: string[] = [];
    for (const name of ["East", "West"]) {
      const ward = await add("wards", "name", "$1", [name]);
      wards.push(ward);
      for (const n of [1, 2])
        beds.push(await add("beds", "ward_id, name", "$1, $2", [ward, `${name[0]}${n}`]));
    }
    const stay = await add(
      "admissions",
      "patient_id, encounter_id, doctor_id, ward_id, status, asked_at, admitted_at, nights_counted_to",
      "$1, $2, $3, $4, 'in', now() - interval '4 days', now() - interval '4 days', current_date",
      [patient, visit, users.doctor, wards[0]],
    );
    // Three nights ago in East, moved the day before yesterday at noon, since then in West.
    const at = (days: number, time: string) =>
      `((${s}.local_today() - ${days}) + time '${time}') at time zone (select timezone from ${s}.settings)`;
    await sql.unsafe(
      `insert into ${s}.bed_stays (admission_id, bed_id, from_at, until_at)
       values ($1, $2, ${at(3, "10:00")}, ${at(2, "12:00")}), ($1, $3, ${at(2, "12:00")}, null)`,
      [stay, beds[0] ?? "", beds[2] ?? ""],
    );
    const query = `select * from ${s}.ward_report(${s}.local_today() - 3, ${s}.local_today())`;
    const rows = await as<{ name: string }>(
      "admin",
      query.replaceAll(`${s}.local_today()`, `'${today}'::date`),
    );
    const plain = rows.map(({ ...r }) =>
      Object.fromEntries(Object.entries(r).filter(([k]) => k !== "ward_id")),
    );
    expect(plain).toEqual([
      { name: "East", beds: 2, came: 1, went: 1, nights: 1, bed_nights: 6 },
      { name: "West", beds: 2, came: 1, went: 0, nights: 2, bed_nights: 6 },
    ]);
    expect(await as("nurse", query.replaceAll(`${s}.local_today()`, `'${today}'::date`))).toEqual(
      [],
    );
  });

  it("shows what came and went of each medicine, and what is left", async () => {
    const [m] = await as<{ id: string }>(
      "pharmacist",
      `select ${s}.set_medicine('Paracetamol 500 mg', 'Tablet', 20, true) as id`,
    );
    await as("pharmacist", `select ${s}.add_delivery($1::uuid, $2::text::jsonb)`, [
      randomUUID(),
      JSON.stringify([
        { medicine_id: m?.id, quantity: 100, expires_on: "2099-01-01", batch_no: "A" },
      ]),
    ]);
    const [batch] = await sql.unsafe<{ id: string }[]>(`select id from ${s}.medicine_batches`);
    await as("pharmacist", `select ${s}.count_stock($1::uuid, $2::text::jsonb, 'Broken')`, [
      m?.id,
      JSON.stringify([{ batch_id: batch?.id, was: 100, counted: 97 }]),
    ]);
    const query = `select * from ${s}.medicine_report(${window})`;
    const [row] = await as("pharmacist", query);
    expect(row).toMatchObject({ came: 100, given: 0, difference: -3, in_stock: 97, low_at: 20 });
    expect(await as("admin", query)).toHaveLength(1);
    expect(await as("doctor", query)).toEqual([]);
  });
});

describe("what people did", () => {
  type Step = { actor_name: string; changes: { table: string; patient: string | null }[] };
  const log = (who: Person, list = "changes") =>
    as<Step>(who, `select * from ${s}.activity_log($1)`, [list]);

  it("is for the Admin, with the name of the patient and never what is medical", async () => {
    await as(
      "doctor",
      `insert into ${s}.vitals (id, encounter_id, patient_id, temperature_c) values ($1, $2, $3, 39)`,
      [randomUUID(), visit, patient],
    );
    await as("receptionist", `update ${s}.patients set phone = '0770000002' where id = $1`, [
      patient,
    ]);
    const list = await log("admin");
    expect(list[0]?.actor_name).toBe("Test receptionist");
    expect(list[0]?.changes[0]).toMatchObject({ table: "patients", patient: "Kebeh Kamara" });
    const tables = new Set(list.flatMap((x) => x.changes.map((c) => c.table)));
    expect(tables).toContain("deliveries");
    for (const hidden of [
      "vitals",
      "lab_requests",
      "dispensings",
      "admission_details",
      "stock_moves",
    ])
      expect(tables).not.toContain(hidden);
    for (const who of people.filter((p) => p !== "admin")) expect(await log(who), who).toEqual([]);
  });

  it("says who opened which record", async () => {
    await as("nurse", `select ${s}.log_view('patients', $1::uuid)`, [patient]);
    const [view] = await log("admin", "views");
    expect(view?.actor_name).toBe("Test nurse");
    expect(view?.changes[0]?.patient).toBe("Kebeh Kamara");
    expect((await log("admin")).some((x) => x.actor_name === "Test nurse")).toBe(false);
  });
});
