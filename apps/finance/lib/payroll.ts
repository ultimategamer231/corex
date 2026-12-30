import type { BusinessPaper } from "@corex/pdf/business-paper";
import { currencyInfo } from "@corex/core/money-any";
import { selectAll } from "@corex/product/queries";
import { forInput } from "./amounts";
import type { Look } from "./document";
import type { FinanceDb } from "./supabase";
import type { Show } from "./show";
import { words } from "@/words";

const W = words.payroll;
const P = W.paper;

export type RunState = keyof typeof W.states;
export const RUN_LOOK = { draft: "quiet", approved: "waits", paid: "done" } as const;

/** What each payroll comes to, for everybody who reads the books (payroll_totals). */
export async function runTotals(db: FinanceDb, runs: { period_month: string }[]) {
  const months = runs.map((r) => r.period_month).sort();
  const [from, to] = [months[0], months.at(-1)];
  const all = from && to ? await payrollTotals(db, from, to) : [];
  return { of: (run: string) => all.filter((t) => t.run_id === run) };
}
export const payrollTotals = (db: FinanceDb, from: string, to: string) =>
  selectAll((first, last) =>
    db
      .rpc("payroll_totals", { p_from: from, p_to: to })
      .order("period_month")
      .order("run_id")
      .order("currency")
      .range(first, last),
  );

/** Net pay by currency, for months with salaries in more than one. */
export function totalsByCurrency(slips: { currency: string; net_minor: number | string }[]) {
  const totals = new Map<string, number>();
  for (const s of slips)
    totals.set(s.currency, (totals.get(s.currency) ?? 0) + Number(s.net_minor));
  return [...totals.entries()].sort();
}

/**
 * The currencies a salary can have. The usual amount of an allowance has no currency of its own,
 * so only currencies with as many decimals as the main one.
 */
export const payCurrencies = (used: string[], main: string) =>
  used.filter((c) => currencyInfo(c).decimals === currencyInfo(main).decimals);

/** An allowance or deduction as shown: an amount, or a percentage of the salary. */
export const partValue = (calc: string, value: number | string, currency: string, show: Show) =>
  calc === "fixed"
    ? show.amount(Math.round(Number(value)), currency)
    : W.percent(show.figure(value));

/** The same for the field somebody changes it in. */
export const partInput = (
  calc: string,
  value: number | string,
  currency: string,
  country: string,
) =>
  calc === "fixed" ? forInput(Math.round(Number(value)), currency, country) : String(Number(value));

export type Slip = {
  currency: string;
  net: number;
  month: string;
  paid: boolean;
  employee: {
    name: string;
    number: string;
    position: string | null;
    method: string;
    reference: string | null;
  };
  lines: { name: string; kind: "base" | "allowance" | "deduction"; amount: number }[];
};

/** A payslip on paper, from the lines saved when it was approved (FIN-06). */
export function slipPaper(
  slip: Slip,
  seller: { name: string; lines: string[]; logo: string | null; look: Look },
  show: Show,
): BusinessPaper {
  const month = show.month(slip.month);
  const { employee } = slip;
  const amount = (minor: number) => show.amount(minor, slip.currency);
  const table = (title: string, total: string, lines: Slip["lines"]) => ({
    title,
    columns: [
      { label: title, width: 4 },
      { label: `${P.amount}, ${slip.currency}`, numeric: true, width: 1.5 },
    ],
    rows: lines.map((l) => ({ cells: [l.kind === "base" ? P.salary : l.name, amount(l.amount)] })),
    foot: [total, amount(lines.reduce((sum, l) => sum + l.amount, 0))],
  });
  const taken = slip.lines.filter((l) => l.kind === "deduction");
  const method = W.methods[employee.method as keyof typeof W.methods];
  return {
    size: "A4",
    title: P.title,
    number: month,
    stamp: { text: slip.paid ? W.states.paid : W.states.approved, wrong: false },
    layout: seller.look.layout,
    color: seller.look.color,
    logo: seller.logo,
    seller: { name: seller.name, lines: seller.lines },
    buyer: {
      label: P.employee,
      name: employee.name,
      lines: employee.position ? [employee.position] : [],
    },
    facts: [
      [P.number, employee.number],
      [P.paidBy, method],
      ...(employee.reference ? [[P.paidTo, employee.reference] as [string, string]] : []),
    ],
    tables: [
      table(
        P.earned,
        P.totalEarned,
        slip.lines.filter((l) => l.kind !== "deduction"),
      ),
      ...(taken.length > 0 ? [table(P.taken, P.totalTaken, taken)] : []),
    ].map(({ title: _title, ...t }) => t),
    totals: [],
    box: { label: P.net, value: show.money(slip.net, slip.currency) },
    pay: null,
    mark: null,
    words: [],
    foot: `${seller.name}  ·  ${P.title}, ${month}, ${employee.name}`,
    page: words.papers.page,
  };
}
