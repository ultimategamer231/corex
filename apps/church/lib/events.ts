// Events and the services of every week, as one list of what is coming (C6).
import { WEEKDAYS } from "./door";
import { plusDays } from "./souls";

export const AUDIENCE = {
  everyone: "Everybody",
  department: "One department",
  people: "People you choose",
} as const;
export type Audience = keyof typeof AUDIENCE;

/** A row of `event_list()`. */
export type EventRow = {
  id: string;
  branch_id: string;
  name: string;
  event_date: string;
  starts_at: string;
  place: string | null;
  reading: string | null;
  note: string | null;
  audience: Audience;
  department_id: string | null;
  department: string | null;
  cancelled: boolean;
  expected: number;
  coming: number;
  not_coming: number;
};

export type WeeklyTime = {
  id: string;
  branch_id: string;
  name: string;
  weekday: number;
  starts_at: string;
};

const people = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

/** The words at the end of a line: "167 will come", or how many are asked. */
export function eventCount(e: EventRow): string {
  if (e.cancelled) return "Cancelled";
  if (e.coming > 0) return `${e.coming.toLocaleString("en-US")} will come`;
  return e.audience === "everyone" ? "No answers yet" : people(e.expected);
}

export const noAnswer = (e: EventRow) => Math.max(0, e.expected - e.coming - e.not_coming);

/** The days of a weekly service between two days, both included. */
export function weeklyDays(weekday: number, from: string, until: string): string[] {
  const ahead = (weekday - new Date(from).getUTCDay() + 7) % 7;
  const days: string[] = [];
  for (let day = plusDays(from, ahead); day <= until; day = plusDays(day, 7)) days.push(day);
  return days;
}

/** The weeks of a month from Monday to Sunday, filled up with days of its neighbors. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const start = plusDays(first, -((new Date(first).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  for (let day = start; day.slice(0, 7) <= month; day = plusDays(day, 7))
    weeks.push(Array.from({ length: 7 }, (_, i) => plusDays(day, i)));
  return weeks;
}

/** "Thursday" */
export const weekdayName = (day: string) => WEEKDAYS[new Date(day).getUTCDay()] ?? "";
