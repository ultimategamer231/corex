// The school calendar: months as weeks, and the dates in them.
import { addDays, isoWeekday } from "./home";

export const KINDS = {
  event: "Event",
  exam: "Exams",
  meeting: "Meeting",
  holiday: "Holiday",
  deadline: "Deadline",
} as const;
export type Kind = keyof typeof KINDS;

export type CalendarDate = {
  id: string;
  title: string;
  kind: string;
  starts_on: string;
  ends_on: string;
  starts_at: string | null;
  note: string | null;
};

/** "2026-12" when it is a month, else the month of `today`. */
export function monthOf(value: string | undefined, today: string): string {
  return value && /^20\d\d-(0[1-9]|1[0-2])$/.test(value) ? value : today.slice(0, 7);
}

export function moveMonth(month: string, by: number): string {
  const [year = 0, m = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The weeks of a month from Monday to Sunday, filled up with days of its neighbors. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const next = `${moveMonth(month, 1)}-01`;
  const weeks: string[][] = [];
  for (let day = addDays(first, 1 - isoWeekday(first)); day < next; day = addDays(day, 7))
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  return weeks;
}

/** What is on a day; long ones first, so they stay on one line through a week. */
export function onDay(dates: readonly CalendarDate[], day: string): CalendarDate[] {
  return dates
    .filter((d) => d.starts_on <= day && d.ends_on >= day)
    .sort(
      (a, b) =>
        a.starts_on.localeCompare(b.starts_on) ||
        (a.starts_at ?? "").localeCompare(b.starts_at ?? "") ||
        a.title.localeCompare(b.title),
    );
}
