"use server";

import { must } from "@/lib/action";
import type { Offer } from "@/lib/bookings";
import { isDay } from "@/lib/days";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Free rooms and whole prices for these days, for each room type. */
export async function getOffers(from: string, until: string, dayUse: boolean): Promise<Offer[]> {
  const { supabase } = await requireRoles(DESK);
  if (!isDay(from) || !isDay(until)) return [];
  return must(
    await supabase.rpc("offers", { p_from: from, p_until: until, p_day_use: dayUse }),
  ) as unknown as Offer[];
}
