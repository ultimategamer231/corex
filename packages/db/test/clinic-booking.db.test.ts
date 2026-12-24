// Hospital & Clinic Management, online booking (docs/clinic-plan.md, H6): CLN-10 a booking never
// touches a record, CLN-11 the page never says who is known, CLN-12 one time once, CLN-31 a
// deposit counts after the cashier's check and once, CLN-01 who reads what, CLN-09 the switch.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
const s = uniqueSchema("clinicbook");
const ROLES = {
  admin: "admin",
  admin2: "admin",
  doctor: "clinician",
  doctor2: "clinician",
  nurse: "nurse",
  receptionist: "receptionist",
  cashier: "cashier",
  lab: "lab",
} as const;
type Person = keyof typeof ROLES;
const people = Object.keys(ROLES) as Person[];
const users = {} as Record<Person, string>;
let visit = "";
let hidden = "";

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
/** As the server does for a visitor: the service role, without a user. */
async function online<T>(name: string, ...params: unknown[]): Promise<T> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  return sql.begin(async (tx) => {
    await tx.unsafe("set local role service_role");
    const [row] = await tx.unsafe<{ v: T }[]>(
      `select ${s}.${name}(${places}) as v`,
      params as never[],
    );
    return row?.v as T;
  }) as Promise<T>;
}

const phone = () => createHash("sha256").update(randomUUID()).digest("hex");
type Times = { days: string[]; times: { at: string; free: boolean }[] };
type Mine = {
  id: string;
  number: number;
  name: string;
  status: string;
  can_change: boolean;
  starts_at: string;
  doctor: string;
  deposit: { status: string; reference: string; amount_minor: number } | null;
};
const mine = (device: string) => online<Mine[]>("online_mine", device);

