import { rows } from "@corex/product/queries";
import { cache } from "react";
import { stayWords } from "./days";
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

/** What a bill is about, next to its number: "SG-1002, room 104, Tue 12 to Fri 15 Jan, 3 nights". */
export function billWords(b: Pick<Bill, "kind" | "number" | "detail"> & Partial<Bill>): string {
  if (b.kind !== "stay") return [b.number, b.detail].filter(Boolean).join(", ");
  const room = b.room_numbers?.includes(",") ? "rooms" : "room";
  const stay = stayWords(b.from_date ?? "", b.until_date ?? "", b.from_date === b.until_date);
  return `${b.number}, ${room} ${b.room_numbers}, ${stay}`;
}

export const getBill = cache(async (id: string) => {
  const { supabase } = await getSession();
  const bill = await supabase.from("bill_list").select("*").eq("id", id).maybeSingle().then(rows);
  // The guest, or the table: one of them is always there.
  return bill && { ...bill, guest_name: bill.guest_name ?? "" };
});
export type Bill = NonNullable<Awaited<ReturnType<typeof getBill>>>;
