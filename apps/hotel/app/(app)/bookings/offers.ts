"use server";

import { isUuid } from "@corex/product/ids";
import { must, orNull } from "@/lib/action";
import type { Offer } from "@/lib/bookings";
import { isDay } from "@/lib/days";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Free rooms and whole prices for these days, for each room type; the agreed ones for a company. */
export async function getOffers(
  from: string,
  until: string,
  dayUse: boolean,
  company = "",
): Promise<Offer[]> {
  const { supabase } = await requireRoles(DESK);
  if (!isDay(from) || !isDay(until) || (company && !isUuid(company))) return [];
  return must(
    await supabase.rpc("offers", {
      p_from: from,
      p_until: until,
      p_day_use: dayUse,
      p_company: orNull(company || null),
    }),
  ) as unknown as Offer[];
}
