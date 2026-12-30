import { must } from "./action";
import type { FinanceDb } from "./supabase";

/**
 * Writes down that somebody takes a file out of the books, before they get it: who, which, and
 * for which days (note_export). Without this line there is no file.
 */
export async function noteExport(
  db: FinanceDb,
  what: string,
  format: "pdf" | "xlsx" | "csv",
  [from, to]: readonly (string | undefined)[] = [],
): Promise<void> {
  const { error } = await db.rpc("note_export", {
    p_what: what,
    p_format: format,
    p_from: from,
    p_to: to ?? from,
  });
  must({ data: true, error });
}
