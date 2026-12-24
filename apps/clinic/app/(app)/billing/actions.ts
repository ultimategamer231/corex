"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ActionError,
  found,
  must,
  optionalText,
  requiredText,
  runAction,
  uuid,
} from "@/lib/action";
import { amountText, MAX_WAYS, METHOD_IDS, toMinor } from "@/lib/clinic";
import type { FormState } from "@corex/product/form-state";
import { ADMIN, BILLING } from "@/lib/roles";

const opts = <T>(schema: z.ZodType<T>) => ({
  roles: BILLING,
  schema,
  revalidate: ["/billing", "/patients", "/"],
});

const MONEY_PAGES = [
  "/billing",
  "/refunds",
  "/products",
  "/patients",
  "/queue",
  "/my-patients",
  "/",
];

const billSchema = z
  .object({
    patient_id: uuid("the patient"),
    currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
    payer_type: z.enum(["self", "insurance", "company"], { error: "Choose who pays" }),
    payer_name: optionalText,
    encounter_id: z
      .string()
      .optional()
      .transform((v) => v || null),
    notes: optionalText,
  })
  .refine((d) => d.payer_type === "self" || d.payer_name, {
    path: ["payer_name"],
    message: "Enter the insurer or company",
  });

/** Starts a draft bill for a patient, for a visit when one is chosen (SPEC.md 8.2). */
export async function createBill(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(formData, opts(billSchema), async (d, { supabase }) => {
    const row = must(
      await supabase
        .from("invoices")
        .insert({
          party_type: "patient",
          party_id: d.patient_id,
          currency: d.currency,
          payer_type: d.payer_type,
          payer_name: d.payer_type === "self" ? null : d.payer_name,
          encounter_id: d.encounter_id,
          notes: d.notes,
        })
        .select("id")
        .single(),
    );
    id = row.id;
  });
  if (id && result.status === "success") redirect(`/billing/${id}`);
  return result;
}

const chargesSchema = z
  .object({
    charge_ids: z
      .union([z.string(), z.array(z.string())], { error: "Choose what goes on the bill" })
      .transform((v) => (Array.isArray(v) ? v : [v]))
      .pipe(z.array(z.uuid()).min(1).max(200)),
    payer_type: z.enum(["self", "insurance", "company"], { error: "Choose who pays" }),
    payer_name: optionalText,
  })
  .refine((d) => d.payer_type === "self" || d.payer_name, {
    path: ["payer_name"],
    message: "Enter the insurer or company",
  });

/** One bill from what was ordered for a patient, ready to be paid (CLN-32). */
export async function billCharges(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    formData,
    {
      ...opts(chargesSchema),
      revalidate: ["/billing", "/patients", "/queue", "/my-patients", "/"],
    },
    async (d, { supabase }) => {
      id = must(
        await supabase.rpc("bill_charges", {
          p_charge_ids: d.charge_ids,
          p_payer_type: d.payer_type,
          p_payer_name: d.payer_name ?? undefined,
        }),
      );
    },
  );
  if (id && result.status === "success") redirect(`/billing/${id}`);
  return result;
}

const lineSchema = z.object({
  invoice_id: uuid(),
  service_id: uuid("a service"),
  quantity: z.coerce
    .number({ error: "Enter the quantity" })
    .int("Enter a whole number")
    .min(1, "At least 1")
    .max(999, "At most 999"),
});

/**
 * Adds a service to a draft bill at its price-list price, read on the server so the
 * total is always the sum of service lines (CLN-07).
 */
export async function addService(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(lineSchema), async (d, { supabase }) => {
    const [invoice, service] = await Promise.all([
      supabase.from("invoices").select("currency, status").eq("id", d.invoice_id).maybeSingle(),
      supabase
        .from("services")
        .select("name, code, price_minor, currency, active")
        .eq("id", d.service_id)
        .maybeSingle(),
    ]);
    const bill = found(invoice, "Bill not found.");
    const s = found(service, "Choose a service.");
    if (bill.status !== "draft") throw new ActionError("Only a draft bill can change.");
    if (!s.active) throw new ActionError("This service is no longer offered.");
    if (s.currency !== bill.currency) {
      throw new ActionError(
        `This service is priced in ${s.currency}; the bill is in ${bill.currency}.`,
      );
    }
    must(
      await supabase.from("invoice_lines").insert({
        invoice_id: d.invoice_id,
        description: `${s.name} (${s.code})`,
        quantity: d.quantity,
        unit_amount_minor: Number(s.price_minor),
        amount_minor: Number(s.price_minor) * d.quantity,
      }),
    );
    return `${s.name} added.`;
  });
}

const idSchema = z.object({ id: uuid() });

export async function removeLine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(idSchema), async (d, { supabase }) => {
    must(await supabase.from("invoice_lines").delete().eq("id", d.id));
    return "Line removed.";
  });
}

