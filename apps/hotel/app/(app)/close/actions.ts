"use server";

import { amountField, isoDate } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction } from "@/lib/action";
import { readNotes } from "@/lib/cash";
import { CURRENCY_NAMES } from "@/lib/money";
import { DESK, OFFICE } from "@/lib/roles";
import { keyOf } from "@/lib/schemas";

const ALL_PAGES = ["/"];
const out = z
  .string()
  .optional()
  .transform((v) => v?.trim() || "0")
  .pipe(amountField("Enter an amount, or leave it empty", { zero: true, max: 10_000_000_000n }));

const countSchema = z.looseObject({ id: z.uuid(), day: isoDate("the day") }).transform((d, ctx) => {
  const notes = readNotes(d);
  if (notes) return { id: d.id, day: d.day, notes };
  ctx.addIssue({ code: "custom", message: "Enter how many notes there are, in whole numbers." });
  return z.NEVER;
});

export async function countCash(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: countSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("count_cash", { p_id: d.id, p_day: d.day, p_notes: d.notes }));
      return "Counted. Now look at the difference.";
    },
  );
}

export async function explainCount(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({ id: z.uuid(), note: requiredText("why", 500) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("explain_count", { p_id: d.id, p_note: d.note }));
      return "Saved.";
    },
  );
}

export async function closeDay(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        id: z.uuid(),
        usd: out,
        lrd: out,
        note: optionalText,
        unsent: optionalText,
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("close_day", {
          p_count: d.id,
          p_usd_out: d.usd,
          p_lrd_out: d.lrd,
          p_note: orNull(d.note),
          p_unsent: orNull(d.unsent),
        }),
      );
      return "The day is closed.";
    },
  );
}

export async function moveCash(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        into: z.enum(["in", "out"]),
        currency: z.enum(keyOf(CURRENCY_NAMES)),
        amount: amountField("Enter an amount, for example 45", { max: 10_000_000_000n }),
        reason: requiredText("why", 300),
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("move_cash", {
          p_id: crypto.randomUUID(),
          p_currency: d.currency,
          p_amount: d.amount,
          p_in: d.into === "in",
          p_reason: d.reason,
        }),
      );
      return "Written down.";
    },
  );
}
