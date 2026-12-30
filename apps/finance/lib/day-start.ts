/** Minutes a time zone is ahead of UTC at a moment. */
function ahead(at: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const of = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const there = Date.UTC(of("year"), of("month") - 1, of("day"), of("hour"), of("minute"));
  return Math.round((there - at) / 60_000);
}

/** The moment a day starts where the business is; `later`: so many days after it. */
export function dayStart(day: string, timezone: string, later = 0): string {
  const utc = Date.parse(`${day}T00:00:00Z`) + later * 86_400_000;
  // Twice, for the day a clock is changed.
  const near = utc - ahead(utc, timezone) * 60_000;
  return new Date(utc - ahead(near, timezone) * 60_000).toISOString();
}

/** Whether a text from an address is a day of the calendar. */
export const isDay = (value: string | undefined): value is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") &&
  new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
