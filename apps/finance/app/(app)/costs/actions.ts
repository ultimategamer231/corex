"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { amountIn, FieldError } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.costs;
const E = W.errors;
const name = z.string({ error: E.name }).trim().min(1, E.name).max(160);

const spreadSchema = z.object({
  id: uuid(),
  kind: z.enum(["money", "bill"], { error: E.source }),
  source: z.uuid(E.source),
  account: z.uuid(E.source),
  name,
  amount: typedAmount,
  first: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, E.first),
  months: z.coerce.number({ error: E.months }).int(E.months).min(2, E.months).max(120, E.months),
});

/** A cost that belongs to several months (FIN-100). */
export async function spreadCost(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    spreadSchema,
    async (d, { supabase, country }) => {
      await requirePart("spreading");
      const { main_currency: main } = await getBusiness();
      const p = {
        source_kind: d.kind,
        source_id: d.source,
        account: d.account,
        amount: amountIn("amount", d.amount, main, country),
        first_month: `${d.first}-01`,
        months: d.months,
        name: d.name,
      };
      must(await supabase.rpc("spread_cost", { p_id: d.id, p }));
      return `/costs/${d.id}?done=spread`;
    },
    MANAGER,
  );
}

/** Ends it before its last month, or takes the whole spreading back. */
export async function endSpread(_p: FormState, form: FormData): Promise<FormState> {
  const reason = z.string({ error: words.closing.errors.reason }).trim();
  const schema = z.object({
    id: uuid(),
    undo: z.enum(["yes", "no"]),
    reason: reason.min(1, words.closing.errors.reason).max(500),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    const undo = d.undo === "yes";
    const args = { p_id: d.id, p_reason: d.reason, p_undo: undo };
    must({ data: true, error: (await supabase.rpc("end_spread", args)).error });
    return undo ? W.undone : W.ended;
  });
}

const earlySchema = z.object({
  id: uuid(),
  name: name.max(280),
  amount: typedAmount,
  category: z.uuid(E.category),
  date: z.iso.date({ error: words.money.errors.date }),
});

/** Work or goods that came before their bill: counted now, taken back next month. */
export async function countEarly(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: earlySchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      await requirePart("spreading");
      const { main_currency: main, country } = await getBusiness();
      let amount: number;
      try {
        amount = amountIn("amount", d.amount, main, country);
      } catch (error) {
        if (error instanceof FieldError)
          return { status: "error", fieldErrors: { [error.field]: error.message } };
        throw error;
      }
      const waiting = must(
        await supabase.from("chart_accounts").select("id").eq("key", "estimated_costs").single(),
      );
      const p = {
        kind: "normal",
        date: d.date,
        memo: W.earlyMemo(d.name),
        back: true,
        lines: [
          { account: d.category, debit: amount },
          { account: waiting.id, credit: amount },
        ],
      };
      must(await supabase.rpc("write_entry", { p_id: d.id, p }));
      return W.earlyDone;
    },
  );
}
