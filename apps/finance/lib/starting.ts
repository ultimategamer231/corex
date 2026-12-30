// Starting balances: what a person typed or brought in as a file becomes the two lists the
// database books (packages/db/finance/migrations/0005_everyday.sql, FIN-13). The screen and
// the server use the same rules. A file is only read as text, never run (FIN-29).
import { isAnyCurrency } from "@corex/core/money-any";
import { words } from "@/words";
import { minorOf } from "./amounts";

const E = words.starting.errors;

export type LineRow = {
  key: string;
  account: string;
  currency: string;
  debit: string;
  credit: string;
  /** In the main currency, for a balance in another one. */
  worth: string;
  /** What the file called it, when no account has that name. */
  unknown?: string;
};
export type OpenRow = {
  key: string;
  name: string;
  number: string;
  date: string;
  due: string;
  currency: string;
  amount: string;
};
/** `open`: invoices of customers. `bills`: those of suppliers. */
export type Draft = {
  lines: LineRow[];
  open: OpenRow[];
  bills: OpenRow[];
  /** What the open ones in another currency were worth, by worthKey(). */
  worths: Record<string, string>;
};
export type Owed = "open" | "bills";
export const worthKey = (what: Owed, currency: string) =>
  what === "open" ? currency : `bills_${currency}`;

export type StartingContext = {
  main: string;
  country: string;
  /** The first day of the books. */
  day: string;
  /** The account that holds what customers owe. */
  customers: string;
  /** The one that holds what the business owes suppliers. */
  suppliers: string;
};
export type BookLine = {
  account: string;
  currency: string;
  debit?: number;
  credit?: number;
  base?: number;
};
export type BookOpen = {
  name: string;
  number: string;
  date: string;
  due?: string;
  currency: string;
  amount: number;
};

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const nothing = (v: string) => !/[1-9]/.test(v);
export const emptyLine = (row: LineRow) =>
  !row.account && !row.unknown && nothing(row.debit) && nothing(row.credit);
export const emptyOpen = (row: OpenRow) =>
  !row.name.trim() && !row.number.trim() && nothing(row.amount);

/** What would be booked, what is still missing by row, and both sides in the main currency. */
export function startingWork(draft: Draft, c: StartingContext) {
  const problems = new Map<string, string>();
  const lines: BookLine[] = [];
  const amount = (typed: string, currency: string) => minorOf(typed, currency, c.country);
  let debit = 0;
  let credit = 0;
  for (const row of draft.lines) {
    if (emptyLine(row)) continue;
    const left = !nothing(row.debit);
    const say = (why: string) => problems.set(row.key, why);
    if (!row.account) say(E.account);
    else if (!isAnyCurrency(row.currency)) say(E.currency);
    else if (left === !nothing(row.credit)) say(E.oneSide);
    else {
      const minor = amount(left ? row.debit : row.credit, row.currency);
      const base = row.currency === c.main ? minor : amount(row.worth, c.main);
      if (minor === null) say(E.amount);
      else if (base === null) say(E.worth);
      else {
        lines.push({
          account: row.account,
          currency: row.currency,
          [left ? "debit" : "credit"]: minor,
          ...(row.currency === c.main ? {} : { base }),
        });
        if (left) debit += base;
        else credit += base;
      }
    }
  }
  function read(what: Owed) {
    const open: BookOpen[] = [];
    const owed = new Map<string, number>();
    for (const row of draft[what]) {
      if (emptyOpen(row)) continue;
      const say = (why: string) => problems.set(row.key, why);
      const minor = isAnyCurrency(row.currency) ? amount(row.amount, row.currency) : null;
      if (!row.name.trim()) say(what === "open" ? E.name : E.supplier);
      else if (!row.number.trim()) say(E.number);
      else if (!isDay(row.date) || row.date > c.day) say(E.date);
      else if (row.due && (!isDay(row.due) || row.due < row.date)) say(E.due);
      else if (!isAnyCurrency(row.currency)) say(E.currency);
      else if (minor === null) say(E.amount);
      else {
        open.push({
          name: row.name.trim(),
          number: row.number.trim(),
          date: row.date,
          ...(row.due ? { due: row.due } : {}),
          currency: row.currency,
          amount: minor,
        });
        owed.set(row.currency, (owed.get(row.currency) ?? 0) + minor);
      }
    }
    for (const [currency, minor] of owed) {
      const key = worthKey(what, currency);
      const base = currency === c.main ? minor : amount(draft.worths[key] ?? "", c.main);
      if (base === null) {
        problems.set(`worth_${key}`, E.worth);
        continue;
      }
      lines.push({
        account: what === "open" ? c.customers : c.suppliers,
        currency,
        [what === "open" ? "debit" : "credit"]: minor,
        ...(currency === c.main ? {} : { base }),
      });
      if (what === "open") debit += base;
      else credit += base;
    }
    return { list: open, owed };
  }
  const [open, bills] = [read("open"), read("bills")];
  return { lines, open, bills, problems, debit, credit };
}
