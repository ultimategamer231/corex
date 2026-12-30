"use server";

import type { Json } from "@corex/db/types/finance";
import { optionalText } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { amountIn, currencyOf, FieldError, fieldState } from "@/lib/entries";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import { MANAGER } from "@/lib/roles";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.taxes;
const E = W.errors;
const day = z.iso.date({ error: E.date });
const minor = z.coerce.number().int();

const fileSchema = z
  .object({
    id: uuid(),
    corrects: z.uuid().optional(),
    to: z.iso.date(),
    // The figures the person looked at, in the main currency.
    collected: minor,
    paid: minor,
    filed_on: day,
    reference: optionalText.pipe(z.string().max(120).nullable()),
    /** The return is in another currency: then it needs its rate (FIN-70). */
    other: z.string().optional(),
    fx_rate: rateText,
    fx_divides: rateDivides,
    rate_source: optionalText.pipe(z.string().max(300).nullable()),
    left_over: z.enum(["carry", "ask_back"]).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.other) return;
    if (!v.fx_rate) ctx.addIssue({ code: "custom", path: ["fx_rate"], message: E.rate });
    if (!v.rate_source) ctx.addIssue({ code: "custom", path: ["rate_source"], message: E.source });
  });

/** A return that was handed in at the tax office keeps its figures from now on (FIN-26). */
export async function fileReturn(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: fileSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const p = {
        ...(d.corrects ? { corrects: d.corrects } : {}),
        to: d.to,
        filed_on: d.filed_on,
        reference: d.reference,
        ...(d.other ? { rate: d.fx_rate, divides: d.fx_divides, rate_source: d.rate_source } : {}),
        ...(d.left_over ? { left_over: d.left_over } : {}),
        seen: { collected: d.collected, paid: d.paid },
      } satisfies Json;
      const filed = await supabase.rpc("file_tax_return", { p_id: d.id, p });
      if (filed.error?.details === "changed") return { status: "error", message: E.changed };
      must(filed);
      return d.corrects ? W.corrected : W.filed;
    },
  );
}

const undo = z.object({
  id: uuid(),
  reason: z.string({ error: words.money.errors.reason }).trim().min(1, words.money.errors.reason),
});
export async function takeBackReturn(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: undo, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("take_back_tax_return", { p_id: d.id, p_reason: d.reason }));
      return W.takenBack;
    },
  );
}
export async function cancelPayment(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: undo, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_tax_payment", { p_id: d.id, p_reason: d.reason }));
      return W.saved;
    },
  );
}

const paySchema = z.object({
  id: uuid(),
  return_id: uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  account_id: z.uuid({ error: E.account }),
  amount: typedAmount,
  settled: z.string().trim().optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
  date: day,
  reference: optionalText.pipe(z.string().max(120).nullable()),
});
type Pay = z.output<typeof paySchema>;

async function savePayment(db: FinanceDb, d: Pay): Promise<FormState | string> {
  const { country } = await getBusiness();
  const currency = await currencyOf(db, d.account_id);
  const settled =
    currency === d.currency ? undefined : amountIn("settled", d.settled ?? "", d.currency, country);
  const paid = await db.rpc("pay_tax", {
    p_id: d.id,
    p_return_id: d.return_id,
    p_account_id: d.account_id,
    p_amount_minor: amountIn("amount", d.amount, currency, country),
    p_date: d.date,
    p_reference: d.reference ?? undefined,
    p_settled_minor: settled,
    ...rateArgs(d),
  });
  if (paid.error?.details === "more_than_open")
    throw new FieldError(settled ? "settled" : "amount", E.more);
  must(paid);
  return W.saved;
}

/** Money to or from the tax office for one return (FIN-69). */
export async function payReturn(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: paySchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      try {
        return await savePayment(supabase, d);
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
    },
  );
}