/** Issues a draft: it gets the next bill number and can no longer change. */
export async function issueBill(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(idSchema), async (d, { supabase }) => {
    const number = must(await supabase.rpc("issue_invoice", { p_invoice_id: d.id }));
    return `Bill No. ${number} issued.`;
  });
}

/** The ways one payment was made: `method_0`, `amount_0`, `reference_0`, `method_1`, ... */
const paymentSchema = z
  .looseObject({
    payment_id: z.uuid(),
    invoice_id: uuid(),
    currency: z.enum(["USD", "LRD"]),
  })
  .transform((d, ctx) => {
    const parts: { method: string; amount_minor: number; reference: string | null }[] = [];
    for (let i = 0; i < MAX_WAYS; i++) {
      if (d[`method_${i}`] === undefined) continue;
      const method = z.enum(METHOD_IDS).safeParse(d[`method_${i}`]);
      const amount = amountText.safeParse(d[`amount_${i}`]);
      if (!amount.success)
        ctx.addIssue({
          code: "custom",
          path: [`amount_${i}`],
          message: amount.error.issues[0]?.message ?? "Enter the amount",
        });
      if (!method.success)
        ctx.addIssue({ code: "custom", path: [`method_${i}`], message: "Choose how it was paid" });
      if (!amount.success || !method.success) continue;
      parts.push({
        method: method.data,
        amount_minor: toMinor(amount.data, d.currency),
        reference: optionalText.parse(d[`reference_${i}`]),
      });
    }
    if (parts.length === 0 && ctx.issues.length === 0)
      ctx.addIssue({ code: "custom", path: ["amount_0"], message: "Enter the amount" });
    return { ...d, parts };
  });

/**
 * Records a full or partial payment, in one or more ways, with one receipt (CLN-33). A
 * retry never pays twice (CORE-06).
 */
export async function takePayment(_p: FormState, formData: FormData): Promise<FormState> {
  let paid = "";
  const result = await runAction(
    formData,
    { ...opts(paymentSchema), revalidate: MONEY_PAGES },
    async (d, { supabase }) => {
      const [row] = must(
        await supabase.rpc("take_payment", {
          p_payment_id: d.payment_id,
          p_invoice_id: d.invoice_id,
          p_currency: d.currency,
          p_parts: d.parts,
        }),
      );
      if (!row) throw new ActionError("The payment could not be recorded.");
      paid = `/billing/${d.invoice_id}?receipt=${row.receipt_id}`;
    },
  );
  if (paid && result.status === "success") redirect(paid);
  return result;
}

const refundSchema = z.object({
  line_id: uuid("what was not given"),
  currency: z.enum(["USD", "LRD"]),
  amount: amountText,
  method: z.enum(METHOD_IDS, { error: "Choose how to give it back" }),
  reference: optionalText,
  reason: requiredText("the reason", 500),
});

/** Asks the Admin to take something off the bill and give the money back (CLN-30). */
export async function askRefund(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { ...opts(refundSchema), revalidate: MONEY_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("ask_refund", {
          p_line_id: d.line_id,
          p_amount_minor: toMinor(d.amount, d.currency),
          p_method: d.method,
          p_reason: d.reason,
          p_reference: d.reference ?? undefined,
        }),
      );
      return "The Admin is asked. Give the money back after the approval.";
    },
  );
}

const voidSchema = z.object({ id: uuid(), reason: requiredText("a reason", 500) });

/** A payment typed in by mistake: the Admin decides about it too (CLN-30). */
export async function askPaymentCancel(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { ...opts(voidSchema), revalidate: MONEY_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("ask_payment_cancel", { p_payment_id: d.id, p_reason: d.reason }));
      return "The Admin is asked. The payment counts until the approval.";
    },
  );
}

export async function withdrawRefund(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { ...opts(idSchema), revalidate: MONEY_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("withdraw_refund", { p_refund_id: d.id }));
      return "Taken back.";
    },
  );
}

const discountSchema = z.object({
  invoice_id: uuid(),
  currency: z.enum(["USD", "LRD"]),
  amount: amountText,
  reason: requiredText("the reason", 500),
});

/** Only the Admin (CLN-32); the bill shows it with the reason. */
export async function giveDiscount(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: ADMIN, schema: discountSchema, revalidate: MONEY_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("give_discount", {
          p_invoice_id: d.invoice_id,
          p_amount_minor: toMinor(d.amount, d.currency),
          p_reason: d.reason,
        }),
      );
      return "Discount given.";
    },
  );
}

export async function voidBill(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(voidSchema), async (d, { supabase }) => {
    must(await supabase.rpc("void_invoice", { p_invoice_id: d.id, p_reason: d.reason }));
    return "Bill voided.";
  });
}
