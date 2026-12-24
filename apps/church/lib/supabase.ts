import type { Database } from "@corex/db/types/church";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type ChurchDb = SupabaseClient<Database, "church">;

export const { getSupabase, getAdminSupabase } = product;
