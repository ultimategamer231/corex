// Demo data for the High School demo (docs/school-upgrade-plan.md, section 3): a school
// from ABC to Grade 12 with 1,008 students. Fully fictional, from a fixed random seed,
// with dates relative to today. Rows are marked as sample records (is_seed).
import { DEMOS } from "@corex/core/demo";
import { randomUUID } from "node:crypto";
import { firstName, person, phone } from "./people.ts";
import {
  academicYear,
  announcements,
  birthDate,
  fee,
  type Invoice,
  issueTerm,
  type NewStudent,
  type Payment,
  payment,
  paymentDays,
  recordPayments,
  insertStudents,
  type Term,
  term,
} from "./school.ts";
import { addDays, day, insert, type Row, type SeedContext, userId, yearOf } from "./seed.ts";
import { buildTimetable } from "./timetable.ts";

// The school -------------------------------------------------------------------------

type Band = "kindergarten" | "elementary" | "junior" | "senior";
/** `grade` counts on below Grade 1: ABC is -2, K-I -1 and K-II 0. */
type Level = { grade: number; name: string; band: Band; sizes: [a: number, b: number] };

const level = (grade: number, name: string, band: Band, a: number, b: number): Level => ({
  grade,
  name,
  band,
  sizes: [a, b],
});

const LEVELS: Level[] = [
  level(-2, "ABC", "kindergarten", 31, 28),
  level(-1, "K-I", "kindergarten", 30, 27),
  level(0, "K-II", "kindergarten", 29, 29),
  level(1, "Grade 1", "elementary", 39, 37),
  level(2, "Grade 2", "elementary", 38, 36),
  level(3, "Grade 3", "elementary", 37, 35),
  level(4, "Grade 4", "elementary", 36, 35),
  level(5, "Grade 5", "elementary", 35, 34),
  level(6, "Grade 6", "elementary", 34, 33),
  level(7, "Grade 7", "junior", 42, 40),
  level(8, "Grade 8", "junior", 40, 38),
  level(9, "Grade 9", "junior", 37, 36),
  level(10, "Grade 10", "senior", 38, 23),
  level(11, "Grade 11", "senior", 22, 34),
  level(12, "Grade 12", "senior", 29, 26),
];

const SUBJECTS = {
  READ: "Reading and Phonics",
  NUM: "Numbers",
  WRIT: "Writing",
  ART: "Arts and Music",
  PE: "Physical Education",
  MATH: "Mathematics",
  ENG: "English",
  LIT: "Literature",
  FRE: "French",
  GSCI: "General Science",
  SOC: "Social Studies",
  CIV: "Civics",
  BIO: "Biology",
  CHEM: "Chemistry",
  PHY: "Physics",
  GEO: "Geography",
  ECON: "Economics",
} as const;
type Subject = keyof typeof SUBJECTS;

/** Lessons a week. Kindergarten goes home after the fifth lesson; the others have seven. */
const LESSONS: Record<Band, Partial<Record<Subject, number>>> = {
  kindergarten: { READ: 6, NUM: 6, WRIT: 5, ART: 4, PE: 4 },
  elementary: { MATH: 6, ENG: 6, READ: 5, GSCI: 4, SOC: 4, WRIT: 3, ART: 3, PE: 4 },
  junior: { MATH: 5, ENG: 5, LIT: 4, FRE: 4, GSCI: 6, SOC: 6, CIV: 5 },
  senior: { MATH: 5, ENG: 5, LIT: 3, FRE: 3, BIO: 4, CHEM: 4, PHY: 4, GEO: 3, ECON: 4 },
};
const LESSONS_PER_DAY = 7;

/** Subject teachers; two names share the six classes, the first taking the first three. */
const SUBJECT_TEACHERS: Record<"junior" | "senior", Partial<Record<Subject, string[]>>> = {
  junior: {
    MATH: ["faculty27", "faculty28"],
    ENG: ["faculty29", "faculty30"],
    LIT: ["faculty31"],
    FRE: ["faculty32"],
    GSCI: ["faculty33", "faculty34"],
    SOC: ["faculty35", "faculty36"],
    CIV: ["faculty37"],
  },
  senior: {
    MATH: ["teacher"],
    ENG: ["faculty19"],
    LIT: ["faculty20"],
    FRE: ["faculty21"],
    BIO: ["faculty22"],
    CHEM: ["faculty23"],
    PHY: ["faculty24"],
    GEO: ["faculty25"],
    ECON: ["faculty26"],
  },
};

/** Homeroom teachers of Grades 7 to 12, class by class; each teaches that class. */
const HOMEROOMS = [
  ["faculty27", "faculty29"],
  ["faculty33", "faculty28"],
  ["faculty30", "faculty34"],
  ["faculty19", "faculty22"],
  ["teacher", "faculty23"],
  ["faculty24", "faculty26"],
];

