import type { Database } from "@corex/db/types/finance";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type FinanceDb = SupabaseClient<Database, "finance">;

export const { getSupabase, getAdminSupabase } = product;
