"use server";

import type { FormState } from "@corex/product/form-state";
import { money } from "@corex/product/format";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import { amountText, METHOD_IDS, toMinor } from "@/lib/clinic";
import { ADMIN, BILLING } from "@/lib/roles";

const PAGES = ["/deposits", "/appointments", "/billing", "/reports", "/"];

const foundSchema = z.object({
  id: uuid("a deposit"),
  currency: z.enum(["USD", "LRD"]),
  amount: amountText,
});

/** The cashier saw the money on the center's own phone (CLN-31). */
export async function confirmDeposit(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: BILLING, schema: foundSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      const minor = toMinor(d.amount, d.currency);
      must(
        await supabase.rpc("check_deposit", {
          p_deposit_id: d.id,
          p_found: true,
          p_amount_minor: minor,
        }),
      );
      return `${money(minor, d.currency)} received. It comes off the patient's bill.`;
    },
  );
}

const takeSchema = z
  .object({
    id: uuid(),
    admission_id: uuid("the patient"),
    currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
    amount: amountText,
    method: z.enum(METHOD_IDS, { error: "Choose how the patient paid" }),
    reference: optionalText.pipe(z.string().max(60, "Use at most 60 characters").nullable()),
  })
  .refine((d) => d.method === "cash" || d.reference, {
    path: ["reference"],
    message: "Type the reference of the payment",
  });

/** Money paid when a patient gets a bed: it counts at once and comes off the bill later. */
export async function takeDeposit(_p: FormState, formData: FormData): Promise<FormState> {
  let taken: string | null = null;
  const result = await runAction(
    formData,
    { roles: BILLING, schema: takeSchema, revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("take_deposit", {
          p_id: d.id,
          p_admission_id: d.admission_id,
          p_amount_minor: toMinor(d.amount, d.currency),
          p_currency: d.currency,
          p_method: d.method,
          p_reference: d.reference ?? undefined,
        }),
      );
      taken = `/deposits?tab=confirmed&open=${d.id}`;
    },
  );
  if (taken && result.status === "success") redirect(taken);
  return result;
}

export async function depositNotFound(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: BILLING, schema: z.object({ id: uuid(), reason: optionalText }), revalidate: PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("check_deposit", {
          p_deposit_id: d.id,
          p_found: false,
          p_note: d.reason ?? undefined,
        }),
      );
      return "Marked as not found. The patient can send another reference.";
    },
  );
}

/** Money back without a bill: the Admin, and never whoever took it in (CLN-30). */
export async function returnDeposit(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ADMIN,
      schema: z.object({
        id: uuid(),
        currency: z.enum(["USD", "LRD"]),
        reason: requiredText("the reason", 300),
      }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      const back = must(
        await supabase.rpc("return_deposit", { p_deposit_id: d.id, p_reason: d.reason }),
      );
      return `Send ${money(back, d.currency)} back to the patient now.`;
    },
  );
}

/** Takes the deposit off a bill, with a receipt like every payment. */
export async function putDepositOnBill(_p: FormState, formData: FormData): Promise<FormState> {
  let paid: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: BILLING,
      schema: z.object({ payment_id: uuid(), deposit_id: uuid(), invoice_id: uuid() }),
      revalidate: PAGES,
    },
    async (d, { supabase }) => {
      const [row] = must(
        await supabase.rpc("use_deposit", {
          p_payment_id: d.payment_id,
          p_deposit_id: d.deposit_id,
          p_invoice_id: d.invoice_id,
        }),
      );
      if (!row) throw new ActionError("The deposit could not be used.");
      paid = `/billing/${d.invoice_id}?receipt=${row.receipt_id}`;
    },
  );
  if (paid && result.status === "success") redirect(paid);
  return result;
}