const PERIODS = [
  ["1st lesson", "08:00", "08:45"],
  ["2nd lesson", "08:45", "09:30"],
  ["3rd lesson", "09:30", "10:15"],
  ["Break", "10:15", "10:45"],
  ["4th lesson", "10:45", "11:30"],
  ["5th lesson", "11:30", "12:15"],
  ["Lunch", "12:15", "12:45"],
  ["6th lesson", "12:45", "13:30"],
  ["7th lesson", "13:30", "14:15"],
] as const;

type Section = { id: string; level: Level; name: string; homeroom: string; number: number };
type ClassSubject = { id: string; section: Section; code: Subject; teacher: string };
type Student = NewStudent & {
  section: Section;
  ability: number;
  presence: number;
  guardians: string[];
};

// Dates ------------------------------------------------------------------------------

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const isWeekend = (iso: string) => weekday(iso) === 0 || weekday(iso) === 6;

/** The first `target` weekday (0 Sunday to 6 Saturday) on or after `iso`. */
function next(iso: string, target: number): string {
  return addDays(iso, (target - weekday(iso) + 7) % 7);
}

/** Liberia's national holidays. */
function holidays(year: number): [date: string, name: string][] {
  return [
    [`${year}-01-01`, "New Year's Day"],
    [`${year}-02-11`, "Armed Forces Day"],
    [addDays(next(`${year}-03-01`, 3), 7), "Decoration Day"],
    [`${year}-03-15`, "J.J. Roberts' Birthday"],
    [addDays(next(`${year}-04-01`, 5), 7), "Fast and Prayer Day"],
    [`${year}-05-14`, "National Unification Day"],
    [`${year}-07-26`, "Independence Day"],
    [`${year}-08-24`, "Flag Day"],
    [next(`${year}-11-01`, 4), "Thanksgiving Day"],
    [`${year}-11-29`, "William Tubman's Birthday"],
    [`${year}-12-25`, "Christmas Day"],
  ];
}

/** The holidays from last year to next year: a school year and its breaks. */
function nearbyHolidays(): [date: string, name: string][] {
  const year = yearOf(day());
  return [year - 1, year, year + 1].flatMap(holidays);
}

/** `iso`, or the first school day after it. */
function schoolDay(iso: string, closed = new Set(nearbyHolidays().map(([date]) => date))): string {
  return isWeekend(iso) || closed.has(iso) ? schoolDay(addDays(iso, 1), closed) : iso;
}

/** School days inside the terms, counting back from yesterday. */
function pastSchoolDays(terms: Term[], count: number, closed: Set<string>): string[] {
  const out: string[] = [];
  for (let offset = -1; out.length < count && offset > -400; offset--) {
    const date = day(offset);
    if (isWeekend(date) || closed.has(date)) continue;
    if (terms.some((t) => date >= t.startsOn && date <= t.endsOn)) out.push(date);
  }
  return out;
}

// Seed -------------------------------------------------------------------------------

/**
 * ABC to Grade 12 in 30 classes, 38 teachers, Semester 1 and the first period of
 * Semester 2 published, the second period being graded now, attendance for the last 60
 * school days, fees, timetable and calendar. Some work is left for visitors: grade
 * sheets for the Principal, one sent back to the teacher, and payments to check.
 */
export async function seedHighSchool(ctx: SeedContext): Promise<void> {
  await insert(ctx, "settings", [
    {
      org_name: DEMOS.highschool.orgName,
      address: "Somalia Drive, Gardnersville",
      phone: "+231 770 000 200",
      email: "office@school.demo.corex.test",
      letterhead_text: "Discipline, knowledge and service",
      config: {
        student_number_prefix: "CIS",
        pass_mark: 70,
        show_rank: true,
        principal_approves_grades: true,
        finance_admin_only: true,
        payments_wait: true,
      },
    },
  ]);
  const yearId = await academicYear(ctx, day(-230), day(90), true);
  const semester1 = await term(ctx, yearId, "Semester 1", day(-230), day(-60));
  const semester2 = await term(ctx, yearId, "Semester 2", day(-50), day(80), { is_current: true });
  const periods = await markingPeriods(ctx, [semester1, semester2]);

  const { sections, classSubjects } = await classes(ctx, yearId);
  const students = await people(ctx, yearId, sections);
  await admissions(ctx, sections);
  const averages = await grades(ctx, { students, classSubjects, periods, semester1 });
  await attendance(ctx, students, sections, [semester1, semester2]);
  await remarks(ctx, students, averages, semester1);
  await fees(ctx, yearId, students, semester1, semester2);
  await timetable(ctx, sections, classSubjects);
  await calendar(ctx, semester2);

  await announcements(ctx, [
    {
      title: "Period 1 results are published",
      body: "Semester 2 Period 1 grades are now on report cards. Parents can see them under Grades.",
      daysAgo: 10,
    },
    {
      title: "PTA meeting on Saturday",
      body: "All parents and guardians are invited to the PTA meeting in the school hall at 10:00.",
      daysAgo: 4,
      roles: ["parent", "teacher"],
    },
    {
      title: "Semester 2 fees",
      body: "Semester 2 fees were due 30 days after the start of the semester. Please settle balances at the Business Office.",
      daysAgo: 15,
      roles: ["parent", "student", "bursar"],
    },
  ]);
}

