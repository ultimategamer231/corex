// The hotel's clock without the server: the same sums as day_of() and at_time() in the
// database (0001_hotel.sql).

const MINUTE = 60_000;

/** What the clocks in the hotel show, as if it were UTC. */
function wallClock(at: Date, timezone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  );
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The hotel's day at this moment: before `dayStarts` it is still the evening before. */
export const dayOf = (at: Date, timezone: string, dayStarts: string): string =>
  new Date(wallClock(at, timezone) - minutesOf(dayStarts) * MINUTE).toISOString().slice(0, 10);

/** The moment when the hotel's clocks show this time on this day. */
export function atTime(day: string, time: string, timezone: string): Date {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minutesOf(time) * MINUTE;
  let at = wanted;
  // Twice, for the days on which the clocks change.
  for (let i = 0; i < 2; i++) at += wanted - wallClock(new Date(at), timezone);
  return new Date(at);
}