/** The first free times, a new one for every test so they do not disturb each other. */
let used = 0;
async function freeTime(doctor: string | null = null): Promise<string> {
  const { days } = await online<Times>("online_times", doctor, null);
  for (const day of days) {
    const { times } = await online<Times>("online_times", doctor, day);
    const free = times.filter((t) => t.free);
    if (free.length > used) return free[used++]?.at ?? "";
    used -= free.length;
  }
  throw new Error("No free time left");
}
type Wish = {
  device?: string;
  at?: string;
  doctor?: string | null;
  name?: string;
  phone?: string;
  birth?: string | null;
  reference?: string | null;
  service?: string;
};
async function book(w: Wish = {}) {
  const device = w.device ?? phone();
  const at = w.at ?? (await freeTime(w.doctor ?? null));
  const number = await online<number>(
    "online_book",
    device,
    w.service ?? visit,
    w.doctor ?? null,
    at,
    w.name ?? "James Pewee",
    w.phone ?? "+231777000214",
    w.birth ?? null,
    w.reference === undefined ? `OM-${randomUUID().slice(0, 8)}` : w.reference,
  );
  const found = (await mine(device)).find((b) => b.number === Number(number));
  if (!found) throw new Error("Not booked");
  return { device, at, ...found };
}
async function patient(first: string, last: string, tel: string, birth: string | null = null) {
  const id = randomUUID();
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name, phone, date_of_birth)
     values ($1, '', $2, $3, $4, $5)`,
    [id, first, last, tel, birth],
  );
  return id;
}
const depositOf = async (booking: string) => {
  const [d] = await sql.unsafe<{ id: string; status: string; left_minor: string }[]>(
    `select d.id, d.status, ${s}.deposit_left(d.id) as left_minor from ${s}.deposits d
     where d.booking_id = $1 order by d.created_at desc limit 1`,
    [booking],
  );
  return d;
};
const appointmentOf = async (booking: string) => {
  const [a] = await sql.unsafe<{ id: string; patient_id: string | null; clinician_id: string }[]>(
    `select id, patient_id, clinician_id from ${s}.appointments where booking_id = $1`,
    [booking],
  );
  if (!a) throw new Error("No appointment");
  return a;
};
/** An issued bill of `amount` for the patient. */
async function bill(patientId: string, amount: number): Promise<string> {
  const [row] = await sql.unsafe<{ id: string }[]>(
    `insert into ${s}.invoices (party_type, party_id, currency) values ('patient', $1, 'USD') returning id`,
    [patientId],
  );
  await sql.unsafe(
    `insert into ${s}.invoice_lines (invoice_id, description, unit_amount_minor, amount_minor)
     values ($1, 'Consultation', $2, $2)`,
    [row?.id ?? "", amount],
  );
  await as("cashier", `select ${s}.issue_invoice($1)`, [row?.id]);
  return row?.id ?? "";
}

const EVERY_DAY = JSON.stringify(
  [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, opens: "08:00", closes: "12:00" })),
);
const setTimes = (who: Person, hours: string, minutes = 20, days = 14) =>
  as(who, `select ${s}.set_booking_times($1::text::jsonb, $2, $3, 2, 'Old test results')`, [
    hours,
    minutes,
    days,
  ]);

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const who of people) {
    users[who] = await createTestUser(keys, testEmail(`book-${who}`), "Test@2026pass");
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
      [users[who], ROLES[who], who],
    );
  }
  await sql.unsafe(`insert into ${s}.settings (org_name, phone) values ('Test Hospital', '0770')`);
  const rows = await sql.unsafe<{ id: string }[]>(
    `insert into ${s}.services (name, code, price_minor, currency, online, online_name)
     values ('General consultation', 'CONS', 1500, 'USD', true, 'See a doctor'),
            ('Minor surgery', 'SURG', 9000, 'USD', false, null) returning id`,
  );
  visit = rows[0]?.id ?? "";
  hidden = rows[1]?.id ?? "";
}, 60_000);

beforeEach(() => {
  used = 0;
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("setting it up", () => {
  it("only the Admin sets the times, doctors, days off and the deposit", async () => {
    for (const who of ["doctor", "nurse", "receptionist", "cashier"] as const) {
      await expect(setTimes(who, EVERY_DAY)).rejects.toThrow("Only the Admin");
      await expect(call(who, "set_booking_doctor", users.doctor, [1])).rejects.toThrow("Only");
      await expect(call(who, "set_booking_deposit", 500, "USD", "0770")).rejects.toThrow("Only");
      await expect(call(who, "add_day_off", "2030-01-01", null, null)).rejects.toThrow("Only");
    }
  });

  it("the page is closed until there are hours, a doctor and a service", async () => {
    expect(await online("online_welcome")).toMatchObject({ open: false });
    await call("admin", "set_feature", "online_booking", false);
    await expect(call("admin", "set_feature", "online_booking", true)).rejects.toThrow(
      "Set the opening hours",
    );
    await setTimes("admin", EVERY_DAY);
    for (const d of ["doctor", "doctor2"] as const)
      await call("admin", "set_booking_doctor", users[d], [1, 2, 3, 4, 5, 6, 7]);
    await call("admin", "set_feature", "online_booking", true);
    expect(await online("online_welcome")).toMatchObject({
      open: true,
      org_name: "Test Hospital",
      deposit: null,
      services: [{ name: "See a doctor", price_minor: 1500 }],
      doctors: [{ name: "doctor" }, { name: "doctor2" }],
    });
  });

  it("does not tell the user ids of the doctors", async () => {
    const all = JSON.stringify(await online("online_welcome"));
    expect(all).not.toContain(users.doctor);
    expect(all).not.toContain(users.doctor2);
  });

  it("hours have to make sense", async () => {
    await expect(
      setTimes("admin", JSON.stringify([{ day: 1, opens: "12:00", closes: "08:00" }])),
    ).rejects.toThrow("close later");
    await expect(setTimes("admin", EVERY_DAY, 7)).rejects.toThrow();
  });

  it("the deposit is asked once it has an amount and a number", async () => {
    await call("admin", "set_feature", "booking_deposit", false);
    await expect(call("admin", "set_feature", "booking_deposit", true)).rejects.toThrow(
      "Set the amount",
    );
    await expect(call("admin", "set_booking_deposit", 500, "USD", null)).rejects.toThrow();
    await call("admin", "set_booking_deposit", 500, "USD", "0770 000 000");
    await call("admin", "set_feature", "booking_deposit", true);
    expect(await online("online_welcome")).toMatchObject({
      deposit: { amount_minor: 500, currency: "USD", pay_to: "0770 000 000" },
    });
  });
});

describe("free times", () => {
  it("offers the center's hours in steps, never the past", async () => {
    const { days } = await online<Times>("online_times", null, null);
    const day = days[2] ?? "";
    const { times } = await online<Times>("online_times", null, day);
    expect(times).toHaveLength(12);
    expect(times[0]?.at).toContain("T08:00:00");
    expect(times.at(-1)?.at).toContain("T11:40:00");
    const today = await online<Times>("online_times", null, days[0]);
    for (const t of today.times) expect(Date.parse(t.at)).toBeGreaterThan(Date.now() + 7_100_000);
  });

  it("a day off closes the day, for one doctor or for everybody", async () => {
    const { days } = await online<Times>("online_times", null, null);
    const [day, other] = [days[3] ?? "", days[4] ?? ""];
    const doctors = (await online<{ doctors: { id: string; name: string }[] }>("online_welcome"))
      .doctors;
    const first = doctors.find((d) => d.name === "doctor")?.id;
    await call("admin", "add_day_off", day, users.doctor, "Training");
    expect((await online<Times>("online_times", first, null)).days).not.toContain(day);
    expect((await online<Times>("online_times", null, null)).days).toContain(day);
    await call("admin", "add_day_off", other, null, "Holiday");
    expect((await online<Times>("online_times", null, null)).days).not.toContain(other);
    await call("admin", "add_day_off", other, null, "Christmas");
    const off = await as<{ id: string }>("receptionist", `select id from ${s}.days_off`);
    expect(off).toHaveLength(2);
    for (const { id } of off) await call("admin", "remove_day_off", id);
    expect((await online<Times>("online_times", null, null)).days).toContain(other);
  });

  it("an appointment made at the desk takes the time away", async () => {
    const at = await freeTime();
    const who = await patient("Desk", "Patient", "0886000001");
    for (const d of ["doctor", "doctor2"] as const) {
      const { times } = await online<Times>("online_times", null, at.slice(0, 10));
      expect(times.find((t) => t.at === at)?.free).toBe(true);
      await as(
        "receptionist",
        `insert into ${s}.appointments (patient_id, clinician_id, starts_at) values ($1, $2, $3)`,
        [who, users[d], at],
      );
    }
    const { times } = await online<Times>("online_times", null, at.slice(0, 10));
    expect(times.find((t) => t.at === at)?.free).toBe(false);
    await expect(book({ at })).rejects.toThrow("Somebody just took this time");
  });
});

describe("booking", () => {
  it("nobody can call the public functions with a browser key or a sign-in", async () => {
    const names = await sql.unsafe<{ f: string; a: boolean; u: boolean }[]>(
      `select p.oid::regprocedure::text as f, has_function_privilege('anon', p.oid, 'execute') as a,
              has_function_privilege('authenticated', p.oid, 'execute') as u
       from pg_proc p where p.pronamespace = '${s}'::regnamespace and p.proname like 'online\\_%'`,
    );
    expect(names.length).toBeGreaterThanOrEqual(9);
    expect(names.filter((n) => n.a || n.u)).toEqual([]);
  });

  it("makes a temporary booking and no patient (CLN-10)", async () => {
    const known = await patient("James", "Pewee", "0777000214", "1980-03-12");
    const count = async () =>
      (await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from ${s}.patients`))[0]?.n;
    const before = await count();
    const b = await book({ birth: "1980-03-12" });
    expect(await count()).toBe(before);
    expect(b).toMatchObject({ name: "James Pewee", status: "booked", can_change: true });
    expect(b.number).toBeGreaterThan(1000);
    expect((await appointmentOf(b.id)).patient_id).toBeNull();
    const seen = await as(
      "receptionist",
      `select id from ${s}.appointments where patient_id = $1`,
      [known],
    );
    expect(seen).toEqual([]);
  });

  it("answers the same for a known and an unknown person (CLN-11)", async () => {
    await patient("Known", "Person", "0555123456", "1990-01-01");
    const shape = async (w: Wish) => {
      const b = await book(w);
      return Object.keys(b).sort().join();
    };
    expect(await shape({ name: "Known Person", phone: "0555123456", birth: "1990-01-01" })).toBe(
      await shape({ name: "Nobody Atall", phone: "0555999999" }),
    );
  });

  it("refuses what is not offered", async () => {
    const at = await freeTime();
    await expect(book({ at, service: hidden })).rejects.toThrow("Choose what you need");
    const odd = new Date(Date.parse(at) + 7 * 60_000).toISOString();
    await expect(book({ at: odd })).rejects.toThrow("Somebody just took");
    await expect(book({ at: "2020-01-06T09:00:00Z" })).rejects.toThrow("Somebody just took");
    await expect(book({ at, doctor: randomUUID() })).rejects.toThrow("Somebody just took");
    await expect(book({ at, birth: "2999-01-01" })).rejects.toThrow("date of birth");
    await expect(book({ at, reference: " - " })).rejects.toThrow("Type the reference");
  });

  it("pressing twice books once; five bookings on one phone at most", async () => {
    const device = phone();
    const first = await book({ device });
    const again = await book({ device, at: first.at });
    expect(again.number).toBe(first.number);
    for (let i = 0; i < 4; i += 1) await book({ device, name: `Child ${i}`, at: await freeTime() });
    await expect(book({ device, name: "Sixth" })).rejects.toThrow("already has 5 bookings");
  });

  it("many people at the same second: every time is given once (CLN-12)", async () => {
    // The last time on the last day: no other test took it, so both doctors are free.
    const { days } = await online<Times>("online_times", null, null);
    const { times } = await online<Times>("online_times", null, days.at(-1));
    const at = times.at(-1)?.at ?? "";
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => book({ at, name: `Person ${i}` })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    for (const r of results)
      if (r.status === "rejected") expect(String(r.reason)).toContain("Somebody just took");
    const doctors = await sql.unsafe<{ clinician_id: string }[]>(
      `select clinician_id from ${s}.appointments where starts_at = $1 and status = 'booked'`,
      [at],
    );
    expect(new Set(doctors.map((d) => d.clinician_id)).size).toBe(2);
  });

  it("only this phone sees, moves and cancels its booking", async () => {
    const b = await book();
    const other = phone();
    expect(await mine(other)).toEqual([]);
    await expect(online("online_cancel", other, b.id)).rejects.toThrow("not found");
    const later = await freeTime();
    await expect(online("online_move", other, b.id, null, later)).rejects.toThrow("not found");
    await online("online_move", b.device, b.id, null, later);
    expect((await mine(b.device))[0]?.starts_at).toBe(later);
    const { times } = await online<Times>("online_times", null, b.at.slice(0, 10));
    expect(times.find((t) => t.at === b.at)?.free).toBe(true);
    await online("online_cancel", b.device, b.id);
    expect((await mine(b.device))[0]).toMatchObject({ status: "cancelled", can_change: false });
    await expect(online("online_cancel", b.device, b.id)).rejects.toThrow("no longer be changed");
  });

  it("switched off, the page takes nothing, and reception keeps its bookings (CLN-09)", async () => {
    const b = await book();
    const at = await freeTime();
    await call("admin", "set_feature", "online_booking", false);
    expect(await online("online_welcome")).toMatchObject({ open: false });
    expect((await online<Times>("online_times", null, null)).days).toEqual([]);
    await expect(book({ at })).rejects.toThrow("Online booking is closed");
    await expect(online("online_move", b.device, b.id, null, at)).rejects.toThrow("closed");
    const who = await patient("Kept", "Booking", "0886000009");
    await call("receptionist", "link_booking", b.id, who);
    await online("online_cancel", b.device, b.id);
    await call("admin", "set_feature", "online_booking", true);
  });

  it("counts tries for each address", async () => {
    const key = randomUUID();
    const tries = [];
    for (let i = 0; i < 4; i += 1) tries.push(await online("online_within_limit", key, 3, 600));
    expect(tries).toEqual([true, true, true, false]);
  });
});

