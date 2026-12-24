// Demo data for the Clinic demo (SPEC.md 11.4): 400 fictional patients, eighteen months
// of visits with vitals and signed notes, appointments for the coming two weeks,
// today's queue, a service price list and bills in every payment state. Fully
// fictional, from a fixed random seed, dated relative to today.
import { DEMOS } from "@corex/core/demo";
import { LAB_TEMPLATES, type LabTemplate } from "@corex/core/lab-tests";
import { createHash, randomUUID } from "node:crypto";
import { address, firstName, person, phone, type Sex } from "./people.ts";
import type { Random } from "./random.ts";
import { addDays, asUser, day, insert, type Row, type SeedContext, userId } from "./seed.ts";
import { seedPharmacy } from "./clinic-pharmacy.ts";
import { seedWards } from "./clinic-wards.ts";

/** USD prices in cents, LRD prices in Liberian cents. */
const SERVICES = [
  ["CONS", "Consultation", 1_500, "USD"],
  ["FUCO", "Follow-up consultation", 800, "USD"],
  ["MRDT", "Malaria rapid test", 500, "USD"],
  ["FBC", "Full blood count", 800, "USD"],
  ["WIDAL", "Typhoid test", 600, "USD"],
  ["URIN", "Urinalysis", 400, "USD"],
  ["GLUC", "Blood glucose", 300, "USD"],
  ["ANC", "Antenatal visit", 1_000, "USD"],
  ["CONS-L", "Consultation (LRD)", 250_000, "LRD"],
  ["DRESS", "Wound dressing", 150_000, "LRD"],
  ["INJ", "Injection", 50_000, "LRD"],
  ["DISP", "Dispensing fee", 25_000, "LRD"],
  ["XRAY", "X-ray", 1_500, "USD"],
  ["PREG", "Pregnancy test", 400, "USD"],
  ["STOOL", "Stool exam", 400, "USD"],
  ["PHYS", "Physiotherapy session", 2_000, "USD"],
  ["CLEAN", "Dental cleaning", 3_000, "USD"],
  ["FILL", "Tooth filling", 4_000, "USD"],
  ["ROOT", "Root canal", 15_000, "USD"],
] as const;
type Code = (typeof SERVICES)[number][0];

/** Done in the lab, with what each one measures. */
const LAB: Partial<Record<Code, LabTemplate>> = {
  MRDT: "malaria",
  FBC: "blood_count",
  WIDAL: "typhoid",
  URIN: "urinalysis",
  GLUC: "glucose_random",
  PREG: "pregnancy",
  STOOL: "stool",
};

/** Sold at the desk, with or without a visit. */
const PRODUCTS = [
  ["READ", "Reading glasses", 1_200, "USD"],
  ["CRUT", "Crutches, pair", 2_500, "USD"],
  ["KNEE", "Knee support", 900, "USD"],
  ["BELT", "Back support belt", 1_800, "USD"],
  ["NET", "Treated bed net", 150_000, "LRD"],
] as const;

/** Name and strength, how much, how often, days, and a note for the patient. */
type Medicine = [string, string, string, number | null, string?];

type Diagnosis = {
  assessment: string;
  complaints: (r: Random) => string;
  plan: string;
  medicines: Medicine[];
  tests: Code[];
  fever?: boolean;
  /** Billed in LRD with LRD services. */
  lrd?: Code[];
};

const ACUTE: [Diagnosis, number][] = [
  [
    {
      assessment: "Uncomplicated malaria, RDT positive",
      complaints: (r) => `Fever, headache and body pains for ${r.int(2, 5)} days`,
      plan: "Treat with ACT. Fluids and rest. Return if vomiting, confused or no better in 3 days.",
      medicines: [
        ["Artemether-lumefantrine 80/480 mg", "1 tablet", "Morning and evening", 3, "With food"],
        ["Paracetamol 500 mg", "2 tablets", "Three times a day", 3],
      ],
      tests: ["MRDT"],
      fever: true,
    },
    30,
  ],
  [
    {
      assessment: "Upper respiratory tract infection",
      complaints: (r) => `Cough, runny nose and sore throat for ${r.int(3, 7)} days`,
      plan: "Supportive care. Steam inhalation. Review if breathing becomes difficult.",
      medicines: [
        ["Paracetamol 500 mg", "1 tablet", "Three times a day", 3],
        ["Vitamin C 500 mg", "1 tablet", "Once a day", 7],
      ],
      tests: [],
    },
    18,
  ],
  [
    {
      assessment: "Typhoid fever, suspected",
      complaints: (r) => `Fever and abdominal pain for ${r.int(5, 10)} days, poor appetite`,
      plan: "Start antibiotics. Safe water advice. Review in 5 days.",
      medicines: [
        ["Ciprofloxacin 500 mg", "1 tablet", "Morning and evening", 7],
        ["Paracetamol 500 mg", "2 tablets", "Only when needed", null],
      ],
      tests: ["WIDAL", "FBC"],
      fever: true,
    },
    8,
  ],
  [
    {
      assessment: "Acute gastroenteritis",
      complaints: (r) => `Watery stool ${r.int(4, 8)} times a day since yesterday, mild cramps`,
      plan: "Oral rehydration. Zinc for children. Return if blood in stool or unable to drink.",
      medicines: [
        ["ORS sachets", "1 sachet in a liter of water", "After each loose stool", null],
        ["Zinc 20 mg", "1 tablet", "Once a day", 10],
      ],
      tests: [],
    },
    10,
  ],
  [
    {
      assessment: "Urinary tract infection",
      complaints: () => "Burning on passing urine and lower abdominal pain",
      plan: "Antibiotics. Drink plenty of water. Review if fever develops.",
      medicines: [["Nitrofurantoin 100 mg", "1 capsule", "Morning and evening", 5, "With food"]],
      tests: ["URIN"],
    },
    8,
  ],
  [
    {
      assessment: "Infected wound, lower leg",
      complaints: (r) => `Painful swollen cut on the leg for ${r.int(3, 6)} days`,
      plan: "Wound cleaned and dressed. Antibiotics. Dressing change every 2 days.",
      medicines: [["Amoxicillin-clavulanate 625 mg", "1 tablet", "Morning and evening", 5]],
      tests: [],
      lrd: ["CONS-L", "DRESS", "DISP"],
    },
    6,
  ],
  [
    {
      assessment: "Iron deficiency anaemia",
      complaints: () => "Tiredness and dizziness for two weeks",
      plan: "Iron and folic acid. Diet advice. Repeat blood count in one month.",
      medicines: [
        ["Ferrous sulphate 200 mg", "1 tablet", "Once a day", 30],
        ["Folic acid 5 mg", "1 tablet", "Once a day", 30],
      ],
      tests: ["FBC"],
    },
    5,
  ],
  [
    {
      assessment: "Intestinal worms",
      complaints: () => "Abdominal discomfort and poor weight gain",
      plan: "Deworm. Hand washing and sanitation advice.",
      medicines: [["Albendazole 400 mg", "1 tablet", "Once", 1]],
      tests: [],
      lrd: ["CONS-L", "DISP"],
    },
    5,
  ],
  [
    {
      assessment: "Community-acquired pneumonia",
      complaints: (r) => `Cough with fever and chest pain for ${r.int(3, 6)} days`,
      plan: "Oral antibiotics. Review in 48 hours; refer if oxygen saturation falls.",
      medicines: [
        ["Amoxicillin 500 mg", "2 capsules", "Three times a day", 5],
        ["Paracetamol 500 mg", "2 tablets", "Only when needed", null],
      ],
      tests: ["FBC"],
      fever: true,
    },
    5,
  ],
  [
    {
      assessment: "Low back pain, mechanical",
      complaints: () => "Back pain after lifting at work",
      plan: "Pain relief and gentle exercise. Injection given for pain.",
      medicines: [["Ibuprofen 400 mg", "1 tablet", "Three times a day", 5, "With food"]],
      tests: [],
      lrd: ["CONS-L", "INJ", "DISP"],
    },
    5,
  ],
];

const HYPERTENSION: Diagnosis = {
  assessment: "Essential hypertension, follow-up",
  complaints: () => "Routine blood pressure review. No headache or chest pain",
  plan: "Continue treatment. Reduce salt. Review in one month.",
  medicines: [
    ["Amlodipine 10 mg", "1 tablet", "Once a day", 30],
    ["Hydrochlorothiazide 25 mg", "1 tablet", "Once a day", 30],
  ],
  tests: [],
};

