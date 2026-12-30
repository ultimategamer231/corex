"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { FieldError } from "@/lib/entries";
import { getBusiness } from "@/lib/business";
import { handWork } from "@/lib/hand-entry";
import { MANAGER, type Role } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { words } from "@/words";

const H = words.closing.hand;
const E = H.errors;
const cell = z.string().max(300);
const linesText = z.string().transform((text, ctx) => {
  try {
    return z
      .array(z.object({ key: cell, account: cell, debit: cell, credit: cell, memo: cell }))
      .max(100)
      .parse(JSON.parse(text));
  } catch {
    ctx.addIssue(E.two);
    return z.NEVER;
  }
});

const handSchema = z.object({
  id: uuid(),
  kind: z.enum(["normal", "year_end"], { error: E.kind }),
  date: z.iso.date({ error: E.date }),
  memo: z.string({ error: E.memo }).trim().min(1, E.memo).max(300),
  lines: linesText,
  back: z.string().optional(),
});

/** Books an entry by hand, or sends one for the end of a year to the Owner. Sent twice it is one. */
export async function writeEntry(_p: FormState, formData: FormData): Promise<FormState> {
  return saveAndOpen(
    formData,
    handSchema,
    async (d, { supabase, country }) => {
      const { main_currency } = await getBusiness();
      const work = handWork(d.lines, main_currency, country);
      if (work.problems.size > 0) throw new FieldError("lines", H.problems(work.problems.size));
      if (work.booked.length < 2) throw new FieldError("lines", E.two);
      if (work.debit !== work.credit) throw new FieldError("lines", E.differ);
      must(
        await supabase.rpc("write_entry", {
          p_id: d.id,
          p: {
            kind: d.kind,
            date: d.date,
            memo: d.memo,
            back: d.kind === "normal" && d.back === "yes",
            lines: work.booked,
          },
        }),
      );
      return `/journal/by-hand/${d.id}?done=1`;
    },
    MANAGER,
  );
}

const OWNER_ONLY: readonly Role[] = ["owner"];
const reason = z
  .string({ error: words.closing.errors.reason })
  .trim()
  .min(1, words.closing.errors.reason)
  .max(500);

export async function approveEntry(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER_ONLY, schema: z.object({ id: uuid() }), revalidate: ["/"] },
    async ({ id }, { supabase }) => {
      must(await supabase.rpc("approve_entry", { p_id: id }));
      return H.approved;
    },
  );
}

export async function declineEntry(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER_ONLY, schema: z.object({ id: uuid(), reason }), revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("decline_entry", { p_id: d.id, p_reason: d.reason }));
      return H.declined;
    },
  );
}

export async function takeBackEntry(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: z.object({ id: uuid(), reason }), revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("take_back_entry", { p_id: d.id, p_reason: d.reason }));
      return H.takenBack;
    },
  );
}
