// Demo data for the College demo (SPEC.md 11.4) and helpers shared with the High School. Fully fictional, built from a fixed
// random seed, with dates relative to today so the demo always looks current. Runs
// inside the reset transaction with `corex.demo_seeding` on, so every row is marked
// as a sample record (is_seed).
import { DEMOS } from "@corex/core/demo";
import { randomUUID } from "node:crypto";
import { address, person, phone, type Person } from "./people.ts";
import type { Random } from "./random.ts";
import {
  addDays,
  asUser,
  DAY,
  day,
  insert,
  type Row,
  type SeedContext,
  userId,
  yearOf,
} from "./seed.ts";

export type Term = { id: string; name: string; startsOn: string; endsOn: string };

export async function academicYear(
  ctx: SeedContext,
  startsOn: string,
  endsOn: string,
  current: boolean,
): Promise<string> {
  const id = randomUUID();
  const start = yearOf(startsOn);
  await insert(ctx, "academic_years", [
    {
      id,
      name: `${start}/${start + 1}`,
      starts_on: startsOn,
      ends_on: endsOn,
      is_current: current,
    },
  ]);
  return id;
}

export async function term(
  ctx: SeedContext,
  yearId: string,
  name: string,
  startsOn: string,
  endsOn: string,
  extra: Row = {},
): Promise<Term> {
  const id = randomUUID();
  await insert(ctx, "terms", [
    {
      id,
      academic_year_id: yearId,
      name,
      starts_on: startsOn,
      ends_on: endsOn,
      is_current: false,
      registration_opens_on: null,
      registration_closes_on: null,
      ...extra,
    },
  ]);
  return { id, name, startsOn, endsOn };
}

export type NewStudent = Person & {
  id: string;
  dateOfBirth: string;
  userId?: string;
  email?: string;
  /** Too young for a phone of their own. */
  young?: boolean;
  /** More columns; the same ones for every student. */
  extra?: Row;
};

export async function insertStudents(ctx: SeedContext, students: NewStudent[]): Promise<void> {
  await insert(
    ctx,
    "students",
    students.map((s) => ({
      id: s.id,
      // Assigned by the database (assign_student_number).
      student_number: "",
      first_name: s.firstName,
      middle_name: s.middleName,
      last_name: s.lastName,
      sex: s.sex,
      date_of_birth: s.dateOfBirth,
      phone: !s.young && (s.userId || ctx.random.chance(0.6)) ? phone(ctx.random) : null,
      email: s.email ?? null,
      address: address(ctx.random),
      status: "active",
      user_id: s.userId ?? null,
      ...s.extra,
    })),
  );
}

export function birthDate(random: Random, year: number): string {
  return `${year}-${String(random.int(1, 12)).padStart(2, "0")}-${String(random.int(1, 28)).padStart(2, "0")}`;
}

export async function announcements(
  ctx: SeedContext,
  items: { title: string; body: string; daysAgo: number; roles?: string[] }[],
): Promise<void> {
  await insert(
    ctx,
    "announcements",
    items.map((a) => ({
      title: a.title,
      body: a.body,
      audience_roles: `{${(a.roles ?? []).join(",")}}`,
      created_by: userId(ctx, "admin"),
      published_at: `${day(-a.daysAgo)}T09:00:00Z`,
    })),
  );
}

// Fees --------------------------------------------------------------------------

type FeeMix = { paid: number; partial: number; unpaid: number };

const METHODS = [
  ["cash", 45],
  ["mobile_money", 35],
  ["bank", 20],
] as const;

export type Invoice = { id: string; student: string; currency: string; total: string };

