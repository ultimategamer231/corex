"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAnyCurrency } from "@corex/core/money-any";
import { ActionError, isoDate, must, optionalText, runAction, uuid } from "@/lib/action";
import { decimalOf, minorOf, typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { requirePart } from "@/lib/parts";
import { rateText } from "@/lib/rates";
import type { FinanceDb } from "@/lib/supabase";
import type { FormState } from "@corex/product/form-state";
import { refreshPages } from "@corex/product/refresh";
import { MANAGER, OWNER } from "@/lib/roles";
import { words } from "@/words";

const W = words.payroll;
const E = W.errors;
const name = (error: string, longest: number) =>
  z.string({ error }).trim().min(1, error).max(longest);

const manage = <T>(schema: z.ZodType<T>) => ({ roles: MANAGER, schema, revalidate: ["/payroll"] });

const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

const employeeSchema = z.object({
  first_name: name(E.firstName, 80),
  last_name: name(E.lastName, 80),
  employee_number: name(E.number, 30),
  position: optionalText,
  department: optionalText,
  start_date: isoDate("the first day of work"),
  end_date: optionalText.pipe(z.iso.date({ error: words.money.errors.date }).nullable()),
  tax_number: optionalText.pipe(z.string().max(40).nullable()),
  social_number: optionalText.pipe(z.string().max(40).nullable()),
  currency: z.string({ error: E.currency }).refine(isAnyCurrency, E.currency),
  base_salary: typedAmount,
  payment_method: z.enum(["cash", "bank", "mobile_money"], { error: E.method }),
  // Asked only when the business has these parts; what was not asked stays as it is.
  branch_id: choice,
  project_id: choice,
  pay_by: z.enum(["month", "hour"]).optional(),
  month_hours: z.string().trim().max(6).optional(),
  user_id: choice,
});

/** After the last day somebody has no payslips, so it cannot be before the first one. */
const rightDays = (d: { start_date: string; end_date: string | null }) =>
  d.end_date === null || d.end_date >= d.start_date;

async function employeeRow(
  db: FinanceDb,
  { base_salary, month_hours: typed, ...rest }: z.infer<typeof employeeSchema>,
) {
  const { country } = await getBusiness();
  const base_salary_minor = minorOf(base_salary, rest.currency, country);
  if (base_salary_minor === null) throw new ActionError(words.money.errors.amount);
  if (!rightDays(rest)) throw new ActionError(E.lastDay);
  let month_hours: number | null | undefined;
  if (typed !== undefined) {
    month_hours = typed ? Number(decimalOf(typed, country, 2) ?? NaN) : null;
    if (month_hours !== null && !(month_hours >= 1 && month_hours <= 744))
      throw new ActionError(E.monthHours);
  }
  // On the payslip stands the name of the branch or department they are in.
  if (rest.branch_id) {
    const branch = await db.from("branches").select("name").eq("id", rest.branch_id).maybeSingle();
    if (branch.data) rest.department = branch.data.name;
  }
  return { ...rest, month_hours, base_salary_minor };
}

export async function createEmployee(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(formData, manage(employeeSchema), async (d, { supabase }) => {
    await requirePart("payroll");
    id = must(
      await supabase
        .from("employees")
        .insert(await employeeRow(supabase, d))
        .select("id")
        .single(),
    ).id;
  });
  if (id && result.status === "success") redirect(`/payroll/employees/${id}`);
  return result;
}

export async function updateEmployee(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    manage(employeeSchema.extend({ id: uuid(), status: z.enum(["active", "inactive"]) })),
    async ({ id, status, ...d }, { supabase }) => {
      await requirePart("payroll");
      must(
        await supabase
          .from("employees")
          .update({ ...(await employeeRow(supabase, d)), status })
          .eq("id", id),
      );
      return W.employeeSaved;
    },
  );
}

/**
 * The value of an allowance or deduction as stored: an amount in the smallest unit, or a
 * percentage. Salaries have as many decimals as the main currency (payCurrencies).
 */
