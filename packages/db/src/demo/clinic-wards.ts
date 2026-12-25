// The wards of the Hospital & Clinic demo (docs/clinic-plan.md, H7): four wards with 24 beds,
// fifteen patients in them, two who wait for a bed, and stays that ended in the last weeks; with
// their medicine charts, vital signs, notes and summaries (H8).
import { randomUUID } from "node:crypto";
import { type Care, CARE, HOME } from "./clinic-ward-care.ts";
import { addDays, day, insert, type Row, type SeedContext, userId } from "./seed.ts";

const WARDS = [
  { key: "W", name: "Women's ward", beds: 8, night: "NIGHT" },
  { key: "C", name: "Children's ward", beds: 6, night: "NIGHT" },
  { key: "M", name: "Men's ward", beds: 8, night: "NIGHT" },
  { key: "P", name: "Private rooms", beds: 2, night: "NIGHTP" },
] as const;
type Key = (typeof WARDS)[number]["key"];

type StaySeed = {
  ward: Key;
  /** The bed now, or none while the patient waits. */
  bed?: string;
  /** Day 1 is the day of coming. */
  day: number;
  reason: string;
  temperature: number;
  leaving?: boolean;
  /** Slept in this bed first and moved yesterday. */
  before?: string;
  /** Paid when admitted, in dollars. */
  deposit?: number;
  /** The bill is made and paid already. */
  paid?: boolean;
  /** Only somebody of an age to have a baby. */
  young?: boolean;
};

const NOW: StaySeed[] = [
  {
    ward: "W",
    bed: "W1",
    day: 3,
    reason: "Severe malaria, cannot keep tablets down",
    temperature: 38.1,
    deposit: 50,
  },
  { ward: "W", bed: "W2", day: 2, reason: "Pneumonia, needs medicine by drip", temperature: 37.8 },
  {
    ward: "W",
    bed: "W4",
    day: 1,
    reason: "High blood pressure in pregnancy, to watch closely",
    young: true,
    temperature: 36.9,
  },
  {
    ward: "W",
    bed: "W5",
    day: 5,
    reason: "Recovering after a cesarean section",
    young: true,
    temperature: 36.7,
    leaving: true,
  },
  {
    ward: "W",
    bed: "W7",
    day: 2,
    reason: "Typhoid fever with strong stomach pain",
    temperature: 38.4,
  },
  {
    ward: "W",
    bed: "W8",
    day: 4,
    reason: "Infected wound, dressing twice a day",
    temperature: 37.2,
  },
  {
    ward: "C",
    bed: "C1",
    day: 2,
    reason: "Severe malaria with low blood",
    temperature: 38.6,
    deposit: 30,
  },
  { ward: "C", bed: "C2", day: 1, reason: "Asthma attack, needs oxygen at times", temperature: 37 },
  {
    ward: "C",
    bed: "C4",
    day: 3,
    reason: "Lost much water from diarrhea, now drinking well",
    temperature: 36.8,
    leaving: true,
    paid: true,
  },
  {
    ward: "M",
    bed: "M1",
    day: 4,
    reason: "Broken lower leg, waiting for the cast",
    temperature: 36.8,
  },
  { ward: "M", bed: "M2", day: 2, reason: "Stroke, weak on the right side", temperature: 37.1 },
  { ward: "M", bed: "M4", day: 1, reason: "Very high blood sugar", temperature: 36.9 },
  {
    ward: "M",
    bed: "M5",
    day: 6,
    reason: "Recovering after a hernia operation",
    temperature: 36.8,
  },
  {
    ward: "M",
    bed: "M7",
    day: 2,
    reason: "Bleeding stomach ulcer, to watch closely",
    temperature: 36.6,
  },
  {
    ward: "P",
    bed: "P1",
    day: 3,
    reason: "Pneumonia, breathing better",
    temperature: 37.4,
    before: "M6",
    deposit: 100,
  },
  { ward: "M", day: 1, reason: "Severe malaria, needs medicine by drip", temperature: 39.2 },
  { ward: "C", day: 1, reason: "High fever and a fit this morning", temperature: 39.6 },
];
/** Ended stays: how long ago the patient left, and the nights. */
const PAST: [Key, number, number, string][] = [
  ["W", 2, 2, "Severe malaria"],
  ["C", 3, 1, "Lost much water from diarrhea"],
  ["M", 6, 4, "Pneumonia, needed medicine by drip"],
  ["W", 9, 3, "Recovering after a cesarean section"],
  ["P", 13, 2, "Recovering after an operation"],
  ["C", 17, 3, "Severe malaria with low blood"],
  ["M", 24, 5, "Broken arm and a head injury, watched closely"],
  ["W", 38, 2, "Typhoid fever"],
];

