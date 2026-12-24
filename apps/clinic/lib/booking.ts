// Online booking (docs/clinic-plan.md, H6): what the patient's pages and the staff's pages share.
// Free of server-only imports.
import { formatPhone, phoneE164 } from "@corex/core/phone";
import { isoDate, requiredText, uuid } from "@corex/product/fields";
import { longDay } from "@corex/product/format";
import { z } from "zod";
import { dateOf, shiftDay, timeOf } from "./clinic";

/** "B-1042", as reception asks for it. */
export const bookingNo = (n: number | string) => `B-${n}`;

/** One way of writing a number, however it was typed, so two can be compared at a glance. */
export const phoneText = (phone: string | null) => formatPhone(phoneE164(phone) ?? phone);

/** "10:00 am" from "10:00": how people here say the time. */
export function clock(time: string): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "Monday 28 December, 10:00 am". */
export const dayAndTime = (at: string, timezone: string) =>
  `${longDay(dateOf(at, timezone))}, ${clock(timeOf(at, timezone))}`;

/** The day in a page's address, or null for anything that is not a real day. */
export function dayFrom(value: string | undefined): string | null {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value ?? "")) return null;
  const at = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== value ? null : value;
}

export type DayChoice = { day: string; weekday: string; number: number; free: boolean };

/** `count` days from `first`; a day without a free time is shown crossed out. */
export function dayChoices(first: string, count: number, free: readonly string[]): DayChoice[] {
  const open = new Set(free);
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const day = shiftDay(first, i);
    return {
      day,
      weekday: new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
        timeZone: "UTC",
        weekday: "short",
      }),
      number: Number(day.slice(8)),
      free: open.has(day),
    };
  });
}

/** Which picture a service gets, from its name. */
export function serviceKind(name: string): "baby" | "tooth" | "movement" | "eye" | "doctor" {
  if (/pregnan|antenatal|matern|baby|child|postnatal|midwife/i.test(name)) return "baby";
  if (/dent|tooth|teeth/i.test(name)) return "tooth";
  if (/physio|pain|injur|massage|rehab/i.test(name)) return "movement";
  if (/\beyes?\b|vision|optic/i.test(name)) return "eye";
  return "doctor";
}

/** "2 fields" of a full name for the patient's record: everything but the last word first. */
export function splitName(full: string): { first: string; last: string } {
  const words = full.trim().split(/\s+/);
  const last = words.length > 1 ? (words.pop() ?? "") : "";
  return { first: words.join(" "), last };
}

const reference = requiredText("the reference of your payment", 60).refine(
  (v) => /[a-z0-9]/i.test(v),
  "Enter the reference of your payment",
);

/** An instant from the page's own list of times. */
const instant = z.iso.datetime({ offset: true, error: "Choose a time" });
const doctor = z.union([z.uuid(), z.literal("")]).optional();

/** What a patient types to book; the database checks everything again. */
export const bookingSchema = z.object({
  service: uuid("what you need"),
  doctor: doctor.transform((v) => v || null),
  at: instant,
  full_name: requiredText("your full name", 120).refine(
    (v) => v.length >= 2,
    "Enter your full name",
  ),
  phone: z.string({ error: "Enter your phone number" }).transform((v, ctx) => {
    const number = phoneE164(v);
    if (number) return number;
    ctx.addIssue({ code: "custom", message: "Enter a phone number like 0770 001 234" });
    return z.NEVER;
  }),
  date_of_birth: z
    .union([z.literal(""), isoDate("the date of birth")])
    .optional()
    .transform((v) => v || null),
});
/** Only while the center asks for a deposit. */
export const referenceSchema = z.object({ reference });

export const moveSchema = z.object({
  booking: uuid("a booking"),
  doctor: doctor.transform((v) => v || null),
  at: instant,
});

/**
 * The words of a reminder: when and where, never why somebody comes. A name comes from anybody
 * who books, so only a word of letters is repeated: never an address or a number.
 */
export function reminderText(
  row: { name: string; starts_at: string },
  center: { orgName: string; phone: string | null; timezone: string },
): string {
  const word = row.name.trim().split(/\s+/)[0] ?? "";
  const first = /^\p{L}[\p{L}\p{M}'’-]{0,29}$/u.test(word) ? ` ${word}` : "";
  const call = center.phone ? ` please call ${center.phone}.` : " please tell us.";
  return `Hello${first}, this is ${center.orgName}. You have an appointment on ${dayAndTime(row.starts_at, center.timezone)}. If you cannot come,${call}`;
}

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** "Monday to Friday, Sunday" from [1, 2, 3, 4, 5, 7]. */
export function daysText(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const d of sorted) {
    const run = runs.at(-1);
    if (run && run.at(-1) === d - 1) run.push(d);
    else runs.push([d]);
  }
  const name = (d: number | undefined) => WEEKDAYS[(d ?? 1) - 1] ?? "";
  return runs
    .flatMap((run) =>
      run.length > 2 ? [`${name(run[0])} to ${name(run.at(-1))}`] : run.map((d) => name(d)),
    )
    .join(", ");
}

export const DEPOSIT_STATUS = {
  waiting: { label: "To check", variant: "warning" },
  confirmed: { label: "Received", variant: "brand" },
  not_found: { label: "Not found", variant: "danger" },
} as const;

export function depositStatus(status: string) {
  return DEPOSIT_STATUS[status as keyof typeof DEPOSIT_STATUS] ?? DEPOSIT_STATUS.waiting;
}
