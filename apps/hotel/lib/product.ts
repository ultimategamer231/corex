import { createProduct } from "@corex/product/server";
import { DESK_COOKIE } from "./desk-cookie";
import type { Role } from "./roles";
import type { HotelDb } from "./supabase";

/** This app's server side: sessions, roles, form actions and offline sync (packages/product). */
export const product = createProduct<HotelDb, Role>({
  app: "hotel",
  // A front desk computer proves which one it is: the database keeps rooms for it (HOT-12).
  requestHeaders: (cookies): Record<string, string> => {
    const secret = cookies.getAll().find((c) => c.name === DESK_COOKIE)?.value;
    return secret ? { "x-corex-desk": secret } : {};
  },
});
