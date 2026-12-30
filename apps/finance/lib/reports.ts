// Reports (SPEC.md 9.4). Each builds one table that the screen, the PDF and the Excel
// export all render, so exports match on-screen totals for the same filters (FIN-08).
import type { Currency } from "@corex/core/money";
import { loadAccounts, loadCategories } from "./finance";
import { monthOf, monthsBetween } from "./ledger";
import { rows, selectAll } from "@corex/product/queries";
import type { Cell, MoneyCell, Period, ReportTable } from "@corex/product/report-table";
import type { FinanceDb } from "./supabase";

export const REPORTS = {
  summary: "Income and expense summary",
  categories: "Income and expenses by category",
  payroll: "Payroll summary",
  statement: "Account statement",
} as const;
export type ReportKind = keyof typeof REPORTS;

export type ProfitLine = {
  month: string | null;
  account_id: string | null;
  contact_id: string | null;
  type: "income" | "cost";
  amount: number;
};

/**
 * Income and costs of a period in the main currency, added up in the database by month,
 * category or customer. An invoice counts when its money came in ("paid", FIN-31).
 */
export async function profitBy(
  db: FinanceDb,
  period: Period,
  by: ("month" | "account" | "contact")[],
): Promise<ProfitLine[]> {
  const data = await selectAll((from, to) =>
    db
      .rpc("profit_by", { p_from: period.from, p_to: period.to, p_basis: "paid", p_by: by })
      .order("month")
      .order("type")
      .order("account_id")
      .order("contact_id")
      .range(from, to),
  );
  return data.map(({ amount_minor, ...line }) => ({
    ...line,
    type: line.type as ProfitLine["type"],
    amount: Number(amount_minor),
  }));
}

const money = (minor: number, currency: string): MoneyCell => ({ minor, currency });

const MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
/** "Oct 2026" for "2026-10". */
export const monthName = (month: string) => MONTH.format(new Date(`${month}-01T00:00:00Z`));
const periodText = (p: Period) => `${p.from} to ${p.to}`;

/** Income, expenses and net per month, in the base currency (cash basis). */
export async function summaryReport(
  db: FinanceDb,
  period: Period,
  base: Currency,
): Promise<ReportTable> {
  const lines = await profitBy(db, period, ["month"]);
  const months = new Map(
    monthsBetween(period.from, period.to).map((m) => [m, { income: 0, expense: 0 }]),
  );
  for (const l of lines) {
    const m = months.get(monthOf(l.month ?? ""));
    if (m) m[l.type === "income" ? "income" : "expense"] += l.amount;
  }
  let income = 0;
  let expense = 0;
  const body: Cell[][] = [...months.entries()].map(([month, t]) => {
    income += t.income;
    expense += t.expense;
    return [
      monthName(month),
      money(t.income, base),
      money(t.expense, base),
      money(t.income - t.expense, base),
    ];
  });
  return {
    slug: "income-expense-summary",
    title: `${REPORTS.summary} (cash basis)`,
    subtitle: `${periodText(period)}, in ${base} at the rate saved on each entry`,
    columns: [
      { label: "Month" },
      { label: "Income", numeric: true },
      { label: "Expenses", numeric: true },
      { label: "Net", numeric: true },
    ],
    rows: body,
    total: ["Total", money(income, base), money(expense, base), money(income - expense, base)],
  };
}

/** Income and expenses per category for the period, in the base currency. */
export async function categoryReport(
  db: FinanceDb,
  period: Period,
  base: Currency,
): Promise<ReportTable> {
  const [profit, categories] = await Promise.all([
    profitBy(db, period, ["account"]),
    loadCategories(db),
  ]);
  const totals = new Map(profit.map((l) => [l.account_id, l.amount]));
  const lines = categories
    .filter((c) => totals.has(c.id))
    .sort((a, b) => b.type.localeCompare(a.type) || a.name.localeCompare(b.name))
    .map((c) => ({ c, total: totals.get(c.id) ?? 0 }));
  const sum = (type: string) =>
    lines.filter((l) => l.c.type === type).reduce((s, l) => s + l.total, 0);
  return {
    slug: "income-expenses-by-category",
    title: REPORTS.categories,
    subtitle: `${periodText(period)}, in ${base}`,
    columns: [{ label: "Category" }, { label: "Type" }, { label: "Amount", numeric: true }],
    rows: lines.map((l) => [
      l.c.name,
      l.c.type === "income" ? "Income" : "Expense",
      money(l.total, base),
    ]),
    total: ["Net (income less expenses)", "", money(sum("income") - sum("cost"), base)],
  };
}

