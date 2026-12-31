"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { runAction, uuid } from "@/lib/action";
import { decimalOf, minorOf, priceOf } from "@/lib/amounts";
import { besideFields, mustAt } from "@/lib/at-field";
import { amountIn, contactOf, currencyOf, FieldError } from "@/lib/entries";
import { changeLoanSchema, loanSchema, paySchema, type PlanInput } from "@/lib/loan-schema";
import { requirePart } from "@/lib/parts";
import { MANAGER, READERS } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { requireRoles } from "@/lib/session";
import { afterSpending, spend } from "@/lib/spend";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.loans;
const E = W.errors;
const FIELDS = {
  name: "name",
  amount: "amount",
  percent: "percent",
  payments: "payments",
  first_on: "first_on",
  each: "each",
  day: "day",
  account: "account",
  got: "got",
};

const lenderOf = (
  db: FinanceDb,
  d: { id: string; party_id: string; party_name: string | null },
): Promise<string | undefined> =>
  contactOf(db, {
    id: d.id,
    counterparty_id: d.party_id,
    contact_name: d.party_name,
    type: "expense",
  });

/** The terms of a loan as the database takes them. */
function termsOf(
  d: {
    percent: string;
    way: string;
    every: string;
    payments: number;
    first_on: string;
    each: string;
  },
  currency: string,
  country: string,
) {
  const percent = decimalOf(d.percent, country, 4);
  if (percent === null) throw new FieldError("percent", E.percent);
  const each = d.each && d.way !== "end" ? minorOf(d.each, currency, country) : undefined;
  if (each === null) throw new FieldError("each", words.money.errors.amount);
  return {
    percent: Number(percent),
    way: d.way,
    every: d.every,
    payments: d.payments,
    first_on: d.first_on,
    each: each ?? null,
  };
}

/** A new loan, or one that stands in the books already (FIN-56). */
export async function addLoan(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    loanSchema,
    async (d, { supabase, country }) => {
      await requirePart("loans");
      const money = d.got === "money";
      const currency = money ? await currencyOf(supabase, d.account, "account") : d.currency;
      const p = {
        name: d.name,
        currency,
        got: d.got,
        day: d.day,
        amount: amountIn("amount", d.amount, currency, country),
        ...termsOf(d, currency, country),
        note: d.note,
        contact: (await lenderOf(supabase, d)) ?? null,
        ...(money
          ? {
              account: d.account,
              reference: d.reference,
              ...(d.fx_rate ? { rate: Number(d.fx_rate), divides: d.fx_divides } : {}),
            }
          : {}),
      };
      mustAt(await supabase.rpc("add_loan", { p_id: d.id, p }), FIELDS);
      return `/loans/${d.id}?done=saved`;
    },
    MANAGER,
  );
}

export async function changeLoan(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    changeLoanSchema,
    async (d, { supabase, country }) => {
      await requirePart("loans");
      const loan = await supabase
        .from("loans")
        .select("currency")
        .eq("id", d.id)
        .single()
        .then(rows);
      const p = {
        name: d.name,
        note: d.note,
        revision: d.revision,
        contact: (await lenderOf(supabase, d)) ?? null,
        ...termsOf(d, loan.currency, country),
      };
      mustAt(await supabase.rpc("change_loan", { p_id: d.id, p }), FIELDS);
      return `/loans/${d.id}?done=changed`;
    },
    MANAGER,
  );
}

/** One payment, split into the loan and its interest. A large one waits for a second person (FIN-52). */
export async function payLoan(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    paySchema,
    async (d, { supabase, country }) => {
      const loan = await supabase
        .from("loans")
        .select("currency")
        .eq("id", d.loan)
        .single()
        .then(rows);
      const from = await currencyOf(supabase, d.account, "account");
      const interest = priceOf(d.interest, loan.currency, country);
      if (interest === null) throw new FieldError("interest", E.interest);
      const p = {
        what: "loan_payment",
        purpose_reason: d.purpose_reason,
        loan: d.loan,
        date: d.date,
        account: d.account,
        amount: amountIn("amount", d.amount, loan.currency, country),
        interest,
        after: d.after,
        reference: d.reference,
        ...(from === loan.currency ? {} : { paid: amountIn("paid", d.paid, from, country) }),
        ...(d.fx_rate ? { rate: Number(d.fx_rate), divides: d.fx_divides } : {}),
      };
      const state = await spend(supabase, d.id, p, {
        date: "date",
        amount: "amount",
        more_than_open: "amount",
        interest: "interest",
        paid: "paid",
      });
      return afterSpending(d.id, state, `/loans/${d.loan}?done=paid`);
    },
    MANAGER,
  );
}

const reason = z
  .string({ error: words.selling.errors.reason })
  .trim()
  .min(1, words.selling.errors.reason)
  .max(500);

/** The lender does not want the rest back. */
export async function waiveLoan(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), day: z.iso.date({ error: E.day }), reason });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      await requirePart("loans");
      const args = { p_id: d.id, p_day: d.day, p_reason: d.reason };
      mustAt(await supabase.rpc("waive_loan", args), { day: "day", reason: "reason" });
      return W.waived;
    }),
  );
}

export async function undoLoan(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), reason });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      mustAt(await supabase.rpc("undo_loan", { p_id: d.id, p_reason: d.reason }), {
        reason: "reason",
      });
      return W.undone;
    }),
  );
}

/** Takes one payment back; the plan is as it was before. */
export async function cancelLoanPayment(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), reason });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      mustAt(await supabase.rpc("cancel_money", { p_id: d.id, p_reason: d.reason }), {
        reason: "reason",
      });
      return W.payCancelled;
    }),
  );
}

export type Plan = {
  n: number;
  due_on: string;
  part: number;
  interest: number;
  left_minor: number;
}[];

/** The plan while somebody fills in the form. The database makes it, so it is the one that will be saved. */
export async function tryLoan(input: PlanInput): Promise<{ plan: Plan } | { wrong: string }> {
  const { supabase } = await requireRoles(READERS);
  const { data, error } = await supabase.rpc("try_loan", {
    p_way: input.way,
    p_amount: input.amount,
    p_percent: input.percent,
    p_every: input.every,
    p_payments: input.payments,
    p_first: input.first_on,
    ...(input.each && input.way !== "end" ? { p_each: input.each } : {}),
  });
  if (error) return { wrong: error.code === "23514" ? error.message : words.status.notSaved };
  return { plan: data };
}
