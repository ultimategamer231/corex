import { rows } from "@corex/product/queries";
import type { GivingType } from "./giving";
import type { ChurchDb } from "./supabase";

/** Every type the church uses or used, in its own order. */
export const givingTypes = async (supabase: ChurchDb): Promise<GivingType[]> =>
  rows(
    await supabase
      .from("giving_types")
      .select("id, name, active")
      .order("position")
      .order("name")
      .order("id"),
  );
