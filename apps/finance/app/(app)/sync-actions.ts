"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { ActionError, dbMessage } from "@/lib/action";
import { uploadReceipt } from "@/lib/files";
import { toMinor } from "@/lib/finance";
import { product } from "@/lib/product";
import { RECORDERS } from "@/lib/roles";
import { offlineEntrySchema } from "@/lib/schemas";

/** Records one income or expense entry saved on a device while offline (SPEC.md 10.2). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, member, allowed, parse }) => ({
    transactions: async ({ payload, files }) => {
      allowed(RECORDERS);
      const d = parse(offlineEntrySchema, payload);
      const existing = await supabase
        .from("transactions")
        .select("id")
        .eq("id", d.id)
        .maybeSingle();
      if (existing.data) return "exists";
      const account = await supabase
        .from("accounts")
        .select("currency")
        .eq("id", d.account_id)
        .maybeSingle();
      if (!account.data) throw new SyncError("Choose an account.");
      const receipt = files.receipt;
      let fileId: string | null = null;
      try {
        fileId = receipt ? await uploadReceipt(receipt, d.id, member.userId) : null;
      } catch (error) {
        if (error instanceof ActionError) throw new SyncError(error.message);
        throw error;
      }
      const { error } = await supabase.rpc("record_transaction", {
        p_id: d.id,
        p_type: d.type,
        p_date: d.date,
        p_account_id: d.account_id,
        p_amount_minor: toMinor(d.amount, account.data.currency),
        p_category_id: d.category_id,
        p_counterparty_id: d.counterparty_id || undefined,
        p_fx_rate: d.fx_rate ? Number(d.fx_rate) : undefined,
        p_memo: d.memo ?? undefined,
        p_receipt_file_id: fileId ?? undefined,
      });
      if (error) throw new SyncError(dbMessage(error));
      return "created";
    },
  }));
}
