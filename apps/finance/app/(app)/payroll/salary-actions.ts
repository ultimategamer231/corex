"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, optionalText, runAction, uuid } from "@/lib/action";
import { typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { amountIn, currencyOf, FieldError, fieldState } from "@/lib/entries";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import { MANAGER } from "@/lib/roles";
import { purposeReason } from "@/lib/schemas";
import { afterSpending, spend } from "@/lib/spend";
import { words } from "@/words";

const W = words.payroll;
const E = W.errors;
const day = z.iso.date({ error: words.money.errors.date });
const month = z
  .string({ error: E.month })
  .regex(/^\d{4}-\d{2}$/, E.month)
  .transform((m) => `${m}-01`);
const place = z.uuid(words.payroll.errors.account);
const rate = { fx_rate: rateText, fx_divides: rateDivides };
const revalidate = ["/payroll", "/"];

/** A bonus, another salary or a deduction, in one month only (FIN-98). */
export async function saveChange(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        run: z.iso.date(),
        employee: z.uuid(E.employee),
        kind: z.enum(["bonus", "base", "deduction"], { error: E.kind }),
        name: z.string({ error: E.part }).trim().min(1, E.part).max(80),
        amount: typedAmount,
        taxable: z.string().optional(),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      const [{ country }, { currency }] = await Promise.all([
        getBusiness(),
        supabase.from("employees").select("currency").eq("id", d.employee).single().then(must),
      ]);
      try {
        must(
          await supabase.rpc("save_pay_change", {
            p_id: d.id,
            p: {
              employee: d.employee,
              month: d.run,
              kind: d.kind,
              name: d.name,
              amount: amountIn("amount", d.amount, currency, country),
              taxable: d.kind !== "bonus" || d.taxable !== undefined,
            },
          }),
        );
        must(await supabase.rpc("prepare_payroll_run", { p_month: d.run }));
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.onlySaved;
    },
  );
}

export async function dropChange(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: z.object({ id: uuid(), run: z.iso.date() }), revalidate },
    async (d, { supabase }) => {
      const { error } = await supabase.rpc("drop_pay_change", { p_id: d.id });
      must({ data: true, error });
      must(await supabase.rpc("prepare_payroll_run", { p_month: d.run }));
      return W.removed;
    },
  );
}

/** Money for somebody of the staff before payday, or a loan (FIN-51). */
export async function giveLoan(_p: FormState, form: FormData): Promise<FormState> {
  let waits = "";
  const result = await runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        employee: z.uuid(E.employee),
        kind: z.enum(["advance", "loan"]),
        account_id: place,
        amount: typedAmount,
        monthly: typedAmount,
        date: day,
        first_month: month,
        note: optionalText.pipe(z.string().max(300).nullable()),
        purpose_reason: purposeReason,
        ...rate,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      try {
        const [{ country }, currency] = await Promise.all([
          getBusiness(),
          currencyOf(supabase, d.account_id),
        ]);
        const amount = amountIn("amount", d.amount, currency, country);
        const monthly = amountIn("monthly", d.monthly, currency, country);
        if (monthly > amount) throw new FieldError("monthly", E.monthly);
        const state = await spend(supabase, d.id, {
          what: "loan",
          purpose_reason: d.purpose_reason,
          employee: d.employee,
          kind: d.kind,
          account: d.account_id,
          amount,
          monthly,
          day: d.date,
          first_month: d.first_month,
          note: d.note,
          ...(d.fx_rate ? { rate: d.fx_rate, divides: d.fx_divides } : {}),
        });
        waits = afterSpending(d.id, state, "");
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.giveSaved;
    },
  );
  if (waits && result.status === "success") redirect(waits);
  return result;
}

/** Another part each month, from the next payslip on. */
export async function changeLoan(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        currency: z.string().length(3),
        monthly: typedAmount,
        first_month: month,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      const { country } = await getBusiness();
      try {
        const { error } = await supabase.rpc("change_staff_loan", {
          p_id: d.id,
          p_monthly: amountIn("monthly", d.monthly, d.currency, country),
          p_first_month: d.first_month,
        });
        if (error?.details === "monthly") throw new FieldError("monthly", E.monthly);
        must({ data: true, error });
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.advanceChanged;
    },
  );
}

/** Somebody brings money back themselves. */
export async function takeLoanBack(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        loan: uuid(),
        account_id: place,
        amount: typedAmount,
        date: day,
        ...rate,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      try {
        const [{ country }, currency] = await Promise.all([
          getBusiness(),
          currencyOf(supabase, d.account_id),
        ]);
        const saved = await supabase.rpc("take_loan_back", {
          p_id: d.id,
          p_loan_id: d.loan,
          p_amount_minor: amountIn("amount", d.amount, currency, country),
          p_account_id: d.account_id,
          p_date: d.date,
          ...rateArgs(d),
        });
        if (saved.error?.details === "more_than_open")
          throw new FieldError("amount", saved.error.message);
        must(saved);
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.advanceTaken;
    },
  );
}

const paidSchema = z.looseObject({
  id: uuid(),
  currency: z.string().length(3),
  account_id: place,
  amount: typedAmount,
  settled: z.string().optional(),
  date: day,
  reference: optionalText.pipe(z.string().max(120).nullable()),
  ...rate,
});

/**
 * Money to the tax office, to social security or to a pension: what was kept back in one or more
 * months, in one payment (FIN-51). `with_<id>` is another month paid too; below zero it comes off.
 */
export async function payDues(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: paidSchema, revalidate },
    async (d, { supabase }) => {
      try {
        const { country } = await getBusiness();
        const currency = await currencyOf(supabase, d.account_id);
        const amount = amountIn("amount", d.amount, currency, country);
        const settled =
          currency === d.currency
            ? amount
            : amountIn("settled", d.settled ?? "", d.currency, country);
        // The oldest months first: `others` are paid whole, the rest is for this one.
        const others = Object.entries(d).flatMap(([key, value]) => {
          const due = /^with_([0-9a-f-]{36})$/.exec(key)?.[1];
          return due ? [{ due, amount: z.coerce.number().int().parse(value) }] : [];
        });
        const own = settled - others.reduce((sum, u) => sum + u.amount, 0);
        if (own <= 0) throw new FieldError("amount", E.payTogether);
        const paid = await supabase.rpc("pay_payroll_dues", {
          p_id: d.id,
          p_uses: [{ due: z.uuid().parse(d.due), amount: own }, ...others],
          p_account_id: d.account_id,
          p_amount_minor: amount,
          p_date: d.date,
          p_reference: d.reference ?? undefined,
          ...rateArgs(d),
        });
        if (paid.error?.details === "more_than_open")
          throw new FieldError(currency === d.currency ? "amount" : "settled", paid.error.message);
        must(paid);
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.duePaid;
    },
  );
}
