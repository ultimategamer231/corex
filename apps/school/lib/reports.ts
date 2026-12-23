// The High School's reports (docs/school-upgrade-plan.md, S9). The screen, the PDF and the
// Excel file are built from the same table. Without a class, a report has one row per
// class; with one, one row per student.
import { date, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { periodFrom } from "@corex/product/period";
import type { Cell, Period, ReportTable } from "@corex/product/report-table";
import { formatScore } from "./averages";
import { type ClassOption, classOptions } from "./classes";
import { findStudents, mainGuardian } from "./people";
import { methodLabel } from "./payments";
import { listTerms, rows, selectAll, termLabel, type TermRow } from "./queries";
import { GRADES_OFFICE, hasAnyRole, MONEY, OFFICE, type Role } from "./roles";
import type { SchoolDb } from "./supabase";

export const REPORTS = {
  students: { label: "Students", roles: OFFICE, byClass: true, dates: false, terms: false },
  attendance: {
    label: "Attendance",
    roles: GRADES_OFFICE,
    byClass: true,
    dates: true,
    terms: false,
  },
  grades: { label: "Grades", roles: GRADES_OFFICE, byClass: true, dates: false, terms: true },
  balances: { label: "Fees owed", roles: MONEY, byClass: true, dates: false, terms: false },
  received: { label: "Money received", roles: MONEY, byClass: false, dates: true, terms: false },
} as const satisfies Record<
  string,
  { label: string; roles: readonly Role[]; byClass: boolean; dates: boolean; terms: boolean }
>;
export type ReportKind = keyof typeof REPORTS;

export const reportsFor = (roles: readonly string[]): ReportKind[] =>
  (Object.keys(REPORTS) as ReportKind[]).filter((k) => hasAnyRole(roles, REPORTS[k].roles));

export type ReportRequest = {
  kind: ReportKind;
  classes: ClassOption[];
  section?: ClassOption;
  terms: TermRow[];
  term?: TermRow;
  period: Period;
};

/**
 * The report asked for, limited to those the member's roles may open; the first of them
 * when the address names none or another. Null when there is none.
 */
export async function readReportRequest(
  db: SchoolDb,
  roles: readonly string[],
  params: Record<string, string | undefined>,
  today: string,
): Promise<ReportRequest | null> {
  const allowed = reportsFor(roles);
  const kind = allowed.find((k) => k === params.report) ?? allowed[0];
  if (!kind) return null;
  const terms = await listTerms(db);
  const current = terms.find((t) => t.is_current) ?? terms[0];
  const term = (REPORTS[kind].terms && terms.find((t) => t.id === params.term)) || current;
  const classes = term ? await classOptions(db, term.academic_year_id) : [];
  const section =
    REPORTS[kind].byClass && params.class && isUuid(params.class)
      ? classes.find((c) => c.id === params.class)
      : undefined;
  const from =
    kind === "attendance" && current && current.starts_on <= today
      ? current.starts_on
      : `${today.slice(0, 7)}-01`;
  return {
    kind,
    classes,
    terms,
    period: periodFrom(params, { from, to: today }),
    ...(term ? { term } : {}),
    ...(section ? { section } : {}),
  };
}

/** The request as an address, for the export links. */
export function reportQuery(r: ReportRequest): URLSearchParams {
  const { byClass, dates, terms } = REPORTS[r.kind];
  return new URLSearchParams({
    report: r.kind,
    ...(byClass && r.section ? { class: r.section.id } : {}),
    ...(terms && r.term ? { term: r.term.id } : {}),
    ...(dates ? r.period : {}),
  });
}

const num = (label: string) => ({ label, numeric: true });
const n = (value: number) => value.toLocaleString("en-US");
const rate = (part: number, all: number) =>
  all === 0 ? "-" : `${((part / all) * 100).toFixed(1)}%`;

export async function buildReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  switch (r.kind) {
    case "students":
      return studentsReport(db, r);
    case "attendance":
      return attendanceReport(db, r);
    case "grades":
      return gradesReport(db, r);
    case "balances":
      return balancesReport(db, r);
    case "received":
      return receivedReport(db, r);
  }
}

const activeStudents = (db: SchoolDb, section?: string) =>
  selectAll((from, to) =>
    db
      .from("student_directory")
      .select("id, student_number, first_name, middle_name, last_name, sex, section_id")
      .eq("status", "active")
      .match(section ? { section_id: section } : {})
      .order("last_name")
      .order("first_name")
      .order("id")
      .range(from, to),
  );

const fullName = (s: {
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
}) =>
  personName({
    first_name: s.first_name ?? "",
    middle_name: s.middle_name,
    last_name: s.last_name ?? "",
  });