async function markingPeriods(ctx: SeedContext, terms: Term[]): Promise<string[][]> {
  const rows = terms.flatMap((t) =>
    ["Period 1", "Period 2", "Period 3", "Semester exam"].map((name, i) => ({
      id: randomUUID(),
      term_id: t.id,
      number: i + 1,
      name,
      is_exam: i === 3,
      weight: 1,
    })),
  );
  await insert(ctx, "marking_periods", rows);
  return terms.map((t) => rows.filter((r) => r.term_id === t.id).map((r) => r.id));
}

async function classes(ctx: SeedContext, yearId: string) {
  const levelIds = new Map(LEVELS.map((l) => [l, randomUUID()]));
  await insert(
    ctx,
    "grade_levels",
    LEVELS.map((l, i) => ({ id: levelIds.get(l) ?? "", name: l.name, sort_order: i + 1 })),
  );
  const subjectIds = new Map(Object.keys(SUBJECTS).map((code) => [code, randomUUID()]));
  await insert(
    ctx,
    "subjects",
    Object.entries(SUBJECTS).map(([code, name]) => ({
      id: subjectIds.get(code) ?? "",
      code,
      name,
    })),
  );

  const sections: Section[] = LEVELS.flatMap((l, i) =>
    ["A", "B"].map((name, j) => ({
      id: randomUUID(),
      level: l,
      name,
      number: i * 2 + j + 1,
      homeroom: userId(
        ctx,
        l.grade >= 7 ? (HOMEROOMS[l.grade - 7]?.[j] ?? "") : `faculty${i * 2 + j + 1}`,
      ),
    })),
  );
  await insert(
    ctx,
    "sections",
    sections.map((s) => ({
      id: s.id,
      grade_level_id: levelIds.get(s.level) ?? "",
      academic_year_id: yearId,
      name: s.name,
      homeroom_teacher_id: s.homeroom,
    })),
  );

  const classSubjects: ClassSubject[] = sections.flatMap((section) => {
    const { band, grade } = section.level;
    return (Object.keys(LESSONS[band]) as Subject[]).map((code) => {
      let teacher = section.homeroom;
      if (band === "junior" || band === "senior") {
        const names = SUBJECT_TEACHERS[band][code] ?? [];
        const place = (grade - (band === "junior" ? 7 : 10)) * 2 + (section.name === "A" ? 0 : 1);
        teacher = userId(ctx, names[place < 3 ? 0 : names.length - 1] ?? "");
      }
      return { id: randomUUID(), section, code, teacher };
    });
  });
  await insert(
    ctx,
    "section_subjects",
    classSubjects.map((c) => ({
      id: c.id,
      section_id: c.section.id,
      subject_id: subjectIds.get(c.code) ?? "",
      teacher_id: c.teacher,
    })),
  );
  return { sections, classSubjects };
}

