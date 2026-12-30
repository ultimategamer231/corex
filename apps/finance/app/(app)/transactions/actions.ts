"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { saveEntry } from "@/lib/entries";
import { uploadReceipt } from "@/lib/files";
import type { FormState } from "@corex/product/form-state";
import { entrySchema } from "@/lib/schemas";
import { MANAGER, RECORDERS } from "@/lib/roles";

/**
 * Records an income, expense or transfer (FIN-01). The form carries an id made when it
 * was opened, so a retried submission records one entry (FIN-02).
 */
export async function recordEntry(_p: FormState, formData: FormData): Promise<FormState> {
  let saved: string | null = null;
  const result = await runAction(
    formData,
    { roles: RECORDERS, schema: entrySchema, revalidate: ["/"] },
    async (d, { supabase, member, formData: raw }) => {
      const account = must(
        await supabase.from("accounts").select("currency").eq("id", d.account_id).maybeSingle(),
      );
      if (!account) throw new ActionError("Choose an account.");
      const receipt = raw.get("receipt");
      const fileId =
        receipt instanceof File && receipt.size > 0
          ? await uploadReceipt(receipt, d.id, member.userId)
          : null;
      must(await saveEntry(supabase, d, account.currency, fileId));
      saved = d.id;
    },
  );
  if (saved && result.status === "success") redirect(`/transactions/${saved}?saved=1`);
  return result;
}

const voidSchema = z.object({
  id: uuid(),
  reason: z.string().trim().min(1, "Enter the reason"),
});

/** Voids an entry with a reason: the same amount is booked back, both stay (FIN-05). */
export async function voidEntry(_p: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: MANAGER, schema: voidSchema, revalidate: ["/"] },
    async (d, { supabase }) => {
      must(await supabase.rpc("cancel_money", { p_id: d.id, p_reason: d.reason }));
      return "Entry voided. The amount was booked back.";
    },
  );
}
