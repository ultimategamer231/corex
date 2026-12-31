// Budgets: what is planned for each category and month, beside what happened (FIN-101).
import type { YearChoice } from "@/components/budgets/choices";
import { loadYears } from "./closing";
import type { FinanceDb } from "./supabase";
import { monthEnd, monthStart, yearStart } from "./report/period";

const nameOf = (start: string) => {
  const year = start.slice(0, 4);
  return start.slice(5, 7) === "01" ? year : `${year}/${String(Number(year) + 1).slice(2)}`;
};

/** The years that can be planned: those in the books, this one and the next, the newest first. */
export async function budgetYears(
  db: FinanceDb,
  { today, firstMonth, booksStart }: { today: string; firstMonth: number; booksStart: string },
): Promise<YearChoice[]> {
  const now = yearStart(today, firstMonth);
  const known = (await loadYears(db, booksStart)).map((y) => ({
    start: y.starts_on,
    name: y.name,
  }));
  const more = [monthStart(now, 12), now]
    .filter((start) => !known.some((y) => y.start === start))
    .map((start) => ({ start, name: nameOf(start) }));
  return [...more, ...known].sort((a, b) => b.start.localeCompare(a.start));
}

export type BudgetView = { year: string; show: "year" | "sofar"; basis: "billed" | "paid" };

/** What the page shows for an address; without a choice, this year up to this month. */
export function budgetView(
  query: { year?: string; show?: string; basis?: string },
  years: readonly YearChoice[],
  { today, firstMonth, basis }: { today: string; firstMonth: number; basis: "billed" | "paid" },
): BudgetView {
  const now = yearStart(today, firstMonth);
  const year = years.find((y) => y.start.slice(0, 7) === query.year)?.start ?? now;
  return {
    year,
    show: year === now && query.show !== "year" ? "sofar" : "year",
    basis: query.basis === "paid" || query.basis === "billed" ? query.basis : basis,
  };
}

export const lastDayOf = ({ year, show }: BudgetView, today: string) =>
  show === "year" ? monthEnd(year, 11) : monthEnd(today);

export type BudgetRow = {
  id: string;
  name: string;
  type: "income" | "cost";
  planned: number;
  actual: number;
};

/** How a category stands against its plan, in words and good or bad. */
export function budgetState(r: Pick<BudgetRow, "type" | "planned" | "actual">): {
  kind: "noPlan" | "onPlan" | "left" | "over" | "short" | "more";
  amount: number;
} {
  const amount = Math.abs(r.planned - r.actual);
  if (r.planned === 0) return { kind: "noPlan", amount };
  if (amount === 0) return { kind: "onPlan", amount };
  const above = r.actual > r.planned;
  if (r.type === "cost") return { kind: above ? "over" : "left", amount };
  return { kind: above ? "more" : "short", amount };
}