describe("reception checks who it is", () => {
  it("shows people with the same number or name, to the front desk only", async () => {
    const same = await patient("Musu", "Kollie", "0770111222", "1995-05-05");
    const named = await patient("Musu", "Kollie", "0886333444");
    await patient("Other", "Kollie", "0886333555");
    const b = await book({ name: "musu  kollie", phone: "+231770111222", birth: "1995-05-05" });
    const found = await as<{ id: string; same_phone: boolean; same_birth: boolean }>(
      "receptionist",
      `select * from ${s}.booking_matches($1)`,
      [b.id],
    );
    expect(found.map((f) => f.id)).toEqual([same, named]);
    expect(found[0]).toMatchObject({ same_phone: true, same_birth: true });
    for (const who of ["cashier", "admin", "lab"] as const) {
      await expect(call(who, "booking_matches", b.id)).rejects.toThrow("Only the front desk");
      await expect(call(who, "link_booking", b.id, same)).rejects.toThrow("Only the front desk");
    }
  });

  it("nobody is checked in before; a wrong choice can be corrected until then", async () => {
    const wrong = await patient("Wrong", "Person", "0886000100");
    const right = await patient("Right", "Person", "0886000101");
    const b = await book({ name: "Right Person" });
    const { id } = await appointmentOf(b.id);
    await expect(call("receptionist", "check_in", id)).rejects.toThrow("Check who it is first");
    await call("receptionist", "link_booking", b.id, wrong);
    await call("receptionist", "link_booking", b.id, right);
    await call("receptionist", "check_in", id);
    await expect(call("receptionist", "link_booking", b.id, wrong)).rejects.toThrow("not open");
    const [entry] = await as<{ patient_id: string }>(
      "receptionist",
      `select patient_id from ${s}.queue_entries where appointment_id = $1`,
      [id],
    );
    expect(entry?.patient_id).toBe(right);
  });

  it("the API cannot go around it", async () => {
    const b = await book();
    const { id } = await appointmentOf(b.id);
    const who = await patient("Around", "It", "0886000102");
    await expect(
      as("receptionist", `update ${s}.appointments set patient_id = $1 where id = $2`, [who, id]),
    ).rejects.toThrow("cannot move to another patient");
    await expect(
      as(
        "receptionist",
        `insert into ${s}.appointments (booking_id, clinician_id, starts_at)
         values ($1, $2, now() + interval '90 days')`,
        [b.id, users.doctor],
      ),
    ).rejects.toThrow("row-level security");
    for (const change of [
      `update ${s}.bookings set full_name = 'X'`,
      `insert into ${s}.bookings (full_name, phone, service_id, device_hash) values ('Xx', '0770000', '${visit}', repeat('a', 64))`,
      `update ${s}.deposits set status = 'confirmed'`,
      `delete from ${s}.opening_hours`,
      `select device_hash from ${s}.bookings`,
      `select * from ${s}.online_tries`,
    ])
      await expect(as("receptionist", change)).rejects.toThrow("permission denied");
  });

  it("the Lab sees no bookings (CLN-01)", async () => {
    await book();
    expect(await as("lab", `select id from ${s}.bookings`)).toEqual([]);
    expect(await as("lab", `select id from ${s}.deposits`)).toEqual([]);
    expect((await as("receptionist", `select id from ${s}.bookings`)).length).toBeGreaterThan(0);
  });

  it("somebody who booked pays first for what they booked, while the fee is first", async () => {
    const who = await patient("Fee", "First", "0886000103");
    await sql.unsafe(`update ${s}.services set online = true where id = $1`, [hidden]);
    await call("admin", "set_consultation_service", visit);
    await call("admin", "set_feature", "consultation_fee_first", true);
    const b = await book({ service: hidden });
    await call("receptionist", "link_booking", b.id, who);
    await call("receptionist", "check_in", (await appointmentOf(b.id)).id);
    const [charge] = await as<{ service_id: string }>(
      "cashier",
      `select service_id from ${s}.charges where patient_id = $1`,
      [who],
    );
    expect(charge?.service_id).toBe(hidden);
    await call("admin", "set_feature", "consultation_fee_first", false);
    await sql.unsafe(`update ${s}.services set online = false where id = $1`, [hidden]);
  });
});

