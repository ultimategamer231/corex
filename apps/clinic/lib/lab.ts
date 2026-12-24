// The lab (docs/clinic-plan.md, H4). The same rules as `send_lab_result` in the database, so
// the lab sees "Low" while typing; the database works it out again and keeps it.
import type { BadgeProps } from "@corex/ui/components/badge";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import type { ClinicDb, Database } from "./supabase";

export type FieldRow = {
  id: string;
  name: string;
  unit: string | null;
  kind: string;
  low: number | null;
  high: number | null;
  female_low: number | null;
  female_high: number | null;
  child_low: number | null;
  child_high: number | null;
  choices: string[] | null;
  normal_choice: string | null;
};
export const FIELD_COLUMNS =
  "id, name, unit, kind, low, high, female_low, female_high, child_low, child_high, choices, normal_choice";

export type Person = { sex: string | null; date_of_birth: string | null };
export type Range = { low: number | null; high: number | null };
export type Flag = "low" | "high" | "normal" | "abnormal" | null;

const CHILD_YEARS = 13;

/** The normal values for this patient on the day the test was asked for. */
export function normalRange(field: FieldRow, person: Person, askedAt: string): Range {
  const day = askedAt.slice(0, 10);
  const limit = `${Number(day.slice(0, 4)) - CHILD_YEARS}${day.slice(4)}`;
  if (person.date_of_birth && person.date_of_birth > limit)
    return { low: field.child_low, high: field.child_high };
  const own = field.female_low !== null || field.female_high !== null;
  if (!own) return { low: field.low, high: field.high };
  if (person.sex === "female") return { low: field.female_low, high: field.female_high };
  if (person.sex === "male") return { low: field.low, high: field.high };
  return { low: null, high: null };
}

/** "Normal 12 to 15.5", "Normal up to 5", or null when the lab wrote none. */
export function rangeText({ low, high }: Range): string | null {
  if (low !== null && high !== null) return `Normal ${low} to ${high}`;
  if (low !== null) return `Normal from ${low}`;
  if (high !== null) return `Normal up to ${high}`;
  return null;
}

export const isNumber = (value: string) => /^-?\d{1,8}(\.\d{1,4})?$/.test(value.trim());

export function flagOf(field: FieldRow, value: string, range: Range): Flag {
  const v = value.trim();
  if (!v) return null;
  if (field.kind === "choice")
    return !field.normal_choice ? null : v === field.normal_choice ? "normal" : "abnormal";
  if (field.kind !== "number" || !isNumber(v)) return null;
  if (range.low === null && range.high === null) return null;
  if (range.low !== null && Number(v) < range.low) return "low";
  if (range.high !== null && Number(v) > range.high) return "high";
  return "normal";
}

export const FLAG_TEXT = { low: "Low", high: "High", abnormal: "Not normal" } as const;

/** What was found, as it was sent. */
const findingsSchema = z.array(
  z.object({
    field: z.string().optional(),
    name: z.string(),
    unit: z.string().nullish(),
    value: z.string(),
    low: z.number().nullish(),
    high: z.number().nullish(),
    normal: z.string().nullish(),
    flag: z.enum(["low", "high", "normal", "abnormal"]).nullish(),
  }),
);
export type Finding = z.infer<typeof findingsSchema>[number];

export type LabResult = {
  id: string;
  request_id: string;
  version: number;
  findings: Finding[];
  abnormal: boolean;
  note: string | null;
  correction_reason: string | null;
  sent_at: string;
  sent_by_name: string | null;
  read_at: string | null;
  read_by_name: string | null;
};

/** What the paper and the screen say next to a value. */
export function normalText(f: Finding): string | null {
  return f.normal
    ? `Normal ${f.normal.toLowerCase()}`
    : rangeText({ low: f.low ?? null, high: f.high ?? null });
}

/** Every version of the results of these tests, newest first, by test. */
export async function loadResults(
  db: ClinicDb,
  requestIds: string[],
): Promise<Map<string, LabResult[]>> {
  const map = new Map<string, LabResult[]>();
  if (requestIds.length === 0) return map;
  for (const r of rows(await db.rpc("lab_results_of", { p_request_ids: requestIds })))
    map.set(r.request_id, [
      ...(map.get(r.request_id) ?? []),
      { ...r, findings: findingsSchema.parse(r.findings) },
    ]);
  return map;
}

export type LabRow = Awaited<ReturnType<typeof labList>>[number];

