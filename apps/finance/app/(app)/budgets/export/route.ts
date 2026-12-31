import { loadBudget } from "@/lib/budget-data";
import type { BudgetRow } from "@/lib/budgets";
import { getShow } from "@/lib/business";
import { requirePartPage } from "@/lib/part-page";
import { reportFile } from "@/lib/report/load";
import { money, type Row, type Sheet } from "@/lib/report/sheet";
import { words } from "@/words";

const W = words.budgets;

/** Planned beside real, as an Excel file (FIN-101). */
export async function GET(request: Request) {
  const { supabase } = await requirePartPage("budgets");
  const q = new URL(request.url).searchParams;
  const [{ list, view, to, main }, show] = await Promise.all([
    loadBudget(supabase, {
      year: q.get("year") ?? undefined,
      show: q.get("show") ?? undefined,
      basis: q.get("basis") ?? undefined,
    }),
    getShow(),
  ]);
  const line = (r: BudgetRow): Row => ({
    look: "line",
    cells: [r.name, money(r.planned), money(r.actual), money(r.planned - r.actual)],
  });
  const part = (type: BudgetRow["type"], title: string): Row[] => {
    const own = list.filter((r) => r.type === type);
    const sum = (key: "planned" | "actual") => own.reduce((s, r) => s + r[key], 0);
    return own.length === 0
      ? []
      : [
          { look: "head", cells: [title, null, null, null] },
          ...own.map(line),
          {
            look: "sum",
            cells: [
              words.kept.total,
              money(sum("planned")),
              money(sum("actual")),
              money(sum("planned") - sum("actual")),
            ],
          },
        ];
  };
  const result = (key: "planned" | "actual") =>
    list.reduce((s, r) => s + (r.type === "income" ? r[key] : -r[key]), 0);
  const sheet: Sheet = {
    slug: "budgets",
    title: W.title,
    when: words.reports.between(show.day(view.year), show.day(to)),
    how: `${main}, ${words.reports.basisAbout[view.basis]}`,
    currency: main,
    columns: [
      { label: W.category, kind: "text" },
      { label: W.planned, kind: "money" },
      { label: W.real, kind: "money" },
      { label: W.difference, kind: "money" },
    ],
    rows: [...part("income", W.income), ...part("cost", W.costs)],
    foot: [
      {
        look: "result",
        cells: [
          W.result,
          money(result("planned")),
          money(result("actual")),
          money(result("planned") - result("actual")),
        ],
      },
    ],
    list: false,
  };
  return reportFile(supabase, sheet, "xlsx", [view.year, to]);
}
