"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction } from "@/lib/action";
import { decimalOf, minorOf } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { jsonField } from "@/lib/sale-schema";
import { words } from "@/words";

const W = words.budgets;
const month = z.iso.date();

/** The plan of one category for a year. */
export async function saveBudget(_p: FormState, form: FormData): Promise<FormState> {
  const { country, main_currency: main } = await getBusiness();
  const schema = z.object({
    account: z.uuid(),
    months: jsonField(
      z
        .array(z.object({ month, amount: z.string().max(40) }))
        .min(1)
        .max(12),
      W.errors.amount,
    ),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("budgets");
    const lines = d.months.map((m) => ({
      account: d.account,
      month: m.month,
      amount: m.amount.trim() === "" ? 0 : minorOf(m.amount, main, country),
    }));
    if (lines.some((l) => l.amount === null || l.amount < 0))
      return { status: "error", message: W.errors.amount };
    must({ data: true, error: (await supabase.rpc("save_budget", { p_lines: lines })).error });
    return W.saved;
  });
}

/** A first plan from the figures of the year before (FIN-101). */
export async function fillBudget(_p: FormState, form: FormData): Promise<FormState> {
  const { country, report_basis: basis } = await getBusiness();
  const schema = z.object({
    year: month,
    percent: z.string().transform((typed, ctx) => {
      const minus = typed.trim().startsWith("-");
      const text = typed.trim().replace(/^[-+]/, "");
      const n = text === "" ? "0" : decimalOf(text, country, 2);
      const percent = n === null ? NaN : Number(n) * (minus ? -1 : 1);
      if (percent >= -90 && percent <= 900) return percent;
      ctx.addIssue({ code: "custom", message: W.errors.percent });
      return z.NEVER;
    }),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("budgets");
    const args = { p_year_start: d.year, p_percent: d.percent, p_basis: basis };
    return W.filled(must(await supabase.rpc("fill_budget", args)));
  });
}

/** Opens the plan of the chosen category. */
export async function planCategory(_p: FormState, form: FormData): Promise<FormState> {
  const { account, year } = z.object({ account: z.uuid(), year: month }).parse({
    account: form.get("account"),
    year: form.get("year"),
  });
  redirect(`/budgets/${account}?year=${year.slice(0, 7)}`);
}
