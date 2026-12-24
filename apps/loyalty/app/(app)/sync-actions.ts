"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { dbMessage } from "@/lib/action";
import type { SavedVisit } from "@/lib/counter";
import { findGuest } from "@/lib/counter";
import { product } from "@/lib/product";
import { STAFF } from "@/lib/roles";
import { offlineVisitSchema } from "@/lib/schemas";

/** Adds one stamp that a staff member saved on their device while offline. */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, allowed, parse }) => ({
    visits: async ({ payload }) => {
      allowed(STAFF);
      const { id, code, bill, date } = parse(offlineVisitSchema, payload);
      const found = await findGuest(supabase, code);
      if (!found) throw new SyncError(`No guest has the code ${code}.`);
      const { data, error } = await supabase.rpc("record_visit", {
        p_id: id,
        p_guest: found.guest.id,
        p_bill_minor: bill,
        p_date: date,
      });
      if (error) throw new SyncError(dbMessage(error));
      return (data as unknown as SavedVisit).repeated ? "exists" : "created";
    },
  }));
}