type ListArgs = Database["clinic"]["Functions"]["lab_list"]["Args"];

export async function labList(db: ClinicDb, args: ListArgs) {
  return rows(await db.rpc("lab_list", args));
}

type Look = {
  label: string;
  variant: BadgeProps["variant"];
  icon: "clock" | "wallet" | "urgent" | "check" | "alert" | "off";
};

/** One word for a test in the lab's list. An urgent one never waits for the cashier. */
export function labState(t: Pick<LabRow, "state" | "urgent" | "paid" | "abnormal">): Look {
  if (t.state === "stopped") return { label: "Taken off", variant: "neutral", icon: "off" };
  if (t.state === "sent")
    return t.abnormal
      ? { label: "Not normal", variant: "danger", icon: "alert" }
      : { label: "Sent", variant: "brand", icon: "check" };
  if (t.urgent) return { label: "Urgent", variant: "info", icon: "urgent" };
  return t.paid
    ? { label: "Paid", variant: "warning", icon: "clock" }
    : { label: "Pay first", variant: "danger", icon: "wallet" };
}

/** "Positive" for a test with one answer, else whether everything was normal. */
export function resultWord(result: Pick<LabResult, "findings" | "abnormal">): string {
  const [only, more] = result.findings;
  if (only && !more && only.value.length <= 24)
    return only.unit ? `${only.value} ${only.unit}` : only.value;
  if (result.abnormal) return "Not normal";
  return result.findings.some((f) => f.flag) ? "Normal" : "Ready";
}

// The list of tests ---------------------------------------------------------------------

const limit = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z.string().refine(isNumber, "Use numbers for the normal values").transform(Number).nullable(),
  );

const fieldSchema = z
  .object({
    name: z.string().trim().min(1, "Enter what is measured").max(80, "Use a shorter name"),
    unit: z.string().trim().max(20, "Use a shorter unit"),
    kind: z.enum(["number", "text", "choice"]),
    low: limit,
    high: limit,
    female_low: limit,
    female_high: limit,
    child_low: limit,
    child_high: limit,
    choices: z.string(),
    normal_choice: z.string(),
  })
  .transform((f, ctx) => {
    if (f.kind !== "number") {
      const choices = [
        ...new Set(
          f.choices
            .split("\n")
            .map((c) => c.trim())
            .filter(Boolean),
        ),
      ];
      if (f.kind === "text") return { name: f.name, kind: f.kind };
      if (choices.length < 2 || choices.length > 12)
        ctx.addIssue({ code: "custom", message: "Write 2 to 12 answers, one on each line" });
      return {
        name: f.name,
        kind: f.kind,
        choices,
        normal_choice: choices.includes(f.normal_choice) ? f.normal_choice : null,
      };
    }
    for (const [a, b] of [
      [f.low, f.high],
      [f.female_low, f.female_high],
      [f.child_low, f.child_high],
    ] as const)
      if (a !== null && b !== null && a > b)
        ctx.addIssue({ code: "custom", message: "The first normal value is above the second" });
    const { choices: _c, normal_choice: _n, ...rest } = f;
    return { ...rest, unit: f.unit || null };
  });

export type DraftField = z.input<typeof fieldSchema>;

/** What the page sends: the rows as they were typed. The first problem names its row. */
export function parseFields(
  json: string,
): { fields: z.output<typeof fieldSchema>[] } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { error: "Open the page again and repeat the change." };
  }
  const parsed = z.array(fieldSchema).max(40, "At most 40 rows").safeParse(raw);
  if (parsed.success) return { fields: parsed.data };
  const issue = parsed.error.issues[0];
  const row = typeof issue?.path[0] === "number" ? `Row ${issue.path[0] + 1}: ` : "";
  return { error: `${row}${issue?.message ?? "Check the rows"}.` };
}

const text = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function draftOf(
  f: Partial<Omit<FieldRow, "id">> & { name: string; kind: string },
): DraftField {
  return {
    name: f.name,
    unit: f.unit ?? "",
    kind: f.kind === "number" || f.kind === "choice" ? f.kind : "text",
    low: text(f.low),
    high: text(f.high),
    female_low: text(f.female_low),
    female_high: text(f.female_high),
    child_low: text(f.child_low),
    child_high: text(f.child_high),
    choices: (f.choices ?? []).join("\n"),
    normal_choice: f.normal_choice ?? "",
  };
}
