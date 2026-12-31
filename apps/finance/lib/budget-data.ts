import { todayIso } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import { type BudgetRow, budgetView, budgetYears, lastDayOf } from "./budgets";
import { getBusiness } from "./business";
import { loadCategories } from "./finance";
import { getSettings } from "./org";
import { yearStart } from "./report/period";
import type { FinanceDb } from "./supabase";

/** Everything the page and its Excel file show. */
export async function loadBudget(
  db: FinanceDb,
  query: { year?: string; show?: string; basis?: string },
) {
  const [business, settings, categories] = await Promise.all([
    getBusiness(),
    getSettings(),
    loadCategories(db),
  ]);
  const today = todayIso(settings.timezone);
  const firstMonth = business.year_first_month;
  const years = await budgetYears(db, { today, firstMonth, booksStart: business.books_start });
  const view = budgetView(query, years, { today, firstMonth, basis: business.report_basis });
  const to = lastDayOf(view, today);
  const figures = await selectAll((a, b) =>
    db
      .rpc(
        "budget_compare",
        { p_from: view.year, p_to: to, p_basis: view.basis },
        { count: "exact" },
      )
      .order("account_id")
      .range(a, b),
  );
  const names = new Map(categories.map((c) => [c.id, c]));
  const list = figures
    .flatMap((f): BudgetRow[] => {
      const c = names.get(f.account_id);
      return c
        ? [{ id: c.id, name: c.name, type: c.type, planned: f.planned, actual: f.actual }]
        : [];
    })
    .sort(
      (a, b) =>
        Math.max(b.planned, b.actual) - Math.max(a.planned, a.actual) ||
        a.name.localeCompare(b.name),
    );
  return {
    view,
    years,
    to,
    list,
    categories,
    main: business.main_currency,
    running: view.year === yearStart(today, firstMonth),
    planned: list.some((r) => r.planned > 0),
  };
}
