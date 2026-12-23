import type { LoyaltyDb } from "./supabase";

/** The menu as staff read it, in the order guests see it. 500 items is the guests' limit too. */
export const staffMenu = (supabase: LoyaltyDb) =>
  supabase
    .from("menu_items")
    .select("id, section, name, description, price_minor, tags, allergens, available")
    .eq("active", true)
    .order("position")
    .order("name")
    .limit(500);