/** Approved and paid payroll runs in the period, per currency. */
export async function payrollReport(db: FinanceDb, period: Period): Promise<ReportTable> {
  const runs = rows(
    await db
      .from("payroll_runs")
      .select(
        "id, period_month, status, payslips(currency, gross_minor, total_deductions_minor, net_minor)",
      )
      .gte("period_month", `${period.from.slice(0, 7)}-01`)
      .lte("period_month", period.to)
      .neq("status", "draft")
      .order("period_month"),
  );
  const totals = new Map<string, { gross: number; deductions: number; net: number }>();
  const body: Cell[][] = [];
  for (const run of runs) {
    const byCurrency = new Map<
      string,
      { people: number; gross: number; deductions: number; net: number }
    >();
    for (const p of run.payslips) {
      const t = byCurrency.get(p.currency) ?? { people: 0, gross: 0, deductions: 0, net: 0 };
      t.people += 1;
      t.gross += Number(p.gross_minor);
      t.deductions += Number(p.total_deductions_minor);
      t.net += Number(p.net_minor);
      byCurrency.set(p.currency, t);
    }
    for (const [currency, t] of [...byCurrency.entries()].sort()) {
      body.push([
        monthName(run.period_month.slice(0, 7)),
        run.status === "paid" ? "Paid" : "Approved",
        String(t.people),
        money(t.gross, currency),
        money(t.deductions, currency),
        money(t.net, currency),
      ]);
      const sum = totals.get(currency) ?? { gross: 0, deductions: 0, net: 0 };
      sum.gross += t.gross;
      sum.deductions += t.deductions;
      sum.net += t.net;
      totals.set(currency, sum);
    }
  }
  const total = [...totals.entries()].sort();
  return {
    slug: "payroll-summary",
    title: REPORTS.payroll,
    subtitle: periodText(period),
    columns: [
      { label: "Month" },
      { label: "Status" },
      { label: "Payslips", numeric: true },
      { label: "Gross", numeric: true },
      { label: "Deductions", numeric: true },
      { label: "Net pay", numeric: true },
    ],
    rows: [
      ...body,
      ...total.map(([currency, t]): Cell[] => [
        `Total ${currency}`,
        "",
        "",
        money(t.gross, currency),
        money(t.deductions, currency),
        money(t.net, currency),
      ]),
    ],
  };
}

/** Opening balance, every entry with a running balance, and the closing balance. */
export async function statementReport(
  db: FinanceDb,
  accountId: string,
  period: Period,
): Promise<ReportTable | null> {
  const account = (await loadAccounts(db)).find((a) => a.id === accountId);
  if (!account) return null;
  // The balance runs on in the database; line 0 is what was there before the first day.
  const lines = await selectAll((a, b) =>
    db
      .rpc("account_statement", { p_account_id: accountId, p_from: period.from, p_to: period.to })
      .order("line")
      .range(a, b),
  );
  const opening = Number(lines[0]?.balance ?? 0);
  const balance = Number(lines.at(-1)?.balance ?? 0);
  const amount = (minor: number): Cell => (minor ? money(minor, account.currency) : "");
  const body: Cell[][] = lines.slice(1).map((l) => {
    const side =
      l.source_kind === "money_account"
        ? "Starting balance"
        : l.kind === "correction"
          ? `Cancelled: ${l.other_side ?? ""}`
          : l.other_side;
    return [
      l.entry_date,
      [[side, l.contact].filter(Boolean).join(", "), l.memo].filter(Boolean).join(": "),
      amount(Number(l.money_in)),
      amount(Number(l.money_out)),
      money(Number(l.balance), account.currency),
    ];
  });
  return {
    slug: `statement-${account.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title: `${REPORTS.statement}: ${account.name}`,
    subtitle: `${periodText(period)}, in ${account.currency}`,
    columns: [
      { label: "Date" },
      { label: "Description" },
      { label: "Money in", numeric: true },
      { label: "Money out", numeric: true },
      { label: "Balance", numeric: true },
    ],
    rows: [["", "Opening balance", "", "", money(opening, account.currency)], ...body],
    total: ["", "Closing balance", "", "", money(balance, account.currency)],
  };
}