async function studentsReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  const { section } = r;
  if (section) {
    const students = await selectAll((from, to) =>
      findStudents(db, {
        words: [],
        section: section.id,
        status: "active",
        sort: "name",
      }).range(from, to),
    );
    return {
      slug: "class-list",
      title: `Class list, ${section.label}`,
      subtitle: `${n(students.length)} students${r.term ? `, ${r.term.academic_years?.name ?? ""}` : ""}`,
      columns: ["Number", "Student", "Sex", "Date of birth", "Guardian", "Phone"].map((label) => ({
        label,
      })),
      rows: students.map((s) => {
        const guardian = mainGuardian(s.guardian);
        return [
          s.student_number ?? "",
          fullName(s),
          s.sex === "female" ? "Girl" : s.sex === "male" ? "Boy" : "",
          s.date_of_birth ? date(s.date_of_birth) : "",
          guardian?.name ?? "",
          guardian?.phone ?? "",
        ];
      }),
    };
  }
  const [students, teachers] = await Promise.all([
    activeStudents(db),
    db.rpc("members_with_role", { p_role: "teacher" }).then(rows),
  ]);
  const count = (id: string | null, sex?: string) =>
    students.filter((s) => (id === null || s.section_id === id) && (!sex || s.sex === sex)).length;
  return {
    slug: "students",
    title: "Students by class",
    subtitle: `Active students${r.term ? `, ${r.term.academic_years?.name ?? ""}` : ""}`,
    columns: [
      { label: "Class" },
      { label: "Class teacher" },
      num("Girls"),
      num("Boys"),
      num("Students"),
    ],
    rows: r.classes.map((c) => [
      c.label,
      teachers.find((t) => t.user_id === c.teacherId)?.display_name ?? "",
      n(count(c.id, "female")),
      n(count(c.id, "male")),
      n(count(c.id)),
    ]),
    total: ["Total", "", n(count(null, "female")), n(count(null, "male")), n(students.length)],
  };
}

type Marks = { present: number; late: number; absent: number; excused: number };

/** Present, late, absent, excused and the share of days in school. */
export function markCells(list: Marks[]): Cell[] {
  const sum = (key: keyof Marks) => list.reduce((total, m) => total + m[key], 0);
  const [present, late, absent, excused] = [
    sum("present"),
    sum("late"),
    sum("absent"),
    sum("excused"),
  ];
  return [
    n(present),
    n(late),
    n(absent),
    n(excused),
    rate(present + late, present + late + absent + excused),
  ];
}

async function attendanceReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  const { from, to } = r.period;
  const marks = await selectAll((first, last) =>
    db
      .rpc("attendance_by_student", {
        p_from: from,
        p_to: to,
        ...(r.section ? { p_section: r.section.id } : {}),
      })
      .order("last_name")
      .order("first_name")
      .order("student_id")
      .order("section_id")
      .range(first, last),
  );
  const columns = [num("Present"), num("Late"), num("Absent"), num("Excused"), num("In school")];
  const shared = {
    subtitle: `${date(from)} to ${date(to)}, one mark per student and school day`,
    total: marks.length > 0 ? markCells(marks) : undefined,
  };
  if (r.section) {
    return {
      ...shared,
      slug: "attendance-class",
      title: `Attendance, ${r.section.label}`,
      columns: [{ label: "Number" }, { label: "Student" }, ...columns],
      rows: marks.map((m) => [m.student_number, fullName(m), ...markCells([m])]),
      total: shared.total && ["Total", "", ...shared.total],
    };
  }
  return {
    ...shared,
    slug: "attendance",
    title: "Attendance by class",
    columns: [{ label: "Class" }, ...columns],
    rows: r.classes.flatMap((c) => {
      const list = marks.filter((m) => m.section_id === c.id);
      return list.length > 0 ? [[c.label, ...markCells(list)]] : [];
    }),
    total: shared.total && ["Total", ...shared.total],
  };
}

async function gradesReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  const label = r.term ? termLabel(r.term) : "";
  const subtitle = `${label}, averages of the published grades`;
  if (r.section && r.term) {
    const students = rows(
      await db.rpc("class_report", { p_section: r.section.id, p_term: r.term.id }),
    );
    return {
      slug: "grades-class",
      title: `Grades, ${r.section.label}`,
      subtitle,
      columns: [
        { label: "Number" },
        { label: "Student" },
        num("Subjects"),
        num("Below the pass mark"),
        num("Average"),
      ],
      rows: students.map((s) => [
        s.student_number,
        fullName(s),
        n(s.subjects),
        n(s.below),
        formatScore(s.average as number | null),
      ]),
    };
  }
  const averages = r.term ? rows(await db.rpc("averages_by_class", { p_term: r.term.id })) : [];
  return {
    slug: "grades",
    title: "Grades by class",
    subtitle,
    columns: [
      { label: "Class" },
      num("Students graded"),
      num("Passing every subject"),
      num("Below in a subject"),
      num("Average"),
    ],
    rows: r.classes.flatMap((c) => {
      const a = averages.find((x) => x.section_id === c.id);
      return a
        ? [[c.label, n(a.students), n(a.students - a.below), n(a.below), formatScore(a.average)]]
        : [];
    }),
  };
}

