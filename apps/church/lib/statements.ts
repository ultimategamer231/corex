// Giving statements (CHU-11, CHU-14): what each member gave between two dates. Two
// currencies stay two columns (CHU-07).
import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import type { Cell, Period, ReportTable } from "@corex/product/report-table";
import { paperDay } from "./certificates";
import type { Pledge } from "./spending";
import type { Database } from "./supabase";

export type StatementLine = Database["church"]["Functions"]["giving_statements"]["Returns"][number];
export type Sums = Record<Currency, number>;
export const COLUMNS = ["LRD", "USD"] as const satisfies readonly Currency[];

export type Statement = {
  id: string;
  name: string;
  number: string;
  rows: { type: string; sums: Sums }[];
  total: Sums;
};

const nothing = (): Sums => ({ LRD: 0, USD: 0 });

/** One for each member, by last name; the types in the church's own order. */
export function statements(lines: StatementLine[]): Statement[] {
  const found = new Map<string, Statement>();
  const sorted = [...lines].sort(
    (a, b) =>
      a.sorted.localeCompare(b.sorted) || a.number.localeCompare(b.number) || a.place - b.place,
  );
  for (const l of sorted) {
    const statement = found.get(l.member_id) ?? {
      id: l.member_id,
      name: l.name,
      number: l.number,
      rows: [],
      total: nothing(),
    };
    let row = statement.rows.find((r) => r.type === l.type);
    if (!row) statement.rows.push((row = { type: l.type, sums: nothing() }));
    const currency = l.currency as Currency;
    row.sums[currency] += l.amount_minor;
    statement.total[currency] += l.amount_minor;
    found.set(l.member_id, statement);
  }
  return [...found.values()];
}

/** "none" reads better than a zero on a paper about giving. */
export const amountsOf = (sums: Sums): string[] =>
  COLUMNS.map((c) => (sums[c] === 0 ? "none" : money(sums[c], c)));

/** "1 January to 23 December 2026" */
export function periodWords({ from, to }: Period): string {
  const [a, b] = [paperDay(from), paperDay(to)];
  if (from === to) return a;
  return `${from.slice(0, 4) === to.slice(0, 4) ? a.slice(0, -5) : a} to ${b}`;
}

/** Under the table. A promise is as it stands today, so only on a statement up to today. */
export function notesFor(
  pledges: Pick<
    Pledge,
    "campaign" | "finished" | "currency" | "promised" | "paid" | "left_minor"
  >[],
  period: Period,
  today: string,
  /** They also gave in a branch that is not on this statement. */
  elsewhere = false,
): string[] {
  return [
    ...(period.to >= today
      ? pledges
          .filter((p) => !p.finished)
          .map(
            (p) =>
              `${p.campaign} pledge: ${money(p.promised, p.currency)} promised, ${money(p.paid, p.currency)} paid, ${money(p.left_minor, p.currency)} left.`,
          )
      : []),
    "Payments still being checked are not included.",
    ...(elsewhere
      ? ["Gifts to another branch are not included. That branch gives its own statement."]
      : []),
  ];
}

/** Every statement in one table, for Excel. */
export function statementTable(list: Statement[], period: Period): ReportTable {
  const cells = (sums: Sums): Cell[] =>
    COLUMNS.map((c) => (sums[c] === 0 ? "" : { minor: sums[c], currency: c }));
  const total = nothing();
  for (const s of list) for (const c of COLUMNS) total[c] += s.total[c];
  return {
    slug: "giving-statements",
    title: "Giving statements",
    subtitle: periodWords(period),
    columns: [
      { label: "Member" },
      { label: "Number" },
      { label: "Type" },
      { label: "Liberian dollars", numeric: true },
      { label: "US dollars", numeric: true },
    ],
    rows: list.flatMap((s) => s.rows.map((r) => [s.name, s.number, r.type, ...cells(r.sums)])),
    total: ["Total", "", "", ...cells(total)],
  };
}
