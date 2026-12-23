import type { Database } from "@corex/db/types/school";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type SchoolDb = SupabaseClient<Database, "school">;

export const { getSupabase, getAdminSupabase } = product;