/** Students and their families; about one in six has a brother or sister at the school. */
async function people(ctx: SeedContext, yearId: string, sections: Section[]): Promise<Student[]> {
  const { random } = ctx;
  const year = yearOf(day());
  const students: Student[] = [];
  const guardians: Row[] = [];

  const family = (lastName: string): string[] =>
    Array.from({ length: random.chance(0.45) ? 2 : 1 }, (_, i) => {
      const relationship =
        i === 0
          ? random.weighted([
              ["Mother", 55],
              ["Father", 30],
              ["Aunt", 8],
              ["Grandmother", 7],
            ] as const)
          : random.pick(["Father", "Uncle", "Stepmother"] as const);
      const female = !["Father", "Uncle"].includes(relationship);
      const id = randomUUID();
      const number = phone(random);
      guardians.push({
        id,
        first_name: firstName(random, female ? "female" : "male"),
        last_name: ["Mother", "Father"].includes(relationship) ? lastName : person(random).lastName,
        relationship,
        phone: number,
        whatsapp: random.chance(0.85) ? number : null,
        email: null,
        user_id: null,
      });
      return id;
    });

  // The demo parent, with a child in Grade 11 A (the demo student) and one in K-II A.
  const comfort = randomUUID();
  guardians.push({
    id: comfort,
    first_name: "Comfort",
    last_name: "Doe",
    relationship: "Mother",
    phone: "+231 770 111 222",
    whatsapp: "+231 770 111 222",
    email: "parent@school.demo.corex.test",
    user_id: userId(ctx, "parent"),
  });

  for (const section of sections) {
    const { grade, sizes, name } = section.level;
    for (let i = 0; i < sizes[section.name === "A" ? 0 : 1]; i++) {
      const own =
        i > 0 || section.name !== "A"
          ? null
          : name === "Grade 11"
            ? {
                firstName: "Kebeh",
                middleName: null,
                lastName: "Doe",
                sex: "female" as const,
                ability: 85,
                userId: userId(ctx, "student"),
                email: "student@school.demo.corex.test",
              }
            : name === "K-II"
              ? { firstName: "Sando", middleName: null, lastName: "Doe", sex: "male" as const }
              : null;
      const sibling =
        own || students.length === 0 ? null : random.chance(0.17) && random.pick(students);
      const shared = sibling && !sibling.guardians.includes(comfort) ? sibling : null;
      const who = person(random, shared?.lastName);
      const relative = random.weighted([
        ["Aunt", 40],
        ["Uncle", 35],
        ["Grandmother", 25],
      ] as const);
      students.push({
        ...who,
        id: randomUUID(),
        dateOfBirth: birthDate(random, year - grade - 6 - random.int(0, 1)),
        section,
        ability: random.normal(79, 9, 45, 98),
        presence: random.normal(0.95, 0.03, 0.78, 1, 0.01),
        guardians: own ? [comfort] : (shared?.guardians ?? family(who.lastName)),
        young: grade < 7,
        extra: {
          nationality: random.weighted([
            ["Liberian", 94],
            ["Sierra Leonean", 2],
            ["Guinean", 2],
            ["Ghanaian", 2],
          ] as const),
          previous_school:
            grade > -2 && random.chance(0.4)
              ? random.pick([
                  "Bright Future Academy",
                  "Hope Community School",
                  "New Dawn Elementary",
                  "Riverside Day School",
                  "Unity Learning Center",
                ])
              : null,
          previous_grade: null,
          emergency_name: `${firstName(random, relative === "Uncle" ? "male" : "female")} ${person(random).lastName}`,
          emergency_relationship: relative,
          emergency_phone: phone(random),
        },
        ...own,
      });
    }
  }
  for (const s of students) {
    const before = LEVELS.find((l) => l.grade === s.section.level.grade - 1);
    if (s.extra?.previous_school) s.extra.previous_grade = before?.name ?? null;
  }

  await insertStudents(ctx, students);
  await insert(
    ctx,
    "student_placements",
    students.map((s) => ({
      student_id: s.id,
      section_id: s.section.id,
      academic_year_id: yearId,
    })),
  );
  await insert(ctx, "guardians", guardians);
  await insert(
    ctx,
    "student_guardians",
    students.flatMap((s) =>
      s.guardians.map((id, i) => ({ student_id: s.id, guardian_id: id, is_primary: i === 0 })),
    ),
  );
  await insert(
    ctx,
    "student_papers",
    students.flatMap((s) =>
      (
        [
          ["birth_certificate", 0.93],
          ["photos", 0.9],
          ["health_record", 0.7],
          ["last_report_card", s.section.level.grade > -2 ? 0.88 : 0],
          ["transfer_letter", s.extra?.previous_school ? 0.7 : 0],
        ] as const
      )
        .filter(([, chance]) => random.chance(chance))
        .map(([paper]) => ({
          student_id: s.id,
          paper,
          received_on: day(-random.int(200, 228)),
          received_by: userId(ctx, "registrar"),
        })),
    ),
  );
  return students;
}

/** Two admissions the Registrar has started, so the page shows how that looks. */
async function admissions(ctx: SeedContext, sections: Section[]): Promise<void> {
  const born = (years: number, monthDay: string) =>
    `${Number(day().slice(0, 4)) - years}-${monthDay}`;
  const grade4 = sections.find((s) => s.level.grade === 4 && s.name === "B");
  await insert(ctx, "admission_drafts", [
    {
      data: {
        student: {
          first_name: "Patience",
          last_name: "Gbarnga",
          sex: "female",
          date_of_birth: born(9, "03-14"),
          address: "Paynesville",
          nationality: "Liberian",
          previous_school: "Sunrise Elementary",
          previous_grade: "Grade 3",
          emergency_name: "Ruth Tokpa",
          emergency_relationship: "Grandmother",
          emergency_phone: "0555 218 447",
        },
        guardians: [
          {
            first_name: "Hawa",
            last_name: "Gbarnga",
            relationship: "Mother",
            phone: "0777 304 118",
          },
          {
            first_name: "Peter",
            last_name: "Gbarnga",
            relationship: "Father",
            phone: "0886 071 532",
          },
        ],
        section_id: grade4?.id,
        papers: ["birth_certificate"],
      },
      step: 4,
      created_by: userId(ctx, "registrar"),
    },
    {
      data: {
        student: {
          first_name: "Emmanuel",
          last_name: "Kpadeh",
          sex: "male",
          date_of_birth: born(4, "08-02"),
          nationality: "Liberian",
        },
        guardians: [],
        papers: [],
      },
      step: 2,
      created_by: userId(ctx, "registrar"),
    },
  ]);
}

