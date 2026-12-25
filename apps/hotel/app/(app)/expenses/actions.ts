"use server";

import { amountField } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, orNull, requiredText, runAction } from "@/lib/action";
import { EXPENSES } from "@/lib/cash";
import { CURRENCY_NAMES, METHODS } from "@/lib/money";
import { DESK, OFFICE } from "@/lib/roles";
import { checkbox, keyOf } from "@/lib/schemas";

const ALL_PAGES = ["/"];

export async function askExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DESK,
      schema: z.object({
        what: requiredText("what it is for", 200),
        kind: z.enum(keyOf(EXPENSES)),
        detail: optionalText,
        amount: amountField("Enter an amount, for example 45", { max: 10_000_000_000n }),
        currency: z.enum(keyOf(CURRENCY_NAMES)),
        method: z.enum(keyOf(METHODS)),
        repair: z.uuid().optional(),
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_expense", {
          p_id: crypto.randomUUID(),
          p_kind: d.kind,
          p_what: d.what,
          p_detail: orNull(d.detail),
          p_amount: d.amount,
          p_currency: d.currency,
          p_method: d.method,
          p_repair: orNull(d.repair),
        }),
      );
      return "Asked. Somebody else says yes or no.";
    },
  );
}

export async function decideExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), approve: checkbox, reason: optionalText }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("decide_expense", {
          p_id: d.id,
          p_approve: d.approve,
          p_note: orNull(d.reason),
        }),
      );
      return d.approve ? "Approved. It can be paid now." : "Refused.";
    },
  );
}

export async function payExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DESK, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("pay_expense", { p_id: d.id }));
      return "Paid.";
    },
  );
}

export async function correctExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({ id: z.uuid(), reason: requiredText("why", 300) }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("correct_expense", { p_id: d.id, p_reason: d.reason }));
      return "Taken back. Both lines stay.";
    },
  );
}
