// Money out goes through one door: what is above the limit of the business waits until a second
// person agrees (FIN-52). Until then it is a request with the same id, and not in the books.
import type { Json } from "@corex/db/types/finance";
import { must } from "./action";
import type { FinanceDb } from "./supabase";

export const waitingHref = (id: string) => `/transactions/waiting/${id}`;

/** The page to open after money out was saved: `booked`, or the request that waits. */
export function afterSpending(id: string, state: string, booked: string): string {
  return state === "booked" ? booked : `${waitingHref(id)}?done=asked`;
}

export const spend = async (db: FinanceDb, id: string, p: Json): Promise<string> =>
  must(await db.rpc("spend", { p_id: id, p }));
