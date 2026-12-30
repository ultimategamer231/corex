"use server";

import { optionalText } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { FieldError } from "@/lib/entries";
import { REPEAT_PATH } from "@/lib/repeating";
import { MANAGER } from "@/lib/roles";
import { day, linesFor, typedLines } from "@/lib/sale-schema";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const W = words.repeating;
const E = words.selling.errors;
const whole = (from: number, to: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .regex(/^\d{1,3}$/, message)
    .transform(Number)
    .refine((n) => n >= from && n <= to, message);

const repeatSchema = z
  .object({
    id: uuid(),
    kind: z.enum(["invoice", "bill"]),
    contact: z.uuid({ error: words.contacts.choose }),
    currency: z.string({ error: E.currency }).regex(/^[A-Z]{3}$/, E.currency),
    every: z.enum(["week", "month", "year"]),
    count: whole(1, 12, W.errors.count),
    start: day(),
    ends: optionalText.pipe(day().nullable()),
    pay_days: z
      .string()
      .optional()
      .transform((v) => v?.trim() || null)
      .pipe(whole(0, 365, W.errors.payDays).nullable()),
    how: z.enum(["draft", "finish", "email"]),
    tax_included: z
      .string()
      .optional()
      .transform((v) => v === "true"),
    reference: optionalText.pipe(z.string().max(80).nullable()),
    notes: optionalText.pipe(z.string().max(2000).nullable()),
    lines: typedLines(E.lines),
    revision: z.coerce.number().int().optional(),
  })
  .refine((v) => !v.ends || v.ends >= v.start, { path: ["ends"], message: W.errors.ends });

export async function saveRepeating(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    repeatSchema,
    async (d, { supabase, country }) => {
      const read = linesFor(d.lines, d.currency, country, d.kind === "bill");
      if ("wrong" in read) throw new FieldError("lines", read.wrong);
      if (read.lines.length === 0) throw new FieldError("lines", E.lines);
      const saved = await supabase.rpc("save_repeating", {
        p_id: d.id,
        p: {
          kind: d.kind,
          contact: d.contact,
          currency: d.currency,
          every: d.every,
          count: d.count,
          start: d.start,
          ends: d.ends,
          pay_days: d.pay_days,
          finish: d.how !== "draft",
          email: d.how === "email" && d.kind === "invoice",
          tax_included: d.tax_included,
          reference: d.reference,
          notes: d.notes,
          lines: read.lines,
          ...(d.revision ? { revision: d.revision } : {}),
        },
      });
      if (saved.error?.details === "changed") throw new FieldError("lines", W.errors.changed);
      must(saved);
      return `${REPEAT_PATH[d.kind]}/${d.id}?done=saved`;
    },
    MANAGER,
  );
}

export async function setRepeating(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid(), state: z.enum(["running", "paused", "ended"]) });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    must(await supabase.rpc("set_repeating", { p_id: d.id, p_state: d.state }));
    return W.changed[d.state];
  });
}

/** Somebody looked at what was missing: the next try is now. */
export async function tryAgain(_p: FormState, form: FormData): Promise<FormState> {
  const schema = z.object({ id: uuid() });
  return runAction(form, { roles: MANAGER, schema, revalidate: ["/"] }, async (d, { supabase }) => {
    must(await supabase.rpc("retry_repeating", { p_id: d.id }));
    must(await supabase.rpc("run_repeating", { p_limit: 25 }));
    return W.tried;
  });
}