/** Issues the term's fee invoices as the Bursar and dates them from the term start. */
export async function issueTerm(ctx: SeedContext, t: Term): Promise<Invoice[]> {
  const { tx, schema: s } = ctx;
  const due = addDays(t.startsOn, 30);
  await asUser(ctx, userId(ctx, "bursar"), () =>
    tx.unsafe(`select ${s}.generate_term_invoices($1)`, [t.id]),
  );
  const invoices = await tx.unsafe<Invoice[]>(
    `select i.id, ti.student_id as student, i.currency, sum(l.amount_minor)::text as total
     from ${s}.term_invoices ti
     join ${s}.invoices i on i.id = ti.invoice_id
     join ${s}.invoice_lines l on l.invoice_id = i.id
     join ${s}.students st on st.id = ti.student_id
     where ti.term_id = $1
     group by i.id, i.currency, ti.student_id, st.student_number
     order by st.student_number, i.currency`,
    [t.id],
  );
  await tx.unsafe(
    `update ${s}.invoices set issue_date = $2, due_date = $3
     where id in (select invoice_id from ${s}.term_invoices where term_id = $1)`,
    [t.id, t.startsOn, due],
  );
  return invoices;
}

/** Days from the term start to yesterday or the term end, so nothing is dated later than now. */
export function paymentDays(t: Term): number {
  const yesterday = day(-1);
  const lastDay = t.endsOn < yesterday ? t.endsOn : yesterday;
  return Math.max(1, (Date.parse(lastDay) - Date.parse(t.startsOn)) / DAY);
}

export type Payment = {
  id: string;
  invoice: string;
  amount: number;
  currency: string;
  method: "cash" | "mobile_money" | "bank";
  reference: string | null;
  received: string;
};

export function payment(
  random: Random,
  invoice: Invoice,
  amount: number,
  onDay: string,
  methods: readonly (readonly [Payment["method"], number])[] = METHODS,
): Payment {
  const method = random.weighted(methods);
  return {
    id: randomUUID(),
    invoice: invoice.id,
    amount,
    currency: invoice.currency,
    method,
    reference:
      method === "mobile_money"
        ? `MM${random.int(10_000_000, 99_999_999)}`
        : method === "bank"
          ? `DEP-${random.int(100_000, 999_999)}`
          : null,
    received: `${onDay}T${String(random.int(8, 16)).padStart(2, "0")}:${String(random.int(0, 59)).padStart(2, "0")}:00Z`,
  };
}

/** Records the payments as the Bursar, each with its receipt. */
export async function recordPayments(ctx: SeedContext, payments: Payment[]): Promise<void> {
  if (payments.length === 0) return;
  await asUser(ctx, userId(ctx, "bursar"), () =>
    ctx.tx.unsafe(
      `select p.payment_id
       from jsonb_to_recordset($1::text::jsonb) as x(id uuid, invoice uuid, amount bigint, currency text, method text, reference text, received timestamptz),
       lateral ${ctx.schema}.record_payment(x.id, x.invoice, x.amount, x.currency, x.method, x.reference, x.received) p`,
      [JSON.stringify(payments)],
    ),
  );
}

/** Bills a term so the invoices end up paid, partly paid or unpaid in `mix`. */
async function billTerm(ctx: SeedContext, t: Term, mix: FeeMix): Promise<void> {
  const { random } = ctx;
  const invoices = await issueTerm(ctx, t);
  const spread = paymentDays(t);
  const payments: Payment[] = [];
  for (const invoice of invoices) {
    const total = Number(invoice.total);
    const unit = invoice.currency === "USD" ? 100 : 10_000;
    const state = random.weighted([
      ["paid", mix.paid],
      ["partial", mix.partial],
      ["unpaid", mix.unpaid],
    ] as const);
    if (state === "unpaid") continue;
    let amounts: number[];
    if (state === "paid") {
      const first = random.chance(0.4)
        ? Math.round((total * random.int(40, 70)) / 100 / unit) * unit
        : total;
      amounts = first > 0 && first < total ? [first, total - first] : [total];
    } else {
      const part = Math.round((total * random.int(25, 75)) / 100 / unit) * unit;
      amounts = [Math.min(Math.max(part, unit), total - unit)];
    }
    let offset = random.int(0, Math.min(25, Math.floor(spread)));
    for (const amount of amounts) {
      if (amount <= 0) continue;
      const onDay = addDays(t.startsOn, Math.min(offset, Math.floor(spread)));
      payments.push(payment(random, invoice, amount, onDay));
      offset += random.int(10, 40);
    }
  }
  await recordPayments(ctx, payments);
}

// College --------------------------------------------------------------------------

type CourseDef = [code: string, title: string, credits: number, dept: string, prereqs?: string[]];