/** Returns each student's average for Semester 1. */
async function grades(
  ctx: SeedContext,
  {
    students,
    classSubjects,
    periods,
    semester1,
  }: { students: Student[]; classSubjects: ClassSubject[]; periods: string[][]; semester1: Term },
): Promise<Map<string, number>> {
  const { random } = ctx;
  const principal = userId(ctx, "principal");
  const teacher = userId(ctx, "teacher");
  const [first = [], second = []] = periods;
  const inSection = new Map<string, Student[]>();
  for (const s of students) {
    inSection.set(s.section.id, [...(inSection.get(s.section.id) ?? []), s]);
  }
  const rows: Row[] = [];
  const totals = new Map<string, { sum: number; n: number }>();
  const strength = new Map<string, number>();
  const add = (c: ClassSubject, period: string, list: Student[], extra: Row) => {
    for (const s of list) {
      const key = `${s.id}|${c.id}`;
      const lean = strength.get(key) ?? random.normal(0, 5, -13, 13);
      strength.set(key, lean);
      const score = random.normal(s.ability + lean, 5, 30, 100);
      if (first.includes(period)) {
        const total = totals.get(s.id) ?? { sum: 0, n: 0 };
        totals.set(s.id, { sum: total.sum + score, n: total.n + 1 });
      }
      rows.push({
        id: randomUUID(),
        student_id: s.id,
        section_subject_id: c.id,
        marking_period_id: period,
        score,
        entered_by: c.teacher,
        status: "locked",
        submitted_at: null,
        approved_by: null,
        approved_at: null,
        locked_at: null,
        sent_back_reason: null,
        sent_back_at: null,
        ...extra,
      });
    }
  };

  // Published: all of Semester 1 and the first period of Semester 2.
  const published = [
    ...first.map((id) => ({ id, at: addDays(semester1.endsOn, 3) })),
    { id: second[0] ?? "", at: day(-10) },
  ];
  for (const c of classSubjects) {
    for (const p of published) {
      const at = `${p.at}T12:00:00Z`;
      add(c, p.id, inSection.get(c.section.id) ?? [], {
        submitted_at: `${addDays(p.at, -4)}T12:00:00Z`,
        approved_by: principal,
        approved_at: at,
        locked_at: at,
      });
    }
  }

  // The second period: 24 sheets wait for the Principal, one went back to the demo
  // teacher, some are half entered, and the rest have not been started.
  const now = second[1] ?? "";
  const others = random.shuffle(classSubjects.filter((c) => c.teacher !== teacher));
  for (const [i, c] of others.slice(0, 40).entries()) {
    const list = inSection.get(c.section.id) ?? [];
    if (i < 24) {
      const at = `${day(-random.int(1, 3))}T${String(random.int(9, 15)).padStart(2, "0")}:20:00Z`;
      add(c, now, list, { status: "submitted", submitted_at: at });
    } else {
      add(c, now, list.slice(0, random.int(8, list.length - 4)), { status: "draft" });
    }
  }
  const back = classSubjects.find(
    (c) => c.teacher === teacher && c.section.level.name === "Grade 10" && c.section.name === "B",
  );
  if (back) {
    add(back, now, inSection.get(back.section.id) ?? [], {
      status: "draft",
      sent_back_reason:
        "Two grades look swapped with Period 1. Please check them against your grade book.",
      sent_back_at: `${day(-1)}T10:15:00Z`,
    });
  }
  // Only the approval functions may write other statuses; they set the same switch.
  await ctx.tx`select set_config('corex.grade_workflow', 'on', true)`;
  await insert(ctx, "period_scores", rows);
  await ctx.tx`select set_config('corex.grade_workflow', '', true)`;
  return new Map([...totals].map(([id, t]) => [id, t.sum / t.n]));
}

/** The last 60 school days, and today for most classes; the demo teacher's is left. */
async function attendance(
  ctx: SeedContext,
  students: Student[],
  sections: Section[],
  terms: Term[],
): Promise<void> {
  const { random } = ctx;
  const closed = new Set(nearbyHolidays().map(([date]) => date));
  const days = pastSchoolDays(terms, 60, closed);
  const today = day();
  const openToday = !isWeekend(today) && !closed.has(today);
  const teacher = userId(ctx, "teacher");
  const waiting = new Set([
    ...sections.filter((s) => s.homeroom === teacher),
    ...random.shuffle(sections).slice(0, 2),
  ]);
  const rows: Row[] = [];
  for (const date of openToday ? [...days, today] : days) {
    for (const s of students) {
      if (date === today && waiting.has(s.section)) continue;
      const present = random.chance(s.presence);
      rows.push({
        id: randomUUID(),
        date,
        student_id: s.id,
        class_ref_type: "section",
        class_ref_id: s.section.id,
        status: present
          ? random.chance(0.05)
            ? "late"
            : "present"
          : random.chance(0.35)
            ? "excused"
            : "absent",
        recorded_by: s.section.homeroom,
        note: null,
      });
    }
  }
  await insert(ctx, "attendance", rows);
}

