// The five steps of admitting a High School student. What is typed is kept as text in
// `admission_drafts` so the Registrar can stop halfway; a step is checked when moving on
// and all of them again before the student is admitted.
import { z } from "zod";
import type { Json } from "@corex/db/types/school";

export const STEPS = ["student", "guardians", "class", "papers", "review"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABEL: Record<Step, string> = {
  student: "Student",
  guardians: "Guardians",
  class: "Class",
  papers: "Papers",
  review: "Review",
};

/** Papers a school asks for (student_papers.paper). */
export const PAPERS = {
  birth_certificate: "Birth certificate",
  last_report_card: "Last report card",
  transfer_letter: "Transfer letter",
  health_record: "Health record",
  photos: "Passport photos",
} as const;
export type Paper = keyof typeof PAPERS;
export const PAPER_KEYS = Object.keys(PAPERS) as Paper[];

export const RELATIONSHIPS = [
  "Mother",
  "Father",
  "Aunt",
  "Uncle",
  "Grandmother",
  "Grandfather",
  "Sister",
  "Brother",
  "Guardian",
] as const;

export const MAX_GUARDIANS = 6;

const STUDENT_FIELDS = [
  "first_name",
  "middle_name",
  "last_name",
  "sex",
  "date_of_birth",
  "phone",
  "address",
  "nationality",
  "previous_school",
  "previous_grade",
] as const;
const EMERGENCY_FIELDS = ["emergency_name", "emergency_relationship", "emergency_phone"] as const;
const GUARDIAN_FIELDS = [
  "first_name",
  "last_name",
  "relationship",
  "phone",
  "whatsapp",
  "email",
] as const;

type StudentField = (typeof STUDENT_FIELDS)[number] | (typeof EMERGENCY_FIELDS)[number];
type GuardianField = (typeof GUARDIAN_FIELDS)[number];

/** `id` is set for a parent the school already knows; then only the name is kept to show. */
export type DraftGuardian = { id?: string } & Partial<Record<GuardianField, string>>;
export type Draft = {
  student: Partial<Record<StudentField, string>>;
  guardians: DraftGuardian[];
  section_id?: string;
  papers: Paper[];
};

/** Longest text kept in one box; the address may be longer. */
const MAX = 80;
const limit = (field: string) => (field === "address" ? 300 : field === "email" ? 200 : MAX);

const text = z.string().max(400).optional().catch(undefined);
const draftSchema = z.object({
  student: z.record(z.string(), text).catch({}),
  guardians: z.array(z.record(z.string(), text)).max(MAX_GUARDIANS).catch([]),
  section_id: z.uuid().optional().catch(undefined),
  papers: z.array(z.enum(PAPER_KEYS)).catch([]),
});

const pick = <F extends string>(from: Record<string, string | undefined>, fields: readonly F[]) => {
  const out: Partial<Record<F, string>> = {};
  for (const f of fields) if (from[f]) out[f] = from[f];
  return out;
};

/** A stored draft; anything unknown or damaged is left out. */
export function readDraft(data: Json | undefined): Draft {
  const parsed = draftSchema.safeParse(data);
  if (!parsed.success) return { student: {}, guardians: [], papers: [] };
  const d = parsed.data;
  return {
    student: pick(d.student, [...STUDENT_FIELDS, ...EMERGENCY_FIELDS]),
    guardians: d.guardians.map((g) => ({
      ...pick(g, GUARDIAN_FIELDS),
      ...(g.id && z.uuid().safeParse(g.id).success ? { id: g.id } : {}),
    })),
    ...(d.section_id ? { section_id: d.section_id } : {}),
    papers: d.papers,
  };
}

const typed = (raw: Record<string, unknown>, name: string, field: string): string => {
  const value = raw[name];
  return typeof value === "string" ? value.trim().slice(0, limit(field)) : "";
};

/** Puts one step's form into the draft. Guardian boxes are named `g0_first_name`, `g1_...`. */
export function applyStep(draft: Draft, step: Step, raw: Record<string, unknown>): Draft {
  const boxes = <F extends string>(fields: readonly F[], prefix = "") =>
    pick(Object.fromEntries(fields.map((f) => [f, typed(raw, `${prefix}${f}`, f)])), fields);
  switch (step) {
    case "student":
      return {
        ...draft,
        student: { ...pick(draft.student, EMERGENCY_FIELDS), ...boxes(STUDENT_FIELDS) },
      };
    case "guardians": {
      const guardians: DraftGuardian[] = [];
      for (let i = 0; i < MAX_GUARDIANS; i++) {
        const id = raw[`g${i}_id`];
        const values = boxes(GUARDIAN_FIELDS, `g${i}_`);
        if (typeof id === "string" && z.uuid().safeParse(id).success) {
          if (!guardians.some((g) => g.id === id)) guardians.push({ ...values, id });
        } else if (Object.keys(values).length > 0) guardians.push(values);
      }
      return {
        ...draft,
        student: { ...pick(draft.student, STUDENT_FIELDS), ...boxes(EMERGENCY_FIELDS) },
        guardians,
      };
    }
    case "class": {
      const { section_id: _old, ...rest } = draft;
      const id = raw.section_id;
      return typeof id === "string" && z.uuid().safeParse(id).success
        ? { ...rest, section_id: id }
        : rest;
    }
    case "papers": {
      const chosen = [raw.papers].flat();
      return { ...draft, papers: PAPER_KEYS.filter((p) => chosen.includes(p)) };
    }
    case "review":
      return draft;
  }
}

const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const isPhone = (value: string) => /^[+\d][\d\s()-]{5,}$/.test(value);

/** What still has to be filled in or corrected in a step, by the name of its box. */
export function stepErrors(draft: Draft, step: Step, today: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const s = draft.student;
  switch (step) {
    case "student":
      if (!s.first_name) errors.first_name = "Enter the first name";
      if (!s.last_name) errors.last_name = "Enter the last name";
      if (s.sex !== "female" && s.sex !== "male") errors.sex = "Choose girl or boy";
      if (!s.date_of_birth) errors.date_of_birth = "Enter the date of birth";
      else if (!isDate(s.date_of_birth)) errors.date_of_birth = "Enter a valid date";
      else if (s.date_of_birth >= today) errors.date_of_birth = "Enter a date in the past";
      if (s.phone && !isPhone(s.phone)) errors.phone = "Enter a valid phone number";
      break;
    case "guardians":
      if (draft.guardians.length === 0) {
        errors.g0_first_name = "Enter the first name";
        errors.g0_last_name = "Enter the last name";
        errors.g0_phone = "Enter a phone number";
      }
      draft.guardians.forEach((g, i) => {
        if (g.id) return;
        const at = (field: string) => `g${i}_${field}`;
        if (!g.first_name) errors[at("first_name")] = "Enter the first name";
        if (!g.last_name) errors[at("last_name")] = "Enter the last name";
        if (!g.phone && i === 0) errors[at("phone")] = "Enter a phone number";
        if (g.phone && !isPhone(g.phone)) errors[at("phone")] = "Enter a valid phone number";
        if (g.whatsapp && !isPhone(g.whatsapp))
          errors[at("whatsapp")] = "Enter a valid phone number";
        if (g.email && !z.email().safeParse(g.email).success)
          errors[at("email")] = "Enter a valid email address";
      });
      if (s.emergency_name && !s.emergency_phone) errors.emergency_phone = "Enter a phone number";
      if (s.emergency_phone && !isPhone(s.emergency_phone))
        errors.emergency_phone = "Enter a valid phone number";
      if (s.emergency_phone && !s.emergency_name) errors.emergency_name = "Enter a name";
      break;
    case "class":
      if (!draft.section_id) errors.section_id = "Choose a class";
      break;
    case "papers":
    case "review":
      break;
  }
  return errors;
}

/** The first step that is not finished, or null when the student can be admitted. */
export function firstUnfinished(draft: Draft, today: string): Step | null {
  return STEPS.find((s) => Object.keys(stepErrors(draft, s, today)).length > 0) ?? null;
}

export function draftName(draft: Draft): string {
  const { first_name, middle_name, last_name } = draft.student;
  return [first_name, middle_name, last_name].filter(Boolean).join(" ") || "No name yet";
}

/** Whole years from a date of birth to today, both YYYY-MM-DD. */
export function ageOn(birth: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  return today.slice(5) < birth.slice(5) ? years - 1 : years;
}

/** "Girl, 9 years", or null when neither is known. */
export function sexAndAge(
  sex: string | null | undefined,
  birth: string | null | undefined,
  today: string,
): string | null {
  const age = birth && isDate(birth) ? ageOn(birth, today) : null;
  const child = age === null || age < 18;
  const who =
    sex === "female"
      ? child
        ? "Girl"
        : "Female"
      : sex === "male"
        ? child
          ? "Boy"
          : "Male"
        : null;
  const years = age === null || age < 0 ? null : `${age} ${age === 1 ? "year" : "years"}`;
  return [who, years].filter(Boolean).join(", ") || null;
}
