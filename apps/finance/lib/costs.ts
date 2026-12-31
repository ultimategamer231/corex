// Costs that belong to several months, and costs that count before their bill comes (FIN-100).
import { rows } from "@corex/product/queries";
import { getAccess } from "@corex/product/subscription";
import type { ComponentProps } from "react";
import type { State } from "@/components/state";
import { partState } from "./parts";
import type { FinanceDb } from "./supabase";

export type SpreadSource = "money" | "bill";
export const sourceHref = (kind: string, id: string) =>
  kind === "bill" ? `/bills/${id}` : `/transactions/${id}`;
export const spreadHref = (kind: SpreadSource, id: string) => `/costs/new?kind=${kind}&id=${id}`;

export const SPREAD_LOOK: Record<string, ComponentProps<typeof State>["look"]> = {
  running: "waits",
  done: "done",
  stopped: "quiet",
  undone: "quiet",
};

/** Whether a button to spread this cost makes sense: the business has the part, and something is left. */
export async function canSpread(db: FinanceDb, kind: SpreadSource, id: string): Promise<boolean> {
  if ((await partState("spreading")) !== "on") return false;
  const open = rows(await db.rpc("spreadable", { p_source_kind: kind, p_source_id: id }));
  return open.some((o) => o.open_minor > 0);
}

/** What was spread of one bill or entry, for its page. */
export const spreadsOf = async (db: FinanceDb, id: string) =>
  db
    .from("cost_spreads")
    .select("id, name, state")
    .eq("source_id", id)
    .order("created_at")
    .limit(20)
    .then(rows);

/** Each month takes its part when the office opens its pages, also without the daily job. */
export async function countMonths(db: FinanceDb, today: string): Promise<void> {
  const { count } = await db
    .from("cost_spread_steps")
    .select("id", { count: "exact", head: true })
    .eq("state", "waiting")
    .lte("month", today);
  if (!count || (await getAccess()).mode !== "open") return;
  // The page opens also when this fails; the next one tries it again.
  await db.rpc("run_spreads");
}
