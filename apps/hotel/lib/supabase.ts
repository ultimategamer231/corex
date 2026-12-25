import type { Database } from "@corex/db/types/hotel";
import type { SupabaseClient } from "@supabase/supabase-js";
import { product } from "./product";

export type { Database };
export type HotelDb = SupabaseClient<Database, "hotel">;

export const { getSupabase, getAdminSupabase } = product;
