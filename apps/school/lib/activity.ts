// The activity history in words: `activity_log` (packages/db/school/migrations/0012_activity.sql)
// returns what changed, this file says it in a sentence.
import { date, money } from "@corex/product/format";
import { MARK_LABEL } from "./attendance";
import { methodLabel } from "./payments";
import type { SchoolDb } from "./supabase";
import { ROLE_LABEL, type Role } from "./roles";

type Fields = Record<string, unknown>;

export type Change = {
  table: string;
  action: string;
  count: number;
  before: Fields | null;
  after: Fields | null;
  reason: string | null;
  student_id: string | null;
  student: string | null;
  class: string | null;
  subject: string | null;
  period: string | null;
};

export type Activity = {
  /** As the database wrote it, to the microsecond: also the place to continue from. */
  at: string;
  who: string;
  /** "submitted Grade 11 A Mathematics, Period 2 for approval" */
  what: string;
  /** The page of the record, where there is one. */
  href: string | null;
  reason: string | null;
  /** What was different, for one changed record. */
  details: { label: string; from: string; to: string }[];
};

/** What the page can be narrowed to, with the tables behind each. */
export const AREAS = {
  students: {
    label: "Students and admissions",
    tables: [
      "students",
      "guardians",
      "student_guardians",
      "student_papers",
      "student_placements",
      "admission_drafts",
      "promotions",
    ],
  },
  attendance: { label: "Attendance", tables: ["attendance"] },
  grades: { label: "Grades and remarks", tables: ["period_scores", "report_remarks"] },
  money: {
    label: "Fees and payments",
    tables: ["payment_checks", "payments", "invoices", "fee_structures"],
  },
  school: {
    label: "Announcements and calendar",
    tables: ["announcements", "calendar_events"],
  },
  setup: {
    label: "Classes, staff and settings",
    tables: [
      "memberships",
      "settings",
      "academic_years",
      "terms",
      "marking_periods",
      "grade_levels",
      "sections",
      "subjects",
      "section_subjects",
      "school_periods",
      "timetable_slots",
      "files",
    ],
  },
} as const satisfies Record<string, { label: string; tables: readonly string[] }>;
export type Area = keyof typeof AREAS;

/** When one step touches several tables, the first of these says what happened. */
const FIRST = [
  "payment_checks",
  "payments",
  "invoices",
  "period_scores",
  "report_remarks",
  "attendance",
  "promotions",
  "students",
  "guardians",
  "student_placements",
  "student_papers",
  "student_guardians",
  "admission_drafts",
  "memberships",
];

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;
const list = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** In one step, a new or approved record says more than the updates that go with it. */
const ACTIONS = ["create", "approve", "void", "delete"];

/** The change that says most about a step. */
export function mainChange(changes: Change[]): Change | undefined {
  const place = (order: string[], value: string) => {
    const i = order.indexOf(value);
    return i < 0 ? order.length : i;
  };
  return [...changes].sort(
    (a, b) =>
      place(FIRST, a.table) - place(FIRST, b.table) ||
      place(ACTIONS, a.action) - place(ACTIONS, b.action),
  )[0];
}

const VERB: Record<string, string> = {
  create: "added",
  update: "changed",
  delete: "removed",
  approve: "approved",
  void: "voided",
  view: "opened",
};

/** Tables whose sentence is only "added / changed / removed" and what it is. */
const THING: Record<string, { one: string; many: string }> = {
  announcements: { one: "the announcement", many: "announcements" },
  calendar_events: { one: "the calendar date", many: "calendar dates" },
  fee_structures: { one: "the fee", many: "fees" },
  academic_years: { one: "the school year", many: "school years" },
  terms: { one: "the semester", many: "semesters" },
  marking_periods: { one: "the period", many: "periods" },
  grade_levels: { one: "the level", many: "levels" },
  sections: { one: "the class", many: "classes" },
  subjects: { one: "the subject", many: "subjects" },
  school_periods: { one: "the lesson time", many: "lesson times" },
};

