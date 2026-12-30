// Lists in pages of ten (FIN-94). The database counts all rows and gives one page, in an
// order that ends with something unique, so a row is never on two pages.

export const PAGE_ROWS = 10;

type Param = string | string[] | undefined;

/** The page asked for in the address: 1 or more. */
export function pageFrom(value: Param): number {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : 1;
}

/** The first and last row of a page for `range()`, counted from 0. */
export function rangeOf(page: number): [number, number] {
  return [(page - 1) * PAGE_ROWS, page * PAGE_ROWS - 1];
}

/** One page of a list that is already here, for example a short list with its own totals. */
export function pageOf<T>(all: readonly T[], page: number): T[] {
  const last = Math.max(1, Math.ceil(all.length / PAGE_ROWS));
  const [from, to] = rangeOf(Math.min(page, last));
  return all.slice(from, to + 1);
}

/** Which numbers the row of pages shows: the first, the last and those around this one. */
export function numbersFor(page: number, pages: number): (number | "gap")[] {
  const near = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...near].sort((a, b) => a - b);
  return sorted.flatMap((n, i) => {
    const before = sorted[i - 1];
    if (before === undefined || n - before === 1) return [n];
    return n - before === 2 ? [n - 1, n] : (["gap", n] as const);
  });
}
