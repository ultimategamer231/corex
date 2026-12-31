import { cache } from "react";
import { redirect } from "next/navigation";
import { rows } from "@corex/product/queries";
import { visitorPackage } from "./demo";
import type { KnownRate } from "./rates";
import { getSession } from "./session";
import { type Show, showFor } from "./show";

export type Business = {
  kind: string;
  country: string;
  main_currency: string;
  year_first_month: number;
  books_start: string;
  /** How reports count invoices when nobody chooses (FIN-31). */
  report_basis: "billed" | "paid";
};

/** The business, or null until the owner has answered the first questions (/start). */
export const findBusiness = cache(async (): Promise<Business | null> => {
  const { supabase } = await getSession();
  const [business, visitor] = await Promise.all([
    supabase
      .from("business")
      .select("kind, country, main_currency, year_first_month, books_start, report_basis")
      .maybeSingle()
      .then(rows) as Promise<Business | null>,
    visitorPackage(),
  ]);
  // Who looks at the package for NGOs sees the words an NGO uses.
  return business && visitor === "ngo" ? { ...business, kind: "ngo" } : business;
});

export async function getBusiness(): Promise<Business> {
  return (await findBusiness()) ?? redirect("/start");
}

/** The latest exchange rate of each currency in use, to compare a typed one with. */
export const getRates = cache(async (): Promise<KnownRate[]> => {
  // Without a business there is no main currency: the owner is led to the first questions.
  await getBusiness();
  const { supabase } = await getSession();
  const list = await supabase.rpc("latest_rates").order("currency").then(rows);
  return list.map((r) => ({ currency: r.currency, rate: Number(r.rate), divides: r.divides }));
});

/** How this business writes amounts and days. */
export const getShow = cache(async (): Promise<Show> => showFor((await getBusiness()).country));