type Balance = {
  student_id: string | null;
  currency: string | null;
  billed_minor: number | null;
  paid_minor: number | null;
  balance_minor: number | null;
};

/** Paid and left to pay in each currency, US dollars first. */
export function balanceCells(list: Balance[], currencies: string[]): Cell[] {
  return currencies.flatMap((currency) => {
    const mine = list.filter((b) => b.currency === currency);
    const sum = (key: "paid_minor" | "balance_minor") =>
      mine.reduce((total, b) => total + (b[key] ?? 0), 0);
    return [
      { minor: sum("paid_minor"), currency },
      { minor: sum("balance_minor"), currency },
    ];
  });
}

async function balancesReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  const [students, all] = await Promise.all([
    activeStudents(db, r.section?.id),
    selectAll((from, to) =>
      db
        .from("student_balances")
        .select("student_id, currency, billed_minor, paid_minor, balance_minor")
        .order("student_id")
        .order("currency")
        .range(from, to),
    ),
  ]);
  const here = new Set(students.map((s) => s.id));
  const balances = all.filter((b) => here.has(b.student_id));
  const byStudent = new Map<string | null, Balance[]>();
  for (const b of balances) {
    byStudent.set(b.student_id, [...(byStudent.get(b.student_id) ?? []), b]);
  }
  const of = (id: string | null) => byStudent.get(id) ?? [];
  const owes = (id: string | null) => of(id).some((b) => (b.balance_minor ?? 0) > 0);
  const currencies = [...new Set(balances.map((b) => b.currency ?? "USD"))].sort().reverse();
  const columns = currencies.flatMap((c) => {
    const name = c === "USD" ? "US$" : c === "LRD" ? "L$" : c;
    return [num(`Paid, ${name}`), num(`Left to pay, ${name}`)];
  });
  const total = balances.length > 0 ? balanceCells(balances, currencies) : undefined;
  if (r.section) {
    const owing = students.filter((s) => owes(s.id));
    return {
      slug: "fees-owed-class",
      title: `Fees owed, ${r.section.label}`,
      subtitle: `${n(owing.length)} of ${n(students.length)} students owe something`,
      columns: [{ label: "Number" }, { label: "Student" }, ...columns],
      rows: owing.map((s) => [
        s.student_number ?? "",
        fullName(s),
        ...balanceCells(of(s.id), currencies),
      ]),
      total:
        owing.length > 0
          ? [
              "Total",
              "",
              ...balanceCells(
                owing.flatMap((s) => of(s.id)),
                currencies,
              ),
            ]
          : undefined,
    };
  }
  return {
    slug: "fees-owed",
    title: "Fees owed by class",
    subtitle: "Active students. Payments that wait for a check are not counted as paid",
    columns: [{ label: "Class" }, num("Students owing"), ...columns],
    rows: r.classes.map((c) => {
      const list = students.filter((s) => s.section_id === c.id);
      return [
        c.label,
        n(list.filter((s) => owes(s.id)).length),
        ...balanceCells(
          list.flatMap((s) => of(s.id)),
          currencies,
        ),
      ];
    }),
    total: total && ["Total", n(students.filter((s) => owes(s.id)).length), ...total],
  };
}

async function receivedReport(db: SchoolDb, r: ReportRequest): Promise<ReportTable> {
  const { from, to } = r.period;
  const payments = await selectAll((first, last) =>
    db
      .from("payments")
      .select("amount_minor, currency, method")
      .eq("status", "posted")
      .gte("received_at", `${from}T00:00:00Z`)
      .lte("received_at", `${to}T23:59:59.999Z`)
      .order("id")
      .range(first, last),
  );
  const currencies = [...new Set(payments.map((p) => p.currency))].sort().reverse();
  const methods = ["cash", "mobile_money", "bank", "other"];
  return {
    slug: "money-received",
    title: "Money received",
    subtitle: `${date(from)} to ${date(to)}. Voided payments and payments that wait for a check are left out`,
    columns: [{ label: "Currency" }, { label: "Paid by" }, num("Payments"), num("Received")],
    rows: currencies.flatMap((currency) => [
      ...methods.flatMap((method): Cell[][] => {
        const list = payments.filter((p) => p.currency === currency && p.method === method);
        const minor = list.reduce((sum, p) => sum + p.amount_minor, 0);
        return list.length > 0
          ? [[currency, methodLabel(method), n(list.length), { minor, currency }]]
          : [];
      }),
      [
        currency,
        "Total",
        n(payments.filter((p) => p.currency === currency).length),
        {
          minor: payments
            .filter((p) => p.currency === currency)
            .reduce((sum, p) => sum + p.amount_minor, 0),
          currency,
        },
      ],
    ]),
  };
}