const DIABETES: Diagnosis = {
  assessment: "Type 2 diabetes, follow-up",
  complaints: () => "Routine diabetes review. Taking medication daily",
  plan: "Continue metformin. Diet and foot care advice. Review in one month.",
  medicines: [["Metformin 500 mg", "1 tablet", "Morning and evening", 30]],
  tests: ["GLUC"],
};

const ANTENATAL: Diagnosis = {
  assessment: "Normal pregnancy, antenatal visit",
  complaints: (r) => `Routine antenatal visit at ${r.int(14, 36)} weeks. No bleeding`,
  plan: "Iron and folic acid. Bed net use. Next visit in four weeks.",
  medicines: [
    ["Ferrous sulphate with folic acid", "1 tablet", "Once a day", 30],
    ["Sulfadoxine-pyrimethamine", "3 tablets", "Once", 1],
  ],
  tests: ["MRDT"],
};

const ALLERGIES = ["Penicillin", "Sulfa drugs", "Aspirin", "Chloroquine", "Peanuts"] as const;
const INSURERS = ["Liberty Health Cover", "Mesurado Mutual Insurance"] as const;
const EMPLOYERS = ["Atlantic Shipping Lines", "Bong Hills Mining Company"] as const;
const REASONS = [
  "Follow-up",
  "Blood pressure review",
  "Diabetes review",
  "Antenatal visit",
  "Lab results",
  "Fever",
  "Cough",
  "Wound check",
] as const;

type Patient = {
  id: string;
  sex: Sex;
  dob: string;
  registered: string;
  chronic: "hypertension" | "diabetes" | null;
  allergy: string | null;
};

type Visit = {
  id: string;
  patient: Patient;
  clinician: string;
  opened: Date;
  closed: Date | null;
  dx: Diagnosis | null;
};

const at = (date: string, minutes: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + minutes * 60_000);
const iso = (d: Date) => d.toISOString();
const ageOn = (dob: string, date: string) =>
  Math.floor((Date.parse(date) - Date.parse(dob)) / (365.25 * 86_400_000));

/** Malaria and respiratory illness rise in the rainy season (June to October). */
function rainy(date: string): boolean {
  const month = Number(date.slice(5, 7));
  return month >= 6 && month <= 10;
}

function diagnose(r: Random, p: Patient, date: string): Diagnosis {
  if (p.chronic === "hypertension" && r.chance(0.6)) return HYPERTENSION;
  if (p.chronic === "diabetes" && r.chance(0.6)) return DIABETES;
  const age = ageOn(p.dob, date);
  if (p.sex === "female" && age >= 18 && age <= 40 && r.chance(0.12)) return ANTENATAL;
  return r.weighted(ACUTE.map(([dx, w]) => [dx, dx.fever && rainy(date) ? w * 1.6 : w] as const));
}

function vitalsFor(r: Random, p: Patient, v: Visit, nurse: string, recorded: Date): Row {
  const age = ageOn(p.dob, iso(v.opened).slice(0, 10));
  const adult = age >= 15;
  const hypertensive = v.dx === HYPERTENSION;
  const weight =
    age < 1
      ? r.normal(7, 1.5, 3, 11, 0.1)
      : age < 15
        ? r.normal(8 + age * 2.6, 3, 9, 60, 0.1)
        : r.normal(p.sex === "female" ? 64 : 71, 11, 42, 120, 0.1);
  return {
    id: randomUUID(),
    encounter_id: v.id || null,
    patient_id: p.id,
    temperature_c: v.dx?.fever
      ? r.normal(38.6, 0.5, 37.6, 40.4, 0.1)
      : r.normal(36.8, 0.3, 36, 37.4, 0.1),
    pulse_bpm: v.dx?.fever ? r.int(92, 118) : adult ? r.int(64, 92) : r.int(84, 120),
    bp_systolic: adult ? (hypertensive ? r.int(138, 168) : r.int(108, 136)) : null,
    bp_diastolic: adult ? (hypertensive ? r.int(88, 102) : r.int(68, 86)) : null,
    resp_rate: adult ? r.int(14, 22) : r.int(20, 34),
    spo2: v.dx?.assessment.startsWith("Community") ? r.int(91, 95) : r.int(96, 99),
    weight_kg: weight,
    height_cm:
      adult && r.chance(0.4) ? r.normal(p.sex === "female" ? 160 : 170, 7, 140, 195, 0.5) : null,
    recorded_by: nurse,
    recorded_at: iso(recorded),
  };
}

/** Never a medicine the patient is allergic to (CLN-28). */
function medicinesFor(dx: Diagnosis, p: Patient): Medicine[] {
  const avoid =
    p.allergy === "Penicillin"
      ? /amoxicillin/i
      : p.allergy === "Sulfa drugs"
        ? /sulfadoxine|thiazide/i
        : p.allergy === "Aspirin"
          ? /ibuprofen/i
          : null;
  return dx.medicines.map((m) => {
    if (!avoid?.test(m[0])) return m;
    if (p.allergy === "Penicillin") return ["Azithromycin 500 mg", "1 tablet", "Once a day", 3];
    if (p.allergy === "Aspirin") return ["Paracetamol 500 mg", "2 tablets", "Three times a day", 5];
    return m[0].startsWith("Hydro")
      ? ["Losartan 50 mg", "1 tablet", "Once a day", 30]
      : ["Treated bed net", "1", "Every night", null];
  });
}

/** Before this many days ago the medicines were a text in the note, as in a real center. */
const MEDICINE_LIST_DAYS = 90;
const hasList = (v: Visit) =>
  v.opened.getTime() >= Date.parse(day()) - MEDICINE_LIST_DAYS * 86_400_000;

function note(r: Random, v: Visit, dx: Diagnosis, signed: Date): Row {
  const temp = dx.fever ? "Febrile, " : "Afebrile, ";
  return {
    id: randomUUID(),
    encounter_id: v.id,
    complaints: dx.complaints(r),
    history: v.patient.chronic
      ? `Known ${v.patient.chronic === "hypertension" ? "hypertensive" : "diabetic"} on treatment.`
      : r.pick([
          "No known chronic illness.",
          "No previous admissions.",
          "Similar episode last year.",
        ]),
    examination: `${temp}${r.pick(["alert and well hydrated.", "mildly dehydrated.", "alert, not pale."])} Chest clear. Abdomen soft.`,
    assessment: dx.assessment,
    plan: dx.plan,
    prescriptions_text: hasList(v)
      ? null
      : medicinesFor(dx, v.patient)
          .map(([name, dose, often, days]) =>
            [name, dose, often.toLowerCase(), days ? `${days} days` : null]
              .filter(Boolean)
              .join(", "),
          )
          .join("\n"),
    author_id: v.clinician,
    version: 1,
    supersedes_id: null,
    signed_at: iso(signed),
    created_at: iso(new Date(v.opened.getTime() + 5 * 60_000)),
    updated_at: iso(signed),
  };
}