const DEPARTMENTS = [
  ["SCT", "Science and Technology"],
  ["BUS", "Business and Economics"],
  ["AHU", "Arts and Humanities"],
] as const;

const COURSES: CourseDef[] = [
  ["MATH 101", "College Algebra", 3, "SCT"],
  ["MATH 102", "Precalculus", 3, "SCT", ["MATH 101"]],
  ["MATH 201", "Calculus I", 4, "SCT", ["MATH 102"]],
  ["MATH 202", "Calculus II", 4, "SCT", ["MATH 201"]],
  ["STAT 201", "Introduction to Statistics", 3, "SCT", ["MATH 101"]],
  ["CS 101", "Introduction to Computing", 3, "SCT"],
  ["CS 102", "Programming I", 3, "SCT", ["CS 101"]],
  ["CS 201", "Programming II", 3, "SCT", ["CS 102"]],
  ["CS 202", "Data Structures", 3, "SCT", ["CS 201"]],
  ["CS 301", "Database Systems", 3, "SCT", ["CS 202"]],
  ["CS 302", "Computer Networks", 3, "SCT", ["CS 201"]],
  ["CS 303", "Web Development", 3, "SCT", ["CS 201"]],
  ["BIO 101", "General Biology", 4, "SCT"],
  ["CHEM 101", "General Chemistry", 4, "SCT"],
  ["PHY 101", "Physics I", 4, "SCT", ["MATH 101"]],
  ["AGR 101", "Introduction to Agriculture", 3, "SCT"],
  ["AGR 201", "Soil Science", 3, "SCT", ["AGR 101"]],
  ["AGR 202", "Crop Production", 3, "SCT", ["AGR 101"]],
  ["AGR 203", "Animal Husbandry", 3, "SCT", ["AGR 101"]],
  ["ACC 101", "Principles of Accounting I", 3, "BUS"],
  ["ACC 102", "Principles of Accounting II", 3, "BUS", ["ACC 101"]],
  ["ACC 201", "Intermediate Accounting", 3, "BUS", ["ACC 102"]],
  ["ACC 301", "Auditing", 3, "BUS", ["ACC 201"]],
  ["ECON 101", "Microeconomics", 3, "BUS"],
  ["ECON 102", "Macroeconomics", 3, "BUS", ["ECON 101"]],
  ["MGT 101", "Principles of Management", 3, "BUS"],
  ["MGT 201", "Human Resource Management", 3, "BUS", ["MGT 101"]],
  ["MKT 201", "Principles of Marketing", 3, "BUS"],
  ["FIN 201", "Business Finance", 3, "BUS", ["ACC 101"]],
  ["BUS 301", "Business Law", 3, "BUS"],
  ["ENG 101", "English Composition I", 3, "AHU"],
  ["ENG 102", "English Composition II", 3, "AHU", ["ENG 101"]],
  ["COMM 101", "Introduction to Mass Communication", 3, "AHU"],
  ["COMM 201", "News Writing", 3, "AHU", ["ENG 101"]],
  ["COMM 202", "Broadcast Journalism", 3, "AHU", ["COMM 101"]],
  ["COMM 301", "Media Law and Ethics", 3, "AHU", ["COMM 101"]],
  ["HIST 101", "History of Liberia", 3, "AHU"],
  ["FREN 101", "French I", 3, "AHU"],
  ["PHIL 101", "Introduction to Philosophy", 3, "AHU"],
  ["SOC 101", "Introduction to Sociology", 3, "AHU"],
];

type ProgramDef = {
  code: string;
  name: string;
  dept: string;
  award: "Associate" | "Bachelor";
  credits: number;
  terms: number;
  students: number;
  /** Core courses by recommended term (1-based). */
  plan: string[][];
  electives: [code: string, term: number][];
};

const GENERAL = [
  ["ENG 101", "MATH 101"],
  ["ENG 102", "HIST 101"],
];

