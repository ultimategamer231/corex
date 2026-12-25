"use server";

import type { SyncResponse } from "@corex/core/offline/transport";
import { product } from "@/lib/product";

/** Stores one record saved at the front desk without internet (HOT-21). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, () => ({}), { revalidate: false });
}
