// Taxes and social security of salaries, and what an approved payroll owes (docs/finance-plan.md, F15).
import { rows, selectAll } from "@corex/product/queries";
import type { State } from "@/components/state";
import { words } from "@/words";
import type { FinanceDb } from "./supabase";
import type { Show } from "./show";

const W = words.payroll;
type Look = Parameters<typeof State>[0]["look"];

export type Step = { from: number; percent: number };
export type RuleKind = keyof typeof W.ruleKinds;
export type OwedKey = keyof typeof W.ruleOweds;

export type RuleVersion = {
  id: string;
  valid_from: string;
  currency: string;
  steps: Step[] | null;
  period: keyof typeof W.rulePeriods;
  way: keyof typeof W.ruleWays;
  year_first_month: number;
  settle_last: boolean;
  employee_percent: number;
  employer_percent: number;
  ceiling_minor: number | null;
  counts_on: keyof typeof W.ruleOns;
  lowers_tax: boolean;
  due_day: number | null;
  source: string | null;
};
export type Rule = {
  id: string;
  name: string;
  authority: string | null;
  kind: RuleKind;
  owed_key: OwedKey;
  active: boolean;
  /** The newest first. */
  versions: RuleVersion[];
};

/** Every rule with its rates. */
export async function loadRules(db: FinanceDb): Promise<Rule[]> {
  const list = await db
    .from("pay_rules")
    .select("id, name, authority, kind, owed_key, active, pay_rule_versions(*)")
    .order("name")
    .order("id")
    .limit(200)
    .then(rows);
  return list.map(({ pay_rule_versions, ...r }) => ({
    ...r,
    kind: r.kind as RuleKind,
    owed_key: r.owed_key as OwedKey,
    versions: pay_rule_versions
      .map((v) => ({ ...(v as unknown as RuleVersion), steps: v.steps as Step[] | null }))
      .sort((a, b) => b.valid_from.localeCompare(a.valid_from)),
  }));
}

/** The rate of a month: the last one that began. Before the first one, the first. */
export const versionOn = (rule: Rule, month: string) =>
  rule.versions.find((v) => v.valid_from <= month) ?? rule.versions.at(-1);

/** "4% employee, 6% employer", or "4 steps, up to 25%". */
export function rateShort(v: RuleVersion, show: Show): string {
  if (!v.steps)
    return W.ruleShort(show.figure(v.employee_percent), show.figure(v.employer_percent));
  return W.ruleStepsShort(v.steps.length, show.figure(v.steps.at(-1)?.percent ?? 0));
}

/** The first day of the tax year a month is in. */
export function yearStartOf(month: string, firstMonth: number): string {
  const [year = 0, m = 1] = month.split("-").map(Number);
  return `${m < firstMonth ? year - 1 : year}-${String(firstMonth).padStart(2, "0")}-01`;
}

export type RunRates = Record<
  string,
  { rate: number; divides: boolean; day: string; source: "hand" | "list" }
>;
/** "1 USD = 190 LRD, 20 Jun 2026" */
export function rateText(currency: string, main: string, r: RunRates[string], show: Show) {
  const [one, other] = r.divides ? [main, currency] : [currency, main];
  return `1 ${one} = ${show.figure(r.rate)} ${other}, ${show.day(r.day)}`;
}
/** "Rate: 1 USD = 190 LRD, saved rate of 20 Jun 2026" */
export function rateLine(currency: string, main: string, r: RunRates[string], show: Show) {
  const [one, other] = r.divides ? [main, currency] : [currency, main];
  return W.atRate(
    `1 ${one} = ${show.figure(r.rate)} ${other}`,
    r.source === "hand" ? W.rateHand : W.rateList(show.day(r.day)),
  );
}

/** What a payroll owes, as the pages show it. */
export async function loadDues(
  db: FinanceDb,
  by:
    | { run: string }
    | { id: string }
    | { rule: string; currency: string }
    | { component: string; currency: string },
) {
  const all = db
    .from("payroll_dues")
    .select("*, pay_rules(owed_key), payroll_runs(period_month)")
    .eq("status", "open")
    .order("kind")
    .order("name")
    .order("currency")
    .order("id")
    .limit(500);
  if ("run" in by) return all.eq("run_id", by.run).then(rows);
  if ("id" in by) return all.eq("id", by.id).then(rows);
  if ("rule" in by) return all.eq("rule_id", by.rule).eq("currency", by.currency).then(rows);
  return all.eq("component_id", by.component).eq("currency", by.currency).then(rows);
}
export type Due = Awaited<ReturnType<typeof loadDues>>[number];

export const openOfDue = (d: Pick<Due, "amount_minor" | "paid_minor">) =>
  Number(d.amount_minor) - Number(d.paid_minor);

/** Whether something is late, and the sign for it. */
export function dueState(
  d: Pick<Due, "amount_minor" | "paid_minor" | "due_on">,
  today: string,
): { look: Look; text: string } {
  const S = W.dueState;
  const open = openOfDue(d);
  if (open === 0) return { look: "done", text: S.paid };
  if (open < 0) return { look: "quiet", text: S.back };
  if (d.due_on && d.due_on < today) return { look: "wrong", text: S.late };
  if (d.due_on && (Date.parse(d.due_on) - Date.parse(today)) / 86_400_000 <= 7)
    return { look: "waits", text: S.soon };
  return { look: "waits", text: Number(d.paid_minor) > 0 ? S.part : S.open };
}

export type DueLine = {
  employee: string;
  name: string;
  /** The number the office knows them by. */
  number: string | null;
  counted: number | null;
  own: number;
  employer: number;
};
/** Who a debt is made of, one line for each employee (FIN-51). Empty for somebody who may not see it. */
export async function dueList(db: FinanceDb, d: Due): Promise<DueLine[]> {
  const found = await selectAll((from, to) => {
    const query = db
      .from("payslip_lines")
      .select(
        "id, kind, amount_minor, counted_minor, payslips!inner(payroll_run_id, currency, employees!inner(id, first_name, last_name, employee_number, tax_number, social_number))",
      )
      .eq("payslips.payroll_run_id", d.run_id)
      .eq("payslips.currency", d.currency)
      .order("id")
      .range(from, to);
    return d.rule_id
      ? query.eq("rule_id", d.rule_id)
      : query.eq("component_id", d.component_id ?? "").eq("kind", "deduction");
  });
  const key = d.pay_rules?.owed_key;
  const people = new Map<string, DueLine & { sort: string }>();
  for (const l of found) {
    const e = l.payslips.employees;
    const at = people.get(e.id) ?? {
      employee: e.id,
      sort: e.employee_number,
      name: `${e.first_name} ${e.last_name}`,
      number:
        key === "staff_tax_due"
          ? e.tax_number
          : key === "social_security_due"
            ? e.social_number
            : e.employee_number,
      counted: null,
      own: 0,
      employer: 0,
    };
    at.counted = l.counted_minor === null ? at.counted : Number(l.counted_minor);
    if (l.kind === "employer") at.employer += Number(l.amount_minor);
    else at.own += Number(l.amount_minor);
    people.set(e.id, at);
  }
  return [...people.values()]
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map(({ sort: _sort, ...line }) => line);
}
