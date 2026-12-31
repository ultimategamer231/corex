"use server";

import type { FormState } from "@corex/product/form-state";
import { appAddress } from "@corex/product/address";
import { newSecret, secretHash } from "@corex/product/device-secret";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { decimalOf, priceOf } from "@/lib/amounts";
import { mustAt } from "@/lib/at-field";
import { getShow } from "@/lib/business";
import { DOCUMENTS } from "@/lib/document";
import { amountIn, contactOf, currencyOf, FieldError } from "@/lib/entries";
import { paymentAmounts } from "@/lib/typed";
import { saveAndOpen } from "@/lib/save-and-open";
import { rateArgs } from "@/lib/rates";
import { afterSpending, spend } from "@/lib/spend";
import { MANAGER, RECORDERS } from "@/lib/roles";
import {
  creditNoteSchema,
  itemSchema,
  linesFor,
  paymentSchema,
  refundSchema,
  type Sale,
  saleSchema,
} from "@/lib/sale-schema";
import { changeRecord } from "@/lib/change-record";
import { loadCredits, loadOpenInvoices } from "@/lib/selling";
import { requireSelling } from "@/lib/selling";
import type { FinanceDb } from "@/lib/supabase";
import { keepVersion, settleVersion, wasChanged } from "@/lib/versions";
import { words } from "@/words";

const W = words.selling;
const E = W.errors;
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
    const parts = await partsOf(d, supabase, country);
    const saved = await supabase.rpc("save_sales_invoice", { ...parts, p_due_date: d.until });
    if (wasChanged(saved.error)) {
      await keepVersion(supabase, "invoice", d, parts.p_contact_id);
      return `/invoices/${d.id}?done=both`;
    }
    must(saved);
    await settleVersion(supabase, d.uses);
    if (d.then === "draft") return `/invoices/${d.id}?done=saved`;
    must(await supabase.rpc("issue_sales_invoice", { p_id: d.id, p_date: d.date, ...rateArgs(d) }));
    return `/invoices/${d.id}?done=sent`;
  });
}

export async function saveQuote(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, saleSchema, async (d, { supabase, country }) => {
    const parts = await partsOf(d, supabase, country);
    const saved = await supabase.rpc("save_quote", { ...parts, p_valid_until: d.until });
    if (wasChanged(saved.error)) {
      await keepVersion(supabase, "quote", d, parts.p_contact_id);
      return `/invoices/quotes/${d.id}?done=both`;
    }
    must(saved);
    await settleVersion(supabase, d.uses);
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
    const { amount, uses } = paymentAmounts(d, currency, country);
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
      const state = await spend(supabase, d.id, {
        what: "refund",
        purpose_reason: d.purpose_reason,
        credit: d.credit,
        amount: amountIn("amount", d.amount, d.currency, country),
        method: d.method,
        account: d.account_id,
        date: d.date,
        reference: d.reference,
        rate: d.fx_rate,
        divides: d.fx_divides,
      });
      return afterSpending(d.id, state, `/transactions/${d.id}?done=refunded`);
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
      const low = d.low ? decimalOf(d.low, country, 4) : undefined;
      if (low === null) throw new FieldError("low", words.stock.onForm.errors.low);
      /** Whether it is counted has a function of its own: stock stands behind it. */
      const count = async () => {
        if (!d.stock) return;
        mustAt(
          await supabase.rpc("set_item_stock", {
            p_id: d.id,
            p_tracked: d.tracked === "on",
            ...(d.unit ? { p_unit: d.unit } : {}),
            ...(low ? { p_low: Number(low) } : {}),
          }),
          { tracked: "tracked" },
        );
      };
      // What is there now comes next, for goods that are counted from today.
      const next =
        d.stock === "start" && d.tracked === "on"
          ? `/stock/items/${d.id}?done=item`
          : "/invoices/items?done=saved";
      if (d.was) {
        // Somebody may have changed it since: the same field twice asks a person (FIN-41).
        const kept = await changeRecord(supabase, "item", d.id, d.was, {
          name: d.name,
          code: d.code,
          note: d.note,
          price: { currency: d.currency, minor: price },
          tax: d.tax || null,
          account: d.account_id,
          active: d.active === "on",
        });
        await count();
        return kept ? `/invoices/items?done=saved${kept}` : next;
      }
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
      await count();
      return next;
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
  const late = open.filter((o) => o.due_date !== null && o.due_date < (today ?? ""));
  return [
    ...(open.length > 0 ? [W.owesAlready(show.sums(open))] : []),
    ...(late.length > 0 ? [W.owesLate(show.sums(late))] : []),
    ...(credits.length > 0
      ? [W.hasCredit(show.sums(credits.map((c) => ({ currency: c.currency, open_minor: c.left }))))]
      : []),
  ];
}