const PROGRAMS: ProgramDef[] = [
  {
    code: "BSC-CS",
    name: "Bachelor of Science in Computer Science",
    dept: "SCT",
    award: "Bachelor",
    credits: 120,
    terms: 8,
    students: 100,
    plan: [
      [...(GENERAL[0] ?? []), "CS 101"],
      [...(GENERAL[1] ?? []), "CS 102", "MATH 102"],
      ["CS 201", "MATH 201", "PHY 101"],
      ["CS 202", "STAT 201"],
      ["CS 301", "CS 302"],
      ["CS 303"],
    ],
    electives: [["MATH 202", 5]],
  },
  {
    code: "BBA-ACC",
    name: "Bachelor of Business Administration in Accounting",
    dept: "BUS",
    award: "Bachelor",
    credits: 120,
    terms: 8,
    students: 90,
    plan: [
      [...(GENERAL[0] ?? []), "ACC 101", "ECON 101"],
      [...(GENERAL[1] ?? []), "ACC 102", "ECON 102"],
      ["MGT 101", "ACC 201", "FIN 201"],
      ["MKT 201", "STAT 201"],
      ["ACC 301", "BUS 301"],
    ],
    electives: [["MGT 201", 4]],
  },
  {
    code: "BA-MC",
    name: "Bachelor of Arts in Mass Communication",
    dept: "AHU",
    award: "Bachelor",
    credits: 120,
    terms: 8,
    students: 60,
    plan: [
      [...(GENERAL[0] ?? []), "COMM 101", "SOC 101"],
      [...(GENERAL[1] ?? []), "COMM 201", "PHIL 101"],
      ["COMM 202", "FREN 101"],
      ["COMM 301"],
    ],
    electives: [["MKT 201", 4]],
  },
  {
    code: "AA-AGR",
    name: "Associate of Arts in General Agriculture",
    dept: "SCT",
    award: "Associate",
    credits: 60,
    terms: 4,
    students: 50,
    plan: [
      [...(GENERAL[0] ?? []), "BIO 101", "AGR 101"],
      [...(GENERAL[1] ?? []), "CHEM 101", "AGR 201"],
      ["AGR 202", "AGR 203"],
    ],
    electives: [["ECON 101", 3]],
  },
];

/** Courses the demo instructor teaches whenever they are offered. */
const DEMO_INSTRUCTOR_COURSES = new Set(["CS 101", "CS 102", "CS 201", "CS 202", "MATH 101"]);

const SCALE = [
  [90, "A", 4],
  [80, "B", 3],
  [70, "C", 2],
  [60, "D", 1],
  [0, "F", 0],
] as const;

function letterFor(score: number): { letter: string; points: number } {
  const [, letter, points] = SCALE.find(([min]) => score >= min) ?? SCALE[4];
  return { letter, points };
}

type CollegeStudent = NewStudent & {
  program: ProgramDef;
  /** Index into the past terms the student started in; 3 = starts this term. */
  cohort: number;
  ability: number;
};

/**
 * College: 3 departments, 4 programs, 40 courses with prerequisites, two academic
 * years (three finished semesters and the current one open for registration), 300
 * students with grades and fees.
 */
