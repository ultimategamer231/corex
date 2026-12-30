import "server-only";
import type { z } from "zod";
import { must } from "../action";
import { uploadReceipts } from "../files";
import type { Session } from "../session";
import { getAdminSupabase } from "../supabase";
import type { photoPiece } from "./work";

type Piece = z.infer<typeof photoPiece>;

/** Keeps one piece of a photo. With the last one the photo goes to its entry (FIN-38). */
export async function keepPiece(
  { supabase, member }: Session,
  piece: Piece,
  data: string,
): Promise<"kept" | "done" | "early"> {
  const kept = await supabase.rpc("keep_photo_part", {
    p_id: piece.photo,
    p_work_id: piece.work,
    p_type: piece.type,
    p_parts: piece.parts,
    p_part: piece.part,
    p_data: data,
  });
  if (kept.error?.details === "too_early") return "early";
  const state = must(kept) as { done: boolean; missing: number[] };
  if (state.done) return "done";
  if (state.missing.length > 0) return "kept";
  const admin = getAdminSupabase();
  const [whole, work] = await Promise.all([
    admin.rpc("photo_content", { p_id: piece.photo }).then(must),
    supabase.from("device_entries").select("kind").eq("id", piece.work).maybeSingle(),
  ]);
  const file = new File([Buffer.from(whole, "base64")], "photo", { type: piece.type });
  const table = work.data?.kind === "bill" ? "bills" : "money_entries";
  const [id] = await uploadReceipts([file], piece.work, member.userId, table);
  must(await admin.rpc("finish_photo", { p_id: piece.photo, p_file_id: id ?? "" }));
  return "done";
}
