// What an usher's phone knows and works out by itself, so checking in needs no internet.

export type Person = { id: string; code: string; name: string; departments: string | null };
export type DoorService = {
  id: string;
  name: string;
  date: string;
  /** "09:00" */
  time: string;
  members: number;
  guests: number;
  present: { id: string; at: string; mine: boolean }[];
  guestList: { id: string; name: string; at: string }[];
};

/** Letters without accents and case, so "Jose" finds "José". */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** People whose name has every typed word at the start of a word: "gr to" is Grace Toe. */
export function findPeople(people: Person[], text: string, limit = 8): Person[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: Person[] = [];
  for (const p of people) {
    const name = plain(p.name).split(/[\s'’-]+/);
    if (words.every((w) => name.some((n) => n.startsWith(w)))) found.push(p);
    if (found.length === limit) break;
  }
  return found;
}

/** "9:05 am" as minutes after midnight, in the church's time zone. */
export function minutesNow(now: Date, timezone: string): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(now)
    .split(":")
    .map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Ushers stand at the door this long before a service begins. */
const EARLY = 60;

/**
 * The service people are arriving for: the last one that began or begins within the hour,
 * otherwise the first of the day.
 */
export function serviceNow<T extends Pick<DoorService, "date" | "time">>(
  services: T[],
  today: string,
  minutes: number,
): T | null {
  const list = services
    .filter((s) => s.date === today)
    .toSorted((a, b) => a.time.localeCompare(b.time));
  const start = (s: T) => Number(s.time.slice(0, 2)) * 60 + Number(s.time.slice(3, 5));
  return list.findLast((s) => start(s) - EARLY <= minutes) ?? list[0] ?? null;
}

/** 09:42 as people say it: "9:42 am". */
export function clock(value: string | Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(value))
    .replace(/\s*([AP])M$/, (_, half: string) => ` ${half.toLowerCase()}m`);
}

/** "09:00:00" as "9:00 am". */
export const hour = (time: string) => clock(`1970-01-01T${time.slice(0, 5)}:00Z`, "UTC");

/** "Sunday 20 December" */
export function longDay(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(date));
}

/** "20 Dec" */
export function shortDay(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(date));
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
