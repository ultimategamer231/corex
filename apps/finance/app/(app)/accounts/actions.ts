"use server";

import { isAnyCurrency } from "@corex/core/money-any";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { minorOf } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.accounts;
const E = W.errors;
const name = z.string({ error: E.name }).trim().min(1, E.name).max(80);

const accountSchema = z.object({
  id: uuid(),
  name,
  type: z.enum(["cash", "bank", "mobile_money"], { error: E.kind }),
  currency: z.string({ error: E.currency }).refine(isAnyCurrency, E.currency),
  opening_balance: z.string().trim().optional(),
  opened_on: z.iso.date({ error: E.day }),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

/** A cash box, bank or mobile money, with what was in it on the first day. */
export async function createAccount(_p: FormState, formData: FormData): Promise<FormState> {
  let added = false;
  const result = await runAction(
    formData,
    { roles: MANAGER, schema: accountSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const typed = d.opening_balance ?? "";
      const owed = typed.startsWith("-");
      const { country } = await getBusiness();
      const amount = /^-?[0.,\s]*$/.test(typed)
        ? 0
        : minorOf(owed ? typed.slice(1) : typed, d.currency, country);
      if (amount === null)
        return { status: "error", message: "", fieldErrors: { opening_balance: E.opening } };
      must(
        await supabase.rpc("add_money_account", {
          p_id: d.id,
          p_name: d.name,
          p_type: d.type,
          p_currency: d.currency,
          p_opening_minor: owed ? -amount : amount,
          p_opened_on: d.opened_on,
          ...rateArgs(d),
        }),
      );
      added = true;
    },
  );
  if (added && result.status === "success") redirect("/accounts?done=added");
  return result;
}

const changeSchema = z.object({ id: uuid(), name, active: z.enum(["true", "false"]) });
type Change = z.output<typeof changeSchema>;

const change = (formData: FormData, done: (d: Change) => string) =>
  runAction(
    formData,
    { roles: MANAGER, schema: changeSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("change_money_account", {
          p_id: d.id,
          p_name: d.name,
          p_active: d.active === "true",
        }),
      );
      return done(d);
    },
  );

export async function renameAccount(_p: FormState, formData: FormData): Promise<FormState> {
  return change(formData, () => W.renamed);
}

/** Closes or reopens an account; a closed one keeps its history. */
export async function setAccountActive(_p: FormState, formData: FormData): Promise<FormState> {
  return change(formData, (d) => (d.active === "true" ? W.reopenedDone : W.closedDone));
}

/** The rates at the end of a month: what foreign money and open invoices were worth (FIN-63). */
export async function saveMonthEnd(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: MANAGER,
      schema: z.object({ month: z.iso.date() }).loose(),
      revalidate: ["/"],
    },
    async ({ month, ...fields }, { supabase }) => {
      const rates: Record<string, { rate: string; divides: boolean }> = {};
      const fieldErrors: Record<string, string> = {};
      for (const [field, value] of Object.entries(fields)) {
        const currency = /^rate_([A-Z]{3})$/.exec(field)?.[1];
        if (!currency || !isAnyCurrency(currency)) continue;
        const rate = rateText.safeParse(value).data;
        if (rate) rates[currency] = { rate, divides: fields[`divides_${currency}`] === "true" };
        else fieldErrors[field] = E.rate;
      }
      if (Object.keys(fieldErrors).length > 0) return { status: "error", message: "", fieldErrors };
      must(await supabase.rpc("value_month", { p_month: month, p_rates: rates }));
      return W.rateSaved((await getShow()).month(month));
    },
  );
}
