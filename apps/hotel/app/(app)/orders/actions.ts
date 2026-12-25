"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, orNull, requiredText, runAction } from "@/lib/action";
import { amountField, optionalText } from "@corex/product/fields";
import { CURRENCY_NAMES, METHODS } from "@/lib/money";
import { orderSchema } from "@/lib/orders";
import { BAR, OFFICE, OWNER } from "@/lib/roles";
import { checkbox, keyOf } from "@/lib/schemas";

const ALL_PAGES = ["/"];
const SERVE = [...OFFICE, ...BAR];
const why = requiredText("why", 300);

/** The lines, and then paid, on a room or left open: all of it or nothing. */
export async function settleOrder(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: SERVE, schema: orderSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      const pay = d.how === "pay";
      must(
        await supabase.rpc("settle_order", {
          p_id: d.id,
          p_place: d.place,
          p_items: d.items.map(({ id, item, count }) => ({ id, item, count })),
          p_stay: orNull(d.how === "room" ? d.stay : null),
          p_payment: orNull(pay ? d.payment : null),
          p_method: d.method,
          p_currency: d.currency,
          p_amount: orNull(pay ? d.amount : null),
          p_reference: orNull(d.reference),
          p_seen: d.seen,
        }),
      );
      redirect(`/orders/${d.id}?new=${d.how}`);
    },
  );
}

/** The rest of a bill of which a part was paid. */
export async function payOrder(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: SERVE,
      schema: z.object({
        id: z.uuid(),
        payment: z.uuid(),
        method: z.enum(keyOf(METHODS)),
        currency: z.enum(keyOf(CURRENCY_NAMES)),
        amount: amountField("Enter the amount, for example 45"),
        reference: optionalText,
        seen: checkbox,
      }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("pay_order", {
          p_payment: d.payment,
          p_id: d.id,
          p_method: d.method,
          p_currency: d.currency,
          p_amount: d.amount,
          p_reference: orNull(d.reference),
          p_seen: d.seen,
        }),
      );
      redirect(`/orders/${d.id}?new=pay`);
    },
  );
}

export async function takeItemBack(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: SERVE, schema: z.object({ id: z.uuid(), reason: why }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("take_item_back", { p_item: d.id, p_reason: d.reason }));
      return "Taken off the bill. The Manager sees it with your name.";
    },
  );
}

const itemSchema = z
  .object({
    id: z.uuid().optional(),
    part: z.string().trim().max(40, "Use at most 40 characters").optional(),
    new_part: z.string().trim().max(40, "Use at most 40 characters").optional(),
    name: requiredText("the name", 80),
    price: amountField("Enter a price, for example 12.50", { zero: true }),
  })
  .refine((d) => d.part || d.new_part, {
    path: ["new_part"],
    message: "Enter the part of the menu",
  });

export async function saveMenuItem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: itemSchema, revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("save_menu_item", {
          p_id: orNull(d.id),
          p_part: d.part || (d.new_part ?? ""),
          p_name: d.name,
          p_price: d.price,
        }),
      );
      return `${d.name} is on the menu.`;
    },
  );
}

export async function removeMenuItem(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: z.object({ id: z.uuid() }), revalidate: ALL_PAGES },
    async (d, { supabase }) => {
      must(await supabase.rpc("remove_menu_item", { p_id: d.id }));
      return "Off the menu. Old bills keep it.";
    },
  );
}

export async function setSoldOut(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: SERVE,
      schema: z.object({ id: z.uuid(), sold_out: checkbox }),
      revalidate: ALL_PAGES,
    },
    async (d, { supabase }) => {
      must(await supabase.rpc("set_sold_out", { p_id: d.id, p_sold_out: d.sold_out }));
    },
  );
}
