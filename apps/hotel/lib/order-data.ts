import type { Currency } from "@corex/core/money";
import { rows, selectAll } from "@corex/product/queries";
import { getRate } from "./bill";
import { getSettings } from "./org";
import { getSession } from "./session";

/** What the form for a bill in the restaurant needs. */
export async function getOrderForm() {
  const { supabase } = await getSession();
  const [menu, rooms, rate, { baseCurrency }] = await Promise.all([
    selectAll((from, to) =>
      supabase
        .from("menu_items")
        .select("id, part, name, price_minor, sold_out")
        .eq("active", true)
        .order("position")
        .order("id")
        .range(from, to),
    ),
    supabase.rpc("signing_rooms").then(rows),
    getRate(),
    getSettings(),
  ]);
  return { menu, rooms, rate: rate?.lrd_per_usd ?? null, currency: baseCurrency as Currency };
}

/** What is still on an order, without lines that were taken back, and how many ever came on it. */
export async function getOrderLines(id: string) {
  const { supabase } = await getSession();
  const all = await selectAll((from, to) =>
    supabase
      .from("order_items")
      .select("id, name, price_minor, count, reverses_id")
      .eq("order_id", id)
      .order("added_at")
      .order("id")
      .range(from, to),
  );
  const gone = new Set(all.map((l) => l.reverses_id));
  const added = all.filter((l) => !l.reverses_id);
  return { lines: added.filter((l) => !gone.has(l.id)), added: added.length };
}
