// What waits for somebody: in the menu, and on their dashboard.
import { cache } from "react";
import { DESK, OFFICE } from "./roles";
import { getSession, memberHas } from "./session";
import type { Waiting } from "./shell";

/** How many wait, by kind; only what this person may see and do something about. */
export const getWaiting = cache(async () => {
  const { supabase, member } = await getSession();
  const count = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: n, error } = await query;
    if (error) throw new Error("The waiting work could not be counted");
    return n ?? 0;
  };
  const head = { count: "exact", head: true } as const;
  const [toCheck, requests] = await Promise.all([
    memberHas(member, DESK)
      ? count(supabase.from("bill_payments").select("id", head).eq("state", "to_check"))
      : 0,
    memberHas(member, OFFICE)
      ? count(
          supabase
            .from("requests")
            .select("id", head)
            .eq("state", "waiting")
            .neq("asked_by", member.userId),
        )
      : 0,
  ]);
  return { toCheck, requests };
});

/** The numbers beside the pages in the menu. */
export async function menuWaiting(): Promise<Waiting> {
  const w = await getWaiting();
  return {
    "/bills": w.toCheck ? { count: w.toCheck, label: "payments to check" } : undefined,
    "/refunds": w.requests ? { count: w.requests, label: "wait for you" } : undefined,
  };
}