export async function seedCollege(ctx: SeedContext): Promise<void> {
  const { random } = ctx;
  await insert(ctx, "settings", [
    {
      org_name: DEMOS.college.orgName,
      address: "Tubman Boulevard, Sinkor, Monrovia",
      phone: "+231 770 000 100",
      email: "registrar@college.demo.corex.test",
      letterhead_text: "Knowledge for service",
      config: { student_number_prefix: "CIC", max_credits_per_term: 18, min_credits_per_term: 6 },
    },
  ]);

  // Two academic years: last year's two semesters, this year's first (finished) and
  // second (current, registration open).
  const lastYear = await academicYear(ctx, day(-565), day(-215), false);
  const thisYear = await academicYear(ctx, day(-200), day(150), true);
  const past: Term[] = [
    await term(ctx, lastYear, "Semester 1", day(-565), day(-395)),
    await term(ctx, lastYear, "Semester 2", day(-380), day(-215)),
    await term(ctx, thisYear, "Semester 1", day(-200), day(-30)),
  ];
  const current = await term(ctx, thisYear, "Semester 2", day(-10), day(120), {
    is_current: true,
    registration_opens_on: day(-3),
    registration_closes_on: day(14),
  });

  const deptIds = new Map<string, string>(DEPARTMENTS.map(([code]) => [code, randomUUID()]));
  await insert(
    ctx,
    "departments",
    DEPARTMENTS.map(([code, name]) => ({ id: deptIds.get(code) ?? "", code, name })),
  );
  const courseIds = new Map<string, string>(COURSES.map(([code]) => [code, randomUUID()]));
  const courseId = (code: string) => {
    const id = courseIds.get(code);
    if (!id) throw new Error(`Unknown course ${code}`);
    return id;
  };
  await insert(
    ctx,
    "courses",
    COURSES.map(([code, title, c, dept]) => ({
      id: courseId(code),
      department_id: deptIds.get(dept) ?? "",
      code,
      title,
      credits: c,
      description: null,
    })),
  );
  await insert(
    ctx,
    "course_prerequisites",
    COURSES.flatMap(([code, , , , prereqs = []]) =>
      prereqs.map((p) => ({ course_id: courseId(code), prerequisite_course_id: courseId(p) })),
    ),
  );
  const programIds = new Map<string, string>(PROGRAMS.map((p) => [p.code, randomUUID()]));
  await insert(
    ctx,
    "programs",
    PROGRAMS.map((p) => ({
      id: programIds.get(p.code) ?? "",
      department_id: deptIds.get(p.dept) ?? "",
      name: p.name,
      code: p.code,
      award: p.award,
      total_credits_required: p.credits,
      duration_terms: p.terms,
    })),
  );
  await insert(
    ctx,
    "program_requirements",
    PROGRAMS.flatMap((p) => [
      ...p.plan.flatMap((codes, i) =>
        codes.map((code) => ({
          program_id: programIds.get(p.code) ?? "",
          course_id: courseId(code),
          requirement_type: "core",
          recommended_term: i + 1,
        })),
      ),
      ...p.electives.map(([code, t]) => ({
        program_id: programIds.get(p.code) ?? "",
        course_id: courseId(code),
        requirement_type: "elective",
        recommended_term: t,
      })),
    ]),
  );
  await insert(ctx, "grade_scale", [
    { min_score: 90, max_score: 100, letter: "A", grade_points: 4, is_passing: true },
    { min_score: 80, max_score: 89.99, letter: "B", grade_points: 3, is_passing: true },
    { min_score: 70, max_score: 79.99, letter: "C", grade_points: 2, is_passing: true },
    { min_score: 60, max_score: 69.99, letter: "D", grade_points: 1, is_passing: false },
    { min_score: 0, max_score: 59.99, letter: "F", grade_points: 0, is_passing: false },
  ]);

  // Students: cohorts that started three, one and zero semesters ago.
  const thisCalendarYear = yearOf(day());
  const students: CollegeStudent[] = [];
  for (const program of PROGRAMS) {
    for (let i = 0; i < program.students; i++) {
      const cohort = random.weighted([
        [0, 40],
        [2, 35],
        [3, 25],
      ] as const);
      students.push({
        ...person(random),
        id: randomUUID(),
        dateOfBirth: birthDate(random, thisCalendarYear - random.int(18, 26)),
        program,
        cohort,
        ability: random.normal(76, 10, 45, 98),
      });
    }
  }
  // The demo student: a Computer Science student in their fourth semester.
  const demoStudent = students.find((s) => s.program.code === "BSC-CS" && s.cohort === 0);
  if (!demoStudent) throw new Error("No student for the demo account");
  Object.assign(demoStudent, {
    firstName: "Ama",
    middleName: null,
    lastName: "Kpadeh",
    sex: "female",
    ability: 84,
    userId: userId(ctx, "student"),
    email: "student@college.demo.corex.test",
  });
  await insertStudents(ctx, random.shuffle(students));
  const termIds = [...past.map((t) => t.id), current.id];
  const enrollments = (cohorts: number[]) =>
    students
      .filter((s) => cohorts.includes(s.cohort))
      .map((s) => ({
        student_id: s.id,
        program_id: programIds.get(s.program.code) ?? "",
        start_term_id: termIds[s.cohort] ?? current.id,
        status: "active",
      }));
  // Last year's students first, so this year's first-semester fees bill only them.
  await insert(ctx, "program_enrollments", enrollments([0, 2]));

  // Instructors by department, the demo instructor for their own courses.
  const faculty = ["faculty1", "faculty2", "faculty3", "faculty4", "faculty5", "faculty6"];
  const instructorFor = (code: string, index: number) => {
    if (DEMO_INSTRUCTOR_COURSES.has(code)) return userId(ctx, "instructor");
    return userId(ctx, faculty[index % faculty.length] ?? "faculty1");
  };

  // Finished semesters: registrations approved, final grades locked.
  const registrar = userId(ctx, "registrar");
  for (const [termIndex, t] of past.entries()) {
    const takers = new Map<string, CollegeStudent[]>();
    for (const s of students) {
      const semester = termIndex - s.cohort + 1;
      if (semester < 1) continue;
      for (const code of s.program.plan[semester - 1] ?? []) {
        takers.set(code, [...(takers.get(code) ?? []), s]);
      }
    }
    await offerAndGrade(ctx, t, takers, courseId, instructorFor, registrar);
  }

  // The current semester: offerings for every student's next courses, plans in
  // every state.
  await insert(ctx, "program_enrollments", enrollments([3]));
  const next = new Map<string, CollegeStudent[]>();
  for (const s of students) {
    const semester = past.length - s.cohort + 1;
    for (const code of s.program.plan[semester - 1] ?? []) {
      next.set(code, [...(next.get(code) ?? []), s]);
    }
  }
  const offeringOf = new Map<string, string>();
  await insert(
    ctx,
    "course_offerings",
    [...next.keys()].sort().map((code, i) => {
      const id = randomUUID();
      offeringOf.set(code, id);
      return {
        id,
        course_id: courseId(code),
        term_id: current.id,
        section: "A",
        instructor_id: instructorFor(code, i),
        capacity: Math.max(30, Math.ceil(((next.get(code)?.length ?? 0) + 10) / 5) * 5),
        schedule_text: schedule(random),
        status: "open",
      };
    }),
  );
  const registrations: Row[] = [];
  for (const s of students) {
    if (s === demoStudent) continue;
    const state = random.weighted([
      ["approved", 25],
      ["submitted", 30],
      ["planned", 10],
      ["none", 35],
    ] as const);
    if (state === "none") continue;
    const semester = past.length - s.cohort + 1;
    for (const code of s.program.plan[semester - 1] ?? []) {
      registrations.push({
        student_id: s.id,
        offering_id: offeringOf.get(code) ?? "",
        status: state,
        submitted_at: state === "planned" ? null : `${day(-random.int(0, 3))}T10:00:00Z`,
        decided_by: state === "approved" ? registrar : null,
        decided_at: state === "approved" ? `${day(-random.int(0, 2))}T14:00:00Z` : null,
      });
    }
  }
  await insert(ctx, "course_registrations", registrations);

  // The demo instructor's current classes have assessments set up and a first quiz
  // scored, ready for the rest of the term.
  const demoOfferings = [...offeringOf.entries()].filter(([code]) =>
    DEMO_INSTRUCTOR_COURSES.has(code),
  );
  const approved = new Set(
    registrations
      .filter((r) => r.status === "approved")
      .map((r) => `${r.offering_id}|${r.student_id}`),
  );
  for (const [code, offeringId] of demoOfferings) {
    const assessments = [
      ["Quiz 1", 10, 20],
      ["Assignments", 20, 100],
      ["Midterm exam", 30, 100],
      ["Final exam", 40, 100],
    ] as const;
    const ids = assessments.map(() => randomUUID());
    await insert(
      ctx,
      "assessments",
      assessments.map(([name, weight, max], i) => ({
        id: ids[i] ?? "",
        offering_id: offeringId,
        name,
        weight_percent: weight,
        max_score: max,
      })),
    );
    const classList = (next.get(code) ?? []).filter((s) => approved.has(`${offeringId}|${s.id}`));
    await insert(
      ctx,
      "assessment_scores",
      classList.map((s) => ({
        id: randomUUID(),
        assessment_id: ids[0] ?? "",
        student_id: s.id,
        score: random.normal((s.ability / 100) * 20, 2, 6, 20, 0.5),
        entered_by: userId(ctx, "instructor"),
      })),
    );
  }

  // Fees: tuition in US dollars, registration and practicals in Liberian dollars.
  await insert(ctx, "fee_structures", [
    fee(thisYear, null, "all", "Tuition", 45_000, "USD"),
    fee(thisYear, null, "all", "Registration", 250_000, "LRD"),
    fee(thisYear, null, "BSC-CS", "Computer lab", 6_000, "USD"),
    fee(thisYear, null, "AA-AGR", "Field practicals", 400_000, "LRD"),
    fee(thisYear, current.id, "all", "Student activities", 150_000, "LRD"),
  ]);
  const lastSemester = past[2];
  if (lastSemester) await billTerm(ctx, lastSemester, { paid: 78, partial: 15, unpaid: 7 });
  await billTerm(ctx, current, { paid: 30, partial: 30, unpaid: 40 });

  await announcements(ctx, [
    {
      title: "Semester 2 registration is open",
      body: "Plan your courses and submit your plan before registration closes. Your plan is approved by the Registrar.",
      daysAgo: 3,
    },
    {
      title: "Semester 1 grades are published",
      body: "Final grades for Semester 1 are now on your grade report and transcript.",
      daysAgo: 20,
    },
    {
      title: "Fee payment deadline",
      body: "Semester 2 fees are due within 30 days of the start of the semester. Pay at the Business Office or by mobile money.",
      daysAgo: 8,
      roles: ["student", "bursar"],
    },
  ]);
}

