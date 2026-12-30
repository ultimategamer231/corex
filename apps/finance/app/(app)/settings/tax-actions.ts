"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { decimalOf } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { COUNTRY_STARTS } from "@/content/countries";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const T = words.setup.taxes.errors;
const S = words.taxes.setup;
/** Settings are never saved in a demo: everybody shares it. */
const options = <X extends z.ZodType>(schema: X) => ({
  roles: MANAGER,
  schema,
  revalidate: ["/"],
  demoBlocked: true,
});

/** A percentage as people here type it, as a number from 0 to 100. */
const percent = (country: string, places: number) =>
  z
    .string()
    .optional()
    .transform((typed, ctx) => {
      if (typed === undefined || (places === 2 && !typed.trim())) return null;
      const read = decimalOf(typed, country, places);
      if (read !== null && Number(read) <= 100) return Number(read);
      ctx.addIssue({ code: "custom", message: T.percent });
      return z.NEVER;
    });
const name = z.string({ error: T.name }).trim().min(1, T.name).max(40);
const text = (max: number) => z.string().trim().max(max).optional();

/** A new tax, a new percentage from a day on, or a change of its name (FIN-17, FIN-67). */
export async function saveTax(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  const schema = z.object({
    id: uuid(),
    name,
    percent: percent(country, 4),
    claim: percent(country, 2),
    from: z.union([z.literal(""), z.iso.date({ error: T.from })]).optional(),
    rate_name: text(40),
    source: text(300),
    active: z
      .enum(["yes", "no"])
      .transform((v) => v === "yes")
      .optional(),
  });
  return runAction(form, options(schema), async (d, { supabase }) => {
    must(
      await supabase.rpc("save_tax", {
        p_id: d.id,
        p_name: d.name,
        // Nothing here means: keep it. The generated types do not know null.
        p_percent: d.percent as number,
        p_from: (d.from || null) as string,
        p_active: d.active ?? true,
        p_claim: d.claim ?? undefined,
        p_rate_name: d.rate_name || undefined,
        p_source: d.source || undefined,
      }),
    );
    return words.setup.saved;
  });
}

/** The taxes found for a country, after somebody looked at them and said yes (FIN-25). */
export async function startCountryTax(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  const start = COUNTRY_STARTS[country];
  if (!start) return { status: "error", message: S.notChecked };
  const schema = z
    .object({ id: uuid(), sure: z.string().optional() })
    .loose()
    .transform((d, ctx) => {
      const rates = start.tax.flatMap((found, i) => {
        if (d[`use_${i}`] === undefined) return [];
        const read = z
          .object({ name, percent: percent(country, 4), from: z.iso.date({ error: T.from }) })
          .safeParse({ name: d[`name_${i}`], percent: d[`percent_${i}`], from: d[`from_${i}`] });
        if (read.success)
          return [{ ...read.data, source: found.sources.map((s) => s.name).join("; ") }];
        for (const issue of read.error.issues)
          ctx.addIssue({
            code: "custom",
            path: [`${String(issue.path[0])}_${i}`],
            message: issue.message,
          });
        return [];
      });
      return { id: d.id, sure: d.sure, rates: rates.sort((a, b) => a.from.localeCompare(b.from)) };
    });
  return runAction(form, options(schema), async (d, { supabase }) => {
    if (d.sure !== "yes") throw new ActionError(S.sure);
    const [first] = d.rates;
    if (!first) throw new ActionError(S.startNone);
    // One tax that changes its percentage and its name. Sent twice, it is saved once.
    for (const rate of d.rates)
      must(
        await supabase.rpc("save_tax", {
          p_id: d.id,
          p_name: first.name,
          p_percent: rate.percent as number,
          p_from: rate.from,
          p_rate_name: rate.name,
          p_source: rate.source,
        }),
      );
    return S.startSaved;
  });
}

/** When tax counts, from a day on (FIN-68). */
export async function saveDueRule(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    from: z.iso.date({ error: T.from }),
    when: z.enum(["sent", "paid"]),
  });
  return runAction(form, options(schema), async (d, { supabase }) => {
    must(await supabase.rpc("save_tax_due_rule", { p_from: d.from, p_when: d.when }));
    return words.setup.saved;
  });
}

/** How often a return is made, from when on and in which currency (FIN-69, FIN-70). */
export async function saveTaxReturn(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({
    period: z.coerce.number().int(),
    first_month: z.coerce.number().int().min(1).max(12),
    first_day: z.iso.date({ error: S.badDay }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    due_days: z.union([
      z.literal("").transform(() => null),
      z.coerce.number({ error: S.badDays }).int(S.badDays).min(1, S.badDays).max(366, S.badDays),
    ]),
    left_over: z.enum(["carry", "ask_back"]),
  });
  return runAction(form, options(schema), async (d, { supabase }) => {
    must(
      await supabase.rpc("save_tax_setup", {
        p_period_months: d.period,
        p_first_month: d.first_month,
        p_first_day: d.first_day,
        p_currency: d.currency,
        p_due_days: d.due_days as number,
        p_left_over: d.left_over,
      }),
    );
    return words.setup.saved;
  });
}
