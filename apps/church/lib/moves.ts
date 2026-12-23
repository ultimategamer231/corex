// Members who move to another branch (CHU-20): the branch they go to accepts.
import { rows } from "@corex/product/queries";
import { cache } from "react";
import { getBranches } from "./branches";
import { OFFICE } from "./roles";
import { getSession, memberHas } from "./session";
import type { Database } from "./supabase";

type Row = Database["church"]["Functions"]["move_list"]["Returns"][number];
export type Move = Omit<Row, "status" | "asked_by" | "answered_on"> & {
  status: "waiting" | "accepted" | "refused" | "cancelled";
  asked_by: string | null;
  answered_on: string | null;
};

/** How many moves a page shows; older ones are on the members themselves. */
export const MOST_MOVES = 100;

/** Waiting, and answered in the last 90 days, to or from the branch somebody looks at. */
export async function moves(): Promise<{ waiting: Move[]; answered: Move[] }> {
  const [{ supabase }, { current }] = await Promise.all([getSession(), getBranches()]);
  const read = async (waiting: boolean) => {
    let query = supabase.rpc("move_list");
    query = waiting ? query.eq("status", "waiting") : query.neq("status", "waiting");
    if (current) query = query.or(`from_branch.eq.${current.id},to_branch.eq.${current.id}`);
    return rows(
      await query
        .order(waiting ? "asked_on" : "answered_on", { ascending: waiting })
        .order("name")
        .order("id")
        .limit(MOST_MOVES),
    ) as Move[];
  };
  const [waiting, answered] = await Promise.all([read(true), read(false)]);
  return { waiting, answered };
}

/** Members who want to come to a branch of this person. */
export const movesToAnswer = cache(async (): Promise<number> => {
  const [{ supabase, member }, { current }] = await Promise.all([getSession(), getBranches()]);
  if (!memberHas(member, OFFICE)) return 0;
  const query = supabase
    .rpc("move_list", {}, { count: "exact", head: true })
    .eq("can_answer", true);
  const { count, error } = await (current ? query.eq("to_branch", current.id) : query);
  if (error) throw new Error(error.message);
  return count ?? 0;
});

export type History = {
  moves: { id: string; from: string; to: string; on: string }[];
  services: { branch: string; times: number; last: string }[];
  certificates: { id: string; kind: string; number: string; held_on: string; branch: string }[];
};