export async function seedClinic(ctx: SeedContext): Promise<void> {
  const { random: r } = ctx;
  const today = day();
  const start = addDays(today, -548);
  const reception = userId(ctx, "reception");
  const nurse = userId(ctx, "nurse");
  const clinicians = ["doctor", "doctor2", "doctor3"].map((slug) => userId(ctx, slug));

  await insert(ctx, "settings", [
    {
      org_name: DEMOS.clinic.orgName,
      address: "Tubman Boulevard, Sinkor, Monrovia",
      phone: "+231 770 000 200",
      email: "frontdesk@clinic.demo.corex.test",
      letterhead_text: "Outpatient care, wards, laboratory and maternal health",
      base_currency: "USD",
    },
  ]);
  // The reset emptied this table: every feature is in the demo, except SMS, which needs an
  // account of its own. The consultation fee comes first only for today's queue, below.
  await ctx.tx.unsafe(
    `insert into ${ctx.schema}.features (id, enabled, needs, bought)
     select id, starts_on, needs, id <> 'sms_messages' from ${ctx.schema}.feature_list()`,
  );
  const services = new Map<Code, { name: string; price: number; currency: string }>(
    SERVICES.map(([code, name, price, currency]) => [code, { name, price, currency }]),
  );
  await insert(
    ctx,
    "services",
    [...SERVICES, ...PRODUCTS].map(([code, name, price, currency], i) => ({
      code,
      name,
      price_minor: price,
      currency,
      kind: i >= SERVICES.length ? "product" : LAB[code as Code] ? "lab" : "service",
    })),
  );
  for (const [code, template] of Object.entries(LAB))
    await ctx.tx.unsafe(
      `select ${ctx.schema}.set_lab_fields(id, $2::text::jsonb) from ${ctx.schema}.services where code = $1`,
      [code, JSON.stringify(LAB_TEMPLATES[template].fields)],
    );
  await ctx.tx.unsafe(
    `insert into ${ctx.schema}.clinic_rules (consultation_service_id)
     select id from ${ctx.schema}.services where code = 'CONS'`,
  );

  // Patients, registered on their first visit over the eighteen months.
  const patients: Patient[] = [];
  const patientRows: Row[] = [];
  for (let i = 0; i < 400; i++) {
    const who = person(r);
    const registered = i < 15 ? start : addDays(start, Math.floor(((i - 15) / 385) * 545));
    const age = r.weighted([
      [r.int(0, 5), 20],
      [r.int(6, 17), 15],
      [r.int(18, 40), 35],
      [r.int(41, 65), 22],
      [r.int(66, 85), 8],
    ] as const);
    const dob = addDays(registered, -(age * 365 + r.int(0, 364)));
    const chronic =
      age >= 35 && r.chance(0.18) ? "hypertension" : age >= 40 && r.chance(0.1) ? "diabetes" : null;
    const allergy = r.chance(0.08) ? r.pick(ALLERGIES) : null;
    const p: Patient = { id: randomUUID(), sex: who.sex, dob, registered, chronic, allergy };
    patients.push(p);
    patientRows.push({
      id: p.id,
      patient_number: "",
      first_name: who.firstName,
      middle_name: who.middleName,
      last_name: who.lastName,
      sex: who.sex,
      date_of_birth: dob,
      phone: age >= 16 || r.chance(0.5) ? phone(r) : null,
      address: address(r),
      next_of_kin_name: r.chance(0.7)
        ? `${firstName(r, r.chance(0.5) ? "female" : "male")} ${who.lastName}`
        : null,
      next_of_kin_phone: r.chance(0.6) ? phone(r) : null,
      has_allergies: allergy !== null,
      allergy_notes: allergy,
      created_by: reception,
      created_at: iso(at(registered, 7 * 60 + r.int(30, 120))),
    });
  }
  // One patient registered twice by mistake, flagged as a possible duplicate (CLN-08).
  const twin = patientRows[40];
  if (twin) {
    patientRows.push({
      ...twin,
      id: randomUUID(),
      phone: null,
      created_at: iso(at(addDays(today, -20), 9 * 60)),
    });
  }
  await insert(ctx, "patients", patientRows);

  // Past visits: Monday to Saturday, about nine a day, more in the rainy season.
  const visits: Visit[] = [];
  let next = 0;
  for (let d = start; d < today; d = addDays(d, 1)) {
    if (new Date(`${d}T00:00:00Z`).getUTCDay() === 0) continue;
    const pool: Patient[] = [];
    while (next < patients.length && (patients[next]?.registered ?? today) <= d) {
      const p = patients[next++];
      if (p) pool.push(p);
    }
    const known = patients.slice(0, next);
    const count = Math.max(pool.length, r.normal(rainy(d) ? 11 : 8, 2.5, 3, 16));
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      const p = pool[i] ?? r.weighted(known.map((k) => [k, k.chronic ? 4 : 1] as const));
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const opened = at(d, 8 * 60 + r.int(0, 8 * 60));
      visits.push({
        id: randomUUID(),
        patient: p,
        clinician: r.pick(clinicians),
        opened,
        closed: new Date(opened.getTime() + r.int(15, 40) * 60_000),
        dx: diagnose(r, p, d),
      });
    }
  }

  // Today: four visits closed this morning, one open, and the queue.
  const regular = patients.filter((p) => p.registered < today);
  const todays = r.shuffle(regular).slice(0, 14);
  const closedToday: Visit[] = todays.slice(0, 4).map((p, i) => {
    const opened = at(today, 7 * 60 + 30 + i * 25);
    return {
      id: randomUUID(),
      patient: p,
      clinician: clinicians[i % 3] ?? "",
      opened,
      closed: new Date(opened.getTime() + 20 * 60_000),
      dx: diagnose(r, p, today),
    };
  });
  const openToday: Visit = {
    id: randomUUID(),
    patient: todays[4] as Patient,
    clinician: clinicians[0] ?? "",
    opened: at(today, 9 * 60 + 40),
    closed: null,
    dx: null,
  };
  visits.push(...closedToday);

  const appointments: Row[] = [];
  const queue: Row[] = [];
  const vitals: Row[] = [];
  const notes: Row[] = [];
  const encounters: Row[] = [];
  for (const v of [...visits, openToday]) {
    const viaAppointment = r.chance(0.45);
    const appointmentId = viaAppointment ? randomUUID() : null;
    const arrived = new Date(v.opened.getTime() - r.int(10, 50) * 60_000);
    if (appointmentId) {
      appointments.push({
        id: appointmentId,
        patient_id: v.patient.id,
        clinician_id: v.clinician,
        starts_at: iso(new Date(arrived.getTime() + 10 * 60_000)),
        duration_minutes: 20,
        reason: r.pick(REASONS),
        status: v.closed ? "completed" : "checked_in",
        cancel_reason: null,
        created_by: reception,
        created_at: iso(addMinutes(arrived, -r.int(2, 20) * 24 * 60)),
      });
    }
    encounters.push({
      id: v.id,
      patient_id: v.patient.id,
      appointment_id: appointmentId,
      clinician_id: v.clinician,
      status: v.closed ? "closed" : "open",
      opened_at: iso(v.opened),
      closed_at: v.closed ? iso(v.closed) : null,
    });
    queue.push({
      id: randomUUID(),
      patient_id: v.patient.id,
      appointment_id: appointmentId,
      arrived_at: iso(arrived),
      status: v.closed ? "done" : "with_clinician",
      encounter_id: v.id,
      created_by: reception,
    });
    vitals.push(vitalsFor(r, v.patient, v, nurse, addMinutes(arrived, r.int(5, 9))));
    if (v.closed && v.dx) {
      const first = note(r, v, v.dx, addMinutes(v.closed, -2));
      notes.push(first);
      // A few notes were corrected after signing (CLN-03).
      if (r.chance(0.03)) {
        const signed = addMinutes(v.closed, r.int(30, 240));
        notes.push({
          ...note(r, v, v.dx, signed),
          complaints: first.complaints ?? null,
          plan: `${v.dx.plan} Corrected after the lab result: review in one week.`,
          version: 2,
          supersedes_id: first.id ?? null,
          created_at: iso(addMinutes(signed, -10)),
        });
      }
    }
  }

  // Missed and cancelled appointments stay in the history (CLN-05).
  for (let i = 0; i < 90; i++) {
    const d = addDays(today, -r.int(1, 540));
    const startsAt = at(d, 8 * 60 + r.int(0, 15) * 30);
    const cancelled = r.chance(0.5);
    appointments.push({
      id: randomUUID(),
      patient_id: r.pick(patients.filter((p) => p.registered <= d)).id,
      clinician_id: r.pick(clinicians),
      starts_at: iso(startsAt),
      duration_minutes: 20,
      reason: r.pick(REASONS),
      status: cancelled ? "cancelled" : "no_show",
      cancel_reason: cancelled
        ? r.pick(["Patient travelled", "Patient feeling better", "Clinician on leave"])
        : null,
      created_by: reception,
      created_at: iso(addMinutes(startsAt, -3 * 24 * 60)),
    });
  }

  await insert(ctx, "appointments", appointments);
  await insert(ctx, "encounters", encounters);
  await insert(ctx, "queue_entries", queue);
  await insert(ctx, "vitals", vitals);
  await insert(ctx, "clinical_notes", notes);
  await insert(
    ctx,
    "prescription_items",
    [...visits, openToday].flatMap((v) =>
      v.closed && v.dx && hasList(v)
        ? medicinesFor(v.dx, v.patient).map(([medicine, dose, how_often, days, forPatient], i) => ({
            encounter_id: v.id,
            patient_id: v.patient.id,
            doctor_id: v.clinician,
            medicine,
            dose,
            how_often,
            days,
            note: forPatient ?? null,
            allergies_seen: v.patient.allergy,
            created_at: iso(addMinutes(v.closed as Date, i - 5)),
          }))
        : [],
    ),
  );

  // From today the consultation is paid first: joining the queue adds the charge.
  await ctx.tx.unsafe(
    `update ${ctx.schema}.features set enabled = true where id = 'consultation_fee_first'`,
  );

  // Today's queue: two checked in for appointments, a walk-in, two with the nurse, and
  // somebody who has not paid the consultation yet.
  const waiting = todays.slice(5, 11);
  const todayQueue: Row[] = [];
  const todayAppointments: Row[] = [];
  const intake: Row[] = [];
  const requests: Row[] = [];
  waiting.forEach((p, i) => {
    const arrived = at(today, 9 * 60 + i * 12);
    const appointmentId = i < 2 ? randomUUID() : null;
    if (appointmentId) {
      todayAppointments.push({
        id: appointmentId,
        patient_id: p.id,
        clinician_id: clinicians[i + 1] ?? "",
        starts_at: iso(at(today, 10 * 60 + i * 30)),
        duration_minutes: 20,
        reason: r.pick(REASONS),
        status: "checked_in",
        cancel_reason: null,
        created_by: reception,
        created_at: iso(addMinutes(arrived, -5 * 24 * 60)),
      });
    }
    const status = i === 3 || i === 4 ? "with_nurse" : "waiting";
    const entryId = randomUUID();
    todayQueue.push({
      id: entryId,
      patient_id: p.id,
      appointment_id: appointmentId,
      arrived_at: iso(arrived),
      status,
      encounter_id: null,
      created_by: reception,
    });
    // Booked patients belong to their doctor; the first walk-in waits for an answer.
    if (i < 3)
      requests.push({
        queue_entry_id: entryId,
        doctor_id: (i < 2 ? clinicians[i + 1] : clinicians[0]) ?? "",
        source: i < 2 ? "appointment" : "desk",
        answer: i < 2 ? "accepted" : "waiting",
        asked_by: reception,
        asked_at: iso(arrived),
        answered_at: i < 2 ? iso(arrived) : null,
      });
    // The nurse has taken intake vitals for the first patient with her.
    if (i === 3) {
      const v: Visit = {
        id: "",
        patient: p,
        clinician: "",
        opened: arrived,
        closed: null,
        dx: null,
      };
      intake.push(vitalsFor(r, p, v, nurse, addMinutes(arrived, 6)));
    }
  });

  // Appointments booked for later today and the next two weeks, one patient at a time
  // per clinician (CLN-04).
  const booked = new Set<string>();
  for (let offset = 0; offset <= 14; offset++) {
    const d = addDays(today, offset);
    // The clinic is closed on Sundays, but today always has bookings so the demo looks alive.
    if (offset > 0 && new Date(`${d}T00:00:00Z`).getUTCDay() === 0) continue;
    const count = offset === 0 ? 6 : r.int(5, 10);
    for (let i = 0; i < count; i++) {
      const clinician = r.pick(clinicians);
      // Today, only the afternoon is still free.
      const slot = offset === 0 ? r.int(10, 15) : r.int(0, 15);
      const key = `${d}|${clinician}|${slot}`;
      if (booked.has(key)) continue;
      booked.add(key);
      todayAppointments.push({
        id: randomUUID(),
        patient_id: r.pick(regular).id,
        clinician_id: clinician,
        starts_at: iso(at(d, 8 * 60 + slot * 30)),
        duration_minutes: 20,
        reason: r.pick(REASONS),
        status: "booked",
        cancel_reason: null,
        created_by: reception,
        created_at: iso(at(addDays(today, -r.int(1, 10)), 10 * 60)),
      });
    }
  }
  await insert(ctx, "appointments", todayAppointments);
  await insert(ctx, "queue_entries", todayQueue);
  await insert(ctx, "doctor_requests", requests);
  await insert(ctx, "vitals", intake);

  await seedBills(ctx, visits, patients, services, today);
  // Everybody in the queue has paid the consultation, except the last one.
  await ctx.tx.unsafe(`
    do $$
    declare
      due record;
      v_invoice uuid;
    begin
      for due in
        select c.id, c.unit_price_minor, c.currency, q.arrived_at
        from ${ctx.schema}.charges c join ${ctx.schema}.queue_entries q on q.id = c.queue_entry_id
        where q.arrived_at < (select max(arrived_at) from ${ctx.schema}.queue_entries)
        order by q.arrived_at
      loop
        v_invoice := ${ctx.schema}.bill_charges(array[due.id]);
        perform ${ctx.schema}.record_payment(gen_random_uuid(), v_invoice, due.unit_price_minor,
          due.currency, 'cash', null, due.arrived_at + interval '4 minutes');
      end loop;
    end;
    $$`);
  await seedMoney(ctx, openToday, closedToday);
  await seedLab(ctx, visits, openToday, todays[11] as Patient);
  await seedPlans(ctx, visits, openToday);
  await seedBookings(ctx);
  await seedWards(ctx);
  await seedPharmacy(ctx);
}

