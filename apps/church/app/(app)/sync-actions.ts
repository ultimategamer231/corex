"use server";

import type { SyncResponse } from "@corex/core/offline/transport";
import { product } from "@/lib/product";

/** Stores one record saved on a device while offline. Check-ins come with block C3. */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, () => ({}));
}
