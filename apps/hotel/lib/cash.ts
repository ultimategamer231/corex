// The notes in a cash box, and what a day brought in. Never both currencies together.
import type { Currency } from "@corex/core/money";

export const NOTES: Record<Currency, readonly number[]> = {
  USD: [100, 50, 20, 10, 5, 2, 1],
  LRD: [1000, 500, 100, 50, 20, 10, 5],
};

/** How many of each note, and coins in cents; the database accepts nothing else. */
export type NoteCounts = Record<Currency, Record<string, number>>;

export const worth = (counts: Record<string, number>): number =>
  Object.entries(counts).reduce(
    (sum, [note, n]) => sum + (note === "coins" ? n : Number(note) * 100 * n),
    0,
  );

/** Reads the fields "USD-100", "LRD-coins", ... of the form; null when one is not a number. */
export function readNotes(form: Record<string, unknown>): NoteCounts | null {
  const out: NoteCounts = { USD: {}, LRD: {} };
  for (const currency of ["USD", "LRD"] as const) {
    for (const note of [...NOTES[currency].map(String), "coins"]) {
      const value = form[`${currency}-${note}`];
      const text = typeof value === "string" ? value.trim() : "";
      if (text === "") continue;
      if (!/^\d{1,6}$/.test(text)) return null;
      if (Number(text) > 0) out[currency][note] = Number(text);
    }
  }
  return out;
}

export type Taking = { part: string; method: string; currency: string; amount_minor: number };

/** The sum of the parts that match, for one currency. */
export const takingOf = (
  list: readonly Taking[],
  currency: string,
  match: { part?: string; method?: string } = {},
): number =>
  list
    .filter(
      (t) =>
        t.currency === currency &&
        (!match.part || t.part === match.part) &&
        (!match.method || t.method === match.method),
    )
    .reduce((sum, t) => sum + t.amount_minor, 0);

export const MOVES = {
  payment: "Cash received",
  refund: "Refunds",
  correction: "Payments taken back",
  expense: "Expenses paid",
  put_in: "Put in the box",
  taken_out: "Taken out",
} as const;
export const moveName = (kind: string) => MOVES[kind as keyof typeof MOVES] ?? kind;

export const EXPENSES = {
  fuel: "Fuel",
  power: "Power",
  water: "Water",
  repairs: "Repairs",
  food: "Food and drinks",
  cleaning: "Cleaning",
  wages: "Wages",
  other: "Other",
} as const;
export type ExpenseKind = keyof typeof EXPENSES;
export const expenseName = (kind: string) => EXPENSES[kind as ExpenseKind] ?? kind;
