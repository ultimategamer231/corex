// The days a report is about: a choice such as "last quarter", or days somebody typed.
import type { Period } from "@corex/product/report-table";

export const PERIODS = [
  "this-month",
  "last-month",
  "this-quarter",
  "last-quarter",
  "this-year",
  "last-year",
  "twelve-months",
  "own",
] as const;
export type PeriodName = (typeof PERIODS)[number];

const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
const split = (day: string) => day.split("-").map(Number) as [number, number, number];

/** A real day like 2026-10-24, or undefined. */
export function realDay(value: string | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900") return undefined;
  const [y, m, d] = split(value);
  return iso(y, m, d) === value ? value : undefined;
}

/** The first day of the business year a day belongs to. */
export function yearStart(day: string, firstMonth: number): string {
  const [year, month] = split(day);
  return iso(month >= firstMonth ? year : year - 1, firstMonth, 1);
}

/** The last day of the month that starts `months` after the month of this day. */
export const monthEnd = (day: string, months = 0) => {
  const [year, month] = split(day);
  return iso(year, month + months + 1, 0);
};
export const monthStart = (day: string, months = 0) => {
  const [year, month] = split(day);
  return iso(year, month + months, 1);
};
export const dayBefore = (day: string) => {
  const [year, month, d] = split(day);
  return iso(year, month, d - 1);
};

/** The same day a year or month earlier; the last day of a month stays the last day. */
function earlier(day: string, months: number): string {
  if (day === monthEnd(day)) return monthEnd(day, -months);
  const [year, month, d] = split(day);
  const last = monthEnd(monthStart(day, -months));
  const wanted = iso(year, month - months, d);
  return wanted > last ? last : wanted;
}

/** A named period: this one up to today, an earlier one whole. */
export function namedPeriod(
  name: Exclude<PeriodName, "own">,
  today: string,
  firstMonth: number,
): Period {
  const [year, month] = split(today);
  // Quarters follow the business year.
  const quarter = iso(year, month - ((month - firstMonth + 12) % 3), 1);
  const first = yearStart(today, firstMonth);
  switch (name) {
    case "this-month":
      return { from: monthStart(today), to: today };
    case "last-month":
      return { from: monthStart(today, -1), to: monthEnd(today, -1) };
    case "this-quarter":
      return { from: quarter, to: today };
    case "last-quarter":
      return { from: monthStart(quarter, -3), to: dayBefore(quarter) };
    case "this-year":
      return { from: first, to: today };
    case "last-year":
      return { from: monthStart(first, -12), to: dayBefore(first) };
    case "twelve-months":
      return { from: monthStart(today, -11), to: today };
  }
}

/** What a period is compared with: the same time a year earlier, or as long just before. */
export function comparedWith(p: Period, how: "before" | "year"): Period {
  if (how === "year") return { from: earlier(p.from, 12), to: earlier(p.to, 12) };
  const [y1, m1, d1] = split(p.from);
  const [y2, m2] = split(p.to);
  const months = (y2 - y1) * 12 + m2 - m1 + 1;
  // Whole months, or a month that is still running, go back by months.
  if (d1 === 1) return { from: monthStart(p.from, -months), to: earlier(p.to, months) };
  const days = (Date.parse(p.to) - Date.parse(p.from)) / 86_400_000;
  const to = dayBefore(p.from);
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

/** The day a balance is compared with. */
export const comparedDay = (day: string, how: "before" | "year") =>
  how === "year" ? earlier(day, 12) : monthEnd(day, -1);
