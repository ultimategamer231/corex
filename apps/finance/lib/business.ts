import { cache } from "react";
import { redirect } from "next/navigation";
import { rows } from "@corex/product/queries";
import { getSession } from "./session";
import { type Show, showFor } from "./show";

export type Business = {
  kind: string;
  country: string;
  main_currency: string;
  year_first_month: number;
  books_start: string;
};

/** The business, or null until the owner has answered the first questions (/start). */
export const findBusiness = cache(async (): Promise<Business | null> => {
  const { supabase } = await getSession();
  return rows(
    await supabase
      .from("business")
      .select("kind, country, main_currency, year_first_month, books_start")
      .maybeSingle(),
  );
});

export async function getBusiness(): Promise<Business> {
  return (await findBusiness()) ?? redirect("/start");
}

/** How this business writes amounts and days. */
export const getShow = cache(async (): Promise<Show> => showFor((await getBusiness()).country));