async function stored(calc: string, typed: string): Promise<number> {
  const { country, main_currency } = await getBusiness();
  if (calc === "fixed") {
    const minor = minorOf(typed, main_currency, country);
    if (minor === null) throw new ActionError(E.value);
    return minor;
  }
  const percent = decimalOf(typed, country, 4);
  if (percent === null) throw new ActionError(E.value);
  if (Number(percent) > 100) throw new ActionError(E.percent);
  return Number(percent);
}

const ticked = z
  .string()
  .optional()
  .transform((v) => v !== undefined);
/** What an allowance or deduction counts for. A question that was not asked stays as usual. */
const ticks = z.object({
  taxable: ticked,
  in_shares: ticked,
  before_tax: ticked,
  handed_over: ticked,
});
const ticksOf = (kind: string, d: z.infer<typeof ticks>) =>
  kind === "allowance"
    ? { taxable: d.taxable, in_shares: d.in_shares }
    : { before_tax: d.before_tax, handed_over: d.handed_over };

const valueText = z.string({ error: E.value }).trim().min(1, E.value).max(30);
const componentSchema = z.object({
  name: name(E.part, 80),
  kind: z.enum(["allowance", "deduction"], { error: E.kind }),
  calc: z.enum(["fixed", "percent_of_base"], { error: E.calc }),
  default_value: valueText,
});

/**
 * Adds a pay component (FIN-06: none are built in; each organization sets its own,
 * including any tax or social security). Optionally assigns it to everyone.
 */
export async function createComponent(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    manage(componentSchema.and(ticks.extend({ assign_all: z.string().optional() }))),
    async (d, { supabase }) => {
      await requirePart("payroll");
      const row = must(
        await supabase
          .from("pay_components")
          .insert({
            name: d.name,
            kind: d.kind,
            calc: d.calc,
            default_value: await stored(d.calc, d.default_value),
            ...ticksOf(d.kind, d),
          })
          .select("id")
          .single(),
      );
      if (d.assign_all) {
        const employees = must(
          await supabase.from("employees").select("id").eq("status", "active"),
        );
        if (employees.length > 0) {
          must(
            await supabase
              .from("employee_components")
              .insert(employees.map((e) => ({ employee_id: e.id, pay_component_id: row.id }))),
          );
        }
      }
      return W.partAdded(d.name);
    },
  );
}

export async function updateComponent(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    manage(
      ticks.extend({
        id: uuid(),
        kind: z.enum(["allowance", "deduction"]),
        calc: z.enum(["fixed", "percent_of_base"]),
        default_value: valueText,
        active: z.enum(["true", "false"]),
      }),
    ),
    async (d, { supabase }) => {
      await requirePart("payroll");
      must(
        await supabase
          .from("pay_components")
          .update({
            default_value: await stored(d.calc, d.default_value),
            ...ticksOf(d.kind, d),
            active: d.active === "true",
          })
          .eq("id", d.id),
      );
      return W.partSaved;
    },
  );
}

const assignSchema = z.object({
  employee_id: uuid(),
  pay_component_id: uuid(),
  value: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((v) => v || null),
});

export async function assignComponent(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, manage(assignSchema), async (d, { supabase }) => {
    await requirePart("payroll");
    const component = must(
      await supabase.from("pay_components").select("calc").eq("id", d.pay_component_id).single(),
    );
    must(
      await supabase.from("employee_components").upsert({
        employee_id: d.employee_id,
        pay_component_id: d.pay_component_id,
        value: d.value === null ? null : await stored(component.calc, d.value),
      }),
    );
    return W.partGiven;
  });
}

export async function unassignComponent(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    manage(z.object({ employee_id: uuid(), pay_component_id: uuid() })),
    async (d, { supabase }) => {
      await requirePart("payroll");
      must(
        await supabase
          .from("employee_components")
          .delete()
          .eq("employee_id", d.employee_id)
          .eq("pay_component_id", d.pay_component_id),
      );
      return W.removed;
    },
  );
}

