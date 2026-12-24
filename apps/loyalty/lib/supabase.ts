import type { Database } from "@corex/db/types/loyalty";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type LoyaltyDb = SupabaseClient<Database, "loyalty">;

export const { getSupabase, getAdminSupabase } = product;
