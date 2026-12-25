// What waits for somebody: in the menu, and on their dashboard.
import { cache } from "react";
import { getFeatures } from "./feature-state";
import { BAR, DESK, HOUSE, OFFICE } from "./roles";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";
import { getToday } from "./today";

/** How many wait, by kind; only what this person may see and do something about. */
export const getWaiting = cache(async () => {
  const [{ supabase, member }, { on }, today] = await Promise.all([
    getSession(),
    getFeatures(),
    getToday(),
  ]);
  const count = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: n, error } = await query;
    if (error) throw new Error("The waiting work could not be counted");
    return n ?? 0;
  };
  const head = { count: "exact", head: true } as const;
  const desk = memberHas(member, DESK);
  const office = memberHas(member, OFFICE);
  const [
    toCheck,
    requests,
    expenses,
    repairs,
    counted,
    attention,
    orders,
    found,
    invoices,
    messages,
  ] = await Promise.all([
    desk
      ? count(
          supabase
            .from("bill_payments")
            .select("id", head)
            .eq("state", "to_check")
            .is("part_of", null),
        )
      : 0,
    office
      ? count(
          supabase
            .from("requests")
            .select("id", head)
            .eq("state", "waiting")
            .neq("asked_by", member.userId),
        )
      : 0,
    office
      ? count(
          supabase
            .from("expenses")
            .select("id", head)
            .eq("state", "waiting")
            .neq("asked_by", member.userId),
        )
      : 0,
    desk || memberHas(member, HOUSE)
      ? count(supabase.from("repairs").select("id", head).is("done_at", null))
      : 0,
    office
      ? count(
          supabase
            .from("cash_counts")
            .select("id", head)
            .eq("state", "waiting")
            .neq("counted_by", member.userId),
        )
      : 0,
    // The front desk hears about its own work; the Manager does something about it.
    desk
      ? count(
          (office
            ? supabase.from("desk_entries").select("id", head)
            : supabase.from("desk_entries").select("id", head).eq("user_id", member.userId)
          ).eq("state", "attention"),
        )
      : 0,
    on.has("restaurant") && (office || memberHas(member, BAR))
      ? count(supabase.from("order_list").select("id", head).gt("open_minor", 0))
      : 0,
    on.has("lost_found") && desk
      ? count(supabase.from("found_things").select("id", head).eq("state", "here"))
      : 0,
    // Months that are over, for the office to send.
    on.has("companies") && office
      ? count(
          supabase
            .from("company_invoices")
            .select("id", head)
            .is("sent_at", null)
            .lt("month", `${today.slice(0, 7)}-01`),
        )
      : 0,
    desk && (on.has("whatsapp") || on.has("sms"))
      ? count(supabase.rpc("message_list", undefined, head))
      : 0,
  ]);
  return {
    toCheck,
    requests,
    expenses,
    repairs,
    counted,
    attention,
    orders,
    found,
    invoices,
    messages,
  };
});

/** The numbers beside the pages in the menu. */
export async function menuWaiting(): Promise<Waiting> {
  const w = await getWaiting();
  const some = (count: number, label: string) => (count ? { count, label } : undefined);
  return {
    "/bills": some(w.toCheck, "payments to check"),
    "/refunds": some(w.requests, "wait for you"),
    "/expenses": some(w.expenses, "wait for you"),
    "/repairs": some(w.repairs, "to repair"),
    "/attention": some(w.attention, "need you"),
    "/close": some(w.counted, "to close"),
    "/orders": some(w.orders, "not paid yet"),
    "/companies": some(w.invoices, "invoices to send"),
    "/messages": some(w.messages, "to send"),
    "/found": some(w.found, "to give back"),
  };
}
