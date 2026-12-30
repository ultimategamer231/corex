"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ActionError,
  isoDate,
  must,
  optionalText,
  requiredText,
  runAction,
  uuid,
} from "@/lib/action";
import { invoiceName } from "@/lib/invoice-name";
import { amountText, toMinor } from "@/lib/finance";
import { rateArgs, rateDivides, rateText } from "@/lib/rates";
import type { FormState } from "@corex/product/form-state";
import { MANAGER } from "@/lib/roles";
import type { FinanceDb } from "@/lib/supabase";

const opts = <T>(schema: z.ZodType<T>) => ({
  roles: MANAGER,
  schema,
  revalidate: ["/invoices", "/"],
});

const invoiceSchema = z.object({
  id: uuid(),
  party_id: uuid("a customer"),
  currency: z.enum(["USD", "LRD"], { error: "Choose the currency" }),
  due_date: isoDate("the due date"),
  notes: optionalText,
});

/** Starts a draft invoice for a customer (SPEC.md 9.2). */
export async function createInvoice(_p: FormState, formData: FormData): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(formData, opts(invoiceSchema), async (d, { supabase }) => {
    id = must(
      await supabase.rpc("save_sales_invoice", {
        p_id: d.id,
        p_contact_id: d.party_id,
        p_currency: d.currency,
        p_due_date: d.due_date,
        p_notes: d.notes ?? "",
        p_lines: [],
      }),
    );
  });
  if (id && result.status === "success") redirect(`/invoices/${id}`);
  return result;
}

type Line = { description: string; quantity: string; price: number; account: string | null };

/** Saves a draft with its lines changed; the database works out every amount again. */
async function changeLines(db: FinanceDb, invoiceId: string, change: (lines: Line[]) => Line[]) {
  const draft = must(
    await db
      .from("sales_invoices")
      .select(
        "contact_id, currency, due_date, notes, sales_lines(id, line_no, description, quantity, unit_price_minor, account_id)",
      )
      .eq("id", invoiceId)
      .maybeSingle(),
  );
  if (!draft) throw new ActionError("This invoice does not exist any more.");
  const lines = draft.sales_lines
    .sort((a, b) => a.line_no - b.line_no)
    .map((l) => ({
      id: l.id,
      description: l.description,
      quantity: String(l.quantity),
      price: Number(l.unit_price_minor),
      account: l.account_id,
    }));
  must(
    await db.rpc("save_sales_invoice", {
      p_id: invoiceId,
      p_contact_id: draft.contact_id,
      p_currency: draft.currency,
      // A draft without a due date stays without one; the generated types do not know null.
      p_due_date: draft.due_date as string,
      p_notes: draft.notes ?? "",
      p_lines: change(lines),
    }),
  );
}

const lineSchema = z.object({
  invoice_id: uuid(),
  currency: z.enum(["USD", "LRD"]),
  description: requiredText("a description", 200),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, "Enter a quantity like 2 or 1.5")
    .refine((v) => Number(v) > 0, "The quantity must be greater than zero"),
  unit_price: amountText,
  account_id: uuid("an income category"),
});

/** Adds a line to a draft invoice; the amount is quantity times unit price (D16). */
export async function addLine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(lineSchema), async (d, { supabase }) => {
    const line = {
      description: d.description,
      quantity: d.quantity,
      price: toMinor(d.unit_price, d.currency),
      account: d.account_id,
    };
    await changeLines(supabase, d.invoice_id, (lines) => [...lines, line]);
    return "Line added.";
  });
}

const idSchema = z.object({ id: uuid() });
const removeSchema = z.object({ id: uuid(), line: z.coerce.number().int().positive() });

export async function removeLine(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(removeSchema), async (d, { supabase }) => {
    await changeLines(supabase, d.id, (lines) => lines.filter((_l, i) => i + 1 !== d.line));
    return "Line removed.";
  });
}

/** Issues a draft: it gets the next invoice number and can no longer change. */
export async function issueInvoice(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(idSchema), async (d, { supabase }) => {
    const number = must(await supabase.rpc("issue_sales_invoice", { p_id: d.id }));
    return `Invoice ${invoiceName({ number })} issued.`;
  });
}

const paymentSchema = z.object({
  payment_id: z.uuid(),
  invoice_id: uuid(),
  currency: z.enum(["USD", "LRD"]),
  amount: amountText,
  date: isoDate("the date received"),
  method: z.enum(["cash", "bank", "mobile_money", "other"], { error: "Choose how it was paid" }),
  account_id: uuid("the account it was paid into"),
  reference: optionalText,
  fx_rate: rateText,
  fx_divides: rateDivides,
});

/**
 * Records a full or partial payment, its receipt and the money in the account; retrying with the same payment id never pays twice (CORE-06).
 */
export async function recordPayment(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(paymentSchema), async (d, { supabase }) => {
    const [result] = must(
      await supabase.rpc("record_sales_payment", {
        p_id: d.payment_id,
        p_invoice_id: d.invoice_id,
        p_amount_minor: toMinor(d.amount, d.currency),
        p_method: d.method,
        p_account_id: d.account_id,
        p_date: d.date,
        p_reference: d.reference ?? undefined,
        ...rateArgs(d),
      }),
    );
    if (!result) throw new ActionError("The payment could not be recorded.");
    return `Payment recorded. Receipt RCT-${String(result.receipt_number).padStart(6, "0")} issued.`;
  });
}

const voidSchema = z.object({ id: uuid(), reason: requiredText("a reason", 500) });

/** Voids a payment and books its money back; the receipt stays, marked void. */
export async function voidPayment(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(voidSchema), async (d, { supabase }) => {
    must(await supabase.rpc("cancel_sales_payment", { p_id: d.id, p_reason: d.reason }));
    return "Payment voided. The money was booked back.";
  });
}

export async function voidInvoice(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, opts(voidSchema), async (d, { supabase }) => {
    must(await supabase.rpc("cancel_sales_invoice", { p_id: d.id, p_reason: d.reason }));
    return "Invoice voided.";
  });
}