describe("deposits (CLN-31)", () => {
  it("count after the cashier's check; the patient can send another reference", async () => {
    const b = await book({ reference: "OM-1" });
    expect(b.deposit).toMatchObject({ status: "waiting", amount_minor: 500, reference: "OM-1" });
    const d = await depositOf(b.id);
    expect(Number(d?.left_minor)).toBe(0);
    for (const who of ["receptionist", "admin", "doctor"] as const)
      await expect(call(who, "check_deposit", d?.id, true)).rejects.toThrow();
    await expect(online("online_reference", b.device, b.id, "OM-2")).rejects.toThrow(
      "already have",
    );
    await call("cashier", "check_deposit", d?.id, false, null, "No such payment");
    expect((await mine(b.device))[0]?.deposit).toMatchObject({ status: "not_found" });
    await online("online_reference", b.device, b.id, "OM-2");
    const second = await depositOf(b.id);
    await call("cashier", "check_deposit", second?.id, true, 400);
    expect((await mine(b.device))[0]?.deposit).toMatchObject({
      status: "confirmed",
      amount_minor: 400,
      reference: "OM-2",
    });
    await expect(call("cashier", "check_deposit", second?.id, true)).rejects.toThrow("already");
  });

  it("each reference counts once, also against payments", async () => {
    const one = await book({ reference: "mp 77-88" });
    const two = await book({ reference: "MP7788" });
    await call("cashier", "check_deposit", (await depositOf(one.id))?.id, true);
    const copy = (await depositOf(two.id))?.id;
    await expect(call("cashier", "check_deposit", copy, true)).rejects.toThrow("already used");
    await call("cashier", "check_deposit", copy, false);

    const who = await patient("Pays", "Twice", "0886000200");
    const invoice = await bill(who, 1000);
    const pay = (reference: string) =>
      as("cashier", `select ${s}.take_payment($1, $2, 'USD', $3::text::jsonb)`, [
        randomUUID(),
        invoice,
        JSON.stringify([{ method: "mobile_money", amount_minor: 100, reference }]),
      ]);
    await expect(pay("MP-7788")).rejects.toThrow("belongs to a deposit");
    await pay("MP-9900");
    const three = await book({ reference: "mp9900" });
    await expect(
      call("cashier", "check_deposit", (await depositOf(three.id))?.id, true),
    ).rejects.toThrow("already used");
  });

  it("comes off the patient's own bills, never more than there is", async () => {
    const who = await patient("Deposit", "User", "0886000201");
    const other = await patient("Some", "Body", "0886000202");
    const b = await book({ reference: "OM-USE" });
    const id = (await depositOf(b.id))?.id;
    await call("cashier", "check_deposit", id, true);
    const small = await bill(who, 300);
    const use = (payment: string, invoice: string, by: Person = "cashier") =>
      as<{ receipt_number: string; invoice_status: string }>(
        by,
        `select * from ${s}.use_deposit($1, $2, $3)`,
        [payment, id, invoice],
      );
    // Nobody knows yet whose deposit it is.
    await expect(use(randomUUID(), small)).rejects.toThrow("another patient");
    await call("receptionist", "link_booking", b.id, who);
    await expect(use(randomUUID(), await bill(other, 900))).rejects.toThrow("another patient");
    await expect(use(randomUUID(), small, "receptionist")).rejects.toThrow();
    const payment = randomUUID();
    const [done] = await use(payment, small);
    expect(done?.invoice_status).toBe("paid");
    const [again] = await use(payment, small);
    expect(again?.receipt_number).toBe(done?.receipt_number);
    expect(Number((await depositOf(b.id))?.left_minor)).toBe(200);
    await expect(call("receptionist", "link_booking", b.id, other)).rejects.toThrow("already used");
    const [next] = await use(randomUUID(), await bill(who, 1500));
    expect(next?.invoice_status).toBe("partially_paid");
    expect(Number((await depositOf(b.id))?.left_minor)).toBe(0);
    await expect(use(randomUUID(), await bill(who, 100))).rejects.toThrow("Nothing is left");
    const [view] = await as<{ left_minor: string }>(
      "cashier",
      `select left_minor from ${s}.deposit_balances where id = $1`,
      [id],
    );
    expect(Number(view?.left_minor)).toBe(0);
  });

  it("a cancelled payment gives the money back to the deposit", async () => {
    const who = await patient("Undo", "Payment", "0886000203");
    const b = await book({ reference: "OM-UNDO" });
    const id = (await depositOf(b.id))?.id;
    await call("cashier", "check_deposit", id, true);
    await call("receptionist", "link_booking", b.id, who);
    const payment = randomUUID();
    await call("cashier", "use_deposit", payment, id, await bill(who, 1500));
    expect(Number((await depositOf(b.id))?.left_minor)).toBe(0);
    const refund = await call("cashier", "ask_payment_cancel", payment, "Wrong bill");
    await call("admin", "decide_refund", refund, true);
    expect(Number((await depositOf(b.id))?.left_minor)).toBe(500);
  });

  it("only an Admin gives it back, once, with a reason", async () => {
    const b = await book({ reference: "OM-BACK" });
    const id = (await depositOf(b.id))?.id;
    await expect(call("admin", "return_deposit", id, "Not checked")).rejects.toThrow("Nothing");
    await call("cashier", "check_deposit", id, true);
    await expect(call("cashier", "return_deposit", id, "Cancelled")).rejects.toThrow(
      "Only the Admin",
    );
    await expect(call("admin", "return_deposit", id, " ")).rejects.toThrow("Write why");
    expect(Number(await call("admin", "return_deposit", id, "Cancelled in time"))).toBe(500);
    await expect(call("admin", "return_deposit", id, "Again")).rejects.toThrow("Nothing is left");
    // Somebody who is both cannot do both.
    await sql.unsafe(
      `insert into ${s}.memberships (user_id, role, display_name) values ($1, 'cashier', 'admin2')`,
      [users.admin2],
    );
    const c = await book({ reference: "OM-SELF" });
    const own = (await depositOf(c.id))?.id;
    await call("admin2", "check_deposit", own, true);
    await expect(call("admin2", "return_deposit", own, "Mine")).rejects.toThrow("another Admin");
  });

  it("cannot be switched off while one waits", async () => {
    await book({ reference: "OM-WAIT" });
    await expect(call("admin", "set_feature", "booking_deposit", false)).rejects.toThrow(
      "still wait for a check",
    );
  });
});

