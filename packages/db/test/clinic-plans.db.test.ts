// Hospital & Clinic Management, prescriptions and treatment plans (docs/clinic-plan.md, H5):
// CLN-28 the allergy check, CLN-19 nothing is billed before the patient says yes and at the
// price of the offer, CLN-29 one currency, CLN-01 who reads medicines, CLN-09 the switch.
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
const s = uniqueSchema("clinicplans");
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
const service: Record<string, string> = {};

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
async function visit(first: string, allergies: string | null = null) {
  const patient = randomUUID();
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name, has_allergies, allergy_notes)
     values ($1, '', $2, 'Plan', $3, $4)`,
    [patient, first, allergies !== null, allergies],
  );
  const entry = await call("receptionist", "add_walk_in", patient, false);
  return { patient, encounter: await call("doctor", "start_encounter", entry) };
}
type Item = [code: string, quantity: number, note?: string];
const makePlan = (encounter: string, items: Item[], who: Person = "doctor") =>
  as<{ v: string }>(who, `select ${s}.make_plan($1, $2::text::jsonb) as v`, [
    encounter,
    JSON.stringify(
      items.map(([code, quantity, note]) => ({ service_id: service[code], quantity, note })),
    ),
  ]).then((r) => r[0]?.v ?? "");
const send = (plan: string, how: string, parts: object[] | null = null, who = "receptionist") =>
  as(who as Person, `select ${s}.send_plan_to_cashier($1, $2, $3::text::jsonb)`, [
    plan,
    how,
    parts ? JSON.stringify(parts) : null,
  ]);
/** A plan the patient said yes to: 6 sessions of 20 dollars and a belt of 12. */
async function accepted(first: string, items: Item[] = PHYSIO) {
  const v = await visit(first);
  const plan = await makePlan(v.encounter, items);
  await call("receptionist", "answer_plan", plan, "accepted");
  return { ...v, plan };
}
const PHYSIO: Item[] = [
  ["PHYS", 6, "Lower back, twice a week"],
  ["BELT", 1],
];
type Charge = {
  id: string;
  description: string;
  amount: number;
  source: string;
  done: boolean;
  due_on: string | null;
  invoice_id: string | null;
};
const charges = (plan: string) =>
  as<Charge>(
    "cashier",
    `select id, description, (quantity * unit_price_minor)::integer as amount, source,
       done_at is not null as done, due_on::text, invoice_id
     from ${s}.charges where plan_id = $1 and cancelled_at is null
     order by due_on nulls first, created_at, description`,
    [plan],
  );
const sessions = (plan: string) =>
  as<{ id: string; appointment_id: string | null }>(
    "receptionist",
    `select x.id, x.appointment_id from ${s}.plan_sessions x join ${s}.plan_items i on i.id = x.item_id
     where x.plan_id = $1 order by i.position, x.number`,
    [plan],
  );
const status = async (plan: string) =>
  (
    await as<{ status: string }>(
      "receptionist",
      `select status from ${s}.treatment_plans where id = $1`,
      [plan],
    )
  )[0]?.status;
async function pay(ids: string[]) {
  const bill = await call("cashier", "bill_charges", ids);
  await sql.unsafe(
    `select ${s}.record_payment(gen_random_uuid(), b.invoice_id, b.total_minor, b.currency, 'cash')
     from ${s}.invoice_balances b where b.invoice_id = $1`,
    [bill],
  );
  return bill;
}
const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const count = async (who: Person, table: string) =>
  Number((await as<{ n: string }>(who, `select count(*) as n from ${s}.${table}`))[0]?.n);

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Hospital')`);
  await setBoughtFeatures(sql, s, { add: "all" });
  await Promise.all(
    people.map(async (who) => {
      users[who] = await createTestUser(keys, testEmail(`plan-${who}`), "Test@2026pass");
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[who], ROLES[who], who],
      );
    }),
  );
  const rows = await sql.unsafe<{ id: string; code: string }[]>(
    `insert into ${s}.services (name, code, price_minor, currency, kind) values
       ('Consultation', 'CONS', 1500, 'USD', 'service'), ('Physiotherapy session', 'PHYS', 2000, 'USD', 'service'),
       ('Filling', 'FILL', 3000, 'USD', 'service'), ('Back belt', 'BELT', 1200, 'USD', 'product'),
       ('Dressing', 'DRESS', 150000, 'LRD', 'service'), ('Blood count', 'FBC', 800, 'USD', 'lab'),
       ('Old service', 'OLD', 800, 'USD', 'service')
     returning id, code`,
  );
  for (const x of rows) service[x.code] = x.id;
  await sql.unsafe(`update ${s}.services set active = false where code = 'OLD'`);
}, 60_000);

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("prescriptions", () => {
  const write = (encounter: string, medicine: string, who: Person = "doctor", seen = false) =>
    call(who, "prescribe", encounter, medicine, "1 tablet", "morning and evening", 5, null, seen);

  it("needs the allergy check before every medicine (CLN-28)", async () => {
    const v = await visit("Allergic", "Penicillin");
    await expect(write(v.encounter, "Paracetamol")).rejects.toThrow(
      /Check the allergies first: Penicillin/,
    );
    const id = await write(v.encounter, "Paracetamol", "doctor", true);
    await expect(write(v.encounter, "Ibuprofen")).rejects.toThrow(/Penicillin/);
    const [row] = await as<{ allergies_seen: string }>(
      "doctor",
      `select allergies_seen from ${s}.prescription_items where id = $1`,
      [id],
    );
    expect(row?.allergies_seen).toBe("Penicillin");
    const other = await visit("Fine");
    await write(other.encounter, "Paracetamol");
  });

  it("writes one medicine once, and a mistake is taken off with a reason", async () => {
    const v = await visit("Twice");
    const id = await write(v.encounter, "Amoxicillin 500 mg");
    await expect(write(v.encounter, "  amoxicillin   500 MG ")).rejects.toThrow(/already/);
    await expect(call("doctor", "stop_medicine", id, " ")).rejects.toThrow(/Write why/);
    await call("doctor", "stop_medicine", id, "Wrong strength");
    await write(v.encounter, "Amoxicillin 500 mg");
    await expect(
      as("doctor", `update ${s}.prescription_items set dose = '9' where id = $1`, [id]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      sql.unsafe(`delete from ${s}.prescription_items where id = $1`, [id]),
    ).rejects.toThrow();
    await call("doctor", "close_encounter", v.encounter);
    await expect(write(v.encounter, "Zinc")).rejects.toThrow(/closed/);
  });

  it("only a doctor prescribes; doctors and the pharmacist read it (CLN-01)", async () => {
    const v = await visit("Roles");
    for (const who of ["nurse", "receptionist", "cashier", "lab", "pharmacist", "admin"] as const)
      await expect(write(v.encounter, "Zinc", who), who).rejects.toThrow(/Only a doctor/);
    await write(v.encounter, "Zinc");
    expect(await count("pharmacist", "prescription_items")).toBeGreaterThan(0);
    for (const who of ["nurse", "receptionist", "cashier", "lab", "admin"] as const) {
      expect(await count(who, "prescription_items"), who).toBe(0);
      expect(await as(who, `select * from ${s}.medicine_names()`), who).toEqual([]);
    }
    const names = await as<{ medicine: string }>("doctor", `select * from ${s}.medicine_names()`);
    expect(names.map((n) => n.medicine)).toContain("Zinc");
    const log = await as<{ table_name: string }>(
      "admin",
      `select distinct table_name from ${s}.audit_events`,
    );
    expect(log.map((l) => l.table_name)).not.toContain("prescription_items");
  });
});

describe("the offer (CLN-19)", () => {
  it("keeps the price of the day, whatever the price list says later", async () => {
    const v = await visit("Price");
    const plan = await makePlan(v.encounter, PHYSIO);
    await sql.unsafe(`update ${s}.services set price_minor = 9900 where code = 'PHYS'`);
    try {
      await call("receptionist", "answer_plan", plan, "accepted");
      await send(plan, "once");
      expect((await charges(plan)).map((c) => c.amount).sort()).toEqual([1200, 12000]);
    } finally {
      await sql.unsafe(`update ${s}.services set price_minor = 2000 where code = 'PHYS'`);
    }
  });

  it("bills nothing before the patient says yes", async () => {
    const v = await visit("Answer");
    const plan = await makePlan(v.encounter, PHYSIO);
    const [first] = await sessions(plan);
    for (const answer of [null, "thinking", "declined"]) {
      if (answer) await call("receptionist", "answer_plan", plan, answer);
      await expect(send(plan, "once")).rejects.toThrow(/says yes/);
      await expect(call("nurse", "set_session_done", first?.id, true)).rejects.toThrow(/running/);
      await expect(
        call("receptionist", "book_session", first?.id, users.doctor, `${day(3)}T09:00:00Z`, 30),
      ).rejects.toThrow(/say yes/);
    }
    expect(await charges(plan)).toEqual([]);
    await call("receptionist", "answer_plan", plan, "accepted");
    expect(await charges(plan)).toEqual([]);
    await expect(call("nurse", "set_session_done", first?.id, true)).rejects.toThrow(
      /payment first/,
    );
  });

  it("takes one currency, and only what is on the price list (CLN-29)", async () => {
    const v = await visit("Currency");
    const make = (items: Item[]) => makePlan(v.encounter, items);
    await expect(
      make([
        ["PHYS", 1],
        ["DRESS", 1],
      ]),
    ).rejects.toThrow(/separate plans/);
    await expect(make([["OLD", 1]])).rejects.toThrow(/price list/);
    await expect(make([["FBC", 1]])).rejects.toThrow(/price list/);
    await expect(make([["PHYS", 0]])).rejects.toThrow(/1 to 60/);
    await expect(make([])).rejects.toThrow(/at least one/);
    expect(
      await as("doctor", `select 1 from ${s}.treatment_plans where patient_id = $1`, [v.patient]),
    ).toEqual([]);
  });

  it("only a doctor makes it, and the Lab and Pharmacist do not see it", async () => {
    const v = await visit("Who");
    for (const who of ["nurse", "receptionist", "cashier", "admin"] as const)
      await expect(makePlan(v.encounter, PHYSIO, who), who).rejects.toThrow(/Only a doctor/);
    const plan = await makePlan(v.encounter, PHYSIO);
    await expect(call("cashier", "answer_plan", plan, "accepted")).rejects.toThrow(/front desk/);
    await expect(call("admin", "answer_plan", plan, "accepted")).rejects.toThrow(/front desk/);
    for (const who of ["lab", "pharmacist"] as const)
      for (const table of ["treatment_plans", "plan_items", "plan_sessions", "plan_parts"])
        expect(await count(who, table), `${who} ${table}`).toBe(0);
    await expect(
      as("receptionist", `update ${s}.plan_items set unit_price_minor = 1 where plan_id = $1`, [
        plan,
      ]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("paying", () => {
  it("all at once: one line for each treatment, done when every visit is done", async () => {
    const { plan } = await accepted("Once");
    await send(plan, "once");
    const [physio, belt] = await charges(plan);
    expect([physio?.amount, belt?.amount]).toEqual([12000, 1200]);
    await pay([belt?.id ?? "", physio?.id ?? ""]);
    const all = await sessions(plan);
    for (const x of all) await call("nurse", "set_session_done", x.id, true);
    expect(await status(plan)).toBe("accepted");
    const [item] = await as<{ id: string }>(
      "cashier",
      `select id from ${s}.plan_items where plan_id = $1 and kind = 'product'`,
      [plan],
    );
    await call("cashier", "set_plan_product_given", item?.id, true);
    expect(await status(plan)).toBe("finished");
    expect((await charges(plan)).every((c) => c.done)).toBe(true);
    // A wrong tick can be taken back.
    await call("doctor", "set_session_done", all[5]?.id, false);
    expect(await status(plan)).toBe("accepted");
    expect((await charges(plan)).find((c) => c.amount === 12000)?.done).toBe(false);
  });

  it("each visit: on the list when the patient arrives, asks, or it is done, one time", async () => {
    const { plan } = await accepted("Visits");
    await send(plan, "sessions");
    expect((await charges(plan)).map((c) => c.description)).toEqual(["Back belt (BELT)"]);
    const [one, two, three] = await sessions(plan);
    const booking = await call(
      "receptionist",
      "book_session",
      one?.id,
      users.doctor,
      `${day(1)}T09:00:00Z`,
      30,
    );
    await call("receptionist", "check_in", booking);
    await call("cashier", "send_session_to_cashier", two?.id);
    await call("cashier", "send_session_to_cashier", two?.id);
    await call("nurse", "set_session_done", one?.id, true);
    await call("nurse", "set_session_done", three?.id, true);
    expect((await charges(plan)).map((c) => [c.description, c.amount, c.done])).toEqual([
      ["Back belt (BELT)", 1200, false],
      ["Physiotherapy session (PHYS), 1 of 6", 2000, true],
      ["Physiotherapy session (PHYS), 2 of 6", 2000, false],
      ["Physiotherapy session (PHYS), 3 of 6", 2000, true],
    ]);
  });

  it("in parts: adds up to the price, in order, from today", async () => {
    const { plan } = await accepted("Parts");
    const parts = (...rows: [number, number][]) =>
      rows.map(([days, amount]) => ({ due_on: day(days), amount_minor: amount }));
    await expect(send(plan, "parts", parts([0, 13200]))).rejects.toThrow(/2 to 12/);
    await expect(send(plan, "parts", parts([0, 4000], [30, 4000]))).rejects.toThrow(/add up/);
    await expect(send(plan, "parts", parts([0, 4000], [0, 9200]))).rejects.toThrow(/in order/);
    await expect(send(plan, "parts", parts([-2, 4000], [30, 9200]))).rejects.toThrow(/from today/);
    await expect(send(plan, "parts", parts([0, 0], [30, 13200]))).rejects.toThrow(/amount/);
    expect(await charges(plan)).toEqual([]);
    await send(plan, "parts", parts([0, 4000], [30, 4600], [60, 4600]));
    expect((await charges(plan)).map((c) => [c.description, c.amount, c.due_on])).toEqual([
      ["Treatment plan, payment 1 of 3", 4000, day(0)],
      ["Treatment plan, payment 2 of 3", 4600, day(30)],
      ["Treatment plan, payment 3 of 3", 4600, day(60)],
    ]);
  });

  it("can be arranged another way until something is on a bill", async () => {
    const { plan } = await accepted("Change");
    await send(plan, "sessions");
    const [one] = await sessions(plan);
    await call("nurse", "set_session_done", one?.id, true);
    await send(plan, "once");
    expect((await charges(plan)).map((c) => c.amount).sort()).toEqual([1200, 12000]);
    await send(plan, "sessions");
    const back = await charges(plan);
    expect(back.map((c) => c.amount).sort()).toEqual([1200, 2000]);
    await pay([back[0]?.id ?? ""]);
    await expect(send(plan, "once")).rejects.toThrow(/bill already/);
    await expect(call("receptionist", "answer_plan", plan, "declined")).rejects.toThrow(/Stop it/);
  });

  it("tells the front desk what is paid, never the bill", async () => {
    const { plan } = await accepted("State");
    await send(plan, "once");
    const [belt] = await charges(plan);
    await pay([belt?.id ?? ""]);
    const seen = (who: Person) =>
      as<{ state: string; invoice_id: string | null }>(
        who,
        `select state, invoice_id from ${s}.plan_charges(array[$1]::uuid[]) order by state`,
        [plan],
      );
    expect(await seen("receptionist")).toEqual([
      { state: "paid", invoice_id: null },
      { state: "to_pay", invoice_id: null },
    ]);
    expect((await seen("cashier"))[0]?.invoice_id).toBeTruthy();
    expect(await seen("lab")).toEqual([]);
  });

  it("takes no consultation fee for a visit of the plan, and frees the visit if they leave", async () => {
    const { plan, patient } = await accepted("Arrives");
    await call("admin", "set_consultation_service", service.CONS);
    await call("admin", "set_feature", "consultation_fee_first", true);
    try {
      await send(plan, "sessions");
      const [one] = await sessions(plan);
      const book = (at: string) =>
        call("receptionist", "book_session", one?.id, users.doctor2, `${day(1)}T${at}:00Z`, 30);
      const entry = await call("receptionist", "check_in", await book("08:00"));
      const open = () =>
        as<{ source: string }>(
          "cashier",
          `select source from ${s}.charges where patient_id = $1 and cancelled_at is null
             and queue_entry_id = $2`,
          [patient, entry],
        );
      expect(await open()).toEqual([{ source: "plan" }]);
      await as("receptionist", `update ${s}.queue_entries set status = 'done' where id = $1`, [
        entry,
      ]);
      expect(await open()).toEqual([]);
      await as("nurse", `select ${s}.set_session_done($1, true)`, [one?.id]);
      expect((await charges(plan)).filter((c) => c.done)).toHaveLength(1);
    } finally {
      await call("admin", "set_feature", "consultation_fee_first", false);
    }
  });
});

describe("booking the visits", () => {
  it("respects the doctor's day, and a cancelled booking frees the visit", async () => {
    const { plan } = await accepted("Booked");
    const [one, two] = await sessions(plan);
    const at = `${day(5)}T10:00:00Z`;
    const first = await call("receptionist", "book_session", one?.id, users.doctor, at, 30);
    await expect(
      call("receptionist", "book_session", two?.id, users.doctor, at, 30),
    ).rejects.toThrow(/already has an appointment/);
    await expect(
      call("receptionist", "book_session", one?.id, users.doctor2, at, 30),
    ).rejects.toThrow(/booked already/);
    await as(
      "receptionist",
      `update ${s}.appointments set status = 'cancelled', cancel_reason = 'Travels' where id = $1`,
      [first],
    );
    await call("receptionist", "book_session", one?.id, users.doctor, at, 30);
    // A change of mind frees the doctor's time.
    await call("receptionist", "answer_plan", plan, "thinking");
    const [left] = await as<{ n: number }>(
      "receptionist",
      `select count(*)::integer as n from ${s}.appointments a
       join ${s}.plan_sessions x on x.appointment_id = a.id
       where x.plan_id = $1 and a.status = 'booked'`,
      [plan],
    );
    expect(left?.n).toBe(0);
  });
});

describe("stopping", () => {
  const over = (plan: string, who: Person = "cashier") =>
    call(who, "plan_overpaid", plan).then(Number);

  it("in parts: what was received and not paid is owed, the rest leaves the list", async () => {
    const { plan } = await accepted("StopOwes");
    await send(plan, "parts", [
      { due_on: day(0), amount_minor: 4000 },
      { due_on: day(30), amount_minor: 9200 },
    ]);
    const [first] = await charges(plan);
    await pay([first?.id ?? ""]);
    for (const x of (await sessions(plan)).slice(0, 3))
      await call("nurse", "set_session_done", x.id, true);
    await expect(call("receptionist", "stop_plan", plan, "")).rejects.toThrow(/Write why/);
    await call("receptionist", "stop_plan", plan, "The patient moved away");
    // Three visits of 20 dollars, 40 paid.
    expect((await charges(plan)).map((c) => [c.amount, c.invoice_id !== null])).toEqual([
      [2000, false],
      [4000, true],
    ]);
    expect(await over(plan)).toBe(0);
    await expect(call("receptionist", "stop_plan", plan, "Again")).rejects.toThrow(/over/);
  });

  it("all at once: says what is too much, and a refund settles it", async () => {
    const { plan } = await accepted("StopPaid");
    await send(plan, "once");
    const [physio, belt] = await charges(plan);
    await pay([belt?.id ?? "", physio?.id ?? ""]);
    const [one] = await sessions(plan);
    await call("nurse", "set_session_done", one?.id, true);
    await call("doctor", "stop_plan", plan, "Better already");
    expect(await over(plan)).toBe(13200 - 2000);
    expect(await over(plan, "lab")).toBe(0);
    const [line] = await sql.unsafe<{ id: string }[]>(
      `select invoice_line_id as id from ${s}.charges where id = $1`,
      [physio?.id ?? ""],
    );
    const refund = await call("cashier", "ask_refund", line?.id, 10000, "cash", "Not received");
    await call("admin", "decide_refund", refund, true);
    expect(await over(plan)).toBe(1200);
  });

  it("a cancelled bill of a stopped plan leaves only what was received", async () => {
    const { plan } = await accepted("StopVoid");
    await send(plan, "once");
    const both = await charges(plan);
    const bill = await call(
      "cashier",
      "bill_charges",
      both.map((c) => c.id),
    );
    for (const x of (await sessions(plan)).slice(0, 2))
      await call("nurse", "set_session_done", x.id, true);
    await call("receptionist", "stop_plan", plan, "No money");
    await sql.unsafe(`select ${s}.void_invoice($1, 'Plan stopped')`, [bill]);
    expect((await charges(plan)).map((c) => [c.amount, c.invoice_id])).toEqual([[4000, null]]);
  });

  it("before anything is arranged there is nothing to settle", async () => {
    const v = await visit("StopEarly");
    const plan = await makePlan(v.encounter, PHYSIO);
    await call("doctor", "stop_plan", plan, "Wrong treatment");
    expect(await charges(plan)).toEqual([]);
    await expect(call("receptionist", "answer_plan", plan, "accepted")).rejects.toThrow(/over/);
  });
});

describe("the switch (CLN-09)", () => {
  it("waits for running plans, then refuses new ones and keeps the old readable", async () => {
    await expect(call("admin", "set_feature", "treatment_plans", false)).rejects.toThrow(
      /in the middle of a treatment plan/,
    );
    const running = await as<{ id: string }>(
      "receptionist",
      `select id from ${s}.treatment_plans where status = 'accepted'`,
    );
    for (const p of running) await call("receptionist", "stop_plan", p.id, "End of the test");
    await call("admin", "set_feature", "treatment_plans", false);
    const v = await visit("Off");
    await expect(makePlan(v.encounter, PHYSIO)).rejects.toThrow(/switched off/);
    expect(await count("receptionist", "treatment_plans")).toBeGreaterThan(0);
    // Prescriptions belong to every client.
    await call("doctor", "prescribe", v.encounter, "Zinc", "1", "daily");
    await call("admin", "set_feature", "treatment_plans", true);
  });
});
