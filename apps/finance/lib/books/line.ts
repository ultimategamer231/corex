// The rules of a device that need no storage: its clock, its line of work, how long its copy
// stays, and how loudly it asks for the internet. Pure functions, tested in line.test.ts.
import type { Way, Wrap } from "./opening";

const DAY = 86_400_000;

export type Person = {
  name: string;
  /** The last place this person's work got in the line. */
  seq: number;
  /** Wrong tries to open the copy. Counted before the word is checked. */
  tries: number;
  wrap?: Wrap;
  /** A copy with reports needs more than six digits. */
  reports: boolean;
};
/** Which device this is. Nothing here says anything about the business. */
export type DeviceFile = {
  id: string;
  name: string;
  state: "asked" | "allowed" | "closed";
  series: string;
  numbers: "device" | "one";
  /** It gives the numbers of the one series that everybody has. */
  holds: boolean;
  /** The last number of its own series. */
  invoice: number;
  /** The last number of the one series; null while the server may be giving numbers itself. */
  single: number | null;
  keepDays: number;
  /** The right time minus the clock of the device, in milliseconds. */
  offset: number;
  /** The newest right time ever seen, so a clock that is put back gives nobody more days. */
  newest: number;
  /** When the server answered last, in right time. */
  heard: number;
  people: Record<string, Person>;
};

/** The right time, as well as a device without internet can know it. */
export const rightTime = (d: Pick<DeviceFile, "offset" | "newest">, clock: number): number =>
  Math.max(clock + d.offset, d.newest);

export const isOver = (d: DeviceFile, clock: number): boolean =>
  rightTime(d, clock) - d.heard > d.keepDays * DAY;

/** "warn" after two days without a contact, "file" after seven. */
export function silence(d: DeviceFile, clock: number): "fine" | "warn" | "file" {
  const days = (rightTime(d, clock) - d.heard) / DAY;
  return days >= 7 ? "file" : days >= 2 ? "warn" : "fine";
}

/** The day in the business, for a device whose clock may be wrong. */
export const dayIn = (timezone: string, time: number): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(time));

/** The next invoice number this device may give, or null when it gets one with internet. */
export function nextNumber(d: DeviceFile): { series: string; number: number } | null {
  if (d.numbers === "device") return { series: d.series, number: d.invoice + 1 };
  return d.holds && d.single !== null ? { series: "", number: d.single + 1 } : null;
}

export const inOrder = <T extends { seq: number }>(line: readonly T[]): T[] =>
  [...line].sort((a, b) => a.seq - b.seq);

/** New places from `first` on, in the same order. The server asked for that place. */
export const renumber = <T extends { seq: number }>(line: readonly T[], first: number): T[] =>
  inOrder(line).map((w, i) => ({ ...w, seq: first + i }));

export const wayFor = (person: Pick<Person, "reports">): Exclude<Way, "finger"> =>
  person.reports ? "password" : "pin";
