"use server";

import { amountField } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, isoDate, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { MAX_MINOR } from "@/lib/giving-form";
import { photoOf, saveReceipt } from "@/lib/receipts";
import { MONEY, TREASURER } from "@/lib/roles";
import { keyOf } from "@/lib/schemas";
import { PAID_WITH } from "@/lib/spending";

const revalidate = ["/"];
const amount = amountField("Enter an amount, for example 25.00", { max: MAX_MINOR });
const optionalDay = z
  .literal("")
  .transform(() => undefined)
  .or(isoDate("the day"))
  .optional();
const optionalChoice = z
  .literal("")
  .transform(() => undefined)
  .or(z.uuid())
  .optional();
const short = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters`).optional();
const reason = requiredText("the reason", 200);

/** Asks for money. The photo comes after: a bad picture never loses what was typed. */
export async function askExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  let asked = "";
  let photoFailed = false;
  const result = await runAction(
    formData,
    {
      roles: MONEY,
      schema: z.object({
        id: z.uuid(),
        branch: z.uuid({ error: "Choose a branch" }).optional(),
        what: requiredText("what it is for", 80),
        detail: short(300),
        department: optionalChoice,
        type: uuid("what it is paid from"),
        currency: z.enum(["LRD", "USD"], { error: "Choose the currency" }),
        amount,
        needed: optionalDay,
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      asked = must(
        await supabase.rpc("ask_expense", {
          p_id: d.id,
          p_branch: await branchFor(d.branch),
          p_what: d.what,
          p_detail: orNull(d.detail || null),
          p_department: orNull(d.department),
          p_type: d.type,
          p_currency: d.currency,
          p_amount: d.amount,
          p_needed_on: orNull(d.needed),
        }),
      );
      const photo = photoOf(formData);
      if (!photo) return;
      try {
        await saveReceipt(supabase, asked, photo);
      } catch (failure) {
        if (!(failure instanceof ActionError)) throw failure;
        photoFailed = true;
      }
    },
  );
  if (result.status === "success")
    redirect(`/expenses/${asked}${photoFailed ? "?photo=failed" : ""}`);
  return result;
}

const one = z.object({ expense: uuid() });

export async function approveExpense(_previous: FormState, formData: FormData) {
  return runAction(formData, { roles: MONEY, schema: one, revalidate }, async (d, { supabase }) => {
    must(
      await supabase.rpc("decide_expense", {
        p_expense: d.expense,
        p_approve: true,
        p_reason: orNull<string>(null),
      }),
    );
    return "Approved. The treasurer can pay it.";
  });
}

export async function refuseExpense(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: MONEY, schema: one.extend({ reason }), revalidate },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("decide_expense", {
          p_expense: d.expense,
          p_approve: false,
          p_reason: d.reason,
        }),
      );
      return "Refused.";
    },
  );
}

export async function withdrawExpense(_previous: FormState, formData: FormData) {
  return runAction(formData, { roles: MONEY, schema: one, revalidate }, async (d, { supabase }) => {
    must(await supabase.rpc("withdraw_expense", { p_expense: d.expense }));
    return "Taken back.";
  });
}

export async function payExpense(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: TREASURER,
      schema: one.extend({
        amount,
        date: isoDate("the day"),
        method: z.enum(keyOf(PAID_WITH), { error: "Choose how it was paid" }),
        reference: short(60),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("pay_expense", {
          p_expense: d.expense,
          p_amount: d.amount,
          p_paid_on: d.date,
          p_method: d.method,
          p_reference: orNull(d.reference || null),
        }),
      );
      const photo = photoOf(formData);
      if (!photo) return "Paid.";
      try {
        await saveReceipt(supabase, d.expense, photo);
      } catch (failure) {
        if (!(failure instanceof ActionError)) throw failure;
        return `Paid. ${failure.message}`;
      }
      return "Paid.";
    },
  );
}

export async function cancelExpense(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    { roles: MONEY, schema: one.extend({ reason }), revalidate },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_expense", { p_expense: d.expense, p_reason: d.reason }));
      return "Cancelled.";
    },
  );
}

export async function addReceipt(_previous: FormState, formData: FormData) {
  return runAction(formData, { roles: MONEY, schema: one, revalidate }, async (d, { supabase }) => {
    const photo = photoOf(formData);
    if (!photo) throw new ActionError("Choose a photo.");
    await saveReceipt(supabase, d.expense, photo);
    return "Photo saved.";
  });
}