const CLASS_REMARKS: [from: number, remarks: string[]][] = [
  [
    88,
    [
      "An excellent semester. Keep reading beyond the class notes.",
      "Leads by example and helps classmates. Very well done.",
    ],
  ],
  [
    78,
    [
      "Good, steady work. A little more practice at home will show.",
      "Attentive in class and always prepared. Well done.",
    ],
  ],
  [
    70,
    [
      "Passing, but can do better. Please review notes every evening.",
      "Making progress. Should ask questions when something is not clear.",
    ],
  ],
  [
    0,
    [
      "Needs extra help this semester. Please see me about after-school classes.",
      "Must complete homework on time. Let us talk about a study plan.",
    ],
  ],
];
const PRINCIPAL_REMARKS: [from: number, remark: string][] = [
  [88, "Outstanding. The school is proud of you."],
  [78, "Good results. Aim higher next semester."],
  [70, "Satisfactory. More effort is expected."],
  [0, "Below the pass mark. Parents should visit the school."],
];

async function remarks(
  ctx: SeedContext,
  students: Student[],
  averages: Map<string, number>,
  semester: Term,
): Promise<void> {
  const rows: Row[] = [];
  for (const s of students) {
    const average = averages.get(s.id) ?? 0;
    const own = CLASS_REMARKS.find(([from]) => average >= from)?.[1] ?? [];
    const row = { student_id: s.id, term_id: semester.id };
    rows.push(
      {
        ...row,
        author: "class_teacher",
        remark: ctx.random.pick(own),
        written_by: s.section.homeroom,
      },
      {
        ...row,
        author: "principal",
        remark: PRINCIPAL_REMARKS.find(([from]) => average >= from)?.[1] ?? "",
        written_by: userId(ctx, "principal"),
      },
    );
  }
  await insert(ctx, "report_remarks", rows);
}

const TUITION: Record<Band, number> = {
  kindergarten: 12_500,
  elementary: 15_000,
  junior: 17_500,
  senior: 22_500,
};
const TRANSFERS = [
  ["mobile_money", 70],
  ["bank", 30],
] as const;

type Standing = "paid" | "partial" | "unpaid";

/** Most families are paid up. Payments that are not cash were checked and confirmed. */
async function fees(
  ctx: SeedContext,
  yearId: string,
  students: Student[],
  semester1: Term,
  semester2: Term,
): Promise<void> {
  const { random } = ctx;
  const finance = userId(ctx, "bursar");
  await insert(ctx, "fee_structures", [
    ...LEVELS.map((l) => fee(yearId, null, l.name, "Tuition", TUITION[l.band], "USD")),
    ...LEVELS.filter((l) => l.band === "senior").map((l) =>
      fee(yearId, null, l.name, "Science lab", 2_500, "USD"),
    ),
    fee(yearId, null, "all", "Development fee", 150_000, "LRD"),
  ]);

  const kebeh = students.find((s) => s.userId)?.id;
  const sando = students.find((s) => s.firstName === "Sando" && s.lastName === "Doe")?.id;
  const used = new Set<string>();
  /** References must differ, as the database refuses one that was used before. */
  const pay = (invoice: Invoice, amount: number, onDay: string, transfer = false): Payment => {
    for (;;) {
      const p = payment(random, invoice, amount, onDay, transfer ? TRANSFERS : undefined);
      if (p.reference === null) return p;
      if (used.has(p.reference)) continue;
      used.add(p.reference);
      return p;
    }
  };

  const open: { invoice: Invoice; left: number }[] = [];
  const bill = async (t: Term, mix: readonly (readonly [Standing, number])[]) => {
    const spread = Math.floor(paymentDays(t));
    const payments: Payment[] = [];
    const standing = new Map<string, Standing>();
    for (const invoice of await issueTerm(ctx, t)) {
      const { student } = invoice;
      const state =
        standing.get(student) ??
        (student === sando || (student === kebeh && t === semester1)
          ? "paid"
          : student === kebeh
            ? "partial"
            : random.weighted(mix));
      standing.set(student, state);
      const total = Number(invoice.total);
      const unit = invoice.currency === "USD" ? 500 : 25_000;
      const round = (value: number) => Math.round(value / unit) * unit;
      const parts: number[] = [];
      if (state === "partial")
        parts.push(Math.max(unit, round((total * random.int(35, 80)) / 100)));
      if (state === "paid") {
        const n = random.weighted([
          [1, 45],
          [2, 33],
          [3, 22],
        ] as const);
        let left = total;
        for (let i = 1; i < n; i++) {
          const part = round(total / n);
          parts.push(part);
          left -= part;
        }
        parts.push(left);
      }
      let offset = random.int(0, Math.min(30, spread));
      let paid = 0;
      for (const amount of parts) {
        const at = offset > spread ? random.int(0, spread) : offset;
        payments.push(pay(invoice, amount, addDays(t.startsOn, at)));
        paid += amount;
        offset += random.int(30, 55);
      }
      if (paid < total) open.push({ invoice, left: total - paid });
    }
    await insert(
      ctx,
      "payment_checks",
      payments
        .filter((p) => p.method !== "cash")
        .map((p) => check(p, "confirmed", { decided_by: finance, decided_at: p.received })),
    );
    await recordPayments(ctx, payments);
  };
  const check = (p: Payment, status: string, extra: Row = {}): Row => ({
    id: p.id,
    invoice_id: p.invoice,
    amount_minor: p.amount,
    currency: p.currency,
    method: p.method,
    reference: p.reference,
    received_at: p.received,
    status,
    submitted_by: finance,
    submitted_at: p.received,
    decided_by: null,
    decided_at: null,
    reject_reason: null,
    ...extra,
  });

  await bill(semester1, [
    ["paid", 97],
    ["partial", 3],
    ["unpaid", 0],
  ]);
  await bill(semester2, [
    ["paid", 76],
    ["partial", 16],
    ["unpaid", 8],
  ]);

  // The last days: 40 transfers wait for a check, the demo family's among them, and five
  // were turned down.
  const mine = open.filter((o) => o.invoice.student === kebeh);
  const rest = random.shuffle(open.filter((o) => o.invoice.student !== kebeh));
  const recent = [...mine.slice(0, 1), ...rest].slice(0, 45);
  await insert(
    ctx,
    "payment_checks",
    recent.map(({ invoice, left }, i) => {
      const p = pay(invoice, left, day(-random.int(1, 4)), true);
      if (i < 40) return check(p, "waiting");
      return check(p, "rejected", {
        decided_by: finance,
        decided_at: `${day(-1)}T16:45:00Z`,
        reject_reason: random.pick([
          "Not on the bank statement. Please send the slip.",
          "The amount does not match the reference.",
          "This reference belongs to another payment.",
        ]),
      });
    }),
  );
}

