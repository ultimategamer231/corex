import { rows } from "@corex/product/queries";
import type { LoyaltyDb } from "./supabase";

/** Names by user id, for stamps and reports; people who left stay named. */
export async function staffNames(db: LoyaltyDb): Promise<(id: string | null) => string> {
  const members = rows(await db.from("memberships").select("user_id, display_name"));
  const names = new Map(members.map((m) => [m.user_id, m.display_name]));
  return (id) => names.get(id ?? "") ?? "Former staff";
}