function gradesText(c: Change): string {
  const sheet =
    c.class && c.subject
      ? `${c.class} ${c.subject}${c.period ? `, ${c.period}` : ""}`
      : list(c.count, "grade");
  const from = text(c.before?.status);
  const to = text(c.after?.status);
  if (c.action === "approve" || to === "locked" || to === "approved") return `approved ${sheet}`;
  if (to === "submitted" && from !== "submitted") return `submitted ${sheet} for approval`;
  if (to === "draft" && from === "submitted") return `sent back ${sheet}`;
  if (to === "draft" && (from === "approved" || from === "locked")) return `reopened ${sheet}`;
  const grades = list(c.count, "grade");
  return `${c.action === "create" ? "entered" : c.action === "delete" ? "removed" : "changed"} ${grades}${c.class ? ` for ${sheet}` : ""}`;
}

function moneyText(c: Change): string {
  const r = c.after ?? c.before ?? {};
  const amount = money(r.amount_minor as number, text(r.currency) ?? "USD");
  const method = methodLabel(text(r.method)).toLowerCase();
  const payment = `a ${amount} ${method}${method === "other" || method === "cash" || method === "mobile money" ? " payment" : ""} for ${c.student ?? "a student"}`;
  if (c.table === "payments") {
    if (c.action === "void") return `voided ${payment}`;
    return `${c.action === "create" ? "recorded" : (VERB[c.action] ?? "changed")} ${payment}`;
  }
  const status = text(c.after?.status);
  if (c.action === "create" && status === "waiting") return `entered ${payment}, to be checked`;
  if (status === "confirmed") return `confirmed ${payment}`;
  if (status === "rejected") return `rejected ${payment}`;
  return `${VERB[c.action] ?? "changed"} ${payment}`;
}

function invoicesText(c: Change): string {
  if (c.count > 1)
    return `${c.action === "create" ? "created" : (VERB[c.action] ?? "changed")} ${list(c.count, "invoice")}`;
  const n = c.after?.number ?? c.before?.number;
  const which = typeof n === "number" ? `invoice INV-${String(n).padStart(6, "0")}` : "an invoice";
  return `${c.action === "create" ? "created" : (VERB[c.action] ?? "changed")} ${which}${c.student ? ` for ${c.student}` : ""}`;
}

function studentText(c: Change): string {
  const r = c.after ?? c.before ?? {};
  const name = [text(r.first_name), text(r.last_name)].filter(Boolean).join(" ") || "a student";
  if (c.count > 1) return `${VERB[c.action] ?? "changed"} ${list(c.count, "student")}`;
  if (c.action === "create") return `admitted ${name}`;
  if (c.action === "delete") return `removed ${name}`;
  if (c.after?.status !== c.before?.status)
    return `marked ${name} as ${text(c.after?.status) ?? "changed"}`;
  if (c.after?.photo_file_id !== c.before?.photo_file_id)
    return `${c.after?.photo_file_id ? "saved a new photo of" : "removed the photo of"} ${name}`;
  return `changed the record of ${name}`;
}

function memberText(c: Change): string {
  const r = c.after ?? c.before ?? {};
  const name = text(r.display_name) ?? "a member";
  const role = ROLE_LABEL.highschool[r.role as Role] as string | undefined;
  if (c.action === "login") return "signed in";
  if (c.action === "create") return `gave ${name} the role ${role ?? "of a member"}`;
  if (c.action === "delete") return `took the role ${role ?? "of a member"} from ${name}`;
  return `changed the account of ${name}`;
}

