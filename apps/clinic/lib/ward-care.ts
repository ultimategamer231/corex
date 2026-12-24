// Care in the ward (docs/clinic-plan.md, H8). The rules are in the database: a dose is ticked
// once, by a doctor or a nurse, for a patient in a bed (CLN-22). Here is what the screens show.
import { rows } from "@corex/product/queries";
import { dateOf, shiftDay, timeOf } from "./clinic";
import type { ClinicDb } from "./supabase";

export type ChartLine = {
  item_id: string;
  due_at: string | null;
  dose_id: string | null;
  given: boolean | null;
  reason: string | null;
  ticked_at: string | null;
  ticked_by_name: string | null;
  correction_reason: string | null;
};
export type DoseState = "given" | "not_given" | "due" | "soon" | "later";

const HOUR = 3_600_000;

/** A dose may be ticked from an hour before its time, as in the database. */
export function doseState(
  line: Pick<ChartLine, "due_at" | "given">,
  now: Date = new Date(),
): DoseState {
  if (line.given !== null) return line.given ? "given" : "not_given";
  const wait = Date.parse(line.due_at ?? "") - now.getTime();
  return wait <= 0 ? "due" : wait <= HOUR ? "soon" : "later";
}

/** Today's doses, and older ones that nobody ticked. Tomorrow is for tomorrow. */
export function linesToShow(
  lines: readonly ChartLine[],
  today: string,
  timezone: string,
  now: Date = new Date(),
): ChartLine[] {
  return lines.filter((l) => {
    const day = dateOf(l.due_at ?? l.ticked_at ?? now, timezone);
    const state = doseState(l, now);
    return day === today || state === "due" || state === "soon";
  });
}

/** "08:00", "yesterday 20:00" or "22 Dec 20:00". */
export function whenText(at: string, today: string, timezone: string): string {
  const day = dateOf(at, timezone);
  const time = timeOf(at, timezone);
  if (day === today) return time;
  if (day === shiftDay(today, -1)) return `yesterday ${time}`;
  if (day === shiftDay(today, 1)) return `tomorrow ${time}`;
  const text = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return `${text.format(new Date(`${day}T00:00:00Z`))} ${time}`;
}

/** Times to start from; the nurse or the doctor decides and saves them. */
const USUAL: Record<string, string> = {
  "once a day": "08:00",
  "morning and evening": "08:00, 20:00",
  "twice a day": "08:00, 20:00",
  "three times a day": "08:00, 14:00, 20:00",
  "four times a day": "06:00, 12:00, 18:00, 22:00",
  "every 4 hours": "02:00, 06:00, 10:00, 14:00, 18:00, 22:00",
  "every 6 hours": "00:00, 06:00, 12:00, 18:00",
  "every 8 hours": "06:00, 14:00, 22:00",
  "every 12 hours": "08:00, 20:00",
  "at night": "21:00",
  "before meals": "07:00, 12:00, 18:00",
};
export const usualTimes = (howOften: string): string => USUAL[howOften.trim().toLowerCase()] ?? "";

/** "8, 14:30" becomes ["08:00", "14:30"]; null when something is not a time. */
export function parseTimes(text: string): string[] | null {
  const times: string[] = [];
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(part);
    const [hour, minute] = [Number(m?.[1]), Number(m?.[2] ?? 0)];
    if (!m || hour > 23 || minute > 59) return null;
    times.push(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
  }
  return [...new Set(times)].sort();
}

/** The database answers "08:00:00". */
export const timesText = (times: readonly string[]) => times.map((t) => t.slice(0, 5)).join(", ");

export const VITALS_EVERY = [1, 2, 4, 6, 8, 12, 24] as const;
export const everyText = (hours: number | null): string =>
  hours === null ? "No fixed times" : hours === 1 ? "Every hour" : `Every ${hours} hours`;

export async function loadChart(db: ClinicDb, admission: string): Promise<ChartLine[]> {
  return rows(await db.rpc("medicine_chart", { p_admission_id: admission }));
}

export type WardDue = Awaited<ReturnType<typeof loadDue>>[number];
/** What is due for every patient in a bed; empty for reception. */
export const loadDue = async (db: ClinicDb) => rows(await db.rpc("ward_due"));

/** What the nurse does first for a patient, or null when nothing waits. */
export function nextToDo(
  d: WardDue,
  now: Date = new Date(),
): { text: string; at: string | null; late: boolean } | null {
  const past = (at: string | null) => at !== null && Date.parse(at) <= now.getTime();
  if (d.doses_due > 0)
    return {
      text: d.doses_due === 1 ? "Medicine due" : `${d.doses_due} medicines due`,
      at: d.first_due_at,
      late: true,
    };
  if (past(d.vitals_due_at)) return { text: "Check vital signs", at: d.vitals_due_at, late: true };
  if (d.no_times > 0) return { text: "Choose times", at: null, late: true };
  if (d.handover) return { text: "Read the hand-over", at: null, late: true };
  return null;
}

export type Summary = {
  id: string;
  version: number;
  what_it_was: string | null;
  what_was_done: string | null;
  at_home: string | null;
  come_back_on: string | null;
  come_back_to: string | null;
  correction_reason: string | null;
  written_by: string;
  signed_at: string | null;
};
/** Newest first. A nurse gets the signed ones only. */
export async function loadSummaries(db: ClinicDb, admission: string): Promise<Summary[]> {
  return rows(
    await db
      .from("stay_summaries")
      .select(
        "id, version, what_it_was, what_was_done, at_home, come_back_on, come_back_to, correction_reason, written_by, signed_at",
      )
      .eq("admission_id", admission)
      .order("version", { ascending: false }),
  );
}
