import { rows } from "@corex/product/queries";
import { getFeatures } from "./feature-state";
import { getSession } from "./session";

/** The halls and packages that can be chosen, and those an event already has. */
export async function getHallList(more: { hall?: string; packages?: string[] } = {}) {
  const { supabase } = await getSession();
  const or = (ids: string[]) =>
    ids.length > 0 ? `active.is.true,id.in.(${ids.join(",")})` : "active.is.true";
  const [halls, packages] = await Promise.all([
    supabase
      .from("halls")
      .select("id, name, people, hour_minor, day_minor, setup_minor")
      .or(or(more.hall ? [more.hall] : []))
      .order("name")
      .then(rows),
    supabase
      .from("event_packages")
      .select("id, name, per_guest, price_minor")
      .or(or(more.packages ?? []))
      .order("name")
      .then(rows),
  ]);
  return { halls, packages };
}
export type Hall = Awaited<ReturnType<typeof getHallList>>["halls"][number];
export type EventPackage = Awaited<ReturnType<typeof getHallList>>["packages"][number];

/** Events that are on now or start in the next days, for the front desk and the dashboard. */
export async function getEventsSoon(until: string) {
  const { on } = await getFeatures();
  if (!on.has("halls")) return [];
  const { supabase } = await getSession();
  return supabase
    .from("event_list")
    .select("*")
    .in("state", ["booked", "waiting", "now"])
    .lt("setup_from", until)
    .order("starts_at")
    .order("id")
    .limit(50)
    .then(rows);
}
export type EventRow = Awaited<ReturnType<typeof getEventsSoon>>[number];
