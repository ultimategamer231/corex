// Calendar days as text (YYYY-MM-DD), the way the database keeps nights. No time zones here:
// the hotel's own day comes from the database (`today()`).

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const isDay = (text: string | null | undefined): text is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(text ?? "") && !Number.isNaN(at(text ?? ""));

export function addDays(day: string, days: number): string {
  return new Date(at(day) + days * DAY).toISOString().slice(0, 10);
}

export const nightsBetween = (from: string, until: string) =>
  Math.round((at(until) - at(from)) / DAY);

/** Every day from `from`, `count` of them. */
export const dayRange = (from: string, count: number): string[] =>
  Array.from({ length: Math.max(0, count) }, (_, i) => addDays(from, i));

/** 0 is Sunday. */
export const weekday = (day: string) => new Date(at(day)).getUTCDay();

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (day: string) => f.format(new Date(at(day))).replace(",", "");
};
/** "Fri 15 Jan" */
export const shortDay = format({ weekday: "short", day: "numeric", month: "short" });
/** "Fri 15 January 2027" */
export const fullDay = format({
  weekday: "short",
  day: "numeric",
  month: "long",
  year: "numeric",
});
/** "Fri" */
export const dayName = format({ weekday: "short" });
/** "January 2027" */
export const monthYear = format({ month: "long", year: "numeric" });
export const dayNumber = (day: string) => Number(day.slice(8));

/** "14 to 27 January 2027", "28 January to 10 February 2027". */
export function rangeWords(from: string, until: string): string {
  const [a, b] = [monthYear(from), monthYear(until)];
  if (a === b) return `${dayNumber(from)} to ${dayNumber(until)} ${b}`;
  const start = from.slice(0, 4) === until.slice(0, 4) ? (a.split(" ")[0] ?? a) : a;
  return `${dayNumber(from)} ${start} to ${dayNumber(until)} ${b}`;
}

export const nightWords = (n: number) => (n === 1 ? "1 night" : `${n} nights`);

/** "Fri 15 to Sun 17 Jan, 2 nights"; day use is one day. */
export function stayWords(from: string, until: string, dayUse = false): string {
  if (dayUse) return `${shortDay(from)}, day use`;
  const same = from.slice(0, 7) === until.slice(0, 7);
  const start = same ? `${dayName(from)} ${dayNumber(from)}` : shortDay(from);
  return `${start} to ${shortDay(until)}, ${nightWords(nightsBetween(from, until))}`;
}
