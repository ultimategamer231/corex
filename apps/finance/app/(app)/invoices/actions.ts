"use server";

import type { FormState } from "@corex/product/form-state";
import { appAddress } from "@corex/product/address";
import { newSecret, secretHash } from "@corex/product/device-secret";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { priceOf } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { DOCUMENTS } from "@/lib/document";
import { amountIn, contactOf, currencyOf, FieldError, fieldState } from "@/lib/entries";
import { rateArgs } from "@/lib/rates";
import { MANAGER, type Role, RECORDERS } from "@/lib/roles";
import {
  creditNoteSchema,
  itemSchema,
  linesFor,
  paymentSchema,
  refundSchema,
  type Sale,
  saleSchema,
} from "@/lib/sale-schema";
import { loadCredits, loadOpenInvoices } from "@/lib/selling";
import { requireSelling } from "@/lib/selling";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.selling;
const E = W.errors;
type Work<T> = (d: T, ctx: { supabase: FinanceDb; country: string }) => Promise<string>;

/**
 * Runs a save and opens the page it answers with; what is wrong with a field is shown beside
 * it. Staff may sell when the Owner allows it, which the database checks (may_sell).
 */
async function saveAndOpen<T>(
  form: FormData,
  schema: z.ZodType<T>,
  save: Work<T>,
  roles: readonly Role[] = RECORDERS,
): Promise<FormState> {
  let page: string | null = null;
  const result = await runAction(
    form,
    { roles, schema, revalidate: ["/"] },
    async (d, { supabase }) => {
      const { country } = await getBusiness();
      try {
        page = await save(d, { supabase, country });
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
    },
  );
  if (page && result.status === "success") redirect(page);
  return result;
}

async function partsOf(d: Sale, db: FinanceDb, country: string) {
  const read = linesFor(d.lines, d.currency, country);
  if ("wrong" in read) throw new FieldError("lines", read.wrong);
  if (d.then === "finish" && read.lines.length === 0) throw new FieldError("lines", E.lines);
  const contact = await contactOf(db, {
    id: d.id,
    counterparty_id: d.party_id,
    contact_name: d.party_name,
    type: "income",
  });
  if (!contact) throw new FieldError("party_id", E.customer);
  return {
    p_id: d.id,
    p_contact_id: contact,
    p_currency: d.currency,
    p_notes: d.notes ?? "",
    p_lines: read.lines,
    p_more: {
      date: d.date,
      reference: d.reference,
      tax_included: d.tax_included,
      ...(d.revision ? { revision: d.revision } : {}),
    },
  };
}

/** A new or changed invoice. "Finish and send" also gives it its number (FIN-18). */
export async function saveInvoice(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, saleSchema, async (d, { supabase, country }) => {
    must(
      await supabase.rpc("save_sales_invoice", {
        ...(await partsOf(d, supabase, country)),
        p_due_date: d.until,
      }),
    );
    if (d.then === "draft") return `/invoices/${d.id}?done=saved`;
    must(await supabase.rpc("issue_sales_invoice", { p_id: d.id, p_date: d.date, ...rateArgs(d) }));
    return `/invoices/${d.id}?done=sent`;
  });
}

export async function saveQuote(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, saleSchema, async (d, { supabase, country }) => {
    must(
      await supabase.rpc("save_quote", {
        ...(await partsOf(d, supabase, country)),
        p_valid_until: d.until,
      }),
    );
    if (d.then === "draft") return `/invoices/quotes/${d.id}?done=saved`;
    must(await supabase.rpc("send_quote", { p_id: d.id, p_date: d.date }));
    return `/invoices/quotes/${d.id}?done=sent`;
  });
}

const idSchema = z.object({ id: uuid() });
const sale = idSchema.extend({ kind: z.enum(["invoice", "quote"]) });

/** Gives a draft its number, from its own page. */
export async function finishDraft(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, sale, async ({ id, kind }, { supabase }) => {
    if (kind === "quote") must(await supabase.rpc("send_quote", { p_id: id }));
    else must(await supabase.rpc("issue_sales_invoice", { p_id: id }));
    return `/invoices/${kind === "quote" ? "quotes/" : ""}${id}?done=sent`;
  });
}