/** What patients can choose on their phone, in words they know. */
const ONLINE: [Code, string, string][] = [
  ["CONS", "See a doctor", "General consultation"],
  ["ANC", "Pregnancy visit", "Antenatal check"],
  ["CLEAN", "Dental", "Check-up or toothache"],
  ["PHYS", "Physiotherapy", "Pain or injury"],
];

type BookingSeed = {
  service: Code;
  /** Somebody new, or null for a patient the center knows. */
  name: string | null;
  /** Which of the free times. */
  slot: number;
  /** Hours ago. */
  sent: number;
  reference: string;
  /** What the cashier found; nothing while it waits. */
  found?: boolean;
  /** Reception has put it on the patient's record. */
  linked?: boolean;
  cancelled?: boolean;
};
const BOOKINGS: BookingSeed[] = [
  { service: "CONS", name: "James Togba", slot: 4, sent: 1, reference: "OM-88213045" },
  { service: "ANC", name: "Musu Flomo", slot: 11, sent: 2, reference: "MTN 4471 902" },
  { service: "CONS", name: null, slot: 7, sent: 5, reference: "OM-88190722", found: true },
  { service: "CLEAN", name: "Prince Dennis", slot: 19, sent: 20, reference: "0778", found: false },
  {
    service: "PHYS",
    name: null,
    slot: 26,
    sent: 28,
    reference: "OM-88107316",
    found: true,
    linked: true,
  },
  {
    service: "CONS",
    name: "Hawa Kollie",
    slot: 14,
    sent: 30,
    reference: "MTN 4466 118",
    found: true,
    cancelled: true,
  },
];

/** Online booking (docs/clinic-plan.md, H6): what is offered, and bookings in every state. */
async function seedBookings(ctx: SeedContext): Promise<void> {
  const { tx, schema: s, random: r } = ctx;
  await insert(
    ctx,
    "opening_hours",
    [1, 2, 3, 4, 5, 6].map((id) => ({ id, opens: "08:00", closes: id === 6 ? "13:00" : "16:00" })),
  );
  await insert(
    ctx,
    "booking_doctors",
    [
      { slug: "doctor", weekdays: [1, 2, 3, 4, 5, 6] },
      { slug: "doctor2", weekdays: [1, 2, 3, 4, 5] },
      { slug: "doctor3", weekdays: [1, 3, 5, 6] },
    ].map(({ slug, weekdays }) => ({ doctor_id: userId(ctx, slug), weekdays })),
  );
  await tx.unsafe(
    `update ${s}.clinic_rules set slot_minutes = 30, booking_days = 14, booking_notice_hours = 2,
       bring_note = 'An ID card, and any medicine you take.', deposit_minor = 500,
       deposit_currency = 'USD', deposit_number = '0770 000 000'`,
  );
  for (const [code, name, hint] of ONLINE)
    await tx.unsafe(
      `update ${s}.services set online = true, online_name = $2, online_hint = $3 where code = $1`,
      [code, name, hint],
    );

  // Patients with an open bill in dollars: the deposit can come off it.
  const known = await tx.unsafe<{ name: string; phone: string; id: string; birth: string }[]>(
    `select p.id, p.first_name || ' ' || p.last_name as name, p.phone, p.date_of_birth::text as birth
     from ${s}.patients p
     where p.phone is not null and p.possible_duplicate_of is null and exists (
       select 1 from ${s}.invoices i join ${s}.invoice_balances b on b.invoice_id = i.id
       where i.party_id = p.id and i.currency = 'USD' and b.total_minor - b.paid_minor >= 500)
       and not exists (select 1 from ${s}.appointments a where a.patient_id = p.id and a.status = 'booked')
     order by p.created_at desc, p.id limit 2`,
  );
  const [row] = await tx.unsafe<{ days: string[] }[]>(
    `select array(select jsonb_array_elements_text(${s}.online_times(null, null) -> 'days')) as days`,
  );
  const times: string[] = [];
  for (const day of row?.days.slice(0, 4) ?? []) {
    const [{ list } = { list: [] }] = await tx.unsafe<{ list: string[] }[]>(
      `select array(select t ->> 'at' from jsonb_array_elements(${s}.online_times(null, $1::date) -> 'times') t
                    where (t ->> 'free')::boolean) as list`,
      [day],
    );
    times.push(...list);
  }
  for (const b of BOOKINGS) {
    const patient = b.name ? undefined : known.shift();
    const time = times[b.slot];
    if (!time || (!b.name && !patient)) continue;
    const [booking] = await tx.unsafe<{ number: string }[]>(
      `select ${s}.online_book($1, (select id from ${s}.services where code = $2), null,
         $3::timestamptz, $4, $5, $6::date, $7) as number`,
      [
        createHash("sha256").update(randomUUID()).digest("hex"),
        b.service,
        time,
        b.name ?? patient?.name ?? "",
        (patient?.phone ?? phone(r)).replace(/\s/g, ""),
        patient?.birth ?? null,
        b.reference,
      ],
    );
    const [made] = await tx.unsafe<{ id: string; deposit: string; appointment: string }[]>(
      `select b.id, d.id as deposit, a.id as appointment
       from ${s}.bookings b join ${s}.deposits d on d.booking_id = b.id
       join ${s}.appointments a on a.booking_id = b.id where b.number = $1`,
      [Number(booking?.number)],
    );
    if (!made) continue;
    if (b.found !== undefined)
      await asUser(ctx, userId(ctx, "cashier"), () =>
        tx.unsafe(`select ${s}.check_deposit($1, $2, $3, $4)`, [
          made.deposit,
          b.found ?? false,
          b.found ? 500 : null,
          b.found ? null : "Nothing with this reference today or yesterday",
        ]),
      );
    if (b.linked && patient)
      await asUser(ctx, userId(ctx, "reception"), () =>
        tx.unsafe(`select ${s}.link_booking($1, $2)`, [made.id, patient.id]),
      );
    if (b.cancelled)
      await tx.unsafe(
        `update ${s}.appointments set status = 'cancelled', cancel_reason = 'Cancelled by the patient on the booking page' where id = $1`,
        [made.appointment],
      );
    // Sent some hours ago, and checked a little later.
    await tx.unsafe(
      `update ${s}.bookings set created_at = now() - make_interval(hours => $2) where id = $1`,
      [made.id, b.sent],
    );
    await tx.unsafe(
      `update ${s}.deposits set created_at = now() - make_interval(hours => $2),
         checked_at = case when checked_at is null then null
                           else now() - make_interval(hours => $2) + interval '35 minutes' end
       where booking_id = $1`,
      [made.id, b.sent],
    );
  }
}

