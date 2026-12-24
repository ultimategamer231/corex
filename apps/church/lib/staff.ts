import { rows } from "@corex/product/queries";
import type { ChurchDb } from "./supabase";

/** Names by user id, for "recorded by"; people who left stay named. */
export async function staffNames(db: ChurchDb): Promise<(id: string | null) => string> {
  const members = rows(await db.from("memberships").select("user_id, display_name"));
  const names = new Map(members.map((m) => [m.user_id, m.display_name]));
  return (id) => names.get(id ?? "") ?? "Former staff";
}
