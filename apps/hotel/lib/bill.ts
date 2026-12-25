import { rows } from "@corex/product/queries";
import { cache } from "react";
import { getSession } from "./session";

/** Liberian dollars for one US dollar, by the rate that counts now; null when none was set. */
export const getRate = cache(async () => {
  const { supabase } = await getSession();
  return supabase
    .from("rates")
    .select("lrd_per_usd, set_at, set_by")
    .order("set_at", { ascending: false })
    .order("id")
    .limit(1)
    .maybeSingle()
    .then(rows);
});

/** What guests who leave today still have to pay, by booking. */
export async function dueOf(bookings: (string | null)[]) {
  const ids = [...new Set(bookings.filter((b): b is string => b !== null))];
  if (ids.length === 0) return new Map<string, { minor: number; currency: string }>();
  const { supabase } = await getSession();
  const list = await supabase
    .from("bill_list")
    .select("booking_id, balance_minor, currency")
    .in("booking_id", ids)
    .gt("balance_minor", 0)
    .then(rows);
  return new Map(
    list.map((b) => [b.booking_id ?? "", { minor: b.balance_minor ?? 0, currency: b.currency }]),
  );
}

export const getBill = cache(async (id: string) => {
  const { supabase } = await getSession();
  return supabase.from("bill_list").select("*").eq("id", id).maybeSingle().then(rows);
});
export type Bill = NonNullable<Awaited<ReturnType<typeof getBill>>>;
