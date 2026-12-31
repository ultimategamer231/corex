"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { minorOf, typedAmount } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { amountIn, FieldError, fieldState } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.forecast;
const E = W.errors;

/** Money the owner expects and no invoice or bill knows about. */
export async function saveExpected(_p: FormState, form: FormData): Promise<FormState> {
  const { country, main_currency: main } = await getBusiness();
  const schema = z.object({
    id: uuid(),
    name: z.string({ error: E.name }).trim().min(1, E.name).max(120),
    kind: z.enum(["in", "out"], { error: E.kind }),
    day: z.iso.date({ error: words.money.errors.date }),
    amount: typedAmount,
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("forecast");
    try {
      const p = { ...d, amount: amountIn("amount", d.amount, main, country), active: true };
      const { error } = await supabase.rpc("save_expected", { p_id: d.id, p });
      must({ data: true, error });
    } catch (error) {
      if (error instanceof FieldError) return fieldState(error);
      throw error;
    }
    return W.saved;
  });
}

export async function removeExpected(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      await requirePart("forecast");
      const old = must(
        await supabase
          .from("expected_items")
          .select("name, kind, day, amount_minor")
          .eq("id", id)
          .single(),
      );
      const p = { ...old, amount: old.amount_minor, active: false };
      const { error } = await supabase.rpc("save_expected", { p_id: id, p });
      must({ data: true, error });
      return W.removed;
    },
  );
}

/** When to warn, and when late invoices usually come in. */
export async function saveForecastSettings(_p: FormState, form: FormData): Promise<FormState> {
  const { country, main_currency: main } = await getBusiness();
  const schema = z.object({
    low: z.string().max(40),
    late: z.union([
      z.literal("").transform(() => null),
      z.coerce.number({ error: E.days }).int(E.days).min(0, E.days).max(90, E.days),
    ]),
  });
  return runAction(
    form,
    { roles: MANAGER, schema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      await requirePart("forecast");
      const low = d.low.trim() === "" ? 0 : minorOf(d.low, main, country);
      if (low === null || low < 0)
        return { status: "error", fieldErrors: { low: words.money.errors.amount } };
      const { error } = await supabase.rpc("save_forecast_settings", {
        p_low: low,
        // The generated types do not know that nothing is allowed here.
        p_late_days: d.late as number,
      });
      must({ data: true, error });
      return W.saved;
    },
  );
}