export async function deleteDraft(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, sale, async ({ id, kind }, { supabase }) => {
    must(
      await supabase.rpc(kind === "quote" ? "delete_quote_draft" : "delete_sales_draft", {
        p_id: id,
      }),
    );
    return kind === "quote" ? "/invoices/quotes" : "/invoices";
  });
}

export async function answerQuote(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({ answer: z.enum(["yes", "no"]) });
  return runAction(
    form,
    { roles: RECORDERS, schema, revalidate: ["/invoices"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("answer_quote", { p_id: d.id, p_accepted: d.answer === "yes" }));
      return W.answered;
    },
  );
}

/** One quote becomes one invoice, however often the button is pressed. */
export async function quoteToInvoice(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, idSchema.extend({ invoice: uuid() }), async (d, { supabase }) => {
    const id = must(
      await supabase.rpc("quote_to_invoice", { p_id: d.id, p_invoice_id: d.invoice }),
    );
    return `/invoices/${id}/edit?done=invoiced`;
  });
}

const cancelSchema = idSchema.extend({
  reason: z.string({ error: E.reason }).trim().min(1, E.reason).max(500),
});
const CANCEL = {
  invoice: "cancel_sales_invoice",
  payment: "cancel_sales_payment",
  credit_note: "cancel_credit_note",
  credit_use: "cancel_credit_use",
  refund: "cancel_refund",
} as const;

/** Takes something back with a reason: it is booked back, and both stay (FIN-05). */
export async function cancelSelling(_p: FormState, form: FormData): Promise<FormState> {
  const schema = cancelSchema.extend({
    what: z.enum(Object.keys(CANCEL) as (keyof typeof CANCEL)[]),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    must(await supabase.rpc(CANCEL[d.what], { p_id: d.id, p_reason: d.reason }));
    return W.cancelled;
  });
}

/** Money of a customer for one or more invoices; the rest is kept as credit (FIN-20, FIN-21). */
export async function receivePayment(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, paymentSchema, async (d, { supabase, country }) => {
    const currency = await currencyOf(supabase, d.account_id);
    const amount = amountIn("amount", d.amount, currency, country);
    const uses = d.uses
      .filter((u) => u.amount.trim())
      .map((u) => ({
        invoice: u.invoice,
        amount: amountIn("uses", u.amount, d.other || currency, country),
      }));
    if (!d.other) {
      const rest = amount - uses.reduce((sum, u) => sum + u.amount, 0);
      if (rest < 0) throw new FieldError("uses", E.over);
      if (rest > 0 && !d.keep) throw new FieldError("keep", E.keep);
    }
    const id = must(
      await supabase.rpc("receive_customer_money", {
        p_id: d.id,
        p_contact_id: d.customer,
        p_amount_minor: amount,
        p_method: d.method,
        p_account_id: d.account_id,
        p_date: d.date,
        p_uses: uses,
        p_reference: d.reference ?? undefined,
        ...rateArgs(d),
      }),
    );
    return `/invoices/payments/${id}?done=${uses.length > 0 ? "paid" : "deposit"}`;
  });
}

/** Credit of a customer for one of their invoices (FIN-21). */
export async function putCredit(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({
    credit: uuid(),
    invoice: uuid(),
    amount: z.coerce.number().int().positive(),
  });
  return saveAndOpen(form, schema, async (d, { supabase }) => {
    must(
      await supabase.rpc("use_credit", {
        p_id: d.id,
        p_credit_id: d.credit,
        p_invoice_id: d.invoice,
        p_amount_minor: d.amount,
      }),
    );
    return `/invoices/${d.invoice}?done=used`;
  });
}

export async function refundCustomer(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    refundSchema,
    async (d, { supabase, country }) => {
      must(
        await supabase.rpc("refund_customer", {
          p_id: d.id,
          p_credit_id: d.credit,
          p_amount_minor: amountIn("amount", d.amount, d.currency, country),
          p_method: d.method,
          p_account_id: d.account_id,
          p_date: d.date,
          p_reference: d.reference ?? undefined,
          ...rateArgs(d),
        }),
      );
      return `/transactions/${d.id}?done=refunded`;
    },
    MANAGER,
  );
}

