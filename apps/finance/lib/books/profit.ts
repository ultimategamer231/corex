// Profit and loss on the device (FIN-39): the same figures as profit_by() on the server.
import { type Basis, type Month, monthOf, type Overview, type PackedEntryById } from "./copy";

export type ProfitRow = { account: string; type: "income" | "cost"; amount: number };

const lastDay = (month: string) => {
  const [y = 0, m = 1] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** The months whose entries are needed: only those the period begins or ends in the middle of. */
export function monthsToRead(book: Overview, from: string, to: string): string[] {
  return Object.keys(book.totals).filter((month) => {
    const [first, last] = [`${month}-01`, lastDay(month)];
    return first <= to && last >= from && (first < from || last > to);
  });
}

/**
 * `months` holds the entries of the months that monthsToRead() names, `waiting` the work of
 * this device that has not arrived yet.
 */
export function profit(
  book: Overview,
  months: ReadonlyMap<string, Month>,
  from: string,
  to: string,
  basis: Basis,
  waiting: readonly PackedEntryById[] = [],
): ProfitRow[] {
  const at = basis === "billed" ? 0 : 1;
  const sums = new Map<string, number>();
  const add = (account: string, base: number) => {
    sums.set(account, (sums.get(account) ?? 0) + base);
  };
  const addEntry = (entry: PackedEntryById) => {
    if (entry.date < from || entry.date > to) return;
    for (const [account, base, only] of entry.lines)
      if (basis === "billed" || !only) add(account, base);
    if (basis === "paid") for (const [account, base] of entry.paid ?? []) add(account, base);
  };
  const parts = new Set(monthsToRead(book, from, to));
  for (const [month, totals] of Object.entries(book.totals)) {
    if (month < monthOf(from) || month > monthOf(to)) continue;
    if (!parts.has(month)) {
      for (const [account, both] of Object.entries(totals)) add(account, both[at]);
      continue;
    }
    const entries = months.get(month);
    if (!entries) throw new Error(`The entries of ${month} are missing`);
    entries.forEach(addEntry);
  }
  waiting.forEach(addEntry);
  const rows: ProfitRow[] = [];
  for (const [account, sum] of sums) {
    const type = book.accounts[account]?.type;
    if (type !== "income" && type !== "cost") continue;
    // 0 - sum, so that nothing is never shown as "-0".
    rows.push({ account, type, amount: type === "income" ? 0 - sum : sum });
  }
  const code = (id: string) => book.accounts[id]?.code ?? "";
  return rows.sort(
    (a, b) =>
      (a.type === b.type ? 0 : a.type === "income" ? -1 : 1) ||
      code(a.account).localeCompare(code(b.account)),
  );
}