type PlanSeed = {
  /** The visit was about this many days ago. */
  days: number;
  items: [Code | (typeof PRODUCTS)[number][0], number, string?][];
  answer?: "accepted" | "thinking" | "declined";
  pay?: "once" | "sessions" | "parts";
  /** For parts: how many days ago the plan was arranged, one payment a month. */
  parts?: number[];
  /** Sessions done, days ago. */
  done?: number[];
  /** Payments made, from the first one. */
  paid?: number;
  /** The next session is booked, in this many days. */
  next?: number;
};

/** Treatment plans in every state (docs/clinic-plan.md, H5), through the app's own functions. */
async function seedPlans(ctx: SeedContext, visits: Visit[], open: Visit): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  const reception = userId(ctx, "reception");
  const nurse = userId(ctx, "nurse");
  const plans: PlanSeed[] = [
    {
      days: 0,
      items: [
        ["PHYS", 6, "Lower back, twice a week"],
        ["BELT", 1],
      ],
    },
    {
      days: 3,
      items: [
        ["CLEAN", 1],
        ["FILL", 2],
      ],
      answer: "thinking",
    },
    { days: 1, items: [["PHYS", 4, "Left shoulder"]], answer: "accepted" },
    {
      days: 16,
      items: [
        ["PHYS", 8, "After the knee injury"],
        ["KNEE", 1],
      ],
      answer: "accepted",
      pay: "sessions",
      done: [12, 8, 4],
      paid: 4,
      next: 1,
    },
    {
      days: 34,
      items: [
        ["ROOT", 1],
        ["CLEAN", 1],
        ["FILL", 1],
      ],
      answer: "accepted",
      pay: "parts",
      parts: [33, 3, -27, -58],
      done: [30],
      paid: 1,
    },
    {
      days: 52,
      items: [["PHYS", 5, "Neck and shoulders"]],
      answer: "accepted",
      pay: "once",
      done: [49, 45, 42, 38, 35],
      paid: 1,
    },
    { days: 24, items: [["ROOT", 1]], answer: "declined" },
  ];
  // One adult each, from different visits.
  const used = new Set<string>([open.patient.id]);
  const visitFor = (days: number): Visit => {
    if (days === 0) return open;
    const until = Date.parse(today) - (days - 1) * 86_400_000;
    const found = visits.findLast(
      (v) =>
        v.closed &&
        v.opened.getTime() < until &&
        !used.has(v.patient.id) &&
        ageOn(v.patient.dob, today) >= 18,
    );
    if (!found) throw new Error("No visit for a sample treatment plan.");
    used.add(found.patient.id);
    return found;
  };
  for (const [n, p] of plans.entries()) {
    const v = visitFor(p.days);
    const from = v.opened;
    const ago = (days: number) => iso(at(addDays(today, -days), 10 * 60 + n * 7));
    // Closed visits take no new plan in the app, so the offer itself is written here.
    const [plan] = await tx.unsafe<{ id: string }[]>(
      `with offer as (
         insert into ${s}.treatment_plans (patient_id, encounter_id, doctor_id, currency, created_at)
         values ($1, $2, $3, 'USD', $4) returning id
       ), items as (
         insert into ${s}.plan_items
           (plan_id, position, service_id, kind, description, note, quantity, unit_price_minor)
         select o.id, x.position, sv.id, sv.kind, sv.name || ' (' || sv.code || ')', x.line ->> 2,
           (x.line ->> 1)::integer, sv.price_minor
         from offer o, jsonb_array_elements($5::text::jsonb) with ordinality as x(line, position)
         join ${s}.services sv on sv.code = x.line ->> 0
         returning id, plan_id, kind, quantity
       ), sessions as (
         insert into ${s}.plan_sessions (plan_id, item_id, number)
         select i.plan_id, i.id, k from items i, generate_series(1, i.quantity) k
         where i.kind = 'service'
       )
       select id from offer`,
      [
        v.patient.id,
        v.id,
        v.clinician,
        iso(addMinutes(from, 14)),
        JSON.stringify(p.items.map(([code, times, words]) => [code, times, words ?? null])),
      ],
    );
    const id = plan?.id ?? "";
    if (!p.answer) continue;
    await asUser(ctx, reception, async () => {
      await tx.unsafe(`select ${s}.answer_plan($1, $2)`, [id, p.answer ?? ""]);
      if (!p.pay) return;
      const total = p.items.reduce((sum, [code, times]) => {
        const row = [...SERVICES, ...PRODUCTS].find(([c]) => c === code);
        return sum + (row?.[2] ?? 0) * times;
      }, 0);
      const count = p.parts?.length ?? 0;
      const each = count ? Math.floor(total / count / 100) * 100 : 0;
      const parts = p.parts?.map((_, i) => ({
        due_on: addDays(today, i),
        amount_minor: i === 0 ? total - each * (count - 1) : each,
      }));
      await tx.unsafe(`select ${s}.send_plan_to_cashier($1, $2, $3::text::jsonb)`, [
        id,
        p.pay,
        parts ? JSON.stringify(parts) : null,
      ]);
    });
    if (p.next !== undefined)
      await asUser(ctx, reception, () =>
        tx.unsafe(
          `select ${s}.book_session(x.id, $2, $3, 30) from ${s}.plan_sessions x
           where x.plan_id = $1 and x.number = $4`,
          // Before the first appointments of the day, so it never meets another patient.
          [
            id,
            v.clinician,
            iso(at(addDays(today, p.next ?? 1), 7 * 60)),
            (p.done?.length ?? 0) + 1,
          ],
        ),
      );
    await asUser(ctx, nurse, () =>
      tx.unsafe(
        `select ${s}.set_session_done(x.id, true) from (
           select ps.id from ${s}.plan_sessions ps join ${s}.plan_items i on i.id = ps.item_id
           where ps.plan_id = $1 order by i.position, ps.number limit $2) x`,
        [id, p.done?.length ?? 0],
      ),
    );
    if (p.done?.length)
      await asUser(ctx, reception, () =>
        tx.unsafe(
          `select ${s}.set_plan_product_given(i.id, true) from ${s}.plan_items i
           where i.plan_id = $1 and i.kind = 'product'`,
          [id],
        ),
      );
    // The dates of a real plan: arranged and paid on the day, a session every few days.
    const days = p.parts ?? [p.days - 1, ...(p.pay === "sessions" ? (p.done ?? []) : [])];
    await tx.unsafe(
      `update ${s}.treatment_plans set answered_at = $2,
         sent_at = case when sent_at is not null then $2::timestamptz end,
         finished_at = case when finished_at is not null then $3::timestamptz end where id = $1`,
      [id, ago(Math.max(p.days - 1, 0)), ago(p.done?.at(-1) ?? 0)],
    );
    for (const [i, when] of (p.done ?? []).entries())
      await tx.unsafe(
        `update ${s}.plan_sessions set done_at = $3 where id = (
           select ps.id from ${s}.plan_sessions ps join ${s}.plan_items x on x.id = ps.item_id
           where ps.plan_id = $1 order by x.position, ps.number offset $2 limit 1)`,
        [id, i, ago(when)],
      );
    await tx.unsafe(
      `update ${s}.plan_items set given_at = $2 where plan_id = $1 and given_at is not null`,
      [id, ago(p.days - 1)],
    );
    if (p.parts)
      for (const [i, when] of p.parts.entries()) {
        const due = addDays(today, -when);
        await tx.unsafe(
          `with part as (update ${s}.plan_parts set due_on = $3 where plan_id = $1 and number = $2
                         returning charge_id)
           update ${s}.charges c set due_on = $3 from part where c.id = part.charge_id`,
          [id, i + 1, due],
        );
      }
    const charges = await tx.unsafe<{ id: string }[]>(
      `select id from ${s}.charges where plan_id = $1 and cancelled_at is null
       order by due_on, created_at, description, id`,
      [id],
    );
    for (const [i, charge] of charges.entries()) {
      const when = ago(Math.max(days[i] ?? days[0] ?? 0, 0));
      await tx.unsafe(`update ${s}.charges set created_at = $2 where id = $1`, [charge.id, when]);
      if (i >= (p.paid ?? 0)) continue;
      const [bill] = await tx.unsafe<{ id: string }[]>(
        `select ${s}.bill_charges(array[$1::uuid]) as id`,
        [charge.id],
      );
      await tx.unsafe(
        `select ${s}.record_payment(gen_random_uuid(), b.invoice_id, b.total_minor, b.currency,
           'cash', null, $2) from ${s}.invoice_balances b where b.invoice_id = $1`,
        [bill?.id ?? "", when],
      );
      await tx.unsafe(
        `update ${s}.invoices set issue_date = ($2::timestamptz at time zone 'UTC')::date,
           created_at = $2 where id = $1`,
        [bill?.id ?? "", when],
      );
    }
  }
  await tx.unsafe(`update ${s}.payments set received_by = $1 where received_by is null`, [
    userId(ctx, "cashier"),
  ]);
}

