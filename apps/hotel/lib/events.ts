// Events in the halls: their times on the clock of the hotel, their words and what they cost.
// The rules are in the database (0010_halls.sql); the price here is what the form shows
// before anything is saved.
import type { BadgeProps } from "@corex/ui/components/badge";
import { addDays, fullDay, shortDay } from "./days";

export type EventState = "booked" | "waiting" | "now" | "over" | "cancelled";
export const EVENT_LABEL: Record<EventState, string> = {
  booked: "Booked",
  waiting: "Waits for the deposit",
  now: "Now",
  over: "Over",
  cancelled: "Cancelled",
};

export type Times = {
  setup_from: string;
  starts_at: string;
  ends_at: string;
  clear_until: string;
};
/** A moment as the hotel sees it: "2027-01-16" and "12:00". */
export type Local = { day: string; time: string };

const formats = new Map<string, Intl.DateTimeFormat>();
export function localTime(at: string | Date, timezone: string): Local {
  let format = formats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(timezone, format);
  }
  const parts = Object.fromEntries(
    format.formatToParts(new Date(at)).map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}
/** The end of something: midnight belongs to the day before it. */
export function localEnd(at: string | Date, timezone: string): Local {
  const end = localTime(at, timezone);
  return end.time === "00:00" ? { day: addDays(end.day, -1), time: "24:00" } : end;
}

const dayWords = (day: string, today?: string) =>
  day === today
    ? "Today"
    : today && day === addDays(today, 1)
      ? "Tomorrow"
      : // Weddings are booked a year ahead.
        today && day.slice(0, 4) !== today.slice(0, 4)
        ? fullDay(day)
        : shortDay(day);

/**
 * "Today, 14:20", for a moment next to its time. Today is the day on the clock here: the
 * hotel's own day (`getToday`) is still yesterday at 04:00, and a message sent a minute ago
 * would be from "Tomorrow, 04:00". Without `now` the day is always written out.
 */
export function momentWords(at: string, timezone: string, now?: Date): string {
  const { day, time } = localTime(at, timezone);
  return `${dayWords(day, now && localTime(now, timezone).day)}, ${time}`;
}

/** "Sat 16 Jan, 12:00 to 24:00", "Tue 26 Jan, 09:00 to Wed 27 Jan, 17:00", "Today, ...". */
export function whenWords(from: string, until: string, timezone: string, today?: string): string {
  const a = localTime(from, timezone);
  const b = localEnd(until, timezone);
  return `${dayWords(a.day, today)}, ${a.time} to ${a.day === b.day ? "" : `${dayWords(b.day, today)}, `}${b.time}`;
}

export type Block<E> = {
  event: E;
  /** The hall is only blocked on this day; the event itself is on another one. */
  setup: boolean;
  time: string;
  /** Setting up and clearing on the day of the event. */
  blocked: string | null;
};

/** What a hall has on each day, in the order of the clock. */
export function blocksOf<E extends Times>(
  events: readonly E[],
  days: readonly string[],
  timezone: string,
): Map<string, Block<E>[]> {
  const list = new Map<string, Block<E>[]>(days.map((d) => [d, []]));
  const sorted = [...events].sort((a, b) => a.setup_from.localeCompare(b.setup_from));
  for (const event of sorted) {
    const setup = localTime(event.setup_from, timezone);
    const start = localTime(event.starts_at, timezone);
    const end = localEnd(event.ends_at, timezone);
    const clear = localEnd(event.clear_until, timezone);
    const on = (day: string, from: Local, until: Local) =>
      `${day > from.day ? "00:00" : from.time} to ${day < until.day ? "24:00" : until.time}`;
    for (const day of days) {
      if (day < setup.day || day > clear.day) continue;
      const itself = day >= start.day && day <= end.day;
      const all = on(day, setup, clear);
      const time = itself ? on(day, start, end) : all;
      list.get(day)?.push({
        event,
        setup: !itself,
        time,
        blocked: itself && all !== time ? all : null,
      });
    }
  }
  return list;
}

/** Half hours of a day, for choosing. Something can end at 24:00, but not start then. */
export const HALF_HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

