import { must } from "./action";
import type { FinanceDb } from "./supabase";

/** Everybody who signs in here, by name, for money that is given to them. */
export async function loadStaffList(db: FinanceDb): Promise<{ id: string; name: string }[]> {
  return must(await db.rpc("staff_list")).map((s) => ({ id: s.user_id, name: s.name }));
}
