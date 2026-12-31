"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, runAction, uuid } from "@/lib/action";
import { decimalOf, typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { COUNTRY_STARTS } from "@/content/countries";
import { amountIn, currencyOf, FieldError, fieldState } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import { MANAGER } from "@/lib/roles";
import { jsonField } from "@/lib/sale-schema";
import { words } from "@/words";

const W = words.kept;
const E = W.setup.errors;
const M = words.money.errors;
const done = (error: Parameters<typeof must>[0]["error"]) => must({ data: true, error });

/** A kind of tax to keep back from suppliers. Settings are never saved in a demo. */
export async function saveKeptTax(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  const schema = z.object({
    id: uuid(),
    name: z.string({ error: E.name }).trim().min(1, E.name).max(80),
    percent: z.string({ error: E.percent }).transform((typed, ctx) => {
      const n = decimalOf(typed, country, 4);
      if (n !== null && Number(n) > 0 && Number(n) < 100) return Number(n);
      ctx.addIssue({ code: "custom", message: E.percent });
      return z.NEVER;
    }),
    authority: optionalText.pipe(z.string().max(80).nullable()),
    counts_on: z.enum(["net", "all"]),
    due_day: z.union([
      z.literal("").transform(() => null),
      z.coerce.number({ error: E.due }).int(E.due).min(1, E.due).max(31, E.due),
    ]),
    source: optionalText.pipe(z.string().max(300).nullable()),
    active: z.literal("yes").optional(),
  });
  return runAction(
    form,
    { roles: MANAGER, schema, revalidate: ["/"], demoBlocked: true },
    async ({ id, active, ...d }, { supabase }) => {
      await requirePart("kept_tax");
      const p = { ...d, active: active === "yes" };
      done((await supabase.rpc("save_kept_tax", { p_id: id, p })).error);
      return W.setup.saved;
    },
  );
}

/** One that Corex found for this country, after somebody looked at it (FIN-25). */
export async function startKeptTax(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({ id: uuid(), at: z.coerce.number().int().min(0).max(50) }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async ({ id, at }, { supabase }) => {
      await requirePart("kept_tax");
      const found = COUNTRY_STARTS[country]?.kept[at];
      if (!found) return { status: "error", message: words.status.notSaved };
      const p = {
        name: found.name,
        percent: found.percent,
        authority: found.authority,
        counts_on: "net",
        source: found.source.name,
      };
      done((await supabase.rpc("save_kept_tax", { p_id: id, p })).error);
      return W.setup.saved;
    },
  );
}

/** What is usually kept back from one supplier. */
export async function setSupplierTax(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        contact: uuid(),
        tax: z.union([z.literal("").transform(() => null), z.uuid()]),
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      await requirePart("kept_tax");
      const set = await supabase.rpc("set_supplier_tax", {
        p_contact_id: d.contact,
        // The generated types do not know that nothing is allowed here.
        p_tax_id: d.tax as string,
      });
      done(set.error);
      return W.usualSaved;
    },
  );
}

/** The payment to the tax office for one list (FIN-99). */
export async function payKeptTax(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: MANAGER,
      schema: z.object({
        id: uuid(),
        lines: jsonField(z.array(z.uuid()).min(1).max(5000), W.errors.changed),
        account_id: z.uuid(M.account),
        amount: typedAmount.optional(),
        date: z.iso.date({ error: M.date }),
        reference: optionalText.pipe(z.string().max(120).nullable()),
        fx_rate: rateText,
        fx_divides: rateDivides,
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      try {
        const { country } = await getBusiness();
        // In the currency of the tax the form asks for no amount: it is all of the list.
        const amount = d.amount
          ? amountIn("amount", d.amount, await currencyOf(supabase, d.account_id), country)
          : null;
        must(
          await supabase.rpc("pay_kept_tax", {
            p_id: d.id,
            p_lines: d.lines,
            p_account_id: d.account_id,
            p_amount_minor: amount as number,
            p_date: d.date,
            p_reference: d.reference ?? undefined,
            ...rateArgs(d),
          }),
        );
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
      return W.paid;
    },
  );
}