export function fee(
  yearId: string,
  termId: string | null,
  appliesTo: string,
  item: string,
  amountMinor: number,
  currency: "USD" | "LRD",
): Row {
  return {
    academic_year_id: yearId,
    term_id: termId,
    applies_to: appliesTo,
    item,
    amount_minor: amountMinor,
    currency,
  };
}

function schedule(random: Random): string {
  const days = random.pick(["Mon and Wed", "Tue and Thu", "Mon, Wed and Fri", "Saturday"]);
  return `${days}, ${random.pick(["8:00", "9:30", "11:00", "13:00", "14:30", "16:00"])}`;
}

async function offerAndGrade(
  ctx: SeedContext,
  t: Term,
  takers: Map<string, CollegeStudent[]>,
  courseId: (code: string) => string,
  instructorFor: (code: string, index: number) => string,
  registrar: string,
): Promise<void> {
  const { random } = ctx;
  const offerings: Row[] = [];
  const registrations: Row[] = [];
  const grades: Row[] = [];
  const submitted = `${addDays(t.endsOn, -5)}T12:00:00Z`;
  const locked = `${addDays(t.endsOn, 2)}T12:00:00Z`;
  for (const [i, code] of [...takers.keys()].sort().entries()) {
    const list = takers.get(code) ?? [];
    const offeringId = randomUUID();
    offerings.push({
      id: offeringId,
      course_id: courseId(code),
      term_id: t.id,
      section: "A",
      instructor_id: instructorFor(code, i),
      capacity: Math.max(30, Math.ceil((list.length + 5) / 5) * 5),
      schedule_text: schedule(random),
      status: "closed",
    });
    for (const s of list) {
      registrations.push({
        student_id: s.id,
        offering_id: offeringId,
        status: "approved",
        submitted_at: `${addDays(t.startsOn, -7)}T10:00:00Z`,
        decided_by: registrar,
        decided_at: `${addDays(t.startsOn, -5)}T10:00:00Z`,
      });
      const score = random.normal(s.ability, 8, 30, 99, 0.5);
      const { letter, points } = letterFor(score);
      grades.push({
        offering_id: offeringId,
        student_id: s.id,
        numeric_score: score,
        letter,
        grade_points: points,
        status: "locked",
        submitted_at: submitted,
        approved_by: registrar,
        approved_at: locked,
        locked_at: locked,
      });
    }
  }
  await insert(ctx, "course_offerings", offerings);
  await insert(ctx, "course_registrations", registrations);
  await insert(ctx, "final_grades", grades);
}
