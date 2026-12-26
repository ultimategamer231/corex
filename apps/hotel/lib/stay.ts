// What a guest chose on the booking page, in the page's address: days, people and room type.
import { addDays, isDay, nightsBetween } from "./days";

export type Stay = { from: string; until: string; adults: number; children: number };
export type StayParams = {
  from?: string;
  until?: string;
  adults?: string;
  children?: string;
  type?: string;
};

const count = (text: string | undefined, least: number, usual: number) => {
  const n = Number(text);
  return text && Number.isInteger(n) && n >= least && n <= 20 ? n : usual;
};

/** The stay in an address, or null when the days are missing or make no sense. */
export function stayFrom(p: StayParams): Stay | null {
  if (!isDay(p.from) || !isDay(p.until) || nightsBetween(p.from, p.until) < 1) return null;
  return {
    from: p.from,
    until: p.until,
    adults: count(p.adults, 1, 2),
    children: count(p.children, 0, 0),
  };
}

export const stayQuery = (stay: Stay, type?: string) =>
  new URLSearchParams({
    from: stay.from,
    until: stay.until,
    adults: String(stay.adults),
    children: String(stay.children),
    ...(type ? { type } : {}),
  }).toString();

export function peopleWords({ adults, children }: Pick<Stay, "adults" | "children">): string {
  const a = adults === 1 ? "1 adult" : `${adults} adults`;
  if (children === 0) return a;
  return `${a}, ${children === 1 ? "1 child" : `${children} children`}`;
}

/** The days of a month in weeks from Monday; null before the first and after the last. */
export function monthDays(month: string): (string | null)[] {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) days.push(day);
  while (days.length % 7) days.push(null);
  return days;
}

export const nextMonth = (month: string) => addDays(`${month}-01`, 31).slice(0, 7);
export const lastMonth = (month: string) => addDays(`${month}-01`, -1).slice(0, 7);

/**
 * What a tap on a day means: the first one is the day of arrival, the next one the day of
 * leaving; an earlier day starts again.
 */
export function tapDay(
  now: { from: string | null; until: string | null },
  day: string,
): { from: string; until: string | null } {
  if (!now.from || now.until || day <= now.from) return { from: day, until: null };
  return { from: now.from, until: day };
}

/** A calendar file for the guest's phone (RFC 5545). */
export function calendarFile(b: {
  id: string;
  title: string;
  from: string;
  until: string;
  text: string;
  place: string | null;
  stamp: Date;
}): string {
  const plain = (day: string) => day.replaceAll("-", "");
  const safe = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  // Lines may have 75 bytes; a longer one goes on in the next line after a space.
  const fold = (line: string) => line.replace(/(.{60})(?=.)/gu, "$1\r\n ");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Corex Digital Solutions//Corex Hotel//EN",
    "BEGIN:VEVENT",
    `UID:${b.id}@corex-hotel`,
    `DTSTAMP:${b.stamp.toISOString().replace(/[-:]|\.\d+/g, "")}`,
    `DTSTART;VALUE=DATE:${plain(b.from)}`,
    `DTEND;VALUE=DATE:${plain(b.until === b.from ? addDays(b.from, 1) : addDays(b.until, 1))}`,
    `SUMMARY:${safe(b.title)}`,
    `DESCRIPTION:${safe(b.text)}`,
    ...(b.place ? [`LOCATION:${safe(b.place)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
