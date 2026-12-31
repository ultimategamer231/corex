"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { priceOf } from "@/lib/amounts";
import { besideFields, mustAt } from "@/lib/at-field";
import { getBusiness } from "@/lib/business";
import { contactOf, FieldError } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { rateArgs } from "@/lib/rates";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { linesFor } from "@/lib/sale-schema";
import { saveAndOpen } from "@/lib/save-and-open";
import {
  changeSchema,
  countedOf,
  countSchema,
  deliverySchema,
  orderSchema,
  quantityOf,
} from "@/lib/stock-schema";
import { words } from "@/words";

const W = words.stock;
const E = W.errors;

/** What somebody counted (FIN-107). The list becomes what is there, and the books follow. */
export async function saveCount(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    countSchema,
    async (d, { supabase, country }) => {
      await requirePart("stock");
      const counted = countedOf(d, country);
      if ("wrong" in counted) throw new FieldError("lines", counted.wrong);
      const p = { date: d.date, note: d.note, lines: counted.lines };
      mustAt(await supabase.rpc("count_stock", { p_id: d.id, p }), {
        date: "date",
        lines: "lines",
      });
      return `/stock/counts/${d.id}?done=saved`;
    },
    RECORDERS,
  );
}

/** What was there before, and what broke, was used or was taken home. */
export async function saveChange(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    changeSchema,
    async (d, { supabase, country }) => {
      await requirePart("stock");
      const { main_currency: main } = await getBusiness();
      const start = d.kind === "start";
      const lines = [];
      const seen = new Set<string>();
      for (const [i, l] of d.lines.entries()) {
        if (!l.item && !l.quantity.trim() && !l.cost.trim()) continue;
        const quantity = quantityOf(l.quantity, country);
        const value = start ? priceOf(l.cost, main, country) : 0;
        const wrong = !l.item
          ? E.item(i + 1)
          : seen.has(l.item)
            ? E.twice(i + 1)
            : !quantity || Number(quantity) === 0
              ? E.quantity(i + 1)
              : value === null
                ? E.cost(i + 1)
                : null;
        if (wrong) throw new FieldError("lines", wrong);
        seen.add(l.item);
        lines.push({ item: l.item, quantity, ...(start ? { value } : {}) });
      }
      if (lines.length === 0) throw new FieldError("lines", E.lines);
      const p = {
        kind: d.kind,
        date: d.date,
        note: d.note,
        lines,
        ...(start ? { from: d.from ?? null } : {}),
        ...(d.kind === "used" ? { account: d.account, project: d.project, branch: d.branch } : {}),
      };
      mustAt(await supabase.rpc("change_stock", { p_id: d.id, p }), {
        date: "date",
        lines: "lines",
        account: "account",
        project: "project",
        more_than_stock: "from",
      });
      return `/stock/changes/${d.id}?done=saved`;
    },
    RECORDERS,
  );
}

const CANCEL = {
  change: ["cancel_stock_change", W.changes.cancelled],
  delivery: ["cancel_delivery", W.deliveries.cancelled],
  order: ["end_order", W.orders.ended_],
} as const;

/** Takes something back, or ends an order, with the reason. */
export async function cancelStock(_p: FormState, form: FormData): Promise<FormState> {
  const reason = words.selling.errors.reason;
  const schema = z.object({
    id: uuid(),
    what: z.enum(Object.keys(CANCEL) as (keyof typeof CANCEL)[]),
    reason: z.string({ error: reason }).trim().min(1, reason).max(500),
  });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, (d, { supabase }) =>
    besideFields(async () => {
      const [cancel, said] = CANCEL[d.what];
      mustAt(await supabase.rpc(cancel, { p_id: d.id, p_reason: d.reason }), {
        reason: "reason",
      });
      return said;
    }),
  );
}

/** Goods that came: of an order, or without one (FIN-105). */
export async function saveDelivery(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    deliverySchema,
    async (d, { supabase, country }) => {
      await requirePart("stock");
      const lines = [];
      for (const [i, l] of d.lines.entries()) {
        if (d.order ? !l.quantity.trim() : !l.item && !l.quantity.trim() && !l.price.trim())
          continue;
        if (!d.order && !l.item) throw new FieldError("lines", E.item(i + 1));
        const quantity = quantityOf(l.quantity, country);
        // Nothing of this line came.
        if (d.order && quantity !== null && Number(quantity) === 0) continue;
        if (quantity === null || Number(quantity) === 0)
          throw new FieldError(
            "lines",
            l.name ? W.deliveries.errors.quantity(l.name) : E.quantity(i + 1),
          );
        if (d.order) {
          lines.push({ order_line: l.order_line, quantity });
          continue;
        }
        const price = priceOf(l.price, d.currency ?? "", country);
        if (price === null) throw new FieldError("lines", E.cost(i + 1));
        lines.push({ item: l.item, quantity, price });
      }
      if (lines.length === 0) throw new FieldError("lines", W.deliveries.errors.nothing);
      const { p_rate: rate, p_rate_divides: divides } = rateArgs(d);
      const p = {
        date: d.date,
        paper: d.paper,
        note: d.note,
        lines: JSON.parse(JSON.stringify(lines)) as never,
        ...(d.order ? { order: d.order } : { contact: d.contact, currency: d.currency ?? "" }),
        ...(rate ? { rate, divides: divides ?? false } : {}),
      };
      mustAt(await supabase.rpc("take_delivery", { p_id: d.id, p }), {
        date: "date",
        contact: "contact",
        lines: "lines",
      });
      return `/stock/deliveries/${d.id}?done=saved`;
    },
    RECORDERS,
  );
}

/** An order is written, or changed as long as it has no number (FIN-106). */
export async function saveOrder(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    orderSchema,
    async (d, { supabase, country }) => {
      await requirePart("stock");
      const read = linesFor(d.lines, d.currency, country, true);
      if ("wrong" in read) throw new FieldError("lines", read.wrong);
      if (d.then === "finish" && read.lines.length === 0)
        throw new FieldError("lines", W.orders.errors.lines);
      const contact = await contactOf(supabase, {
        id: d.id,
        counterparty_id: d.party_id,
        contact_name: d.party_name,
        type: "expense",
      });
      if (!contact) throw new FieldError("party_id", W.orders.errors.supplier);
      const p = {
        contact,
        currency: d.currency,
        date: d.date,
        expected: d.expected,
        notes: d.notes,
        tax_included: d.tax_included,
        lines: read.lines,
        ...(d.revision ? { revision: d.revision } : {}),
      };
      mustAt(await supabase.rpc("save_order", { p_id: d.id, p }), {
        contact: "party_id",
        expected: "expected",
      });
      if (d.then === "draft") return `/stock/orders/${d.id}?done=saved`;
      must(await supabase.rpc("send_order", { p_id: d.id }));
      return `/stock/orders/${d.id}?done=sent`;
    },
    MANAGER,
  );
}

const one = z.object({ id: uuid() });
export async function finishOrder(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    one,
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("send_order", { p_id: id }));
      return `/stock/orders/${id}?done=sent`;
    },
    MANAGER,
  );
}

export async function deleteOrder(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    one,
    async ({ id }, { supabase }) => {
      rows(await supabase.rpc("delete_order_draft", { p_id: id }));
      return "/stock/orders";
    },
    MANAGER,
  );
}