describe("reminders", () => {
  const due = (who: Person = "receptionist") =>
    as<{ appointment_id: string; name: string; phone: string }>(
      who,
      `select * from ${s}.reminders_due()`,
    );

  it("tomorrow's appointments, once each, and again when moved", async () => {
    const who = await patient("Tomorrow", "Patient", "0886000300");
    const [a] = await sql.unsafe<{ id: string }[]>(
      `insert into ${s}.appointments (patient_id, clinician_id, starts_at)
       values ($1, $2, date_trunc('day', now()) + interval '1 day 20 hours') returning id`,
      [who, users.doctor],
    );
    const has = async () => (await due()).some((d) => d.appointment_id === a?.id);
    expect(await has()).toBe(true);
    await call("receptionist", "log_reminder", a?.id, "whatsapp", "sent");
    expect(await has()).toBe(false);
    await expect(online("log_reminder", a?.id, "sms", "sent", null)).rejects.toThrow(
      "already sent",
    );
    await sql.unsafe(
      `update ${s}.appointments set starts_at = starts_at + interval '1 hour' where id = $1`,
      [a?.id ?? ""],
    );
    expect(await has()).toBe(true);
    const id = await online<string>("log_reminder", a?.id, "sms", "sent", null);
    await sql.unsafe(`update ${s}.reminders set status = 'failed' where id = $1`, [id]);
    expect((await due()).find((d) => d.appointment_id === a?.id)).toMatchObject({
      name: "Tomorrow Patient",
      sms_failed: true,
    });
  });

  it("somebody who booked online and is not a patient yet, by the name they typed", async () => {
    const { days } = await online<Times>("online_times", null, null);
    const [tomorrow] = await sql.unsafe<{ day: string }[]>(
      `select ((now() at time zone timezone)::date + 1)::text as day from ${s}.settings`,
    );
    if (!tomorrow || !days.includes(tomorrow.day)) throw new Error("Tomorrow has no free time");
    const { times } = await online<Times>("online_times", null, tomorrow.day);
    await book({ at: times.findLast((t) => t.free)?.at, name: "Only Booked" });
    expect((await due()).map((d) => d.name)).toContain("Only Booked");
  });

  it("for the front desk only, and only while switched on", async () => {
    await expect(due("cashier")).rejects.toThrow("Only the front desk");
    await expect(due("lab")).rejects.toThrow("Only the front desk");
    await call("admin", "set_feature", "sms_messages", false);
    await expect(online("log_reminder", randomUUID(), "sms", "sent", null)).rejects.toThrow(
      "switched off",
    );
    await call("admin", "set_feature", "sms_messages", true);
  });
});