/** What someone did, as the rest of a sentence that starts with their name. */
export function sentence(c: Change): string {
  const r = c.after ?? c.before ?? {};
  const student = c.student ?? "a student";
  const verb = VERB[c.action] ?? "changed";
  switch (c.table) {
    case "period_scores":
      return gradesText(c);
    case "payments":
    case "payment_checks":
      return moneyText(c);
    case "invoices":
      return invoicesText(c);
    case "students":
      return studentText(c);
    case "memberships":
      return memberText(c);
    case "attendance": {
      const day = text(r.date);
      const for_ = `${c.class ? ` for ${c.class}` : ""}${day ? ` on ${date(day)}` : ""}`;
      if (c.action === "create") return `took attendance${for_}`;
      if (c.count === 1 && c.student)
        return `${verb} the attendance of ${c.student}${day ? ` on ${date(day)}` : ""}`;
      return `${verb} attendance${for_}`;
    }
    case "guardians": {
      const name = [text(r.first_name), text(r.last_name)].filter(Boolean).join(" ");
      return `${verb} the guardian ${name}`;
    }
    case "student_guardians":
      return c.action === "delete"
        ? `removed a guardian of ${student}`
        : `${c.action === "create" ? "added" : "changed"} a guardian of ${student}`;
    case "student_placements":
      if (c.count > 1) return `placed ${list(c.count, "student")} in classes`;
      return c.action === "delete"
        ? `took ${student} out of ${c.class ?? "the class"}`
        : `placed ${student} in ${c.class ?? "a class"}`;
    case "student_papers":
      return `${c.action === "delete" ? "unticked" : "ticked"} ${list(c.count, "paper")} received for ${student}`;
    case "admission_drafts":
      return (
        {
          create: "started an admission",
          delete: "finished or removed an unfinished admission",
        }[c.action] ?? "continued an admission"
      );
    case "promotions":
      return c.count > 1
        ? `decided the promotion of ${list(c.count, "student")}`
        : `decided the promotion of ${student}`;
    case "report_remarks":
      return c.count > 1
        ? `wrote ${list(c.count, "report card remark")}`
        : `${c.action === "create" ? "wrote" : verb} the report card remark for ${student}`;
    case "settings":
      return "changed the school settings";
    case "timetable_slots":
    case "section_subjects": {
      const what = c.table === "timetable_slots" ? "the timetable" : "the subjects";
      return `changed ${what}${c.class ? ` of ${c.class}` : ""}`;
    }
  }
  const thing = THING[c.table];
  if (!thing) return `${verb} ${list(c.count, "record")} (${c.table.replaceAll("_", " ")})`;
  if (c.count > 1) return `${verb} ${list(c.count, thing.one, thing.many)}`;
  const name = text(r.title) ?? text(r.name) ?? text(r.description);
  return `${verb} ${thing.one}${name ? ` "${name}"` : ""}`;
}

/** The fields worth showing when one record changed; ids and switches stay out. */
const FIELD: Record<string, string> = {
  first_name: "First name",
  middle_name: "Middle name",
  last_name: "Last name",
  display_name: "Name",
  date_of_birth: "Date of birth",
  sex: "Sex",
  nationality: "Nationality",
  address: "Address",
  phone: "Phone",
  whatsapp: "WhatsApp",
  email: "Email",
  relationship: "Relationship",
  previous_school: "Previous school",
  emergency_name: "Emergency contact",
  emergency_phone: "Emergency phone",
  status: "State",
  score: "Grade",
  remark: "Remark",
  decision: "Decision",
  title: "Title",
  name: "Name",
  body: "Text",
  note: "Note",
  starts_on: "From",
  ends_on: "To",
  starts_at: "Time",
  amount_minor: "Amount",
  org_name: "School name",
  room: "Room",
};

function shown(key: string, record: Fields, table: string): string {
  const value = record[key];
  if (value === null || value === undefined || value === "") return "empty";
  if (key === "amount_minor") return money(value as number, text(record.currency) ?? "USD");
  if (key === "status" && table === "attendance")
    return MARK_LABEL[value as keyof typeof MARK_LABEL] ?? String(value);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return date(value);
  const s = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
  return s.length > 160 ? `${s.slice(0, 160)}...` : s;
}

