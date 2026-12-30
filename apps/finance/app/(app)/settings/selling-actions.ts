"use server";

import { randomUUID } from "node:crypto";
import { productEnv } from "@corex/product/env";
import { jsonField } from "@/lib/sale-schema";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { decimalOf } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { pictureType } from "@/lib/documents";
import { DOCUMENT_NUMBERS, LAYOUTS } from "@/lib/look";
import { REMINDER_MODES } from "@/lib/reminder-modes";
import { MANAGER, OWNER, type Role } from "@/lib/roles";
import { getAdminSupabase } from "@/lib/supabase";
import { words } from "@/words";

const W = words.setup;
/** Settings are never saved in a demo: everybody shares it. */
const options = <S extends z.ZodType>(schema: S, roles: readonly Role[] = OWNER) => ({
  roles,
  schema,
  revalidate: ["/"],
  demoBlocked: true,
});
const wordsField = z.string().trim().max(1000).default("");
const tick = z
  .string()
  .optional()
  .transform((v) => v === "on");

const D = W.documents;
const lookSchema = z.object({
  layout: z.enum(LAYOUTS),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, D.badColor),
  invoice_title: z.string({ error: D.badTitle }).trim().min(1, D.badTitle).max(40, D.badTitle),
  tax_number: z.string().trim().max(60).default(""),
  invoice_words: wordsField,
  quote_words: wordsField,
  receipt_words: wordsField,
  show_quantity: tick,
  show_price: tick,
  show_tax: tick,
  no_logo: z.string().optional(),
});

/**
 * How documents look, with the logo. A new logo gets a new name: documents that were sent keep
 * the one they had (FIN-96).
 */
export async function saveLook(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(lookSchema), async ({ no_logo: none, ...look }, { supabase }) => {
    const file = form.get("logo");
    let logo: string | null | undefined = none === "yes" ? null : undefined;
    if (file instanceof File && file.size > 0) logo = await uploadLogo(file);
    must(await supabase.rpc("save_document_look", { p: look }));
    if (logo !== undefined)
      must(await supabase.from("settings").update({ logo_path: logo }).eq("id", true));
    return W.saved;
  });
}

