"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, optionalText, runAction, uuid } from "@/lib/action";
import { priceOf } from "@/lib/amounts";
import { mustAt } from "@/lib/at-field";
import { getBusiness } from "@/lib/business";
import { FieldError } from "@/lib/entries";
import { requirePart } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.projects;
const E = W.errors;
const choice = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
const day = z
  .union([z.literal(""), z.iso.date()])
  .optional()
  .transform((v) => v || null);
const amount = z.string().trim().max(24).default("");

const projectSchema = z
  .object({
    id: uuid(),
    name: z.string({ error: E.name }).trim().min(1, E.name).max(120),
    code: optionalText.pipe(z.string().max(40).nullable()),
    contact: choice,
    branch: choice,
    starts_on: day,
    ends_on: day,
    note: optionalText.pipe(z.string().max(1000).nullable()),
    income: amount,
    cost: amount,
    hour_price: amount,
    hour_currency: z
      .string()
      .regex(/^[A-Z]{3}$/, E.currency)
      .optional(),
  })
  .refine((d) => !d.starts_on || !d.ends_on || d.ends_on >= d.starts_on, {
    path: ["ends_on"],
    message: E.last,
  });

/** A job: what it is called, who pays for it and what is expected (F17). */
export async function saveProject(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    projectSchema,
    async (d, { supabase, country }) => {
      await requirePart("projects");
      const { main_currency: main } = await getBusiness();
      const money = (field: "income" | "cost" | "hour_price", currency: string) => {
        if (!d[field]) return null;
        const minor = priceOf(d[field], currency, country);
        if (minor === null || (field === "hour_price" && minor === 0))
          throw new FieldError(field, field === "hour_price" ? E.price : E.amount);
        return minor;
      };
      const { hour_currency = main, id, ...rest } = d;
      const p = {
        ...rest,
        income: money("income", main),
        cost: money("cost", main),
        hour_price: money("hour_price", hour_currency),
        hour_currency,
      };
      mustAt(await supabase.rpc("save_project", { p_id: id, p }), {
        name: "name",
        code: "code",
        contact: "contact",
        ends_on: "ends_on",
      });
      return `/projects/${id}?done=saved`;
    },
    MANAGER,
  );
}

export async function finishProject(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), done: z.enum(["yes", "no"]) });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    await requirePart("projects");
    const done = d.done === "yes";
    must({
      data: true,
      error: (await supabase.rpc("finish_project", { p_id: d.id, p_done: done })).error,
    });
    return done ? W.finished : W.reopened;
  });
}

const billSchema = z.object({
  id: uuid(),
  project: uuid(),
  hours: z.string().transform((text, ctx): string[] => {
    const list = text.split(",").filter(Boolean);
    if (
      list.length === 0 ||
      list.length > 1000 ||
      !list.every((x) => z.uuid().safeParse(x).success)
    )
      ctx.addIssue({ code: "custom", message: W.bill.choose });
    return list;
  }),
  price: z.string().trim().max(24),
  currency: z.string().regex(/^[A-Z]{3}$/, E.currency),
  per: z.enum(["one", "person", "day"]),
  text: z.string().trim().max(400).default(""),
  tax: choice,
  account: choice,
});

/** Makes the draft of an invoice from approved hours; no hour gets on two of them (FIN-57). */
export async function billHours(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    billSchema,
    async ({ id, ...d }, { supabase, country }) => {
      await requirePart("hours");
      const price = priceOf(d.price, d.currency, country);
      if (!price) throw new FieldError("price", E.price);
      mustAt(await supabase.rpc("bill_hours", { p_invoice_id: id, p: { ...d, price } }), {
        hours: "hours",
        price: "price",
        changed: "hours",
      });
      return `/invoices/${id}`;
    },
    MANAGER,
  );
}

export async function takeHoursOff(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid() });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    must({
      data: true,
      error: (await supabase.rpc("take_hours_off", { p_invoice_id: d.id })).error,
    });
    return W.bill.offDone;
  });
}
