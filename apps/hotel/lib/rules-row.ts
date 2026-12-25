import { rows } from "@corex/product/queries";
import { cache } from "react";
import { getSession } from "./session";

/** The times and limits of the house, read once per request. */
export const getRules = cache(async () => {
  const { supabase } = await getSession();
  return supabase.from("rules").select("*").single().then(rows);
});