const minutes = (at: Local) =>
  Date.parse(`${at.day}T00:00:00Z`) / 60_000 +
  Number(at.time.slice(0, 2)) * 60 +
  Number(at.time.slice(3));
export const isBefore = (a: Local, b: Local) => minutes(a) < minutes(b);

export type HallPrices = { hour: number | null; day: number | null; setup: number };
export type Chosen = { name: string; perGuest: boolean; price: number; count: number };
export type CostLine = { what: string; minor: number };

/** What the bill will say. The same sums as `price_event` in the database. */
export function eventCost(o: {
  by: "hour" | "day";
  prices: HallPrices;
  setup: Local;
  start: Local;
  end: Local;
  clear: Local;
  people: number;
  packages: readonly Chosen[];
}): CostLine[] {
  const length = minutes(o.end) - minutes(o.start);
  if (!(length > 0)) return [];
  const price = (o.by === "hour" ? o.prices.hour : o.prices.day) ?? 0;
  const lines: CostLine[] = [];
  if (o.by === "hour") {
    const hours = length / 60;
    lines.push({
      what: `Hall, ${hours} ${hours === 1 ? "hour" : "hours"}`,
      minor: Math.ceil(price * hours),
    });
  } else {
    const days = Math.ceil(length / 1440);
    lines.push({
      what: `Hall, ${days === 1 ? "a full day" : `${days} days`}`,
      minor: price * days,
    });
  }
  const apart = setupDays(o);
  if (apart > 0 && o.prices.setup > 0)
    lines.push({
      what: `Setting up and clearing, ${apart} ${apart === 1 ? "day" : "days"}`,
      minor: o.prices.setup * apart,
    });
  for (const p of o.packages)
    lines.push({
      what: p.perGuest
        ? `${p.name}, ${o.people} guests`
        : p.count > 1
          ? `${p.count} x ${p.name}`
          : p.name,
      minor: p.price * (p.perGuest ? o.people : p.count),
    });
  return lines;
}

const dayNumberOf = (at: Local) => Date.parse(`${at.day}T00:00:00Z`) / 86_400_000;
/** Days the hall is blocked besides the days of the event itself. */
export function setupDays(o: { setup: Local; start: Local; end: Local; clear: Local }): number {
  const last = (at: Local) => (at.time === "00:00" ? dayNumberOf(at) - 1 : dayNumberOf(at));
  return dayNumberOf(o.start) - dayNumberOf(o.setup) + last(o.clear) - last(o.end);
}

/** The hall first, then setting up, packages, and what was added by hand. */
export function inBillOrder<L extends { kind: string; what: string }>(lines: readonly L[]): L[] {
  const rank = (l: L) =>
    l.kind === "hall"
      ? l.what.includes(", setting up and clearing")
        ? 1
        : 0
      : l.kind === "package"
        ? 2
        : l.kind === "discount"
          ? 4
          : 3;
  return [...lines].sort((a, b) => rank(a) - rank(b));
}

/** The badge of an event in a list: its state, or what is still to pay. */
export function eventBadge(
  e: {
    state: string | null;
    company_id: string | null;
    pay_by: string | null;
    total_minor: number | null;
    paid_minor: number | null;
  },
  today: string,
  amount: (minor: number) => string,
): { text: string; variant: BadgeProps["variant"] } {
  const state = (e.state ?? "booked") as EventState;
  if (state === "cancelled") return { text: EVENT_LABEL.cancelled, variant: "danger" };
  if (state === "waiting") return { text: EVENT_LABEL.waiting, variant: "warning" };
  if (e.company_id) return { text: "Monthly invoice", variant: "neutral" };
  const left = (e.total_minor ?? 0) - (e.paid_minor ?? 0);
  if (left <= 0) return { text: "Paid", variant: "brand" };
  const by = e.pay_by;
  if (!by) return { text: `${amount(left)} to pay`, variant: "neutral" };
  const near = by <= addDays(today, 2);
  const when =
    by < today
      ? "overdue"
      : `due ${by <= addDays(today, 1) ? dayWords(by, today).toLowerCase() : dayWords(by, today)}`;
  return {
    text: `${amount(left)} ${when}`,
    variant: by < today ? "danger" : near ? "warning" : "neutral",
  };
}
