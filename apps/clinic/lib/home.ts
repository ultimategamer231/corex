// Dates and shares for the dashboards.
import { shiftDay } from "./clinic";
import type { Period } from "@corex/product/report-table";

export const SHOW = { today: "Today", week: "This week", month: "This month" } as const;
export type Show = keyof typeof SHOW;

export const showOf = (value: string | undefined): Show =>
  value === "week" || value === "month" ? value : "today";

/** Monday 0 to Sunday 6. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** The days up to today: a week starts on Monday. */
export function showPeriod(show: Show, today: string): Period {
  if (show === "week") return { from: shiftDay(today, -weekday(today)), to: today };
  if (show === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: today, to: today };
}

const label = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(
    new Date(`${day}T12:00:00Z`),
  );

export type Column = { from: string; to: string; label: string };

/** What the visits chart shows: the last seven days, or the last eight weeks. */
export function chartColumns(show: Show, today: string): Column[] {
  if (show !== "month")
    return Array.from({ length: 7 }, (_, i) => {
      const day = shiftDay(today, i - 6);
      return {
        from: day,
        to: day,
        label: day === today ? "Today" : label(day, { weekday: "short", day: "numeric" }),
      };
    });
  const monday = shiftDay(today, -weekday(today));
  return Array.from({ length: 8 }, (_, i) => {
    const from = shiftDay(monday, (i - 7) * 7);
    return {
      from,
      to: i === 7 ? today : shiftDay(from, 6),
      label: i === 7 ? "Now" : label(from, { day: "numeric", month: "short" }),
    };
  });
}

/** What was billed, by kind of work (`billed_by_kind`). */
export const KINDS: Record<string, string> = {
  consultation: "Consultations",
  service: "Treatments and services",
  plan: "Treatment plans",
  lab: "Lab tests",
  medicine: "Medicines",
  night: "Nights in the wards",
  product: "Products",
  discount: "Discounts",
};

export type Billed = { kind: string; currency: string; amount_minor: number };
export type Share = {
  label: string;
  amounts: { currency: string; minor: number }[];
  /** 0 to 100, of the biggest. */
  share: number;
};

/**
 * One row for each kind of work, the biggest first. Currencies are never added together, so
 * the bars compare one of them: dollars, unless nothing was billed in dollars.
 */
export function shares(billed: Billed[]): { rows: Share[]; currency: string } {
  const currency = billed.some((b) => b.currency === "USD" && b.amount_minor > 0) ? "USD" : "LRD";
  const kinds = [...new Set(billed.map((b) => b.kind))];
  const of = (kind: string) =>
    billed.find((b) => b.kind === kind && b.currency === currency)?.amount_minor ?? 0;
  const top = Math.max(1, ...kinds.map(of));
  const rows = kinds
    // Discounts take something off, so they come last and have no bar.
    .sort((a, b) => Number(a === "discount") - Number(b === "discount") || of(b) - of(a))
    .map((kind) => ({
      label: KINDS[kind] ?? kind,
      amounts: billed
        .filter((b) => b.kind === kind)
        .sort((a, b) => b.currency.localeCompare(a.currency))
        .map((b) => ({ currency: b.currency, minor: b.amount_minor })),
      share: Math.max(0, (of(kind) / top) * 100),
    }));
  return { rows, currency };
}

/** Bills this old need somebody to call. */
export const OLD_BILL_DAYS = 30;
