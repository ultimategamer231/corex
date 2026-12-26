import { must } from "@corex/product/errors";
import { cache } from "react";
import { getSession } from "./session";

/** The hotel's day: a guest who comes at 03:00 still belongs to the evening before. */
export const getToday = cache(async (): Promise<string> => {
  const { supabase } = await getSession();
  return must(await supabase.rpc("today"));
});
