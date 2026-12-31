"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { must, runAction, uuid } from "@/lib/action";
import { getBusiness } from "@/lib/business";
import { amountIn, currencyOf, saveEntry, saveMove } from "@/lib/entries";
import { receiptsOf, uploadReceipts } from "@/lib/files";
import { rateArgs } from "@/lib/rates";
import { MANAGER, OWNER, RECORDERS } from "@/lib/roles";
import { saveAndOpen } from "@/lib/save-and-open";
import { entrySchema, giveSchema, moveSchema } from "@/lib/schemas";
import { afterSpending } from "@/lib/spend";
import { minorOf, typedAmount } from "@/lib/amounts";
import { words } from "@/words";

const W = words.money;
const A = words.approvals;
const opened = (id: string, how: "saved" | "corrected" | "given" = "saved") =>
  `/transactions/${id}?done=${how}`;

/**
 * Money in or out (FIN-01). The form carries an id made when it was opened, so a retried
 * submission records one entry (FIN-02).
 */
export async function recordEntry(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(form, entrySchema, async (d, { supabase, userId, country }) => {
    const files = () => uploadReceipts(receiptsOf(form), d.id, userId);
    return afterSpending(d.id, await saveEntry(supabase, d, { country, files }), opened(d.id));
  });
}

export async function moveMoney(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    moveSchema,
    async (d, { supabase, country }) => {
      return afterSpending(d.id, await saveMove(supabase, d, { country }), opened(d.id));
    },
    MANAGER,
  );
}

/** Money for somebody of the staff, to buy something (FIN-72). */
export async function giveMoney(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    giveSchema,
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
      return opened(d.id, "given");
    },
    MANAGER,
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
    entrySchema.safeExtend(correction),
    async (d, { supabase, userId, country }) => {
      const old = must(
        await supabase.from("money_files").select("file_id").eq("entry_id", d.old_id),
      );
      const files = () => uploadReceipts(receiptsOf(form), d.id, userId);
      const corrects = { oldId: d.old_id, reason: d.reason, kept: old.map((f) => f.file_id) };
      const state = await saveEntry(supabase, d, { country, files, corrects });
      return afterSpending(d.id, state, opened(d.id, "corrected"));
    },
    MANAGER,
  );
}

export async function correctMove(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    moveSchema.extend(correction),
    async (d, { supabase, country }) => {
      const corrects = { oldId: d.old_id, reason: d.reason };
      const state = await saveMove(supabase, d, { country, corrects });
      return afterSpending(d.id, state, opened(d.id, "corrected"));
    },
    MANAGER,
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

/** A second person agrees, and a large expense goes into the books (FIN-52). */
export async function agreeToExpense(_p: FormState, form: FormData): Promise<FormState> {
  return saveAndOpen(
    form,
    z.object({ id: uuid(), today: z.literal("yes").optional() }),
    async (d, { supabase }) => {
      const p_today = d.today === "yes";
      must({
        data: true,
        error: (await supabase.rpc("approve_expense", { p_id: d.id, p_today })).error,
      });
      return `/transactions/waiting/${d.id}?done=agreed`;
    },
    MANAGER,
  );
}

/** Says no with a reason, or takes back what the person asked for. */
export async function declineExpense(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: RECORDERS,
      schema: z.object({
        id: uuid(),
        mine: z.literal("yes").optional(),
        reason: z.string().trim().max(500).optional(),
      }),
      revalidate: ["/"],
    },
    async (d, { supabase }) => {
      const p_reason = d.reason || undefined;
      const { error } = await supabase.rpc("decline_expense", { p_id: d.id, p_reason });
      must({ data: true, error });
      return d.mine ? A.takenBack : A.declined;
    },
  );
}

/** From which amount a second person has to agree; without an amount there is no limit. */
export async function setExpenseLimit(_p: FormState, form: FormData): Promise<FormState> {
  return runAction(
    form,
    {
      roles: OWNER,
      schema: z.object({ off: z.literal("yes").optional(), amount: typedAmount.optional() }),
      revalidate: ["/"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const { main_currency, country } = await getBusiness();
      const minor = d.off ? null : minorOf(d.amount ?? "", main_currency, country);
      if (!d.off && minor === null)
        return { status: "error", fieldErrors: { amount: W.errors.amount } };
      const { error } = await supabase.rpc("set_expense_limit", { p_minor: minor as number });
      must({ data: true, error });
      return d.off ? A.setup.removed : A.setup.saved;
    },
  );
}