async function timetable(
  ctx: SeedContext,
  sections: Section[],
  classSubjects: ClassSubject[],
): Promise<void> {
  const periods = PERIODS.map(([name, starts, ends], i) => ({
    id: randomUUID(),
    sort_order: i + 1,
    name,
    starts_at: starts,
    ends_at: ends,
    is_break: name === "Break" || name === "Lunch",
  }));
  await insert(ctx, "school_periods", periods);
  const lessons = periods.filter((p) => !p.is_break);
  const byId = new Map(classSubjects.map((c) => [c.id, c]));
  const slots = buildTimetable(
    classSubjects.map((c) => ({
      subject: c.id,
      section: c.section.id,
      teacher: c.teacher,
      count: LESSONS[c.section.level.band][c.code] ?? 0,
    })),
    5,
    LESSONS_PER_DAY,
  );
  // Friday's last hour is for clubs in Grades 7 to 12. The empty places also let visitors
  // add a lesson and see that a teacher cannot be in two classes at once.
  const clubs = 5 * LESSONS_PER_DAY - 1;
  const kept = slots.filter(
    ({ subject, slot }) => slot !== clubs || (byId.get(subject)?.section.level.grade ?? 0) < 7,
  );
  await insert(
    ctx,
    "timetable_slots",
    kept.map(({ subject, slot }) => {
      const c = byId.get(subject);
      const lab = c && ["BIO", "CHEM", "PHY"].includes(c.code) && slot % 2 === 0;
      return {
        section_subject_id: subject,
        weekday: Math.floor(slot / LESSONS_PER_DAY) + 1,
        school_period_id: lessons[slot % LESSONS_PER_DAY]?.id ?? "",
        room: lab ? "Science lab" : `Room ${c?.section.number ?? sections.length}`,
        // Copied from the class subject by a trigger.
        section_id: c?.section.id ?? "",
        academic_year_id: "00000000-0000-0000-0000-000000000000",
      };
    }),
  );
}