export async function creditInvoice(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    creditNoteSchema,
    async (d, { supabase }) => {
      must(
        await supabase.rpc("credit_invoice", {
          p_id: d.id,
          p_invoice_id: d.invoice,
          p_date: d.date,
          p_reason: d.reason,
          p_lines: d.lines,
        }),
      );
      return `/invoices/credit-notes/${d.id}?done=credited`;
    },
    MANAGER,
  );
}

export async function saveItem(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    itemSchema,
    async (d, { supabase, country }) => {
      const price = priceOf(d.price, d.currency, country);
      if (price === null) throw new FieldError("price", E.price);
      must(
        await supabase.rpc("save_item", {
          p_id: d.id,
          p_name: d.name,
          p_code: d.code ?? "",
          p_note: d.note ?? "",
          p_currency: d.currency,
          p_price_minor: price,
          // Without a tax; the generated types do not know null.
          p_tax_id: (d.tax || null) as string,
          p_account_id: d.account_id,
          p_active: d.active === "on",
        }),
      );
      return "/invoices/items?done=saved";
    },
    MANAGER,
  );
}

/** What the tax office wrote for this invoice (FIN-40). Once, and it does not change. */
export async function addMark(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({
    number: z.string({ error: E.markNumber }).trim().min(1, E.markNumber).max(120),
    code: z.string().trim().max(2000).optional(),
    day: z.iso.date({ error: E.date }),
  });
  return runAction(
    form,
    { roles: MANAGER, schema, revalidate: ["/invoices"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("add_tax_office_mark", {
          p_invoice_id: d.id,
          p_number: d.number,
          p_code: d.code ?? "",
          p_marked_at: `${d.day}T12:00:00Z`,
        }),
      );
      return W.markSaved;
    },
  );
}

/** Somebody looked after "I have paid" of a customer. It never books anything by itself. */
export async function finishMessage(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: RECORDERS, schema: idSchema, revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("finish_paid_message", { p_id: id }));
      return W.tidied;
    },
  );
}

/**
 * Makes a private link and answers with its address. Only the address holds the secret; the
 * database keeps its fingerprint, so a stolen copy of the data opens nothing (FIN-26).
 */
export async function makeLink(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({
    kind: z.enum(DOCUMENTS),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  });
  return runAction(
    form,
    { roles: RECORDERS, schema, revalidate: ["/invoices"] },
    async (d, { supabase }) => {
      if (d.kind === "statement" && !(d.from && d.to)) throw new ActionError(E.date);
      const secret = newSecret();
      must(
        await supabase.rpc("make_link", {
          p_token_hash: secretHash(secret),
          p_kind: d.kind,
          p_document_id: d.id,
          p_params: d.kind === "statement" ? { from: d.from, to: d.to } : {},
        }),
      );
      return `${await appAddress()}/d/${secret}`;
    },
  );
}

export async function closeLinks(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: RECORDERS, schema: idSchema, revalidate: ["/invoices"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("close_links", { p_document_id: id }));
      return W.closed;
    },
  );
}

/** What a customer still owes and has as credit, while an invoice is written. */
export async function customerNow(contact: string): Promise<string[]> {
  const id = z.uuid().safeParse(contact);
  if (!id.success) return [];
  const { supabase } = await requireSelling();
  const [open, credits, show, { data: today }] = await Promise.all([
    loadOpenInvoices(supabase, id.data),
    loadCredits(supabase, id.data),
    getShow(),
    supabase.rpc("business_today"),
  ]);
  const sums = (list: { currency: string | null; minor: number }[]) => {
    const by = new Map<string, number>();
    for (const { currency, minor } of list)
      if (currency) by.set(currency, (by.get(currency) ?? 0) + minor);
    return [...by].map(([currency, minor]) => show.money(minor, currency)).join(", ");
  };
  const minor = open.map((o) => ({ ...o, minor: Number(o.open_minor) }));
  const late = minor.filter((o) => o.due_date !== null && o.due_date < (today ?? ""));
  return [
    ...(open.length > 0 ? [W.owesAlready(sums(minor))] : []),
    ...(late.length > 0 ? [W.owesLate(sums(late))] : []),
    ...(credits.length > 0
      ? [W.hasCredit(sums(credits.map((c) => ({ currency: c.currency, minor: c.left }))))]
      : []),
  ];
}