type Rates = Record<string, { rate: number; divides: boolean }>;
/** The rates a form asked for, by currency: rate_LRD, divides_LRD. Empty ones are left out. */
function ratesIn(d: Record<string, unknown>): Rates {
  const text = (key: string) => (typeof d[key] === "string" ? d[key] : "");
  return Object.fromEntries(
    Object.keys(d).flatMap((key) => {
      const currency = /^rate_([A-Z]{3})$/.exec(key)?.[1];
      if (!currency) return [];
      const rate = rateText.safeParse(text(key));
      if (!rate.success) throw new ActionError(rate.error.issues[0]?.message ?? E.value);
      return rate.data
        ? [[currency, { rate: Number(rate.data), divides: text(`divides_${currency}`) === "true" }]]
        : [];
    }),
  );
}

/** Creates or recalculates the draft run for a month. */
export async function prepareRun(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    manage(z.looseObject({ month: z.string().regex(/^\d{4}-\d{2}$/, W.chooseMonth) })),
    async (d, { supabase }) => {
      await requirePart("payroll");
      const made = await supabase.rpc("prepare_payroll_run", {
        p_month: `${d.month}-01`,
        p_rates: ratesIn(d),
      });
      if (made.error?.details === "rate_missing") throw new ActionError(E.rateMissing);
      id = must(made);
    },
  );
  if (id && result.status === "success") redirect(`/payroll/runs/${id}`);
  return result;
}

const runSchema = z.object({ id: uuid(), month: z.string() });

/** Works a draft out again, perhaps with a rate somebody typed (FIN-97). */
export async function recalculateRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    manage(z.looseObject({ month: z.iso.date() })),
    async (d, { supabase }) => {
      await requirePart("payroll");
      must(await supabase.rpc("prepare_payroll_run", { p_month: d.month, p_rates: ratesIn(d) }));
      return W.againDone;
    },
  );
}

/**
 * Approves a run (Owner / Admin only, FIN-06): it books the cost and what is owed, and its payslips
 * are then fixed. `print` stands for the figures the person looked at.
 */
export async function approveRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: runSchema.extend({ print: z.string().max(64) }),
      revalidate: ["/payroll", "/"],
    },
    async (d, { supabase }) => {
      await requirePart("payroll");
      const done = await supabase.rpc("approve_payroll_run", {
        p_run_id: d.id,
        p_print: d.print,
      });
      if (done.error?.details === "changed") {
        // Work it out again, so the page shows what counts now.
        must(await supabase.rpc("prepare_payroll_run", { p_month: d.month }));
        refreshPages("/payroll");
        return { status: "error", message: W.changed };
      }
      return W.approved(Number(must(done)));
    },
  );
}

/** Back to a draft while nothing of it is paid; what was booked is booked back (FIN-51). */
export async function reopenRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: z.object({
        id: uuid(),
        reason: z
          .string({ error: words.money.errors.reason })
          .trim()
          .min(1, words.money.errors.reason),
      }),
      revalidate: ["/payroll", "/"],
    },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("reopen_payroll_run", {
        p_run_id: d.id,
        p_reason: d.reason,
      });
      must({ data: true, error });
      return W.backDone;
    },
  );
}

// An account, and perhaps a rate, for each currency: account_USD, rate_USD, divides_USD.
const paySchema = z.looseObject({
  id: uuid(),
  date: isoDate("the date"),
  /** Only for a payroll that was approved before salaries were booked with the approval. */
  category_id: z.uuid(E.category).optional(),
});

/** Marks an approved run paid; this makes the debt to the staff smaller (FIN-06). */
export async function payRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: paySchema, revalidate: ["/payroll", "/"] },
    async (d, { supabase }) => {
      // Also after a change to a smaller package: an approved salary is owed.
      const accounts = Object.entries(d).flatMap(([key, value]) => {
        const currency = /^account_([A-Z]{3})$/.exec(key)?.[1];
        return currency ? [[currency, String(value)] as const] : [];
      });
      const count = must(
        await supabase.rpc("pay_payroll_run", {
          p_run_id: d.id,
          p_date: d.date,
          // A key without a value would be left out, and the database needs all of them.
          p_category_id: (d.category_id ?? null) as string,
          p_accounts: Object.fromEntries(accounts),
          p_rates: ratesIn(d),
        }),
      );
      return W.paid(Number(count));
    },
  );
}
