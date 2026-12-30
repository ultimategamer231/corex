"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { ActionError, dbMessage } from "@/lib/action";
import { saveEntry } from "@/lib/entries";
import { uploadReceipt } from "@/lib/files";
import { product } from "@/lib/product";
import { RECORDERS } from "@/lib/roles";
import { offlineEntrySchema } from "@/lib/schemas";

/** Records one income or expense entry saved on a device while offline (SPEC.md 10.2). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, member, allowed, parse }) => ({
    // The name of the table before the ledger; devices may still hold entries under it.
    transactions: async ({ payload, files }) => {
      allowed(RECORDERS);
      const d = parse(offlineEntrySchema, payload);
      const existing = await supabase
        .from("money_entries")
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
      const { error } = await saveEntry(supabase, d, account.data.currency, fileId);
      if (error) throw new SyncError(dbMessage(error));
      return "created";
    },
  }));
}