async function uploadLogo(file: File): Promise<string> {
  if (file.size > 1_000_000) throw new ActionError(D.badLogo);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = pictureType(bytes);
  if (!type) throw new ActionError(D.badLogo);
  const path = `logos/${randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const { error } = await getAdminSupabase()
    .storage.from(productEnv().bucket)
    .upload(path, bytes, { contentType: type, upsert: false });
  if (error) throw new ActionError(words.money.errors.upload);
  return path;
}

const prefix = z
  .string()
  .default("")
  .transform((v) => v.trim().toUpperCase())
  .refine((v) => /^[A-Z0-9/-]{0,10}$/.test(v), D.badPrefix);
const next = z.coerce
  .number({ error: D.badNumber })
  .int(D.badNumber)
  .min(1, D.badNumber)
  .max(999_999_999, D.badNumber);
const numbersSchema = z.object(
  Object.fromEntries(
    DOCUMENT_NUMBERS.flatMap((kind) => [
      [`${kind}_prefix`, prefix],
      [`${kind}_next`, next],
      [`${kind}_was`, next],
    ]),
  ),
);

export async function saveNumbers(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(numbersSchema), async (d, { supabase }) => {
    const p = Object.fromEntries(
      DOCUMENT_NUMBERS.map((kind) => [`${kind}_prefix`, String(d[`${kind}_prefix`])]),
    );
    must(await supabase.rpc("save_document_look", { p }));
    for (const kind of DOCUMENT_NUMBERS)
      if (d[`${kind}_next`] !== d[`${kind}_was`])
        must(
          await supabase.rpc("set_next_number", {
            p_kind: kind,
            p_next: Number(d[`${kind}_next`]),
          }),
        );
    return W.saved;
  });
}

const P = W.pay;
const text = (message: string, max: number) =>
  z.string({ error: message }).trim().min(1, message).max(max);
const paySchema = z.object({
  id: uuid(),
  kind: z.enum(["bank", "mobile_money", "other"], { error: P.errors.kind }),
  company: text(P.errors.company, 80),
  holder: text(P.errors.holder, 120),
  number: text(P.errors.number, 60),
  note: z.string().trim().max(200).default(""),
  replaces: z.uuid().optional(),
});

/** New payment details wait until a second person confirmed them (FIN-23). */
export async function addPayDetail(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(paySchema), async (d, { supabase }) => {
    must(
      await supabase.rpc("add_pay_detail", {
        p_id: d.id,
        p_kind: d.kind,
        p_company: d.company,
        p_holder: d.holder,
        p_number: d.number,
        p_note: d.note,
        p_replaces_id: d.replaces,
      }),
    );
    return P.added;
  });
}
const one = z.object({ id: uuid() });
export async function confirmPayDetail(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(one, MANAGER), async ({ id }, { supabase }) => {
    must(await supabase.rpc("confirm_pay_detail", { p_id: id }));
    return P.confirmed;
  });
}
export async function removePayDetail(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(one), async ({ id }, { supabase }) => {
    must(await supabase.rpc("remove_pay_detail", { p_id: id }));
    return P.removed;
  });
}
const yes = z.enum(["yes", "no"]).transform((v) => v === "yes");
export async function setOnePerson(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(z.object({ on: yes })), async ({ on }, { supabase }) => {
    must(await supabase.rpc("set_one_person", { p_one_person: on }));
    return W.saved;
  });
}

const T = W.taxes.errors;
const taxSchema = z.object({
  id: uuid(),
  name: text(T.name, 40),
  percent: z.string().optional(),
  from: z.union([z.literal(""), z.iso.date({ error: T.from })]).optional(),
  active: yes.optional(),
});

/** A new tax, a new percentage from a day on, or whether it is offered (FIN-17). */
export async function saveTax(_p: FormState, form: FormData): Promise<FormState> {
  const { country } = await getBusiness();
  const schema = taxSchema.transform((d, ctx) => {
    if (d.percent === undefined) return { ...d, percent: null };
    const percent = decimalOf(d.percent, country, 4);
    if (percent !== null && Number(percent) <= 100) return { ...d, percent: Number(percent) };
    ctx.addIssue({ code: "custom", path: ["percent"], message: T.percent });
    return z.NEVER;
  });
  return runAction(form, options(schema, MANAGER), async (d, { supabase }) => {
    must(
      await supabase.rpc("save_tax", {
        p_id: d.id,
        p_name: d.name,
        // Nothing here means: keep the percentages. The generated types do not know null.
        p_percent: d.percent as number,
        p_from: (d.from || null) as string,
        p_active: d.active ?? true,
      }),
    );
    return W.saved;
  });
}

const S = W.selling;
const days = (min: number) =>
  z.coerce.number({ error: S.days }).int(S.days).min(min, S.days).max(365, S.days);
const rulesSchema = z.object({
  pay_days: days(0),
  link_days: days(1),
  prices: z.enum(["with", "without"]),
  rounding: z.enum(["invoice", "line"]),
});
export async function saveRules(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(rulesSchema), async (d, { supabase }) => {
    must(
      await supabase.rpc("save_selling_settings", {
        p_tax_rounding: d.rounding,
        p_prices_with_tax: d.prices === "with",
        p_pay_days: d.pay_days,
        p_link_days: d.link_days,
      }),
    );
    return W.saved;
  });
}
export async function setStaffRight(_p: FormState, form: FormData): Promise<FormState> {
  const schema = one.extend({ right: z.enum(["sell", "buy"]), on: yes });
  return runAction(form, options(schema), async (d, { supabase }) => {
    must(await supabase.rpc("set_staff_right", { p_user_id: d.id, p_right: d.right, p_on: d.on }));
    return W.saved;
  });
}

const reminderSchema = z.object({
  mode: z.enum(REMINDER_MODES),
  steps: jsonField(
    z
      .array(
        z.object({
          id: z.uuid(),
          days: z.number().int().min(-30).max(180).nullable(),
          subject: z.string().trim().max(200),
          words: z.string().trim().max(2000),
        }),
      )
      .max(10),
    W.reminders.wrongDays,
  ).superRefine((steps, ctx) => {
    const days = steps.map((s) => s.days);
    const wrong = days.includes(null)
      ? W.reminders.wrongDays
      : new Set(days).size < days.length
        ? W.reminders.same
        : steps.some((s) => !s.subject || !s.words)
          ? W.reminders.empty
          : null;
    if (wrong) ctx.addIssue({ code: "custom", message: wrong });
  }),
});
export async function saveReminders(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(form, options(reminderSchema), async (d, { supabase }) => {
    must(await supabase.rpc("save_reminders", { p_mode: d.mode, p_steps: d.steps }));
    return W.saved;
  });
}
