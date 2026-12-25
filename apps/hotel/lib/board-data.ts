import { rows } from "@corex/product/queries";
import { cache } from "react";
import type { BoardRoom } from "./board";
import { getSession } from "./session";

/** Every room as it is now, with the reason when this computer cannot give it out tonight. */
export const getBoard = cache(async (): Promise<BoardRoom[]> => {
  const { supabase } = await getSession();
  const [board, kept] = await Promise.all([
    supabase.rpc("room_board").then(rows),
    supabase.rpc("kept_tonight").then(rows),
  ]);
  const why = new Map(kept.map((k) => [k.room_id, k.why]));
  return board.map((r) => ({ ...r, kept_why: why.get(r.id) ?? null }));
});
