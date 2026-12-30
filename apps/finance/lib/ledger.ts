// Months of a report (SPEC.md 9.4). What an entry does to the books is decided in the
// database (packages/db/finance/migrations).

/** "2026-10" for an ISO date. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Every month from `from` to `to` (inclusive), as "YYYY-MM". */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [year, month] = from.slice(0, 7).split("-").map(Number) as [number, number];
  const end = to.slice(0, 7);
  for (let guard = 0; guard < 600; guard++) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (key > end) break;
    out.push(key);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}