type Who = { id: string; sex: string; child: boolean; young: boolean; allergies: string | null };

const HOUR = 3_600_000;

/**
 * When the vital signs of a stay were taken: on arrival and every six hours. The last one is
 * just now, so the next is not late when the demo opens, at whatever hour that is.
 */
export function checkTimes(opened: number, end: number): number[] {
  const checks = Math.max(0, Math.floor((end - opened) / (6 * HOUR)));
  const times = Array.from({ length: checks + 1 }, (_, n) => opened + n * 6 * HOUR);
  if (end - opened > 2 * HOUR) times[checks] = end;
  return times;
}

export async function seedWards(ctx: SeedContext): Promise<void> {
  const { tx, schema: s, random: r } = ctx;
  const today = day();
  const nurse = userId(ctx, "nurse");
  const cashier = userId(ctx, "cashier");
  const doctors = ["doctor", "doctor2", "doctor3"].map((slug) => userId(ctx, slug));
  const at = (date: string, minutes: number) =>
    // Never later than now, so a visitor can move somebody at any hour.
    new Date(
      Math.min(Date.parse(`${date}T00:00:00Z`) + minutes * 60_000, Date.now() - 30 * 60_000),
    ).toISOString();

  await insert(ctx, "services", [
    { code: "NIGHT", name: "Night in a ward", price_minor: 1_500, currency: "USD", kind: "night" },
    {
      code: "NIGHTP",
      name: "Night in a private room",
      price_minor: 4_000,
      currency: "USD",
      kind: "night",
    },
  ]);
  const wards = new Map<string, string>();
  for (const [i, w] of WARDS.entries()) {
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into ${s}.wards (name, night_service_id, created_at)
       select $1, id, now() - interval '1 year' + $3 * interval '1 minute'
       from ${s}.services where code = $2 returning id`,
      [w.name, w.night, i],
    );
    wards.set(w.key, row?.id ?? "");
    await tx.unsafe(
      `insert into ${s}.beds (ward_id, name) select $1, $2 || n from generate_series(1, $3::int) n`,
      [row?.id ?? "", w.key, w.beds],
    );
  }
  const beds = new Map(
    (await tx.unsafe<{ id: string; name: string }[]>(`select id, name from ${s}.beds`)).map((b) => [
      b.name,
      b.id,
    ]),
  );
  await tx.unsafe(
    `update ${s}.beds set cleaning_since = least(current_date + time '09:50', now() - interval '25 minutes') where name in ('W6', 'M3')`,
  );

  // Patients with nothing else going on: no visit today, no appointment, no plan.
  const free = r.shuffle(
    await tx.unsafe<Who[]>(
      `select p.id, p.sex, p.date_of_birth > current_date - interval '13 years' as child,
         p.date_of_birth > current_date - interval '40 years' as young,
         case when p.has_allergies then coalesce(p.allergy_notes, 'Allergies on record') end as allergies
       from ${s}.patients p
       where p.possible_duplicate_of is null and p.created_at < current_date - 60
         and not exists (select 1 from ${s}.patients d where d.possible_duplicate_of = p.id)
         and not exists (select 1 from ${s}.queue_entries q
                         where q.patient_id = p.id and q.arrived_at > current_date - 60)
         and not exists (select 1 from ${s}.appointments a
                         where a.patient_id = p.id and a.status = 'booked')
         and not exists (select 1 from ${s}.treatment_plans t where t.patient_id = p.id)
         and not exists (select 1 from ${s}.invoices i
                         where i.party_id = p.id and i.status in ('issued', 'partially_paid'))
         and not exists (select 1 from ${s}.charges c
                         where c.patient_id = p.id and c.invoice_id is null)
       order by p.patient_number`,
    ),
  );
  const next = (ward: Key, young = false): Who => {
    const i = free.findIndex(
      (p) =>
        // Nobody gets a medicine here that does not go with an allergy on record.
        !p.allergies &&
        (!young || p.young) &&
        (ward === "C"
          ? p.child
          : !p.child && (ward === "P" || p.sex === (ward === "W" ? "female" : "male"))),
    );
    const [found] = i < 0 ? [] : free.splice(i, 1);
    if (!found) throw new Error(`The demo has no patient left for ward ${ward}.`);
    return found;
  };

  const encounters: Row[] = [];
  const vitals: Row[] = [];
  const notes: Row[] = [];
  const admissions: Row[] = [];
  const details: Row[] = [];
  const stays: Row[] = [];
  const deposits: Row[] = [];
  const settle: { id: string; at: string }[] = [];
  const medicines: Row[] = [];
  const times: Row[] = [];
  const orders: Row[] = [];
  const wardNotes: Row[] = [];
  const summaries: Row[] = [];
  const now = Date.now();
  const visit = (
    who: Who,
    doctor: string,
    opened: string,
    closed: string | null,
    seed: { reason: string; temperature: number },
    every = 24,
  ) => {
    const id = randomUUID();
    encounters.push({
      id,
      patient_id: who.id,
      clinician_id: doctor,
      status: closed ? "closed" : "open",
      opened_at: opened,
      closed_at: closed,
    });
    // Every six hours since the patient came: the fever goes down day by day.
    const end = closed ? Date.parse(closed) : now - 40 * 60_000;
    const checkedAt = checkTimes(Date.parse(opened), end);
    const checks = checkedAt.length - 1;
    checkedAt.forEach((time, n) => {
      const start = seed.temperature > 37.2 && checks > 1 ? 1.4 : 0;
      const wave = n > 0 && n < checks ? r.int(-2, 2) / 10 : 0;
      vitals.push({
        id: randomUUID(),
        encounter_id: id,
        patient_id: who.id,
        temperature_c: Number(
          (seed.temperature + start * (1 - n / Math.max(1, checks)) + wave).toFixed(1),
        ),
        pulse_bpm: who.child ? r.int(96, 128) : r.int(72, 104),
        bp_systolic: who.child ? null : r.int(108, 142),
        bp_diastolic: who.child ? null : r.int(68, 92),
        resp_rate: who.child ? r.int(24, 34) : r.int(15, 22),
        spo2: r.int(94, 99),
        recorded_by: nurse,
        recorded_at: new Date(time).toISOString(),
      });
    });
    notes.push({
      id: randomUUID(),
      encounter_id: id,
      complaints: seed.reason,
      examination: "Examined on arrival. Needs to stay in the ward.",
      assessment: seed.reason,
      plan: `Admit. Vital signs every ${every} hours. Review every morning.`,
      author_id: doctor,
      version: 1,
      signed_at: opened,
      created_at: opened,
      updated_at: opened,
    });
    return id;
  };

  const medicine = (
    id: string,
    encounter: string,
    who: Who,
    doctor: string,
    at: string,
    m: { medicine: string; dose: string; how_often: string; days?: number; note?: string },
    home: boolean,
  ): Row => ({
    id,
    encounter_id: encounter,
    patient_id: who.id,
    doctor_id: doctor,
    medicine: m.medicine,
    dose: m.dose,
    how_often: m.how_often,
    days: m.days ?? null,
    note: m.note ?? null,
    for_home: home,
    created_at: at,
  });

  NOW.forEach((seed, i) => {
    const who = next(seed.ward, seed.young);
    const care: Care | undefined = seed.bed ? CARE[seed.bed] : undefined;
    const doctor = doctors[i % 3] ?? "";
    const date = addDays(today, 1 - seed.day);
    const opened = at(date, 7 * 60 + 40 + (i % 5) * 7);
    const id = randomUUID();
    const every = care?.every ?? 24;
    const encounter = visit(who, doctor, opened, null, seed, every);
    admissions.push({
      id,
      patient_id: who.id,
      encounter_id: encounter,
      doctor_id: doctor,
      ward_id: wards.get(seed.ward) ?? "",
      status: seed.bed ? "in" : "waiting",
      asked_at: seed.bed ? opened : at(today, 9 * 60 + (i % 2) * 25),
      admitted_at: seed.bed ? opened : null,
      nights_counted_to: seed.bed ? opened.slice(0, 10) : null,
      leaving: seed.leaving ? "home" : null,
      leaving_at: seed.leaving ? at(today, 8 * 60) : null,
      leaving_by: seed.leaving ? doctor : null,
      left_at: null,
      left_by: null,
    });
    details.push({ id, reason: seed.reason, vitals_every: every });
    if (!seed.bed) return;
    for (const m of care?.medicines ?? []) {
      const item = randomUUID();
      medicines.push(medicine(item, encounter, who, doctor, opened, m, false));
      if (m.times) times.push({ item_id: item, times: m.times, from_at: opened, set_by: nurse });
    }
    for (const m of care?.home ?? [])
      medicines.push(medicine(randomUUID(), encounter, who, doctor, at(today, 480), m, true));
    for (const [body, done] of care?.orders ?? [])
      orders.push({
        admission_id: id,
        body,
        asked_by: doctor,
        asked_at: opened,
        done_at: done ? at(today, 6 * 60 + 40) : null,
        done_by: done ? nurse : null,
      });
    for (const [n, [body, handover]] of (care?.notes ?? []).entries())
      wardNotes.push({
        admission_id: id,
        body,
        handover,
        // The doctor on duty at night hands over, so the nurse of the demo can read it.
        written_by: handover ? doctor : nurse,
        written_at: new Date(now - (95 + n * 410) * 60_000).toISOString(),
      });
    if (care?.summary)
      summaries.push({
        admission_id: id,
        ...care.summary,
        come_back_on: addDays(today, 7),
        come_back_to: doctor,
        written_by: doctor,
        written_at: at(today, 8 * 60),
        signed_at: care.signed ? at(today, 8 * 60) : null,
      });
    const moved = seed.before ? at(addDays(today, -1), 15 * 60) : null;
    if (seed.before)
      stays.push({
        admission_id: id,
        bed_id: beds.get(seed.before) ?? "",
        from_at: opened,
        until_at: moved,
        move_reason: null,
        given_by: nurse,
      });
    stays.push({
      admission_id: id,
      bed_id: beds.get(seed.bed) ?? "",
      from_at: moved ?? opened,
      until_at: null,
      move_reason: moved ? "Asked for a private room" : null,
      given_by: nurse,
    });
    if (seed.deposit)
      deposits.push({
        admission_id: id,
        patient_id: who.id,
        amount_minor: seed.deposit * 100,
        currency: "USD",
        method: i % 2 ? "cash" : "mobile_money",
        reference: i % 2 ? null : `OM-8830${1000 + i * 37}`,
        status: "confirmed",
        checked_by: cashier,
        checked_at: opened,
        created_at: opened,
      });
    if (seed.paid) settle.push({ id, at: at(today, 8 * 60 + 40) });
  });

  PAST.forEach(([ward, ago, nights, reason], i) => {
    const who = next(ward);
    const doctor = doctors[i % 3] ?? "";
    const opened = at(addDays(today, -ago - nights), 9 * 60 + i * 11);
    const left = at(addDays(today, -ago), 11 * 60 + i * 9);
    const id = randomUUID();
    const encounter = visit(who, doctor, opened, left, { reason, temperature: 36.9 });
    admissions.push({
      id,
      patient_id: who.id,
      encounter_id: encounter,
      doctor_id: doctor,
      ward_id: wards.get(ward) ?? "",
      status: "left",
      asked_at: opened,
      admitted_at: opened,
      nights_counted_to: left.slice(0, 10),
      leaving: i === 6 ? "other_hospital" : "home",
      leaving_at: left,
      leaving_by: doctor,
      left_at: left,
      left_by: nurse,
    });
    details.push({ id, reason, vitals_every: 24 });
    const [what, done, home] = HOME[i] ?? [];
    for (const m of home ?? [])
      medicines.push(medicine(randomUUID(), encounter, who, doctor, left, m, true));
    summaries.push({
      admission_id: id,
      what_it_was: what ?? reason,
      what_was_done: done ?? "Watched and treated in the ward.",
      at_home: "Rest, eat well and drink a lot of clean water. Come back at once with a new fever.",
      come_back_on: addDays(today, 7 - ago),
      come_back_to: doctor,
      written_by: doctor,
      written_at: left,
      signed_at: left,
    });
    stays.push({
      admission_id: id,
      // Beds that are free now, each with a history.
      bed_id: beds.get({ W: "W3", C: "C3", M: "M8", P: "P2" }[ward]) ?? "",
      from_at: opened,
      until_at: left,
      move_reason: null,
      given_by: nurse,
    });
    settle.push({ id, at: left });
  });

  await insert(ctx, "encounters", encounters);
  await insert(ctx, "vitals", vitals);
  await insert(ctx, "clinical_notes", notes);
  await insert(ctx, "admissions", admissions);
  await insert(ctx, "admission_details", details);
  await insert(ctx, "bed_stays", stays);
  await insert(ctx, "deposits", deposits);
  await insert(ctx, "prescription_items", medicines);
  await insert(ctx, "medicine_times", times);
  await insert(ctx, "ward_orders", orders);
  await insert(ctx, "ward_notes", wardNotes);
  await insert(ctx, "stay_summaries", summaries);
  // Every hour that has passed is ticked, a few minutes later; one dose was not given.
  await tx.unsafe(
    `insert into ${s}.medicine_doses (id, admission_id, item_id, due_at, given, reason, ticked_by, ticked_at)
     select gen_random_uuid(), h.admission_id, h.item_id, h.due_at, not h.missed,
       case when h.missed then 'Vomiting. Told the doctor.' end, $1,
       least(h.due_at + (3 + extract(day from h.due_at)::int % 7) * interval '1 minute', now())
     from (select c.*, x.medicine like 'Paracetamol%' and row_number() over
             (partition by c.item_id order by c.due_at) = 2 as missed
           from ${s}.chart_hours(array(select id from ${s}.admissions where status = 'in')) c
           join ${s}.prescription_items x on x.id = c.item_id) h
     where h.due_at <= now()`,
    [nurse],
  );

  await tx.unsafe(`select ${s}.count_all_nights()`);
  // The nights of the stays that ended.
  await tx.unsafe(
    `select ${s}.charge_night(a, a.ward_id, n::date) from ${s}.admissions a
     cross join lateral generate_series((a.admitted_at at time zone 'UTC')::date,
       (a.left_at at time zone 'UTC')::date - 1, interval '1 day') n
     where a.status = 'left'`,
  );
  await tx.unsafe(
    `update ${s}.charges set created_at = night + interval '1 day', done_at = night + interval '1 day'
     where source = 'night'`,
  );
  for (const stay of settle) {
    const [bill] = await tx.unsafe<{ id: string }[]>(
      `select ${s}.bill_charges(array_agg(id order by night)) as id from ${s}.charges
       where admission_id = $1`,
      [stay.id],
    );
    const id = bill?.id ?? "";
    await tx.unsafe(
      `select ${s}.record_payment(gen_random_uuid(), b.invoice_id, b.total_minor, b.currency,
         'cash', null, $2::timestamptz)
       from ${s}.invoice_balances b where b.invoice_id = $1`,
      [id, stay.at],
    );
    await tx.unsafe(
      `update ${s}.invoices set created_at = $2::timestamptz, issue_date = ($2::timestamptz)::date where id = $1`,
      [id, stay.at],
    );
    await tx.unsafe(
      `update ${s}.receipts r set issued_at = p.received_at from ${s}.payments p
       where p.id = r.payment_id and p.invoice_id = $1`,
      [id],
    );
    await tx.unsafe(`update ${s}.payments set received_by = $2 where invoice_id = $1`, [
      id,
      cashier,
    ]);
  }
}
