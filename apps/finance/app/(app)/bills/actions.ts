"use server";

import type { Json } from "@corex/db/types/finance";
import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { type BillInput, billSchema, supplierNoteSchema } from "@/lib/bill-schema";
import { getShow } from "@/lib/business";
import { loadOpenBills, loadSupplierCredits, requireBuying } from "@/lib/buying";
import { amountIn, contactOf, currencyOf, FieldError } from "@/lib/entries";
import { receiptsOf, uploadReceipts } from "@/lib/files";
import { rateArgs } from "@/lib/rates";
import { MANAGER } from "@/lib/roles";
import { linesFor, paymentSchema, refundSchema } from "@/lib/sale-schema";
import { saveAndOpen } from "@/lib/save-and-open";
import { loadKeptTaxes } from "@/lib/kept";
import { keptPart } from "@/lib/kept-part";
import { afterSpending, spend } from "@/lib/spend";
import type { FinanceDb } from "@/lib/supabase";
import { keepVersion, settleVersion, wasChanged } from "@/lib/versions";
import { words } from "@/words";

const W = words.buying;
const E = words.selling.errors;

/** What the database says about a bill that is here already: which one (FIN-24). */
function twin(error: { details?: string | null } | null): { twice?: string; similar?: string } {
  try {
    const read = z
      .object({ twice: z.uuid().optional(), similar: z.uuid().optional() })
      .safeParse(JSON.parse(error?.details ?? ""));
    return read.success ? read.data : {};
  } catch {
    return {};
  }
}

async function saveDraft(db: FinanceDb, id: string, p: Json) {
  const saved = await db.rpc("save_bill", { p_id: id, p });
  if (twin(saved.error).twice) throw new FieldError("number", W.errors.twice);
  if (wasChanged(saved.error)) return false;
  must(saved);
  return true;
}

async function partsOf(d: BillInput, db: FinanceDb, country: string) {
  const read = linesFor(d.lines, d.currency, country, true);
  if ("wrong" in read) throw new FieldError("lines", read.wrong);
  if (d.then === "finish" && read.lines.length === 0) throw new FieldError("lines", E.lines);
  const contact = await contactOf(db, {
    id: d.id,
    counterparty_id: d.party_id,
    contact_name: d.party_name,
    type: "expense",
  });
  if (!contact) throw new FieldError("party_id", W.errors.supplier);
  return {
    contact,
    currency: d.currency,
    number: d.number,
    date: d.date,
    due: d.until,
    notes: d.notes,
    tax_included: d.tax_included,
    goods_bill: d.goods,
    lines: read.lines,
    files: d.keep,
  };
}

/**
 * A new or changed bill. The draft is saved before its photos, so a bill that is here already is
 * refused before anything is stored. One that looks like another opens with that question.
 */
export async function saveBill(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, billSchema, async (d, { supabase, country, userId }) => {
    const p = await partsOf(d, supabase, country);
    const photos = receiptsOf(form);
    const saved = await saveDraft(supabase, d.id, {
      ...p,
      ...(d.revision ? { revision: d.revision } : {}),
    });
    if (!saved) {
      const added = await uploadReceipts(photos, d.id, userId, "bills");
      await keepVersion(supabase, "bill", d, p.contact, added);
      return `/bills/${d.id}?done=both`;
    }
    await settleVersion(supabase, d.uses);
    if (photos.length > 0)
      await saveDraft(supabase, d.id, {
        ...p,
        files: [...d.keep, ...(await uploadReceipts(photos, d.id, userId, "bills"))],
      });
    if (d.then === "draft") return `/bills/${d.id}?done=saved`;
    const booked = await supabase.rpc("book_bill", { p_id: d.id, ...rateArgs(d) });
    if (twin(booked.error).similar) return `/bills/${d.id}`;
    must(booked);
    return `/bills/${d.id}?done=booked`;
  });
}

const idSchema = z.object({ id: uuid() });

/** Puts a draft into the books, from its own page. `sure`: somebody looked at the similar one. */
export async function bookBill(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({ sure: z.string().optional() });
  return saveAndOpen(form, schema, async (d, { supabase }) => {
    must(await supabase.rpc("book_bill", { p_id: d.id, p_sure: d.sure === "yes" }));
    return `/bills/${d.id}?done=booked`;
  });
}

export async function deleteBill(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, idSchema, async ({ id }, { supabase }) => {
    must(await supabase.rpc("delete_bill_draft", { p_id: id }));
    return "/bills";
  });
}

const CANCEL = {
  bill: "cancel_bill",
  payment: "cancel_supplier_payment",
  note: "cancel_supplier_note",
  credit_use: "cancel_supplier_credit_use",
  refund: "cancel_supplier_refund",
} as const;

/** Takes something back with a reason: it is booked back, and both stay (FIN-05). */
export async function cancelBuying(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({
    reason: z.string({ error: E.reason }).trim().min(1, E.reason).max(500),
    what: z.enum(Object.keys(CANCEL) as (keyof typeof CANCEL)[]),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    must(await supabase.rpc(CANCEL[d.what], { p_id: d.id, p_reason: d.reason }));
    return W.cancelled;
  });
}

