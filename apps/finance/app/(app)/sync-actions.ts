"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { ActionError, dbMessage } from "@/lib/action";
import { saveEntry } from "@/lib/entries";
import { getBusiness } from "@/lib/business";
import { RECEIPT_FIELDS } from "@/lib/receipts";
import { uploadReceipts } from "@/lib/files";
import { product } from "@/lib/product";
import { RECORDERS } from "@/lib/roles";
import { entrySchema } from "@/lib/schemas";

/** Records one income or expense entry saved on a device while offline (SPEC.md 10.2). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, member, allowed, parse }) => ({
    // The name of the table before the ledger; devices may still hold entries under it.
    transactions: async ({ payload, files }) => {
      allowed(RECORDERS);
      const d = parse(entrySchema, payload);
      const existing = await supabase
        .from("money_entries")
        .select("id")
        .eq("id", d.id)
        .maybeSingle();
      if (existing.data) return "exists";
      const { country } = await getBusiness();
      const receipts = RECEIPT_FIELDS.flatMap((name) => files[name] ?? []);
      try {
        const { error } = await saveEntry(supabase, d, {
          country,
          files: () => uploadReceipts(receipts, d.id, member.userId),
        });
        if (error) throw new SyncError(dbMessage(error));
      } catch (error) {
        if (error instanceof ActionError) throw new SyncError(error.message);
        throw error;
      }
      return "created";
    },
  }));
}
