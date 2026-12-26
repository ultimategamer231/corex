const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** "2026-12-28" as "28 December 2026". A day has no hour, so no time zone can move it. */
export function longDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  return year && date && name ? `${date} ${name} ${year}` : "";
}

/** "28 Dec 2026", for lists. */
export function shortDay(day: string): string {
  const [date, month, year] = longDay(day).split(" ");
  return date && month && year ? `${date} ${month.slice(0, 3)} ${year}` : "";
}

/** The day on the person's own clock. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
