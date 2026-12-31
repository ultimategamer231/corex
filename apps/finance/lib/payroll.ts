import type { BusinessPaper } from "@corex/pdf/business-paper";
import { currencyInfo } from "@corex/core/money-any";
import { rows, selectAll } from "@corex/product/queries";
import { forInput } from "./amounts";
import type { Look } from "./document";
import { timeText } from "./hours";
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

/** What is not as usual about it: "Not taxed, the business keeps it". */
export const partNote = (c: {
  kind: string;
  taxable: boolean;
  in_shares: boolean;
  before_tax: boolean;
  handed_over: boolean;
}) =>
  (c.kind === "allowance"
    ? [c.taxable ? "" : W.partNotTaxed, c.in_shares ? "" : W.partNotInShares]
    : [c.before_tax ? W.partIsBefore : "", c.handed_over ? "" : W.partKept]
  )
    .filter(Boolean)
    .join(". ");

/** The same for the field somebody changes it in. */
export const partInput = (
  calc: string,
  value: number | string,
  currency: string,
  country: string,
) =>
  calc === "fixed" ? forInput(Math.round(Number(value)), currency, country) : String(Number(value));

/** The names of the months, January first. */
export const monthNames = (show: Show) =>
  Array.from({ length: 12 }, (_v, i) =>
    show.monthName(`2026-${String(i + 1).padStart(2, "0")}-01`),
  );

const LINE_ORDER = ["base", "allowance", "bonus", "share", "tax", "deduction", "loan", "employer"];

/** A payslip with its lines in the order people read them; null when it is not there. */
export async function loadSlip(db: FinanceDb, id: string) {
  const [slip, lines] = await Promise.all([
    db
      .from("payslips")
      .select(
        "currency, net_minor, employer_minor, minutes, hour_minor, rates, year_note, payroll_runs(id, period_month, status), employees(first_name, last_name, employee_number, position, payment_method, bank_or_wallet_ref, tax_number, social_number)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    db
      .from("payslip_lines")
      .select(
        "id, name, kind, amount_minor, counted_minor, table_currency, table_pay_minor, table_extra_minor, table_tax_minor",
      )
      .eq("payslip_id", id)
      .order("name")
      .order("id")
      .limit(1000)
      .then(rows),
  ]);
  if (!slip) return null;
  lines.sort((a, b) => LINE_ORDER.indexOf(a.kind) - LINE_ORDER.indexOf(b.kind));
  return { slip, lines };
}

/** The hours a payslip pays, and what one of them is worth. */
export const workedText = (
  slip: { minutes: number | null; hour_minor: number | null; currency: string },
  show: Show,
) =>
  slip.minutes === null
    ? null
    : W.workedAt(timeText(slip.minutes), show.money(slip.hour_minor ?? 0, slip.currency));

/** The usual salary and an advance have no name of their own. */
export const lineName = (l: { kind: string; name: string }) =>
  l.kind === "base" && l.name === "Base salary"
    ? P.salary
    : l.kind === "loan"
      ? l.name.startsWith("Loan")
        ? P.loanBack
        : P.advanceBack
      : l.name;

/** What the last payslip says about the year (FIN-98), in the currency of the tax. */
export type YearNote = {
  rule: string;
  currency: string;
  pay: number;
  due: number;
  kept: number;
  settled: boolean;
};

export type Slip = {
  currency: string;
  net: number;
  month: string;
  paid: boolean;
  /** "160 h at USD 3.00", for somebody who is paid by the hour. */
  worked: string | null;
  /** "1 USD = 190 LRD, 20 Jun 2026", when a tax is in another currency (FIN-97). */
  rates: string[];
  employee: {
    name: string;
    number: string;
    taxNumber: string | null;
    socialNumber: string | null;
    position: string | null;
    method: string;
    reference: string | null;
  };
  /** `note`: how it was worked out, in small letters. */
  lines: { name: string; kind: string; amount: number; note?: string | null }[];
  /** The year of somebody who leaves, one line for each tax. */
  year: string[];
};

/** A payslip on paper, from the lines saved when it was approved (FIN-06, FIN-51). */
export function slipPaper(
  slip: Slip,
  seller: { name: string; lines: string[]; logo: string | null; look: Look },
  show: Show,
): BusinessPaper {
  const month = show.month(slip.month);
  const { employee } = slip;
  const amount = (minor: number) => show.amount(minor, slip.currency);
  const table = (title: string, total: string, lines: Slip["lines"]) => ({
    columns: [
      { label: title, width: 4 },
      { label: `${P.amount}, ${slip.currency}`, numeric: true, width: 1.5 },
    ],
    rows: lines.map((l) => ({ cells: [lineName(l), amount(l.amount)], note: l.note })),
    foot: [total, amount(lines.reduce((sum, l) => sum + l.amount, 0))],
  });
  const of = (...kinds: string[]) => slip.lines.filter((l) => kinds.includes(l.kind));
  const taken = of("share", "tax", "deduction", "loan");
  const onTop = of("employer");
  const method = W.methods[employee.method as keyof typeof W.methods];
  const facts: [string, string | null][] = [
    [P.number, employee.number],
    [W.taxNumber, employee.taxNumber],
    [W.socialNumber, employee.socialNumber],
    [W.worked, slip.worked],
    [P.paidBy, method],
    [P.paidTo, employee.reference],
  ];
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
    facts: facts.flatMap(([label, value]) => (value ? [[label, value] as [string, string]] : [])),
    tables: [
      table(P.earned, P.totalEarned, of("base", "allowance", "bonus")),
      ...(taken.length > 0 ? [table(P.taken, P.totalTaken, taken)] : []),
      ...(onTop.length > 0 ? [table(P.onTop, P.totalOnTop, onTop)] : []),
    ],
    totals: [],
    box: { label: P.net, value: show.money(slip.net, slip.currency) },
    pay: null,
    mark: null,
    words: [...slip.rates.map((r) => `${P.rateLabel}: ${r}`), ...slip.year],
    foot: `${seller.name}  ·  ${P.title}, ${month}, ${employee.name}`,
    page: words.papers.page,
  };
}
