import type { Database } from "@corex/db/types/clinic";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type ClinicDb = SupabaseClient<Database, "clinic">;

export const { getSupabase, getAdminSupabase } = product;
