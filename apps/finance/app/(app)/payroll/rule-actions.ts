"use server";

import type { Json } from "@corex/db/types/finance";
import { isAnyCurrency } from "@corex/core/money-any";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { COUNTRY_STARTS } from "@/content/countries";
import { ActionError, formObject, must, optionalText, runAction, uuid } from "@/lib/action";
import { decimalOf, priceOf } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { amountIn, FieldError, fieldState } from "@/lib/entries";
import { MANAGER } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.payroll;
const E = W.errors;

const ticked = z
  .string()
  .optional()
  .transform((v) => v !== undefined);
const month = z
  .string({ error: E.month })
  .regex(/^\d{4}-\d{2}$/, E.month)
  .transform((m) => `${m}-01`);
const typed = z.string().trim().max(30).optional().default("");
const many = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : typeof v === "string" ? [v] : v));

const ruleSchema = z.object({
  id: uuid(),
  name: z.string({ error: E.part }).trim().min(1, E.part).max(80),
  authority: optionalText.pipe(z.string().max(80).nullable()),
  kind: z.enum(["steps", "share"], { error: E.ruleKind }),
  owed: z.enum(["staff_tax_due", "social_security_due", "other_deductions_due"], { error: E.owed }),
  from: month,
  currency: z.string({ error: E.currency }).refine(isAnyCurrency, E.currency),
  active: z.enum(["true", "false"]).default("true"),
  step_from: many,
  step_percent: many,
  period: z.enum(["year", "month"]).default("year"),
  way: z.enum(["month", "so_far"]).default("month"),
  first_month: z.coerce.number().int().min(1).max(12).default(1),
  settle: ticked,
  employee: typed,
  employer: typed,
  ceiling: typed,
  counts_on: z.enum(["all", "basic"]).default("all"),
  lowers_tax: ticked,
  due_day: typed,
  source: optionalText.pipe(z.string().max(300).nullable()),
});

function percentIn(field: string, text: string, country: string): number {
  if (text === "") return 0;
  const n = decimalOf(text, country, 4);
  if (n === null) throw new FieldError(field, E.value);
  if (Number(n) > 100) throw new FieldError(field, E.percent);
  return Number(n);
}

/** What the form says, as the database takes it. */
function ruleOf(d: z.infer<typeof ruleSchema>, country: string): Json {
  const steps = d.kind === "steps";
  let list: { from: number; percent: number }[] | null = null;
  if (steps) {
    list = d.step_percent.flatMap((percent, i) => {
      const above = d.step_from[i]?.trim() ?? "";
      if (percent.trim() === "" && above === "") return [];
      const from = above === "" ? 0 : priceOf(above, d.currency, country);
      if (from === null) throw new FieldError("steps", words.money.errors.amount);
      return [{ from, percent: percentIn("steps", percent.trim(), country) }];
    });
    if (list.length === 0) throw new FieldError("steps", E.stepsMissing);
    // Pay below the first step is not taxed.
    // Below the first amount nothing is taken.
    const nothing = 0;
    if (list[0] && list[0].from > 0) list.unshift({ from: 0, percent: nothing });
    if (list.some((s, i) => i > 0 && s.from <= (list?.[i - 1]?.from ?? 0)))
      throw new FieldError("steps", E.stepsOrder);
  }
  const [employee, employer] = steps
    ? [0, 0]
    : [percentIn("employee", d.employee, country), percentIn("employer", d.employer, country)];
  if (!steps && employee + employer === 0) throw new FieldError("employee", E.percents);
  const day = d.due_day === "" ? null : Number(d.due_day);
  if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 31))
    throw new FieldError("due_day", E.day);
  return {
    name: d.name,
    authority: d.authority,
    kind: d.kind,
    owed: d.owed,
    active: d.active === "true",
    from: d.from,
    currency: d.currency,
    steps: list,
    period: steps ? d.period : "year",
    way: steps && d.period === "year" ? d.way : "month",
    first_month: d.first_month,
    settle: steps && d.period === "year" && d.settle,
    employee,
    employer,
    ceiling: d.ceiling === "" ? null : amountIn("ceiling", d.ceiling, d.currency, country),
    counts_on: d.counts_on,
    lowers_tax: !steps && d.lowers_tax,
    due_day: day,
    source: d.source,
  };
}

/** A tax or a part of the law, with its rate from a month on (FIN-51). */
export async function saveRule(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    ruleSchema,
    async (d, { supabase, country }) => {
      const saved = await supabase.rpc("save_pay_rule", { p_id: d.id, p: ruleOf(d, country) });
      if (saved.error?.details === "used") throw new FieldError("from", W.ruleUsed);
      must(saved);
      return "/payroll/components";
    },
    MANAGER,
  );
}

/** What Corex found for this country, looked at and confirmed (FIN-25). Nothing counts by itself. */
export async function startCountryPay(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  const start = COUNTRY_STARTS[country]?.pay;
  if (!start) return { status: "error", message: words.taxes.setup.notChecked };
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({ sure: z.string().optional(), from: month }).loose(),
      revalidate: ["/payroll"],
    },
    async (d, { supabase }) => {
      if (d.sure !== "yes") throw new ActionError(E.country);
      const read = formObject(form);
      if (!start.some((_r, i) => read[`use_${i}`] !== undefined))
        throw new ActionError(E.countryNone);
      for (const [i, rule] of start.entries()) {
        if (read[`use_${i}`] === undefined) continue;
        must(
          await supabase.rpc("save_pay_rule", {
            p_id: uuid().parse(read[`id_${i}`]),
            p: {
              ...rule,
              from: d.from,
              sources: null,
              source: rule.sources.map((s) => s.name).join("; "),
            },
          }),
        );
      }
      return W.countrySaved;
    },
  );
}

/** Whether a rule counts for one person. */
export async function setRuleFor(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({ employee: uuid(), rules: many, counts: many }),
      revalidate: ["/payroll"],
    },
    async (d, { supabase }) => {
      for (const rule of d.rules)
        must({
          data: true,
          error: (
            await supabase.rpc("set_pay_rule_for", {
              p_rule_id: rule,
              p_employee_id: d.employee,
              p_counts: d.counts.includes(rule),
            })
          ).error,
        });
      return W.ruleForSaved;
    },
  );
}

/** What somebody earned and paid this year before their first payslip here (FIN-98). */
export async function saveSoFar(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        employee: uuid(),
        rule: uuid(),
        year: z.iso.date(),
        currency: z.string().refine(isAnyCurrency),
        pay: typed,
        tax: typed,
      }),
      revalidate: ["/payroll"],
    },
    async (d, { supabase }) => {
      const { country } = await getBusiness();
      const amounts = (["pay", "tax"] as const).map((field) =>
        d[field] === "" ? 0 : priceOf(d[field], d.currency, country),
      );
      const wrong = amounts.indexOf(null);
      if (wrong !== -1)
        return fieldState(new FieldError(wrong === 0 ? "pay" : "tax", words.money.errors.amount));
      must({
        data: true,
        error: (
          await supabase.rpc("save_pay_opening", {
            p_rule_id: d.rule,
            p_employee_id: d.employee,
            p_year_start: d.year,
            p_pay: amounts[0] ?? 0,
            p_tax: amounts[1] ?? 0,
          })
        ).error,
      });
      return W.ruleForSaved;
    },
  );
}
