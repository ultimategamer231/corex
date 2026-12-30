"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAnyCurrency } from "@corex/core/money-any";
import { ActionError, isoDate, must, optionalText, runAction, uuid } from "@/lib/action";
import { decimalOf, minorOf, typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { requirePart } from "@/lib/parts";
import { rateText } from "@/lib/rates";
import type { FormState } from "@corex/product/form-state";
import { MANAGER, OWNER } from "@/lib/roles";
import { words } from "@/words";

const W = words.payroll;
const E = W.errors;
const name = (error: string, longest: number) =>
  z.string({ error }).trim().min(1, error).max(longest);

const manage = <T>(schema: z.ZodType<T>) => ({ roles: MANAGER, schema, revalidate: ["/payroll"] });

const employeeSchema = z.object({
  first_name: name(E.firstName, 80),
  last_name: name(E.lastName, 80),
  employee_number: name(E.number, 30),
  position: optionalText,
  department: optionalText,
  start_date: isoDate("the first day of work"),
  currency: z.string({ error: E.currency }).refine(isAnyCurrency, E.currency),
  base_salary: typedAmount,
  payment_method: z.enum(["cash", "bank", "mobile_money"], { error: E.method }),
  bank_or_wallet_ref: optionalText,
});

async function employeeRow({ base_salary, ...rest }: z.infer<typeof employeeSchema>) {
  const { country } = await getBusiness();
  const base_salary_minor = minorOf(base_salary, rest.currency, country);
  if (base_salary_minor === null) throw new ActionError(words.money.errors.amount);
  return { ...rest, base_salary_minor };
}

export async function createEmployee(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(formData, manage(employeeSchema), async (d, { supabase }) => {
    await requirePart("payroll");
    id = must(
      await supabase
        .from("employees")
        .insert(await employeeRow(d))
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
          .update({ ...(await employeeRow(d)), status })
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
    manage(componentSchema.and(z.object({ assign_all: z.string().optional() }))),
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
      z.object({
        id: uuid(),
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

/** Creates or recalculates the draft run for a month. */
export async function prepareRun(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    manage(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, W.chooseMonth) })),
    async (d, { supabase }) => {
      await requirePart("payroll");
      id = must(await supabase.rpc("prepare_payroll_run", { p_month: `${d.month}-01` }));
    },
  );
  if (id && result.status === "success") redirect(`/payroll/runs/${id}`);
  return result;
}

const runSchema = z.object({ id: uuid(), month: z.string() });

export async function recalculateRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, manage(runSchema), async (d, { supabase }) => {
    await requirePart("payroll");
    must(await supabase.rpc("prepare_payroll_run", { p_month: d.month }));
    return W.againDone;
  });
}

/** Approves a run (Owner / Admin only, FIN-06); its payslips are then fixed. */
export async function approveRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: runSchema, revalidate: ["/payroll"] },
    async (d, { supabase }) => {
      await requirePart("payroll");
      const count = must(await supabase.rpc("approve_payroll_run", { p_run_id: d.id }));
      return W.approved(Number(count));
    },
  );
}

// An account, and perhaps a rate, for each currency: account_USD, rate_USD, divides_USD.
const paySchema = z.looseObject({
  id: uuid(),
  date: isoDate("the date"),
  category_id: z.uuid(E.category),
});

/** Marks an approved run paid; this books the salaries (FIN-06). */
export async function payRun(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: paySchema, revalidate: ["/payroll", "/"] },
    async (d, { supabase }) => {
      // Also after a change to a smaller package: an approved salary is owed.
      const text = (key: string) => (typeof d[key] === "string" ? d[key] : "");
      const currencies = Object.keys(d).flatMap(
        (key) => /^account_([A-Z]{3})$/.exec(key)?.[1] ?? [],
      );
      const rates = currencies.flatMap((c) => {
        const rate = rateText.safeParse(text(`rate_${c}`));
        if (!rate.success) throw new ActionError(rate.error.issues[0]?.message ?? E.value);
        const divides = text(`divides_${c}`) === "true";
        return rate.data ? [[c, { rate: Number(rate.data), divides }] as const] : [];
      });
      const count = must(
        await supabase.rpc("pay_payroll_run", {
          p_run_id: d.id,
          p_date: d.date,
          p_category_id: d.category_id,
          p_accounts: Object.fromEntries(currencies.map((c) => [c, text(`account_${c}`)])),
          p_rates: Object.fromEntries(rates),
        }),
      );
      return W.paid(Number(count));
    },
  );
}