/**
 * The money work of the last weeks (docs/clinic-plan.md, H3): what is ordered in the open
 * visit, two refunds waiting for the Admin, older answers, and two discounts.
 */
async function seedMoney(ctx: SeedContext, open: Visit, closed: Visit[]): Promise<void> {
  const { tx, schema: s } = ctx;
  const order = async (v: Visit, code: Code, minutes: number) => {
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into ${s}.charges
         (patient_id, service_id, description, unit_price_minor, currency, source, encounter_id,
          created_by, created_at)
       select $1, id, name || ' (' || code || ')', price_minor, currency, 'order', $2, $3, $4
       from ${s}.services where code = $5 returning id`,
      [v.patient.id, v.id, v.clinician, iso(addMinutes(v.opened, minutes)), code],
    );
    return row?.id ?? "";
  };

  const xray = await order(open, "XRAY", 9);
  await payNow(ctx, [xray, await order(open, "MRDT", 8), await order(open, "FBC", 8)]);
  await order(open, "URIN", 12);

  const waiting: [Visit | undefined, Code, string][] = [
    [closed[0], "XRAY", "The X-ray machine is being repaired"],
    [closed[1], "XRAY", "Paid twice for the same thing"],
  ];
  for (const [visit, code, reason] of waiting) {
    if (!visit) continue;
    const charge = await order(visit, code, 10);
    await payNow(ctx, [charge]);
    await tx.unsafe(
      `select ${s}.ask_refund(c.invoice_line_id, c.unit_price_minor, 'cash', $2)
       from ${s}.charges c where c.id = $1`,
      [charge, reason],
    );
  }

  await tx.unsafe(`
    do $$
    declare
      x record;
      v_id uuid;
      v_reasons text[] := array['The patient left before the test', 'Billed twice by mistake',
        'The lab had no test strips', 'The patient changed their mind'];
    begin
      for x in
        select row_number() over (order by d.received_at) as n, d.* from (
        select distinct on (i.issue_date) l.id, l.amount_minor, p.received_at
        from ${s}.invoices i
        join ${s}.payments p on p.invoice_id = i.id
        join lateral (select * from ${s}.invoice_lines il where il.invoice_id = i.id
                      order by il.description desc limit 1) l on true
        where i.status = 'paid' and i.payer_type = 'self' and i.currency = 'USD'
          and i.issue_date between current_date - 40 and current_date - 2
          and (select count(*) from ${s}.invoice_lines il where il.invoice_id = i.id) > 1
        order by i.issue_date desc, p.received_at limit 4) d
      loop
        v_id := ${s}.ask_refund(x.id, x.amount_minor, 'cash', v_reasons[x.n]);
        perform ${s}.decide_refund(v_id, x.n < 4,
          case when x.n = 4 then 'The test was done and the result was given' end);
        update ${s}.refunds
        set asked_at = x.received_at + interval '50 minutes', decided_at = x.received_at + interval '2 hours'
        where id = v_id;
      end loop;
      for x in
        select i.id, greatest(100, (b.total_minor - b.paid_minor) / 200 * 100) as amount, i.created_at
        from ${s}.invoices i join ${s}.invoice_balances b on b.invoice_id = i.id
        where i.status = 'partially_paid' and i.currency = 'USD' and b.total_minor - b.paid_minor >= 200
        order by i.created_at desc limit 2
      loop
        perform ${s}.give_discount(x.id, x.amount, 'Cannot pay the full amount');
        update ${s}.bill_reductions set created_at = x.created_at + interval '1 hour'
        where invoice_id = x.id and kind = 'discount';
      end loop;
    end;
    $$`);
  // Both names on every refund: the cashier asked, the Admin answered.
  await tx.unsafe(`update ${s}.refunds set asked_by = $1`, [userId(ctx, "cashier")]);
  await tx.unsafe(`update ${s}.refunds set decided_by = $1 where status <> 'waiting'`, [
    userId(ctx, "admin"),
  ]);
  await tx.unsafe(`update ${s}.bill_reductions set created_by = $1`, [userId(ctx, "admin")]);
  await tx.unsafe(`update ${s}.payments set received_by = $1`, [userId(ctx, "cashier")]);
}

/** Bills these charges and takes the money, as the cashier does at the desk. */
async function payNow({ tx, schema: s }: SeedContext, charges: string[]): Promise<void> {
  const [bill] = await tx.unsafe<{ id: string }[]>(`select ${s}.bill_charges($1) as id`, [charges]);
  await tx.unsafe(
    `select ${s}.record_payment(gen_random_uuid(), b.invoice_id, b.total_minor, b.currency, 'cash')
     from ${s}.invoice_balances b where b.invoice_id = $1`,
    [bill?.id ?? ""],
  );
}

/** What the lab found, by the name of each row; it fits the doctor's diagnosis. */
function findingsFor(r: Random, code: Code, dx: Diagnosis | null, p: Patient): Row {
  const is = (word: string) => Boolean(dx?.assessment.includes(word));
  switch (code) {
    case "MRDT":
      return { Result: !dx || is("malaria") ? "Positive" : "Negative" };
    case "FBC": {
      const anaemic = is("anaemia");
      const hemoglobin = anaemic
        ? r.normal(8.6, 0.8, 6.5, 10.4, 0.1)
        : r.normal(p.sex === "male" ? 14.4 : 13, 0.7, 11.2, 16.8, 0.1);
      return {
        Hemoglobin: hemoglobin.toFixed(1),
        "White cells": (is("pneumonia")
          ? r.normal(15.2, 1.8, 12, 21, 0.1)
          : r.normal(7, 1.3, 4.1, 10.8, 0.1)
        ).toFixed(1),
        Platelets: String(r.int(160, 380)),
        Hematocrit: String(Math.round(hemoglobin * 3)),
      };
    }
    case "WIDAL":
      return { "O titer": "1:320 or more", "H titer": r.pick(["1:80", "1:160"]) };
    case "URIN":
      return {
        Color: "Cloudy yellow",
        pH: r.pick(["6", "6.5", "7"]),
        "Specific gravity": r.pick(["1.015", "1.02", "1.025"]),
        Protein: "Trace",
        Glucose: "Negative",
        Blood: r.pick(["Trace", "1+"]),
        "White cells": r.pick(["2+", "3+"]),
        Nitrite: "Positive",
      };
    case "GLUC":
      return { Glucose: String(r.int(118, 262)) };
    default:
      return {};
  }
}

/**
 * The lab (docs/clinic-plan.md, H4): the results of the last three months for the tests on
 * the bills, one of them corrected, and what the lab still has to do today.
 */
async function seedLab(
  ctx: SeedContext,
  visits: Visit[],
  open: Visit,
  urgent: Patient,
): Promise<void> {
  const { random: r, tx, schema: s } = ctx;
  const today = day();
  const doctor = open.clinician;
  const lab = userId(ctx, "lab");

  // A child with a high fever, brought in as an emergency by another doctor's team.
  const [rush] = await tx.unsafe<{ id: string }[]>(
    `insert into ${s}.encounters (patient_id, clinician_id, status, opened_at)
     values ($1, $2, 'open', $3) returning id`,
    [urgent.id, userId(ctx, "doctor2"), iso(at(today, 10 * 60 + 10))],
  );
  await tx.unsafe(
    `insert into ${s}.queue_entries
       (patient_id, arrived_at, status, encounter_id, created_by, emergency_at, emergency_by)
     values ($1, $2, 'with_clinician', $3, $4, $2, $4)`,
    [urgent.id, iso(at(today, 10 * 60 + 5)), rush?.id ?? "", userId(ctx, "reception")],
  );
  const extra: [string, string, Code, number, boolean, string | null][] = [
    [rush?.id ?? "", urgent.id, "MRDT", 10 * 60 + 12, true, "Fever of 40, very weak"],
  ];
  // Paid at the counter this morning and still in the lab.
  const [first, second] = visits.slice(-3, -1);
  if (first) extra.push([first.id, first.patient.id, "GLUC", 9 * 60 + 5, false, "Ate at 7"]);
  if (second) extra.push([second.id, second.patient.id, "STOOL", 9 * 60 + 20, false, null]);
  for (const [encounter, patient, code, minutes, now] of extra) {
    const [charge] = await tx.unsafe<{ id: string }[]>(
      `insert into ${s}.charges
         (patient_id, service_id, description, unit_price_minor, currency, source, encounter_id,
          created_by, created_at)
       select $1, sv.id, sv.name || ' (' || code || ')', price_minor, currency, 'order', $2,
         e.clinician_id, $3
       from ${s}.services sv, ${s}.encounters e where sv.code = $4 and e.id = $2
       returning id`,
      [patient, encounter, iso(at(today, minutes)), code],
    );
    // An emergency pays later (CLN-15).
    if (!now) await payNow(ctx, [charge?.id ?? ""]);
  }
  await tx.unsafe(`update ${s}.payments set received_by = $1 where received_by is null`, [
    userId(ctx, "cashier"),
  ]);

  const since = Date.parse(today) - 90 * 86_400_000;
  const jobs: Row[] = [];
  for (const v of visits) {
    if (!v.dx || !v.closed || v.opened.getTime() < since) continue;
    for (const code of v.dx.tests) {
      const asked = addMinutes(v.opened, 6);
      const sent = addMinutes(asked, r.int(12, 40));
      const recent = v.opened.getTime() >= Date.parse(today);
      jobs.push({
        encounter_id: v.id,
        code,
        found: JSON.stringify(findingsFor(r, code, v.dx, v.patient)),
        note: code === "WIDAL" ? "Repeat in 10 days to compare." : null,
        asked_at: iso(asked),
        sample_at: iso(addMinutes(asked, 5)),
        sent_at: iso(sent),
        // The results of this morning are still new for the doctor.
        read_at: recent ? null : iso(addMinutes(sent, r.int(3, 25))),
      });
    }
  }
  jobs.push({
    encounter_id: open.id,
    code: "MRDT",
    found: JSON.stringify({ Result: "Positive" }),
    note: null,
    asked_at: iso(addMinutes(open.opened, 8)),
    sample_at: iso(addMinutes(open.opened, 12)),
    sent_at: iso(addMinutes(open.opened, 26)),
    read_at: null,
  });
  await tx.unsafe(`create temp table demo_lab (
    encounter_id uuid, code text, found text, note text, asked_at timestamptz,
    sample_at timestamptz, sent_at timestamptz, read_at timestamptz
  ) on commit drop`);
  await tx`insert into demo_lab ${tx(jobs)}`;
  await tx.unsafe(`
    do $$
    declare
      j record;
      v_charge uuid;
      v_request uuid;
      v_result uuid;
      v_values jsonb;
    begin
      -- Results are dated in the past here, which nobody can do in the app.
      alter table ${s}.lab_results disable trigger lab_results_guard;
      -- The tests on past bills are done; a refunded one was not.
      insert into ${s}.charges (patient_id, service_id, description, unit_price_minor, currency,
        source, encounter_id, invoice_id, invoice_line_id, created_at, created_by, done_at, done_by)
      select e.patient_id, sv.id, l.description, l.unit_amount_minor, i.currency, 'order', e.id,
        i.id, l.id, t.asked_at, e.clinician_id, t.sent_at, '${lab}'
      from pg_temp.demo_lab t
      join ${s}.encounters e on e.id = t.encounter_id
      join ${s}.services sv on sv.code = t.code
      join ${s}.invoices i on i.encounter_id = e.id and i.status <> 'void'
      join ${s}.invoice_lines l on l.invoice_id = i.id and l.description like '%(' || t.code || ')'
      where not exists (select 1 from ${s}.refunds f where f.invoice_line_id = l.id and f.status = 'approved')
        and not exists (select 1 from ${s}.charges c where c.invoice_line_id = l.id);
      insert into ${s}.lab_requests
        (charge_id, encounter_id, patient_id, service_id, test_name, asked_by, asked_at)
      select c.id, c.encounter_id, c.patient_id, c.service_id, sv.name, e.clinician_id, c.created_at
      from ${s}.charges c
      join ${s}.services sv on sv.id = c.service_id and sv.kind = 'lab'
      join ${s}.encounters e on e.id = c.encounter_id
      where c.source = 'order';
      for j in select * from pg_temp.demo_lab order by asked_at loop
        select r.id, r.charge_id into v_request, v_charge
        from ${s}.lab_requests r join ${s}.services sv on sv.id = r.service_id
        where r.encounter_id = j.encounter_id and sv.code = j.code;
        continue when not found;
        update ${s}.lab_requests set sample_at = j.sample_at, sample_by = '${lab}' where id = v_request;
        select jsonb_object_agg(f.id, j.found::jsonb ->> f.name) into v_values
        from ${s}.lab_fields f join ${s}.lab_requests r on r.service_id = f.service_id
        where r.id = v_request and j.found::jsonb ? f.name;
        v_result := ${s}.send_lab_result(v_request, v_values, 0, j.note);
        update ${s}.lab_requests set sent_at = j.sent_at where id = v_request;
        update ${s}.charges set done_at = j.sent_at, done_by = '${lab}' where id = v_charge;
        update ${s}.lab_results x
        set sent_at = j.sent_at, sent_by = '${lab}', read_at = j.read_at,
            read_by = case when j.read_at is not null then e.clinician_id end
        from ${s}.encounters e where x.id = v_result and e.id = j.encounter_id;
      end loop;
      -- One was read too early and corrected the same hour (CLN-17).
      select r.id into v_request
      from ${s}.lab_requests r
      join ${s}.encounters e on e.id = r.encounter_id and e.clinician_id = '${doctor}'
      join ${s}.lab_results x on x.request_id = r.id and x.read_at is not null
      where r.test_name = 'Malaria rapid test' and x.findings -> 0 ->> 'value' = 'Positive'
      order by r.asked_at desc limit 1;
      update ${s}.lab_results x
      set findings = jsonb_set(jsonb_set(x.findings, '{0,value}', '"Negative"'), '{0,flag}', '"normal"'),
          abnormal = false
      where x.request_id = v_request;
      select jsonb_build_object(f.id, 'Positive') into v_values
      from ${s}.lab_fields f join ${s}.lab_requests r on r.service_id = f.service_id
      where r.id = v_request;
      v_result := ${s}.send_lab_result(v_request, v_values, 1, null, 'Read too early, the line came later');
      update ${s}.lab_results x
      set sent_at = o.sent_at + interval '20 minutes', sent_by = '${lab}',
          read_at = o.sent_at + interval '28 minutes', read_by = '${doctor}'
      from ${s}.lab_results o where x.id = v_result and o.request_id = v_request and o.version = 1;
      alter table ${s}.lab_results enable trigger lab_results_guard;
    end;
    $$`);
  await tx.unsafe(
    `update ${s}.lab_requests r set urgent = $2, note = $3, sample_at = $4, sample_by = $5
     from ${s}.services sv where sv.id = r.service_id and sv.code = 'MRDT' and r.encounter_id = $1`,
    [rush?.id ?? "", true, extra[0]?.[5] ?? null, null, null],
  );
  if (first)
    await tx.unsafe(
      `update ${s}.lab_requests r set note = $2, sample_at = $3, sample_by = $4
       from ${s}.services sv where sv.id = r.service_id and sv.code = 'GLUC' and r.encounter_id = $1
         and r.sent_at is null`,
      [first.id, "Ate at 7", iso(at(today, 9 * 60 + 12)), lab],
    );
}

function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * 60_000);
}

type Payment = { amount: number; method: string; reference: string | null; at: string };

/**
 * A bill for every closed visit except the last one today (left for the Cashier), in
 * every state: paid, part paid, unpaid (insurance claims and recent visits) and void.
 * The billing functions run in the database, in visit order, so bill and receipt
 * numbers follow the dates.
 */
async function seedBills(
  ctx: SeedContext,
  visits: Visit[],
  patients: Patient[],
  services: Map<Code, { name: string; price: number; currency: string }>,
  today: string,
): Promise<void> {
  const { random: r, tx, schema: s } = ctx;
  const bills: Row[] = [];
  const billable = visits.filter((v) => v.closed && v.dx).slice(0, -1);
  billable.forEach((v, ord) => {
    const dx = v.dx as Diagnosis;
    const closed = v.closed as Date;
    const codes: Code[] = dx.lrd ?? [
      dx === HYPERTENSION || dx === DIABETES ? "FUCO" : dx === ANTENATAL ? "ANC" : "CONS",
      ...dx.tests,
    ];
    const currency = services.get(codes[0] as Code)?.currency ?? "USD";
    const lines = codes.map((code) => {
      const svc = services.get(code);
      if (!svc) throw new Error(`Unknown service ${code}`);
      return { c: code, d: `${svc.name} (${code})`, q: 1, u: svc.price, a: svc.price };
    });
    const total = lines.reduce((t, l) => t + l.a, 0);
    const ageDays = (Date.parse(today) - closed.getTime()) / 86_400_000;
    const payer =
      currency === "USD"
        ? r.weighted([
            ["self", 82],
            ["insurance", 12],
            ["company", 6],
          ] as const)
        : "self";
    const payments: Payment[] = [];
    let isVoid = false;
    if (payer !== "self") {
      // Insurers and employers settle claims by bank transfer after about a month.
      if (ageDays > 35) {
        payments.push({
          amount: total,
          method: "bank",
          reference: `CLM-${r.int(10_000, 99_999)}`,
          at: iso(addMinutes(closed, r.int(14, 30) * 24 * 60)),
        });
      }
    } else {
      const state = r.weighted(
        ageDays > 45
          ? ([
              // A few stay open for months, so the list of old bills is one to work through.
              ["paid", 978],
              ["partial", 2],
              ["unpaid", 1],
              ["void", 19],
            ] as const)
          : ([
              ["paid", 72],
              ["partial", 13],
              ["unpaid", 12],
              ["void", 3],
            ] as const),
      );
      isVoid = state === "void";
      const method = r.weighted([
        ["cash", 65],
        ["mobile_money", 30],
        ["bank", 5],
      ] as const);
      const reference = method === "mobile_money" ? `MM${r.int(1_000_000, 9_999_999)}` : null;
      if (state === "paid")
        payments.push({
          amount: total,
          method,
          reference,
          at: iso(addMinutes(closed, r.int(2, 15))),
        });
      if (state === "partial") {
        const part = Math.round((total * r.int(30, 70)) / 100 / 100) * 100 || 100;
        payments.push({
          amount: Math.min(part, total - 1),
          method,
          reference,
          at: iso(addMinutes(closed, r.int(2, 15))),
        });
      }
    }
    bills.push({
      ord,
      encounter_id: v.id,
      patient_id: v.patient.id,
      currency,
      payer_type: payer,
      payer_name:
        payer === "insurance" ? r.pick(INSURERS) : payer === "company" ? r.pick(EMPLOYERS) : null,
      created_at: iso(addMinutes(closed, 1)),
      lines: JSON.stringify(lines),
      is_void: isVoid,
      payments: JSON.stringify(payments),
      sale: "",
    });
  });

  // Products sold at the desk: given after the payment, but the last three of today wait.
  for (let i = 0; i < 48; i++) {
    const [code, name, price, currency] = r.pick(PRODUCTS);
    const days = i < 4 ? 0 : r.int(1, 180);
    const sold = at(addDays(today, -days), i < 4 ? 8 * 60 + i * 20 : 8 * 60 + r.int(0, 8 * 60));
    const quantity = code === "NET" ? r.int(1, 4) : 1;
    const known = patients.filter((p) => p.registered <= addDays(today, -days));
    bills.push({
      ord: 0,
      encounter_id: null,
      patient_id: r.pick(known).id,
      currency,
      payer_type: "self",
      payer_name: null,
      created_at: iso(sold),
      lines: JSON.stringify([
        { c: code, d: `${name} (${code})`, q: quantity, u: price, a: price * quantity },
      ]),
      is_void: false,
      payments: JSON.stringify(
        i === 3
          ? []
          : [
              {
                amount: price * quantity,
                method: r.chance(0.7) ? "cash" : "mobile_money",
                reference: null,
                at: iso(addMinutes(sold, 3)),
              },
            ],
      ),
      sale: i === 0 || i > 3 ? "given" : "waiting",
    });
  }
  bills.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  bills.forEach((b, i) => {
    b.ord = i;
  });

  await tx.unsafe(`create temp table demo_bills (
    ord integer, encounter_id uuid, patient_id uuid, currency text, payer_type text,
    payer_name text, created_at timestamptz, lines text, is_void boolean, payments text,
    sale text
  ) on commit drop`);
  for (let i = 0; i < bills.length; i += 1000) {
    await tx`insert into demo_bills ${tx(bills.slice(i, i + 1000))}`;
  }
  // The schema name is validated by the reset (assertSchemaName).
  await tx.unsafe(`
    do $$
    declare
      b record;
      p jsonb;
      v_id uuid;
    begin
      for b in select * from pg_temp.demo_bills order by ord loop
        insert into ${s}.invoices (party_type, party_id, currency, payer_type, payer_name, encounter_id, created_at)
        values ('patient', b.patient_id, b.currency, b.payer_type, b.payer_name, b.encounter_id, b.created_at)
        returning id into v_id;
        insert into ${s}.invoice_lines (invoice_id, description, quantity, unit_amount_minor, amount_minor, created_at)
        select v_id, x ->> 'd', (x ->> 'q')::numeric, (x ->> 'u')::bigint, (x ->> 'a')::bigint, b.created_at
        from jsonb_array_elements(b.lines::jsonb) x;
        if b.sale <> '' then
          insert into ${s}.charges (patient_id, service_id, description, quantity, unit_price_minor,
            currency, source, invoice_id, invoice_line_id, created_at, done_at)
          select b.patient_id, sv.id, l.description, l.quantity::integer, l.unit_amount_minor,
            b.currency, 'product', v_id, l.id, b.created_at,
            case when b.sale = 'given' then b.created_at + interval '5 minutes' end
          from ${s}.invoice_lines l, ${s}.services sv
          where l.invoice_id = v_id and sv.code = b.lines::jsonb -> 0 ->> 'c';
        end if;
        perform ${s}.issue_invoice(v_id);
        update ${s}.invoices set issue_date = (b.created_at at time zone 'UTC')::date where id = v_id;
        if b.is_void then
          perform ${s}.void_invoice(v_id, 'Billed to the wrong patient');
          continue;
        end if;
        for p in select * from jsonb_array_elements(b.payments::jsonb) loop
          perform ${s}.record_payment(gen_random_uuid(), v_id, (p ->> 'amount')::bigint, b.currency,
            p ->> 'method', p ->> 'reference', (p ->> 'at')::timestamptz);
        end loop;
      end loop;
    end
    $$`);
  await tx.unsafe(
    `update ${s}.receipts r set issued_at = p.received_at from ${s}.payments p where p.id = r.payment_id`,
  );
}
