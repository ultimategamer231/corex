// The copy of the books on a device: what the server sends (books_since), and how it is kept,
// month by month. Pure functions, the same in the browser and in the tests.

/** [account, value in the main currency (debit above zero), only billed, amount, currency] */
export type PackedLine = [number, number, 0 | 1, number?, string?];
/** [number, date, kind, what, memo, lines, lines on paid basis] */
export type PackedEntry = [
  number,
  string,
  string,
  string,
  string | null,
  PackedLine[],
  [number, number][]?,
];
export type PackedAccount = [id: string, code: string, name: string, type: string, section: string];
export type Answer = {
  last: number;
  currency: string;
  accounts: PackedAccount[];
  entries: PackedEntry[];
};

export type Basis = "billed" | "paid";
/** Month, then account: what it changed, on invoice basis and on paid basis. */
export type Totals = Record<string, Record<string, [billed: number, paid: number]>>;
export type Account = { code: string; name: string; type: string; section: string };
export type Overview = {
  last: number;
  currency: string;
  accounts: Record<string, Account>;
  totals: Totals;
};
/** The entries of one month, with the ids of the accounts, in the order they were booked. */
export type Month = PackedEntryById[];
export type PackedEntryById = {
  no: number;
  date: string;
  kind: string;
  what: string;
  memo: string | null;
  lines: [account: string, base: number, onlyBilled: 0 | 1, amount?: number, currency?: string][];
  paid?: [account: string, base: number][];
};

export const EMPTY: Overview = { last: 0, currency: "", accounts: {}, totals: {} };
export const monthOf = (date: string) => date.slice(0, 7);

const plus = (a: number, b: number): number => {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new Error("The amount is too large");
  return sum;
};

/**
 * Puts one answer of the server into the copy. Entries that are already there are left out, so
 * an answer that arrives twice changes nothing. Returns the new overview and what each month
 * gets in addition.
 */
export function addAnswer(
  old: Overview,
  answer: Answer,
): { overview: Overview; months: Map<string, Month> } {
  const accounts: Record<string, Account> = {};
  for (const [id, code, name, type, section] of answer.accounts)
    accounts[id] = { code, name, type, section };
  const totals: Totals = { ...old.totals };
  const months = new Map<string, Month>();
  const idOf = (n: number) => {
    const account = answer.accounts[n];
    if (!account) throw new Error("The answer names an account it does not have");
    return account[0];
  };
  let last = old.last;
  for (const [no, date, kind, what, memo, lines, paid] of answer.entries) {
    if (no <= last) continue;
    // The numbers have no gap, so a hole means that something is missing on the way.
    if (no !== last + 1) throw new Error(`Entry ${last + 1} is missing`);
    last = no;
    const month = monthOf(date);
    let part = months.get(month);
    if (!part) {
      part = [];
      months.set(month, part);
      totals[month] = { ...totals[month] };
    }
    const sums = totals[month] ?? {};
    const add = (account: string, billed: number, onPaid: number) => {
      const [b, p] = sums[account] ?? [0, 0];
      sums[account] = [plus(b, billed), plus(p, onPaid)];
    };
    const entry: PackedEntryById = {
      no,
      date,
      kind,
      what,
      memo,
      lines: lines.map(([n, base, only, ...rest]) => [idOf(n), base, only, ...rest]),
    };
    for (const [account, base, only] of entry.lines) add(account, base, only ? 0 : base);
    if (paid) {
      entry.paid = paid.map(([n, base]) => [idOf(n), base]);
      for (const [account, base] of entry.paid) add(account, 0, base);
    }
    part.push(entry);
  }
  return { overview: { last, currency: answer.currency, accounts, totals }, months };
}