/** How much of these bills stays back for the tax office. */
async function keptOf(db: FinanceDb, tax: string, uses: { bill: string; amount: number }[]) {
  const rule = (await loadKeptTaxes(db)).find((t) => t.id === tax);
  if (!rule) throw new FieldError("tax", words.kept.chooseAgain);
  const ids = uses.map((u) => u.bill);
  const bills = rows(await db.from("bills").select("id, total_minor, tax_minor").in("id", ids));
  return uses.reduce((sum, u) => {
    const b = bills.find((x) => x.id === u.bill);
    const whole = { total: b?.total_minor ?? 0, tax: b?.tax_minor ?? 0 };
    return sum + keptPart(rule, whole, u.amount).tax;
  }, 0);
}

/** Money for a supplier, for one or more bills; the rest is kept as paid ahead. */
export async function paySupplier(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    paymentSchema,
    async (d, { supabase, country }) => {
      const currency = await currencyOf(supabase, d.account_id);
      const amount = amountIn("amount", d.amount, currency, country);
      const uses = d.uses
        .filter((u) => u.amount.trim())
        .map((u) => ({
          bill: u.invoice,
          amount: amountIn("uses", u.amount, d.other || currency, country),
        }));
      if (!d.other) {
        const rest = amount - uses.reduce((sum, u) => sum + u.amount, 0);
        if (rest < 0) throw new FieldError("uses", E.over);
        if (rest > 0 && d.tax) throw new FieldError("uses", words.kept.wholeBills);
        if (rest > 0 && !d.keep) throw new FieldError("keep", E.keep);
      }
      // With a tax, the bills are settled whole and the supplier gets less (FIN-99).
      const kept = d.tax ? await keptOf(supabase, d.tax, uses) : 0;
      const state = await spend(supabase, d.id, {
        what: "supplier",
        purpose_reason: d.purpose_reason,
        contact: d.customer,
        amount: d.other ? amount : amount - kept,
        method: d.method,
        account: d.account_id,
        date: d.date,
        uses,
        tax: d.tax ?? null,
        reference: d.reference,
        rate: d.fx_rate,
        divides: d.fx_divides,
      });
      const done = uses.length > 0 ? "paid" : "ahead";
      return afterSpending(d.id, state, `/bills/payments/${d.id}?done=${done}`);
    },
    MANAGER,
  );
}

/** Credit the business has with a supplier, for one of their bills. */
export async function putSupplierCredit(_p: FormState, form: FormData): Promise<FormState> {
  const schema = idSchema.extend({
    credit: uuid(),
    bill: uuid(),
    amount: z.coerce.number().int().positive(),
  });
  return saveAndOpen(
    form,
    schema,
    async (d, { supabase }) => {
      must(
        await supabase.rpc("use_supplier_credit", {
          p_id: d.id,
          p_credit_id: d.credit,
          p_bill_id: d.bill,
          p_amount_minor: d.amount,
        }),
      );
      return `/bills/${d.bill}?done=used`;
    },
    MANAGER,
  );
}

export async function takeMoneyBack(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    refundSchema,
    async (d, { supabase, country }) => {
      must(
        await supabase.rpc("supplier_gives_back", {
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
      return `/transactions/${d.id}?done=back`;
    },
    MANAGER,
  );
}

export async function creditBill(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    supplierNoteSchema,
    async (d, { supabase }) => {
      must(
        await supabase.rpc("credit_bill", {
          p_id: d.id,
          p_bill_id: d.invoice,
          p_date: d.date,
          p_number: d.number ?? "",
          p_reason: d.reason,
          p_lines: d.lines,
        }),
      );
      return `/bills/${d.invoice}?done=credited`;
    },
    MANAGER,
  );
}

/** What is open with a supplier while a bill is written, and where the last bill counted. */
export async function supplierNow(contact: string): Promise<string[]> {
  const id = z.uuid().safeParse(contact);
  if (!id.success) return [];
  const { supabase } = await requireBuying();
  const [open, credits, show, today] = await Promise.all([
    loadOpenBills(supabase, id.data),
    loadSupplierCredits(supabase, id.data),
    getShow(),
    supabase.rpc("business_today").then(rows),
  ]);
  const late = open.filter((o) => o.due_date !== null && o.due_date < today);
  return [
    ...(open.length > 0 ? [W.owesAlready(show.sums(open))] : []),
    ...(late.length > 0 ? [W.owesLate(show.sums(late))] : []),
    ...(credits.length > 0
      ? [W.hasCredit(show.sums(credits.map((c) => ({ currency: c.currency, open_minor: c.left }))))]
      : []),
  ];
}

/** The category of the last bill of this supplier: most of them always sell the same. */
export async function usualCategory(contact: string): Promise<string | null> {
  const id = z.uuid().safeParse(contact);
  if (!id.success) return null;
  const { supabase } = await requireBuying();
  const last = await supabase
    .from("bills")
    .select("bill_lines(account_id, line_no)")
    .eq("contact_id", id.data)
    .neq("status", "void")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
    .then(rows);
  return last?.bill_lines.sort((a, b) => a.line_no - b.line_no)[0]?.account_id ?? null;
}