async function calendar(ctx: SeedContext, semester: Term): Promise<void> {
  const saturday = next(day(1), 6);
  const exams = next(addDays(semester.endsOn, -14), 1);
  const readingWeek = next(day(18), 1);
  const event = (
    title: string,
    kind: string,
    starts: string,
    { ends = starts, at = null as string | null, note = null as string | null } = {},
  ): Row => ({
    title,
    kind,
    starts_on: starts,
    ends_on: ends,
    starts_at: at,
    note,
    created_by: userId(ctx, "registrar"),
  });
  const from = day(-60);
  await insert(ctx, "calendar_events", [
    event("PTA meeting", "meeting", saturday, {
      at: "10:00",
      note: "School hall. All parents and guardians are welcome.",
    }),
    event("Period 2 grades due", "deadline", schoolDay(day(4)), {
      note: "Teachers submit their grade sheets to the Principal.",
    }),
    event("Teachers' meeting", "meeting", schoolDay(day(2)), { at: "14:30", note: "Staff room." }),
    event("Second fee installment due", "deadline", schoolDay(day(12))),
    event("Science fair", "event", schoolDay(day(16)), {
      at: "09:00",
      note: "Grades 7 to 12 show their projects.",
    }),
    event("Reading week", "event", readingWeek, {
      ends: addDays(readingWeek, 4),
      note: "ABC to Grade 6.",
    }),
    event("Career day", "event", schoolDay(day(31)), { at: "10:00", note: "Grades 9 to 12." }),
    event("Semester exams", "exam", exams, { ends: addDays(exams, 4) }),
    event("Last day of the semester", "event", schoolDay(addDays(semester.endsOn, -3))),
    event("Sports day", "event", schoolDay(day(-12)), { at: "09:00" }),
    event("Period 1 grades published", "event", day(-10)),
    ...nearbyHolidays()
      .filter(([date]) => date >= from && date <= addDays(semester.endsOn, 10))
      .map(([date, name]) => event(name, "holiday", date, { note: "School is closed." })),
  ]);
}

/**
 * The activity log of the last school days, made from the sample records themselves: attendance
 * taken, grades submitted and approved, payments recorded and checked, announcements.
 * Runs after the seed, which itself is not logged.
 */
export async function seedHighSchoolActivity(ctx: SeedContext): Promise<void> {
  const { tx, schema: s } = ctx;
  const log = (query: string, params: string[] = []) =>
    tx.unsafe(
      `insert into ${s}.audit_events (created_at, actor_id, action, table_name, record_id, before, after, reason) ${query}`,
      params,
    );
  // About a minute apart per class, so that each sheet is its own entry. School days, not
  // days: after a holiday or a break the log would be almost empty.
  await log(
    `select a.date + time '08:05' + dense_rank() over (order by a.class_ref_id) * interval '71 seconds',
       a.recorded_by, 'create', 'attendance', a.id::text, null, to_jsonb(a), null
     from ${s}.attendance a where a.date in (
       select distinct date from ${s}.attendance where date < $1::date order by date desc limit 4)`,
    [day()],
  );
  await log(
    `select p.submitted_at + dense_rank() over (order by p.section_subject_id) * interval '47 seconds',
       p.entered_by, 'update', 'period_scores', p.id::text,
       to_jsonb(p) || '{"status": "draft", "submitted_at": null}', to_jsonb(p), null
     from ${s}.period_scores p where p.status = 'submitted'`,
  );
  await log(
    `select p.sent_back_at, $1::uuid, 'update', 'period_scores', p.id::text,
       to_jsonb(p) || '{"status": "submitted", "sent_back_reason": null}', to_jsonb(p), p.sent_back_reason
     from ${s}.period_scores p where p.sent_back_at is not null`,
    [userId(ctx, "principal")],
  );
  await log(
    `select c.submitted_at + row_number() over (partition by c.submitted_at::date order by c.id) * interval '173 seconds',
       c.submitted_by, 'create', 'payment_checks', c.id::text, null,
       to_jsonb(c) || '{"status": "waiting", "decided_by": null, "decided_at": null, "reject_reason": null}', null
     from ${s}.payment_checks c where c.status <> 'confirmed' and c.submitted_at < now() - interval '4 hours'`,
  );
  await log(
    `select c.decided_at + row_number() over (partition by c.decided_at::date order by c.id) * interval '196 seconds',
       c.decided_by, 'update', 'payment_checks', c.id::text,
       to_jsonb(c) || '{"status": "waiting", "decided_by": null, "decided_at": null, "reject_reason": null}',
       to_jsonb(c), c.reject_reason
     from ${s}.payment_checks c where c.decided_at >= $1::date and c.decided_at < now() - interval '4 hours'`,
    [day(-14)],
  );
  await log(
    `select p.received_at + row_number() over (partition by p.received_at::date order by p.id) * interval '161 seconds',
       p.received_by, 'create', 'payments', p.id::text, null, to_jsonb(p), null
     from ${s}.payments p
     where p.method = 'cash' and p.received_at >= $1::date and p.received_at < now() - interval '4 hours'`,
    [day(-14)],
  );
  await log(
    `select a.published_at, a.created_by, 'create', 'announcements', a.id::text, null, to_jsonb(a), null
     from ${s}.announcements a where a.published_at < now()`,
  );
  await log(
    `select now() - interval '40 minutes', $1::uuid, 'create', 'admission_drafts', d.id::text, null, to_jsonb(d), null
     from ${s}.admission_drafts d order by d.id limit 1`,
    [userId(ctx, "registrar")],
  );
}
