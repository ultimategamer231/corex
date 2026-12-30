"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { getBusiness } from "@/lib/business";
import { amountIn, currencyOf, FieldError, fieldState, saveEntry, saveMove } from "@/lib/entries";
import { receiptsOf, uploadReceipts } from "@/lib/files";
import { rateArgs } from "@/lib/rates";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { entrySchema, giveSchema, moveSchema } from "@/lib/schemas";
import { words } from "@/words";

const W = words.money;
type Db = Parameters<typeof saveEntry>[0];

/** Runs a save and opens the entry; what is wrong with a field is shown beside it. */
async function saveAndOpen<T>(
  form: FormData,
  options: { roles: typeof RECORDERS; schema: z.ZodType<T> },
  save: (d: T, ctx: { supabase: Db; userId: string; country: string }) => Promise<string>,
  how: "saved" | "corrected" | "given" = "saved",
): Promise<FormState> {
  let id: string | null = null;
  const result = await runAction(
    form,
    { ...options, revalidate: ["/"] },
    async (d, { supabase, member }) => {
      const { country } = await getBusiness();
      try {
        id = await save(d, { supabase, userId: member.userId, country });
      } catch (error) {
        if (error instanceof FieldError) return fieldState(error);
        throw error;
      }
    },
  );
  if (id && result.status === "success") redirect(`/transactions/${id as string}?done=${how}`);
  return result;
}

/**
 * Money in or out (FIN-01). The form carries an id made when it was opened, so a retried
 * submission records one entry (FIN-02).
 */
export async function recordEntry(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    { roles: RECORDERS, schema: entrySchema },
    async (d, { supabase, userId, country }) => {
      const files = () => uploadReceipts(receiptsOf(form), d.id, userId);
      must(await saveEntry(supabase, d, { country, files }));
      return d.id;
    },
  );
}

export async function moveMoney(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    { roles: MANAGER, schema: moveSchema },
    async (d, { supabase, country }) => {
      must(await saveMove(supabase, d, { country }));
      return d.id;
    },
  );
}

/** Money for somebody of the staff, to buy something (FIN-72). */
export async function giveMoney(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    { roles: MANAGER, schema: giveSchema },
    async (d, { supabase, country }) => {
      const currency = await currencyOf(supabase, d.account_id);
      must(
        await supabase.rpc("give_money", {
          p_id: d.id,
          p_date: d.date,
          p_account_id: d.account_id,
          p_amount_minor: amountIn("amount", d.amount, currency, country),
          p_user_id: d.person === "new" ? undefined : d.person,
          p_name: d.person === "new" ? (d.person_name ?? undefined) : undefined,
          p_memo: d.memo ?? undefined,
          ...rateArgs(d),
        }),
      );
      return d.id;
    },
    "given",
  );
}

const correction = {
  old_id: uuid(),
  reason: z.string({ error: W.errors.reason }).trim().min(1, W.errors.reason).max(500),
};

/** Cancels an entry and writes the right one in its place, in one step (FIN-12). */
export async function correctEntry(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    { roles: MANAGER, schema: entrySchema.safeExtend(correction) },
    async (d, { supabase, userId, country }) => {
      const old = must(
        await supabase.from("money_files").select("file_id").eq("entry_id", d.old_id),
      );
      const files = () => uploadReceipts(receiptsOf(form), d.id, userId);
      const corrects = { oldId: d.old_id, reason: d.reason, kept: old.map((f) => f.file_id) };
      must(await saveEntry(supabase, d, { country, files, corrects }));
      return d.id;
    },
    "corrected",
  );
}

export async function correctMove(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    { roles: MANAGER, schema: moveSchema.extend(correction) },
    async (d, { supabase, country }) => {
      must(
        await saveMove(supabase, d, { country, corrects: { oldId: d.old_id, reason: d.reason } }),
      );
      return d.id;
    },
    "corrected",
  );
}

const cancelSchema = z.object({
  id: uuid(),
  reason: z.string({ error: W.errors.reason }).trim().min(1, W.errors.reason),
});

/** Cancels an entry with a reason: the same amount is booked back, both stay (FIN-05). */
export async function cancelEntry(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    { roles: MANAGER, schema: cancelSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_money", { p_id: d.id, p_reason: d.reason }));
      return W.cancelDone;
    },
  );
}
