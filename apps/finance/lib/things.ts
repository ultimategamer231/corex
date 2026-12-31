// What the business owns (FIN-55, FIN-109, FIN-110): the list, what waits for it, and the words for its state.
import { rows } from "@corex/product/queries";
import type { ComponentProps } from "react";
import type { State } from "@/components/state";
import { words } from "@/words";
import type { FinanceDb } from "./supabase";

const W = words.things;
type Look = ComponentProps<typeof State>["look"];

/** What was bought and is not on the list: where it stands in the books, in one word for a link. */
export const sourceKey = (s: { source_kind: string; source_id: string; account_id: string }) =>
  [s.source_kind, s.source_id, s.account_id].join(".");
export function readSource(key: string) {
  const [source_kind = "", source_id = "", account = ""] = key.split(".");
  return { source_kind, source_id, account };
}

export const loadToList = (db: FinanceDb) => db.rpc("things_to_list").limit(500).then(rows);
export type ToList = Awaited<ReturnType<typeof loadToList>>[number];

/** Lost value in the books that belongs to nothing on the list, for what the business had before. */
export async function lostOpen(db: FinanceDb, today: string): Promise<number> {
  const rest = await db
    .rpc("things_on", { p_date: today })
    .is("id", null)
    .gt("lost", 0)
    .limit(1)
    .then(rows);
  return rest[0]?.lost ?? 0;
}

export function thingState(t: {
  state: string | null;
  months_left: number | null;
  first_month: string | null;
}): { look: Look; label: string } {
  if (t.state === "running")
    return t.first_month
      ? { look: "quiet", label: W.states.running }
      : { look: "quiet", label: W.states.keeps };
  const state = t.state as "done" | "sold" | "gone" | "undone";
  return { look: state === "done" ? "done" : "quiet", label: W.states[state] };
}

/** The page of what stands in the books, when it has one. */
export function boughtHref(kind: string | null, id: string | null): string | null {
  if (kind === "bill") return `/bills/${id}`;
  if (kind === "money") return `/transactions/${id}`;
  return null;
}