export function differences(c: Change): Activity["details"] {
  const { before, after } = c;
  if (c.count !== 1 || !before || !after) return [];
  return Object.entries(FIELD).flatMap(([key, label]) => {
    if (!(key in after) || before[key] === after[key]) return [];
    // Elsewhere the sentence already says it: "confirmed", "submitted", "marked as withdrawn".
    if (key === "status" && c.table !== "attendance") return [];
    return [{ label, from: shown(key, before, c.table), to: shown(key, after, c.table) }];
  });
}

function pageOf(c: Change): string | null {
  const id = text((c.after ?? {}).id);
  if (c.table === "period_scores" && c.after) {
    return `/grades/subject/${String(c.after.section_subject_id)}?period=${String(c.after.marking_period_id)}`;
  }
  if (c.table === "invoices" && id && c.count === 1) return `/fees/invoices/${id}`;
  if (c.table === "announcements") return "/announcements";
  if (c.table === "calendar_events") return "/calendar";
  if (c.student_id && (c.count === 1 || c.table === "payments")) return `/students/${c.student_id}`;
  return null;
}

type LogRow = {
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  /** `Change[]`, which the database can only describe as JSON. */
  changes: unknown;
};

/** A row of the log in words. Without an account, a change came from Corex or a script. */
export function describe(row: LogRow): Activity {
  const changes = (Array.isArray(row.changes) ? row.changes : []) as Change[];
  const main = mainChange(changes);
  return {
    at: row.at,
    who: row.actor_name ?? (row.actor_id ? "Someone who has left" : "The system"),
    what: main ? sentence(main) : "changed something",
    href: main ? pageOf(main) : null,
    reason: main
      ? (text(main.reason) ?? text(main.after?.sent_back_reason) ?? text(main.after?.reject_reason))
      : null,
    details: main ? differences(main) : [],
  };
}

export const PAGE = 40;

export type ActivityFilters = {
  from?: string;
  /** Older than this moment. */
  before?: string;
  person?: string;
  area?: Area | "sign-ins";
  student?: string;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Filters from the page's address; anything unknown is ignored. */
export function activityFilters(params: Record<string, string | undefined>): ActivityFilters & {
  to?: string;
} {
  const { from, to, before, person, area } = params;
  const isDay = (v?: string) => v !== undefined && DAY.test(v) && !Number.isNaN(Date.parse(v));
  return {
    ...(isDay(from) ? { from } : {}),
    ...(isDay(to) ? { to } : {}),
    ...(before && !Number.isNaN(Date.parse(before)) ? { before } : {}),
    ...(person && UUID.test(person) ? { person } : {}),
    ...(area === "sign-ins" || (area && Object.hasOwn(AREAS, area))
      ? { area: area as Area | "sign-ins" }
      : {}),
  };
}

/** A page of the log, and where the next one starts. */
export async function loadActivity(
  db: SchoolDb,
  f: ActivityFilters & { limit?: number } = {},
): Promise<{ entries: Activity[]; older: string | null }> {
  const limit = f.limit ?? PAGE;
  const { data, error } = await db.rpc("activity_log", {
    ...(f.from ? { p_from: f.from } : {}),
    ...(f.before ? { p_before: f.before } : {}),
    ...(f.person ? { p_actor: f.person } : {}),
    ...(f.area && f.area !== "sign-ins" ? { p_tables: [...AREAS[f.area].tables] } : {}),
    ...(f.student ? { p_student: f.student } : {}),
    p_sign_ins: f.area === "sign-ins",
    p_limit: limit + 1,
  });
  if (error) throw new Error(error.message);
  const page = data.slice(0, limit);
  return {
    entries: page.map(describe),
    older: data.length > limit ? (page.at(-1)?.at ?? null) : null,
  };
}
