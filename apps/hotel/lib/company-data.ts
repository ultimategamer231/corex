import { selectAll } from "@corex/product/queries";
import { cache } from "react";
import { paysWords } from "./companies";
import { getFeatures } from "./feature-state";
import { getSettings } from "./org";
import { getSession } from "./session";

/** Companies a guest can stay for, with the people they named. Empty while the feature is off. */
export const getPayers = cache(async () => {
  const [{ supabase }, { on }] = await Promise.all([getSession(), getFeatures()]);
  if (!on.has("companies")) return [];
  const [{ baseCurrency }, companies, people, extras] = await Promise.all([
    getSettings(),
    selectAll((from, to) =>
      supabase
        .from("companies")
        .select("id, name, pays_room, pays_food, food_a_day_minor, pays_extras")
        .eq("active", true)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      supabase
        .from("company_guests")
        .select("company_id, guest_id, guests (name, phone)")
        .order("company_id")
        .order("guest_id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      supabase.from("extras").select("id, name").eq("active", true).order("id").range(from, to),
    ),
  ]);
  return companies.map((c) => ({
    id: c.id,
    name: c.name,
    room: c.pays_room,
    pays: paysWords(c, extras, baseCurrency),
    guests: people
      .filter((p) => p.company_id === c.id)
      .map((p) => ({ id: p.guest_id, name: p.guests.name, phone: p.guests.phone }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
});
export type Payer = Awaited<ReturnType<typeof getPayers>>[number];
